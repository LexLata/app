// Integriert drei lokale Staging-Ergebnisse in die reguläre Ausgabe und eine getrennte Prüfmenge.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import {
  datenbankImportindexpfad,
  schreibeDatenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  liesDatenbankbestand,
  pruefeCloudAusgabepfad,
  schreibeStagingDateien,
  type Datenbankbestand,
} from '@/lib/import/cloud/cloudBestand';
import { angebote, regeneriereIndex } from './publikationsangebote';
import {
  cloudBerichtskennung,
  cloudBerichtspfad,
  publikationsbericht,
  type Berichtsgrundlage,
} from './publikationsbericht';
import { vorgeseheneNormgeber } from '@/lib/import/cloud/cloudKonfiguration';
import { leseStaging, type Workflow } from './stagingLesen';
import { pruefeStaging } from './stagingPruefen';

interface Publikationsauftrag {
  repository: string;
  workflow: Workflow;
  bestand: string;
  /** Staging-Ordner genau der vorgesehenen Normgeber. */
  staging: Partial<Record<ImportindexKategorie, string>>;
  ausgabe: string;
  basiscommit: string;
  release: string;
  laufkennung?: string;
  versuch?: string;
  beginn?: Date;
  nurBund?: boolean;
  /** Bereits geprüfter Datenbankbestand des Workflow-Laufs; sonst wird `bestand` gelesen. */
  datenbankbestand?: Datenbankbestand;
}

async function leseGemeinsameStufen(
  { workflow, staging, basiscommit, release, nurBund }: Publikationsauftrag,
  jetzt: Date,
  bericht: Berichtsgrundlage,
) {
  const gelesen = await Promise.allSettled(
    vorgeseheneNormgeber(workflow, nurBund).map(async (normgeber) => {
      const ordner = staging[normgeber];
      if (ordner === undefined) throw new Error(`Staging für ${normgeber} fehlt.`);
      return await leseStaging({
        ordner,
        workflow,
        normgeber,
        basiscommit,
        release,
        jetzt,
        titel: bericht.soll?.[normgeber] ?? [],
      });
    }),
  );
  const stufen = gelesen.flatMap((eintrag) =>
    eintrag.status === 'fulfilled' ? [eintrag.value] : [],
  );
  bericht.staging = stufen;
  // Ein unlesbarer Zwischenstand ist ein struktureller Fehler und stoppt die Datenveröffentlichung.
  const lesefehler = gelesen.find((eintrag) => eintrag.status === 'rejected');
  if (lesefehler) {
    const ursache: unknown = lesefehler.reason;
    throw ursache instanceof Error ? ursache : new Error('Staging fehlerhaft.', { cause: ursache });
  }
  return stufen;
}

async function integriere(auftrag: Publikationsauftrag, jetzt: Date, bericht: Berichtsgrundlage) {
  const { bestand, workflow, repository } = auftrag;
  const basis =
    auftrag.datenbankbestand ??
    (await liesDatenbankbestand({ repository, bestand }, jetzt, ({ gesetze }) => {
      bericht.soll = gesetze;
    }));
  bericht.soll = basis.grundbestand.gesetze;
  const basisangebote = angebote(basis.index);
  bericht.basis = basisangebote;
  const schema = await readFile(
    join(
      repository,
      'docs/schema',
      workflow === 'gesetze' ? 'gesetz-schreibschema.rng' : 'importindex.rng',
    ),
    'utf8',
  );
  const stufen = await leseGemeinsameStufen(auftrag, jetzt, bericht);
  // Erstfreigabe: Gesetze je Normgeber, solange keines im Basisindex steht; Importindizes je Index.
  const manuelleErstfreigabe = (normgeber: ImportindexKategorie) =>
    workflow === 'gesetze'
      ? !basis.index.gesetze.some((gesetz) => gesetz.normgeber === normgeber)
      : !basisangebote.has(datenbankImportindexpfad(normgeber));
  const geprueft = (
    await Promise.all(
      stufen.map((staging) =>
        pruefeStaging({
          staging,
          basisangebote,
          basisdateien: basis.dateien,
          schema,
          workflow,
          manuelleErstfreigabe,
        }),
      ),
    )
  ).flat();
  const normal = new Map(basisangebote);
  const normaleDateien = new Map<string, string>();
  const pruefdateien = new Map<string, string>();
  for (const { pfad, angebot, datei, pruefen } of geprueft) {
    if (!pruefen) normal.set(pfad, angebot);
    if (datei !== undefined) (pruefen ? pruefdateien : normaleDateien).set(pfad, datei);
  }
  const pruefung = new Map(normal);
  const pruefpfade = new Set<string>();
  for (const { pfad, angebot, pruefen } of geprueft) {
    if (!pruefen) continue;
    pruefung.set(pfad, angebot);
    pruefpfade.add(pfad);
  }
  const indexNormal = regeneriereIndex(normal, jetzt);
  const indexPruefung = regeneriereIndex(pruefung, jetzt);
  const bestandNormal = new Map([...basis.dateien, ...normaleDateien]);
  basis.pruefe(indexNormal, bestandNormal, jetzt);
  basis.pruefe(indexPruefung, new Map([...bestandNormal, ...pruefdateien]), jetzt);
  return {
    basis,
    beginn: new Date(Math.min(...stufen.map(({ beginn }) => beginn.getTime()))),
    ende: new Date(Math.max(...stufen.map(({ ende }) => ende.getTime()))),
    normal:
      geprueft.length > pruefpfade.size
        ? { dateien: normaleDateien, index: schreibeDatenbankindex(indexNormal, jetzt) }
        : undefined,
    pruefung: pruefpfade.size
      ? { dateien: pruefdateien, index: schreibeDatenbankindex(indexPruefung, jetzt) }
      : undefined,
    bericht: publikationsbericht({
      workflow,
      ...bericht,
      normal,
      pruefung,
      pruefpfade,
      erstfreigabe: geprueft.some(({ pruefen, auffaellig }) => pruefen && !auffaellig),
      blockiert: false,
      nurBund: auftrag.nurBund,
    }),
  };
}

