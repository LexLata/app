// verweisdiagnoseAblauf.ts
// Wählt Arbeitsgesetze aus und erstellt zwei zusammengehörige JSON-Berichte.
import { lstat, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  istGueltigerNormgeber,
  gesetzesreferenzSchluessel,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesbezeichnungen } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { mitEntwicklerlaufReferenzen } from '@/lib/import/entwicklerlauf/entwicklerlaufReferenzen';
import { leseGrundbestand } from './grundbestand';
import { befundarten, untersucheVerweise } from './verweisdiagnoseBefunde';
import { indexiereArbeitsgesetze, istVerzeichnis, sha256 } from './verweisdiagnoseDateien';
import { hashErkennung } from './verweisdiagnoseErkennungsstand';
import { gruppiereFundstellen } from './verweisdiagnoseGruppen';

const GRUNDBESTAND = 'docs/doku/testdaten/wichtigste-gesetze.xml';
const AUFRUF =
  'npm run verweisdiagnose -- [--importindizes VERZEICHNIS] (--alle | --grundbestand [PFAD] | NORMGEBER:KURZTITEL …)';

function interpretiereAuswahl(argumente: string[]) {
  const position = argumente.indexOf('--importindizes');
  const indexordner = position >= 0 ? argumente[position + 1] : undefined;
  if (position >= 0 && (!indexordner || indexordner.startsWith('--'))) throw new Error(AUFRUF);
  const auswahl = argumente.filter(
    (_, i) => position < 0 || (i !== position && i !== position + 1),
  );
  if (auswahl[0] === '--alle' && auswahl.length === 1)
    return { indexordner, modus: 'alle' as const };
  if (auswahl[0] === '--grundbestand' && auswahl.length <= 2 && !auswahl[1]?.startsWith('--')) {
    return { indexordner, modus: 'grundbestand' as const, liste: auswahl[1] ?? GRUNDBESTAND };
  }
  const referenzen = auswahl.map((arg) => {
    const trennstelle = arg.indexOf(':');
    const normgeber = arg.slice(0, trennstelle);
    const kurztitel = arg.slice(trennstelle + 1).trim();
    if (trennstelle < 1 || !kurztitel || !istGueltigerNormgeber(normgeber)) throw new Error(AUFRUF);
    return { normgeber, kurztitel };
  });
  if (!referenzen.length) throw new Error(AUFRUF);
  return { indexordner, modus: 'gesetze' as const, referenzen };
}

function pruefeIndexordner(repository: string, indexordner: string | undefined) {
  if (!indexordner) return;
  const arbeitsdaten = join(repository, 'arbeitsdaten');
  const pfad = relative(arbeitsdaten, resolve(repository, indexordner));
  if (!pfad || isAbsolute(pfad) || pfad.split(sep)[0] === '..') {
    throw new Error(
      'Das Verzeichnis der exportierten Importindizes muss unter arbeitsdaten liegen.',
    );
  }
}

async function leseAusgangsauswahl(
  repository: string,
  auswahl: ReturnType<typeof interpretiereAuswahl>,
  gespeicherteGesetze: Gesetzesreferenz[],
) {
  let liste;
  let referenzen;
  if (auswahl.modus === 'alle') referenzen = gespeicherteGesetze;
  else if (auswahl.modus === 'gesetze') referenzen = auswahl.referenzen;
  else {
    const pfad = resolve(repository, auswahl.liste);
    const xml = await readFile(pfad, 'utf8');
    liste = { pfad: relative(repository, pfad), sha256: sha256(xml) };
    referenzen = Object.entries(leseGrundbestand(xml).gesetze).flatMap(([normgeber, titel]) =>
      titel.map((kurztitel) => ({ normgeber, kurztitel })),
    );
  }
  return {
    modus: auswahl.modus,
    liste,
    referenzen: [
      ...new Map(referenzen.map((ref) => [gesetzesreferenzSchluessel(ref), ref])).values(),
    ].sort((a, b) =>
      gesetzesreferenzSchluessel(a).localeCompare(gesetzesreferenzSchluessel(b), 'de'),
    ),
  };
}

