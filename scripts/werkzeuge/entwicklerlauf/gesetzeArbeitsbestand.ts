// gesetzeArbeitsbestand.ts
// Lokale Dateibestände unter arbeitsdaten/: Dateinamenskodierung, Zuordnung zu Gesetzesreferenzen,
// Pfadgrenzen (echte Verzeichnisse, keine Verknüpfungen) und geschützte Bestände.
import { lstatSync, readdirSync } from 'node:fs';
import { dirname, join, parse, resolve, sep } from 'node:path';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';

/** Bestände, mit denen ein dedizierter Ausgabeordner nicht überlappen darf (relativ zum Repository). */
const GESCHUETZTE_BESTAENDE = [
  'arbeitsdaten/quelldateien',
  'arbeitsdaten/gesetzesxml',
  // Laufordner und ausstehender Auftrag der Archivierung (`ARCHIVORDNER` in gesetzeArchiv.ts).
  'arbeitsdaten/archiv',
  'arbeitsdaten/berichte',
  // Temporäre Auftrags- und Antwortdateien von `npm run gesetze -- gesetzesxml`.
  'arbeitsdaten/auftraege',
  'docs/daten/praefixstrukturen',
  'src-tauri/resources',
];

const VERBOTEN = '<>:"/\\|?*%';
const RESERVIERT = ['CON', 'PRN', 'AUX', 'NUL'];

/**
 * Dateistamm wie `arbeitsdateiname` im nativen Entwicklerlauf (Windows-Schutzregeln, Prozentkodierung);
 * `undefined`, wenn der Kurztitel leer ist oder der Name mit `endung` zu lang würde.
 */
export function arbeitsdateistamm(kurztitel: string, endung = 'xml'): string | undefined {
  if (!kurztitel.trim()) return undefined;
  const stamm = (kurztitel.split('.')[0] ?? '').replace(/ +$/, '').toUpperCase();
  const rest = stamm.slice(3);
  const reserviert =
    RESERVIERT.includes(stamm) ||
    (['COM', 'LPT'].some((p) => stamm.startsWith(p)) &&
      [...rest].length === 1 &&
      '123456789¹²³'.includes(rest));
  const ende = kurztitel.replace(/[ .]+$/, '').length;
  let name = '';
  let index = 0;
  for (const zeichen of kurztitel) {
    const kodieren =
      VERBOTEN.includes(zeichen) ||
      /\p{Cc}/u.test(zeichen) ||
      index >= ende ||
      (reserviert && index === 0);
    name += kodieren
      ? [...Buffer.from(zeichen)]
          .map((b) => `%${b.toString(16).toUpperCase().padStart(2, '0')}`)
          .join('')
      : zeichen;
    index += zeichen.length;
  }
  const voll = `${name}.${endung}`;
  return Buffer.byteLength(voll) > 255 || voll.length > 255 ? undefined : name;
}

/** Kurztitel zu einem Dateistamm in kanonischer Kodierung, sonst `undefined`. */
export function kurztitelAusStamm(stamm: string): string | undefined {
  const bytes: number[] = [];
  for (let i = 0; i < stamm.length;) {
    if (stamm[i] === '%') {
      const hex = stamm.slice(i + 1, i + 3);
      if (!/^[0-9A-Fa-f]{2}$/.test(hex)) return undefined;
      bytes.push(parseInt(hex, 16));
      i += 3;
    } else {
      const zeichen = String.fromCodePoint(stamm.codePointAt(i) ?? 0);
      bytes.push(...Buffer.from(zeichen));
      i += zeichen.length;
    }
  }
  let kurztitel: string;
  try {
    kurztitel = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return undefined;
  }
  // Dateisysteme dürfen die Unicode-Form ändern; die Kodierung selbst muss eindeutig sein.
  return arbeitsdateistamm(kurztitel)?.normalize('NFC') === stamm.normalize('NFC')
    ? kurztitel
    : undefined;
}

export interface LokalesGesetz {
  referenz: Gesetzesreferenz;
  /** Absolute Pfade; mehr als ein Eintrag bedeutet Mehrdeutigkeit. */
  dateien: string[];
}
export interface LokalerBestand {
  /** Nach `gesetzesreferenzSchluessel`. */
  gesetze: Map<string, LokalesGesetz>;
  /** Einträge, die keinem Gesetz eindeutig zuzuordnen sind. */
  ungeeignet: { pfad: string; grund: string }[];
}

/** Arten lokaler Arbeitsdateien; Ordner und Endung wie `ordner_und_endung` im nativen Teil. */
export type Dateiart = 'quelle' | 'herkunft' | 'konsolidiert' | 'original' | 'gesetzesxml';
function ordnerUndEndung(art: Dateiart, normgeber: ImportindexKategorie) {
  if (art === 'gesetzesxml') return { ordner: `gesetzesxml/${normgeber}`, endung: 'xml' };
  if (art === 'quelle' && normgeber !== 'eu')
    return { ordner: `quelldateien/${normgeber}`, endung: normgeber === 'de-bw' ? 'html' : 'xml' };
  if (art !== 'quelle' && normgeber === 'eu')
    return { ordner: `quelldateien/eu/${art}`, endung: art === 'herkunft' ? 'json' : 'zip' };
  return undefined;
}