/** Bereitet die Ausgabe in einem neuen Ordner vor. Bei Strukturfehlern enthält sie nur den Bericht. */
export async function bereiteCloudPublikationssatzVor(auftrag: Publikationsauftrag) {
  const { bestand, ausgabe, workflow } = auftrag;
  const kennung = cloudBerichtskennung(auftrag);
  const ziel = await pruefeCloudAusgabepfad(bestand, ausgabe, [
    'laufberichte',
    'grundbestand.xml',
    'datenbankindex.xml',
  ]);
  const jetzt = new Date();
  const berichtsgrundlage: Berichtsgrundlage = { staging: [], basis: new Map() };
  const ergebnis = await integriere(auftrag, jetzt, berichtsgrundlage).then(
    (satz) => ({ satz, fehler: undefined }),
    (ursache: unknown) => ({
      satz: undefined,
      fehler: ursache instanceof Error ? ursache.message : 'Staging fehlerhaft.',
    }),
  );
  const { satz, fehler } = ergebnis;
  const beginn = auftrag.beginn ?? satz?.beginn ?? jetzt;
  const ende = satz?.ende ?? new Date();
  const berichtspfad = cloudBerichtspfad(workflow, beginn, kennung.laufkennung, kennung.versuch);
  const bericht =
    satz?.bericht ??
    publikationsbericht({
      workflow,
      ...berichtsgrundlage,
      normal: berichtsgrundlage.basis,
      pruefung: berichtsgrundlage.basis,
      pruefpfade: new Set(),
      erstfreigabe: false,
      blockiert: true,
      nurBund: auftrag.nurBund,
    });
  await mkdir(ziel);
  const regulaer = join(ziel, 'regulaer');
  if (satz?.normal) await schreibeStagingDateien(regulaer, satz.normal.dateien, satz.normal.index);
  if (satz?.pruefung)
    await schreibeStagingDateien(
      join(ziel, 'pruefung'),
      satz.pruefung.dateien,
      satz.pruefung.index,
    );
  const laufbericht = {
    version: 1,
    ...kennung,
    beginn,
    ende,
    dauerMs: ende.getTime() - beginn.getTime(),
    ...bericht,
  };
  const berichtdatei = join(regulaer, berichtspfad);
  await mkdir(dirname(berichtdatei), { recursive: true });
  await writeFile(berichtdatei, JSON.stringify(laufbericht, null, 2) + '\n', { flag: 'wx' });
  return {
    berichtspfad: join('regulaer', berichtspfad),
    gitPublikation: {
      workflow,
      berichtspfad: berichtspfad.split(sep).join('/'),
      laufbericht,
      basis: satz?.basis,
      normal: satz?.normal,
      pruefung: satz?.pruefung,
    },
    fehler,
    teilfehler: bericht.ergebnisse.some(({ art }) => art === 'fehler'),
  };
}