async function leseExportiertenIndex(repository: string, pfad: string) {
  const relativeTeile = relative(repository, pfad).split(sep);
  const dateiname = relativeTeile.pop();
  let ordner = repository;
  for (const teil of relativeTeile) {
    ordner = join(ordner, teil);
    if (!(await istVerzeichnis(ordner)))
      throw new Error(`Indexordner fehlt: ${relative(repository, ordner)}`);
  }
  if (!(await lstat(pfad)).isFile()) throw new Error(`Keine reguläre Indexdatei: ${dateiname}`);
  return readFile(pfad);
}

function leseReferenzdateien(repository: string, indexordner: string | undefined) {
  const dateien = new Map<string, Promise<string>>();
  const staende = new Map<string, { sha256?: string; fehler?: string }>();
  function lese(pfad: string) {
    const istExport = indexordner && pfad.startsWith('resources/importindizes/');
    const vollpfad = istExport
      ? resolve(repository, indexordner, pfad.slice('resources/importindizes/'.length))
      : resolve(repository, pfad.startsWith('resources/') ? `src-tauri/${pfad}` : pfad);
    let datei = dateien.get(vollpfad);
    if (!datei) {
      const key = relative(repository, vollpfad).split('\\').join('/');
      datei = (istExport ? leseExportiertenIndex(repository, vollpfad) : readFile(vollpfad))
        .then((daten) => {
          staende.set(key, { sha256: sha256(daten) });
          return new TextDecoder('utf-8', { fatal: true }).decode(daten);
        })
        .catch((fehler: Error) => {
          const meldung = fehler.message.replaceAll(repository + sep, '');
          staende.set(key, { ...staende.get(key), fehler: meldung });
          throw new Error(meldung);
        });
      dateien.set(vollpfad, datei);
    }
    return datei;
  }
  return { lese, staende };
}

async function berichtsordner(repository: string) {
  for (const teil of ['arbeitsdaten', 'arbeitsdaten/berichte', 'arbeitsdaten/berichte/diagnose']) {
    const pfad = join(repository, teil);
    if (!(await istVerzeichnis(pfad))) {
      await mkdir(pfad).catch((fehler: NodeJS.ErrnoException) => {
        if (fehler.code !== 'EEXIST') throw fehler;
      });
      await istVerzeichnis(pfad);
    }
  }
  return mkdtemp(join(repository, 'arbeitsdaten/berichte/diagnose/verweisdiagnose-'));
}

