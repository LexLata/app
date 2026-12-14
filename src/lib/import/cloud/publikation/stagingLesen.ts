// Liest ausschließlich lokale reguläre Staging-Dateien und prüft die Liste gegen den Sollbestand.
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import {
  NORMGEBER_DE_BUND,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import {
  BUND_QUELLENFEHLERARTEN,
  type BundArchivnachweis,
  type BundHerkunft,
  type BundQuellenfehler,
} from '@/lib/import/cloud/bund-quelle/bund-quelle.index';
import {
  datenbankGesetzespfad,
  datenbankImportindexpfad,
  EU_FASSUNGEN,
  leseDatenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { angebote } from './publikationsangebote';

export type Workflow = 'gesetze' | 'importindizes';

type JsonObjekt = Record<string, unknown>;

function objekt(wert: unknown): JsonObjekt {
  if (typeof wert !== 'object' || wert === null || Array.isArray(wert))
    throw new Error('Ungültiges Objekt in der Ergebnisliste.');
  return Object.fromEntries(Object.entries(wert));
}

const arten = [
  'neu',
  'geaendert',
  'unveraendert',
  'auffaellig',
  'fehler',
  'nicht-verfuegbar',
] as const;
type Ergebnisart = (typeof arten)[number];

function ergebnisart(wert: unknown): Ergebnisart {
  const art = arten.find((art) => art === wert);
  if (!art) throw new Error('Ungültige Ergebnisart.');
  return art;
}

function berichtszeiten(liste: JsonObjekt, jetzt: Date) {
  const { beginn, ende, dauerMs } = liste;
  if (typeof beginn !== 'string' || typeof ende !== 'string' || typeof dauerMs !== 'number')
    throw new Error('Laufzeiten fehlen in der Ergebnisliste.');
  const von = new Date(beginn);
  const bis = new Date(ende);
  if (!(von <= bis && bis <= jetzt && Number.isSafeInteger(dauerMs) && dauerMs >= 0))
    throw new Error('Ungültige Laufzeiten in der Ergebnisliste.');
  return { beginn: von, ende: bis, dauerMs };
}

export function sollangebote(
  workflow: Workflow,
  normgeber: ImportindexKategorie,
  titel: readonly string[],
) {
  if (workflow === 'importindizes') {
    return [
      { pfad: datenbankImportindexpfad(normgeber), kurztitel: undefined, fassung: undefined },
    ];
  }
  const fassungen = normgeber === NORMGEBER_EU ? EU_FASSUNGEN : [undefined];
  return titel.flatMap((kurztitel) =>
    fassungen.map((fassung) => ({
      kurztitel,
      fassung,
      pfad: datenbankGesetzespfad(normgeber, kurztitel, fassung),
    })),
  );
}

interface StagingAuftrag {
  ordner: string;
  workflow: Workflow;
  normgeber: ImportindexKategorie;
  basiscommit: string;
  release: string;
  titel: readonly string[];
  jetzt: Date;
}

async function leseDateien(ordner: string, erlaubt: ReadonlySet<string>) {
  if (!(await lstat(ordner)).isDirectory()) throw new Error('Staging muss ein Verzeichnis sein.');
  const dateien = new Map<string, string>();
  for (const eintrag of await readdir(ordner, { recursive: true, withFileTypes: true })) {
    const datei = join(eintrag.parentPath, eintrag.name);
    const pfad = relative(ordner, datei).split(sep).join('/');
    if (eintrag.isDirectory()) continue;
    if (!eintrag.isFile() || !erlaubt.has(pfad))
      throw new Error(`Unerlaubte Staging-Datei: ${pfad}.`);
    dateien.set(pfad, await readFile(datei, 'utf8'));
  }
  return dateien;
}

function schluessel({ kurztitel, fassung }: { kurztitel?: unknown; fassung?: unknown }) {
  return JSON.stringify([kurztitel, fassung]);
}

const ZEITSTEMPEL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

function archivnachweis(wert: unknown, jetzt: Date): BundArchivnachweis {
  const { commit, archivierungsbeginn, ...weitere } = objekt(wert);
  if (
    typeof commit !== 'string' ||
    !/^[0-9a-f]{40}$/u.test(commit) ||
    typeof archivierungsbeginn !== 'string' ||
    !ZEITSTEMPEL.test(archivierungsbeginn) ||
    !(new Date(archivierungsbeginn) <= jetzt) ||
    Object.keys(weitere).length
  )
    throw new Error('Ungültiger Archivnachweis in der Ergebnisliste.');
  return { commit, archivierungsbeginn };
}

function quellenfehler(wert: unknown): BundQuellenfehler {
  const { art, beschreibung, ...weitere } = objekt(wert);
  const fehlerart = BUND_QUELLENFEHLERARTEN.find((zulaessig) => zulaessig === art);
  if (
    !fehlerart ||
    typeof beschreibung !== 'string' ||
    beschreibung.length > 1000 ||
    Object.keys(weitere).length
  )
    throw new Error('Ungültiger Quellenfehler im Herkunftsnachweis.');
  return { art: fehlerart, beschreibung };
}

const UNGUELTIGE_HERKUNFT = 'Herkunftsnachweis des Bundeslaufs fehlt oder ist ungültig.';

function leseHerkunftsfelder(roh: unknown, jetzt: Date): BundHerkunft {
  const { datenquelle, status, archiv, fehler, ...weitere } = objekt(roh);
  if (
    (datenquelle !== 'gesetze-im-internet' && datenquelle !== 'quantlaw') ||
    Object.keys(weitere).length
  )
    throw new Error(UNGUELTIGE_HERKUNFT);
  const nachweis = archiv === undefined ? undefined : archivnachweis(archiv, jetzt);
  if (nachweis && datenquelle !== 'quantlaw') throw new Error(UNGUELTIGE_HERKUNFT);
  if (status === 'quellenfehler')
    return {
      datenquelle,
      status,
      ...(nachweis && { archiv: nachweis }),
      fehler: quellenfehler(fehler),
    };
  if (fehler !== undefined) throw new Error(UNGUELTIGE_HERKUNFT);
  if (status === 'ausgewaehlt' && !nachweis) return { datenquelle, status };
  if (status === 'bestaetigt' && nachweis && datenquelle === 'quantlaw')
    return { datenquelle, status, archiv: nachweis };
  throw new Error(UNGUELTIGE_HERKUNFT);
}

function quellabrufzeit(ergebnis: JsonObjekt) {
  const neu = ergebnis.neu;
  const wert = typeof neu === 'object' && neu !== null ? objekt(neu).quellabrufzeit : undefined;
  return typeof wert === 'string' ? new Date(wert).getTime() : Number.NaN;
}

/** Prüft den Herkunftsnachweis eines Bundeslaufs: Pflichtfelder je Status, nach Quellenfehler
 * kein Erfolg, ein QuantLaw-Erfolg nur mit bestätigtem Archiv und Q = Archivierungsbeginn. */
function herkunft(
  roh: unknown,
  normgeber: ImportindexKategorie,
  ergebnisse: readonly { art: Ergebnisart; ergebnis: JsonObjekt }[],
  jetzt: Date,
): BundHerkunft | undefined {
  if (normgeber !== NORMGEBER_DE_BUND) {
    if (roh !== undefined) throw new Error('Herkunftsnachweis nur für Bundesläufe.');
    return undefined;
  }
  if (roh === undefined) throw new Error(UNGUELTIGE_HERKUNFT);
  const nachweis = leseHerkunftsfelder(roh, jetzt);
  const erfolge = ergebnisse.filter(({ art }) => art !== 'fehler' && art !== 'nicht-verfuegbar');
  if (!erfolge.length || nachweis.datenquelle !== 'quantlaw') {
    if (erfolge.length && nachweis.status === 'quellenfehler')
      throw new Error('Erfolgsergebnisse trotz Quellenfehler der Bundesquelle.');
    return nachweis;
  }
  if (nachweis.status !== 'bestaetigt')
    throw new Error('QuantLaw-Erfolg ohne bestätigten Archivstand.');
  const q = new Date(nachweis.archiv.archivierungsbeginn).getTime();
  if (erfolge.some(({ ergebnis }) => quellabrufzeit(ergebnis) !== q))
    throw new Error('QuantLaw-Ergebnis mit abweichender Quellabrufzeit.');
  return nachweis;
}

function liesListe(json: string | undefined) {
  try {
    return objekt(JSON.parse(json ?? 'null'));
  } catch {
    throw new Error('Die lokale Ergebnisliste fehlt oder ist ungültig.');
  }
}

export async function leseStaging(auftrag: StagingAuftrag) {
  const { ordner, workflow, normgeber, basiscommit, release, titel, jetzt } = auftrag;
  const soll = sollangebote(workflow, normgeber, titel);
  const erlaubt = new Set([
    'ergebnisse.json',
    'datenbankindex.xml',
    'pruefung/datenbankindex.xml',
    ...soll.flatMap(({ pfad }) => [pfad, `pruefung/${pfad}`]),
  ]);
  const dateien = await leseDateien(ordner, erlaubt);
  const json = dateien.get('ergebnisse.json');
  dateien.delete('ergebnisse.json');
  const liste = liesListe(json);
  if (
    liste.version !== 1 ||
    liste.basiscommit !== basiscommit ||
    liste.release !== release ||
    liste.normgeber !== normgeber ||
    !Array.isArray(liste.ergebnisse)
  ) {
    throw new Error(`Staging ${normgeber} hat eine abweichende Basis oder ist unvollständig.`);
  }
  const zuordnungen = new Map(soll.map((angebot) => [schluessel(angebot), angebot]));
  const ergebnisse = liste.ergebnisse.map((roh: unknown) => {
    const ergebnis = objekt(roh);
    const zuordnung = zuordnungen.get(schluessel(ergebnis));
    if (!zuordnung || ergebnis.normgeber !== normgeber)
      throw new Error('Fremdes Staging-Ergebnis.');
    const art = ergebnisart(ergebnis.art);
    return { ...zuordnung, normgeber, art, ergebnis };
  });
  if (
    new Set(ergebnisse.map(({ pfad }) => pfad)).size !== soll.length ||
    ergebnisse.length !== soll.length
  )
    throw new Error(`Fehlende oder doppelte Ergebnisidentität für ${normgeber}.`);
  const leseAngebote = (pfad: string) => {
    const xml = dateien.get(pfad);
    dateien.delete(pfad);
    return xml === undefined ? undefined : angebote(leseDatenbankindex(xml, jetzt));
  };
  const normal = leseAngebote('datenbankindex.xml');
  const indexErwartet = workflow === 'gesetze' || ergebnisse.some(({ art }) => art !== 'fehler');
  if (indexErwartet !== Boolean(normal)) {
    throw new Error(`Staging-Index für ${normgeber} fehlt oder wurde trotz Fehler geliefert.`);
  }
  return {
    ...berichtszeiten(liste, jetzt),
    normgeber,
    herkunft: herkunft(liste.herkunft, normgeber, ergebnisse, jetzt),
    ergebnisse,
    normal,
    pruefung: leseAngebote('pruefung/datenbankindex.xml'),
    dateien,
  };
}