/** Liest `arbeitsdaten/gesetzesxml/NORMGEBER/`; siehe `liesDateibestand`. */
export const liesGesetzesxmlBestand = (repository: string, normgeber: ImportindexKategorie) =>
  liesDateibestand(repository, 'gesetzesxml', normgeber);

/**
 * Liest den Ordner einer Dateiart unter `arbeitsdaten/` ohne Verknüpfungen zu folgen. Ein fehlender
 * Ordner oder eine für den Normgeber nicht vorgesehene Art ist ein leerer Bestand; Verknüpfungen
 * oder Nicht-Ordner im Pfad werfen.
 */
export function liesDateibestand(
  repository: string,
  art: Dateiart,
  normgeber: ImportindexKategorie,
): LokalerBestand {
  const bestand: LokalerBestand = { gesetze: new Map(), ungeeignet: [] };
  const ort = ordnerUndEndung(art, normgeber);
  if (!ort) return bestand;
  const ordner = resolve(repository, 'arbeitsdaten', ort.ordner);
  const endung = `.${ort.endung}`;
  if (!pruefeEchtenPfad(ordner)) return bestand;
  const namen = readdirSync(ordner).sort((a, b) => a.localeCompare(b, 'de'));
  for (const name of namen) {
    if (!name.toLowerCase().endsWith(endung)) continue;
    const pfad = join(ordner, name);
    const kurztitel = name.endsWith(endung)
      ? kurztitelAusStamm(name.slice(0, -endung.length))
      : undefined;
    if (!lstatSync(pfad).isFile()) bestand.ungeeignet.push({ pfad, grund: 'keine reguläre Datei' });
    else if (kurztitel === undefined)
      bestand.ungeeignet.push({ pfad, grund: 'Dateiname nicht im Kodierungsformat' });
    else {
      const referenz = { normgeber, kurztitel };
      const schluessel = gesetzesreferenzSchluessel(referenz);
      const gesetz = bestand.gesetze.get(schluessel);
      if (gesetz) gesetz.dateien.push(pfad);
      else bestand.gesetze.set(schluessel, { referenz, dateien: [pfad] });
    }
  }
  return bestand;
}

/**
 * Prüft jeden vorhandenen Bestandteil des absoluten Pfads: keine Verknüpfungen; das Ziel selbst
 * muss, falls vorhanden, ein echtes Verzeichnis sein. Liefert, ob das Ziel vorhanden ist.
 */
export function pruefeEchtenPfad(pfad: string): boolean {
  const { root } = parse(pfad);
  let aktuell = root;
  for (const teil of pfad.slice(root.length).split(sep).filter(Boolean)) {
    aktuell = join(aktuell, teil);
    const art = lstatSync(aktuell, { throwIfNoEntry: false });
    if (!art) return false;
    if (art.isSymbolicLink()) throw new Error(`Verknüpfung im Pfad nicht zulässig: ${aktuell}`);
    if (!art.isDirectory()) throw new Error(`Kein echtes Verzeichnis: ${aktuell}`);
  }
  return true;
}

const vergleichspfad = (pfad: string) => resolve(pfad).normalize('NFC').toLowerCase();
const liegtIn = (innen: string, aussen: string) =>
  innen === aussen || innen.startsWith(aussen.endsWith(sep) ? aussen : aussen + sep);

/**
 * Prüft einen dedizierten Ausgabeordner: echte Verzeichnisse ohne Verknüpfungen, keine Überlappung
 * mit geschützten Beständen, nicht Repository-Wurzel oder deren Vorfahr. Vergleich unabhängig von
 * Groß-/Kleinschreibung und Unicode-Form. Wirft bei Verstoß.
 */
export function pruefeAusgabeordner(repository: string, ordner: string): void {
  pruefeEchtenPfad(ordner);
  const ziel = vergleichspfad(ordner);
  const wurzel = vergleichspfad(repository);
  if (liegtIn(wurzel, ziel))
    throw new Error(
      `Ausgabeordner darf nicht Projektverzeichnis oder dessen Vorfahr sein: ${ordner}`,
    );
  for (const geschuetzt of GESCHUETZTE_BESTAENDE) {
    const bestand = vergleichspfad(join(repository, geschuetzt));
    if (liegtIn(ziel, bestand) || liegtIn(bestand, ziel))
      throw new Error(`Ausgabeordner überschneidet sich mit ${geschuetzt}: ${ordner}`);
  }
  if (dirname(ziel) === ziel) throw new Error(`Ausgabeordner ungültig: ${ordner}`);
}