/** Arbeitet ausschließlich auf Dateien; kein Abruf, Appstart oder Retagging. */
export async function fuehreVerweisdiagnoseAus(repository: string, argumente: string[]) {
  const optionen = interpretiereAuswahl(argumente);
  pruefeIndexordner(repository, optionen.indexordner);
  const [erkennungSha256, { nachReferenz, dateifehler }] = await Promise.all([
    // Der Erkennungsstand stammt aus dem Quellstand dieses Werkzeugs, nicht aus dem Arbeitsrepository.
    hashErkennung(fileURLToPath(new URL('../../../', import.meta.url))),
    indexiereArbeitsgesetze(repository),
  ]);
  const auswahl = await leseAusgangsauswahl(
    repository,
    optionen,
    [...nachReferenz.values()].map(({ referenz }) => referenz),
  );
  const ausgangsdateien = auswahl.referenzen.flatMap((ref) => {
    const datei = nachReferenz.get(gesetzesreferenzSchluessel(ref));
    return datei && 'gesetz' in datei ? [datei] : [];
  });
  const fehlendeAusgangsdateien = auswahl.referenzen.filter(
    (ref) => !nachReferenz.has(gesetzesreferenzSchluessel(ref)),
  );
  const { lese, staende } = leseReferenzdateien(repository, optionen.indexordner);
  const einschraenkungen = new Set<string>();
  // Die Untersuchung läuft im Referenzkontext, damit auch Aliasbefunde aus dem
  // Text als Einschränkung erfasst werden. Bezeichnungen und Fremderkennung
  // bestimmt der Kontext je Ausgangsnormgeber wie bei der Nachbereitung.
  const ergebnisse = await mitEntwicklerlaufReferenzen(
    async (kontext) => {
      const bezeichnungen = new Map<string, Gesetzesbezeichnungen>();
      for (const normgeber of new Set(ausgangsdateien.map(({ referenz }) => referenz.normgeber))) {
        bezeichnungen.set(normgeber, await kontext.gesetzesbezeichnungenFuer(normgeber));
      }
      const zielcache = new Map();
      return ausgangsdateien.map(({ gesetz, dateien }) =>
        untersucheVerweise(
          gesetz,
          dateien[0]?.pfad ?? '',
          bezeichnungen.get(gesetz.normgeber)!,
          nachReferenz,
          zielcache,
        ),
      );
    },
    (meldung) => einschraenkungen.add(meldung.detail ?? meldung.text),
    lese,
  );
  const { gruppen, fundstellen } = gruppiereFundstellen(
    ergebnisse.flatMap((ergebnis) => ergebnis.fundstellen),
  );
  const nichtPruefbareZiele = ergebnisse.reduce(
    (gesamt, ergebnis) => {
      gesamt.fehlt += ergebnis.nichtPruefbareZiele.fehlt;
      gesamt.unlesbar += ergebnis.nichtPruefbareZiele.unlesbar;
      gesamt.mehrdeutig += ergebnis.nichtPruefbareZiele.mehrdeutig;
      return gesamt;
    },
    { fehlt: 0, unlesbar: 0, mehrdeutig: 0 },
  );
  const gesetzesdateien = [...nachReferenz.values()].map(({ referenz, dateien, ...stand }) => ({
    referenz,
    dateien,
    ...('fehler' in stand ? stand : {}),
  }));
  const nichtLesbareGesetzesdateien = gesetzesdateien.filter((datei) => 'fehler' in datei);
  const vollstaendig =
    !fehlendeAusgangsdateien.length &&
    !dateifehler.length &&
    !nichtLesbareGesetzesdateien.length &&
    !einschraenkungen.size &&
    Object.values(nichtPruefbareZiele).every((anzahl) => anzahl === 0);
  const referenzgrundlage = {
    importindizes: optionen.indexordner ? 'explizite-exportierte-staende' : 'mitgelieferte-staende',
    mitEntwicklerlaufAbgeglichen: false,
    dateien: Object.fromEntries([...staende].sort(([a], [b]) => a.localeCompare(b, 'de'))),
    einschraenkungen: [...einschraenkungen].sort(),
  };
  const manifest = { auswahl, gesetzesdateien, dateifehler, referenzgrundlage };
  const berichtsstand = {
    version: 1,
    erkennungSha256,
    eingabeSha256: sha256(JSON.stringify(manifest)),
  };
  const bericht = {
    ...berichtsstand,
    vollstaendig,
    auswahl: {
      modus: auswahl.modus,
      liste: auswahl.liste,
      anzahl: auswahl.referenzen.length,
      referenzen: auswahl.modus === 'gesetze' ? auswahl.referenzen : undefined,
    },
    abdeckung: {
      geleseneAusgangsgesetze: ausgangsdateien.length,
      geleseneZielgesetze: gesetzesdateien.length - nichtLesbareGesetzesdateien.length,
      gespeicherteVerweise: ergebnisse.reduce((summe, e) => summe + e.gespeicherteVerweise, 0),
      fehlendeAusgangsdateien,
      nichtPruefbareZiele,
      nichtLesbareGesetzesdateien,
      dateifehler,
    },
    referenzgrundlage,
    anzahlJeBefundart: Object.fromEntries(
      befundarten.map((art) => [
        art,
        gruppen.filter((g) => g.art === art).reduce((summe, g) => summe + g.anzahl, 0),
      ]),
    ),
    gruppen,
  };
  const ziel = await berichtsordner(repository);
  const json = (daten: unknown) => JSON.stringify(daten, null, 2) + '\n';
  await Promise.all([
    writeFile(join(ziel, 'verweisdiagnose.gruppen.json'), json(bericht), { flag: 'wx' }),
    writeFile(
      join(ziel, 'verweisdiagnose.fundstellen.json'),
      json({ ...berichtsstand, manifest, fundstellen }),
      { flag: 'wx' },
    ),
  ]);
  return { vollstaendig, ziel: relative(repository, ziel) };
}
