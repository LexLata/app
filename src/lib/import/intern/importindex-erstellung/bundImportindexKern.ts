// Gemeinsame Bundes-Importindexerstellung für App und Cloud aus dem amtlichen
// XML-Inhaltsverzeichnis. Der validierte bisherige Importindex ist die einzige
// Gedächtnisquelle für Kurztitel; Original-XML wird nur bei neuer, geänderter oder
// nicht eindeutig wiederverwendbarer Zuordnung ausgewertet.
import { NORMGEBER_DE_BUND } from '@/lib/domain/gesetz/normgeber';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { normalisiereWS } from '@/lib/utils/leerraum';
import {
  ladeBundKopfmetadaten,
  type BundKopfmetadaten,
  type BundKopfmetadatenAbruf,
} from '@/lib/import/intern/bundquelle/bundquelle.index';
import {
  parallelMitLimit,
  timeoutSignal,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { validiereImportindex } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  type ImportindexEintrag,
  serialisiereImportindex,
  sortiereUndMarkiereDuplikate,
} from './importindexErstellung';
import { BundTocFehler, leseBundToc, type BundTocEintrag } from './bundToc';

/** Amtliches XML-Inhaltsverzeichnis von gesetze-im-internet.de. */
export const BUND_TOC_URL = 'https://www.gesetze-im-internet.de/gii-toc.xml';

// Höchstens zwei gleichzeitige zusätzliche ZIP-Abrufe für Kurztitel-Metadaten.
const METADATEN_PARALLELITAET = 2;

// Kurztitel, die gesetze-im-internet.de abweichend vom in der Praxis
// gebräuchlichen Kürzel führt (exakter Vergleich, kein Präfix-Match).
// Gegenstück zur Liste in bwImportindexKern.ts.
const KURZTITEL_KORREKTUREN: Record<string, string> = {
  ZPOEG: 'EGZPO',
};

function korrigiereKurztitel(kurztitel: string): string {
  return KURZTITEL_KORREKTUREN[kurztitel] ?? kurztitel;
}

/** Eine nicht bestimmbare Zuordnung mit Anlass und Fehlerart für App-Banner und Laufbericht. */
export interface BundZuordnungsfehler {
  abrufkennung: string;
  langtitel: string;
  anlass: 'neu' | 'geaendert' | 'mehrdeutig';
  /** `fehlt`, `mehrdeutig`, `unsicher`: Original im Quellarchiv fehlt, ist nicht eindeutig
   * oder keine reguläre Datei; `groesse`: Original überschreitet die Dateigrößengrenze
   * (nur Archivquellen). */
  fehlerart:
    | 'http'
    | 'verbindung'
    | 'zip'
    | 'metadaten'
    | 'identitaet'
    | 'kurztitel'
    | 'fehlt'
    | 'mehrdeutig'
    | 'unsicher'
    | 'groesse';
  status?: number;
}

/** Ergebnis eines Metadatenlieferanten: Netzabruf (amtlich) oder lokales Archiv. */
export type BundMetadatenlieferung =
  | BundKopfmetadatenAbruf
  | { ok: false; fehler: { art: 'fehlt' | 'mehrdeutig' | 'unsicher' | 'groesse' | 'identitaet' } };

export type BundImportindexAbruffehler =
  | { art: 'abbruch' }
  | { art: 'verbindung' }
  | { art: 'http'; status: number }
  | { art: 'toc'; beschreibung: string }
  | { art: 'metadaten'; zuordnungen: BundZuordnungsfehler[] };

type Lauf<T> =
  { erfolg: true; ergebnis: T } | { erfolg: false; fehler: BundImportindexAbruffehler };

interface TocAuswertung {
  toc: string;
  abrufbeginn: Date;
  /** Validierter bisheriger Bundes-Importindex (lokal bzw. mitgelieferte Referenz). */
  altXML: string;
  ladeMetadaten: (abrufkennung: string) => Promise<BundMetadatenlieferung>;
  pruefeAbbruch?: () => boolean;
  fortschritt?: (fertig: number, gesamt: number) => void;
}

interface Altzuordnung {
  /** Gespeicherter Kurztitel; verbindlich auch nach manueller Änderung. */
  kurztitel: string;
  /** Bestehende Originalkennzeichnung, unverändert übernommen. */
  kurztitelOriginal?: string;
  langtitel: string;
}

function liesAltzuordnungen(altXML: string): Map<string, Altzuordnung[]> {
  const { doc } = validiereImportindex(altXML, NORMGEBER_DE_BUND);
  const zuordnungen = new Map<string, Altzuordnung[]>();
  for (const gesetz of Array.from(doc.querySelectorAll('inhalt > gesetz'))) {
    const kurztitelEl = gesetz.querySelector(':scope > kurztitel');
    const kennung = gesetz.querySelector(':scope > abrufkennung')?.textContent?.trim() ?? '';
    const kurztitel = normalisiereWS(kurztitelEl?.textContent ?? '');
    if (!kennung || !kurztitel) continue;
    const kurztitelOriginal = kurztitelEl?.getAttribute('kurztitelOriginal') ?? undefined;
    const langtitel = normalisiereWS(gesetz.querySelector(':scope > langtitel')?.textContent ?? '');
    const liste = zuordnungen.get(kennung.toLowerCase()) ?? [];
    liste.push({ kurztitel, langtitel, ...(kurztitelOriginal && { kurztitelOriginal }) });
    zuordnungen.set(kennung.toLowerCase(), liste);
  }
  return zuordnungen;
}

function titelOhneFussnotenmarker(titel: string): string {
  return titel.replace(/\s*\*+\)?$/u, '');
}

type Kurztitelwahl =
  { ok: true; kurztitel: string } | { ok: false; fehlerart: 'identitaet' | 'kurztitel' };

/** Priorität amtabk → jurabk → kurzue → TOC-Langtitel nach erfolgreicher Identitätsprüfung. */
function bestimmeKurztitel(eintrag: BundTocEintrag, metadaten: BundKopfmetadaten): Kurztitelwahl {
  const tocTitel = metadaten.langtitelMitFussnote
    ? titelOhneFussnotenmarker(eintrag.langtitel)
    : eintrag.langtitel;
  if (!metadaten.langtitel || metadaten.langtitel !== tocTitel)
    return { ok: false, fehlerart: 'identitaet' };
  for (const kandidaten of [metadaten.amtabk, metadaten.jurabk, metadaten.kurzue]) {
    const [einziger, ...weitere] = kandidaten;
    if (weitere.length) return { ok: false, fehlerart: 'kurztitel' };
    if (einziger) return { ok: true, kurztitel: einziger };
  }
  return { ok: true, kurztitel: eintrag.langtitel };
}

/** Zuordnung eines Grundbestandsgesetzes laut geprüftem Bundes-Importindex. */
export interface BundIndexzuordnung {
  kurztitel: string;
  langtitel: string;
}

/** Prüft für die Gesetzespflege aus einem Archiv, ob ein Original (Kopf-Metadaten) zum
 * TOC-Eintrag passt und der erwartete Kurztitel des Importindex zulässig ist: Der Langtitel
 * des Originals muss (unter Beachtung von Fußnotenmarkern) zum TOC passen. Bei gleichem
 * normalisiertem Index- und TOC-Langtitel gilt der Index-Kurztitel als weitergeführte bzw.
 * manuell ergänzte Zuordnung; sonst muss er sich nach denselben Regeln wie bei der
 * Indexerstellung (Priorität und Korrektur) aus den Original-Metadaten ergeben. */
export function pruefeBundOriginalzuordnung(
  eintrag: BundTocEintrag,
  metadaten: BundKopfmetadaten,
  index: BundIndexzuordnung,
): { ok: true } | { ok: false; fehlerart: 'identitaet' | 'kurztitel' } {
  const wahl = bestimmeKurztitel(eintrag, metadaten);
  if (!wahl.ok && wahl.fehlerart === 'identitaet') return wahl;
  if (normalisiereWS(index.langtitel) === eintrag.langtitel) return { ok: true };
  if (!wahl.ok) return wahl;
  return kurztitelVergleichsform(korrigiereKurztitel(wahl.kurztitel)) ===
    kurztitelVergleichsform(index.kurztitel)
    ? { ok: true }
    : { ok: false, fehlerart: 'kurztitel' };
}

/** Wertet Inhaltsverzeichnis, Altindex und benötigte Metadaten zu einem validierten
 * Importindex-XML aus. Erreichbare benötigte Einträge werden auch nach einem Fehler weiter
 * ausgewertet, damit alle Konflikte gemeinsam gemeldet werden. */
async function erstelleBundImportindexAusToc({
  toc,
  abrufbeginn,
  altXML,
  ladeMetadaten,
  pruefeAbbruch,
  fortschritt,
}: TocAuswertung): Promise<Lauf<{ xml: string; anzahl: number }>> {
  let tocEintraege: BundTocEintrag[];
  try {
    tocEintraege = leseBundToc(toc);
  } catch (fehler) {
    if (!(fehler instanceof BundTocFehler)) throw fehler;
    return { erfolg: false, fehler: { art: 'toc', beschreibung: fehler.message } };
  }
  const alt = liesAltzuordnungen(altXML);
  const eintraege: ImportindexEintrag[] = [];
  const benoetigt: { eintrag: BundTocEintrag; anlass: BundZuordnungsfehler['anlass'] }[] = [];
  for (const eintrag of tocEintraege) {
    const bisher = alt.get(eintrag.abrufkennung.toLowerCase()) ?? [];
    const [einzigeAlt] = bisher;
    if (einzigeAlt && bisher.length === 1 && einzigeAlt.langtitel === eintrag.langtitel) {
      // Wiederverwendung ohne erneute Kurztitelkorrektur.
      const { kurztitel, kurztitelOriginal } = einzigeAlt;
      eintraege.push({ ...eintrag, kurztitel, ...(kurztitelOriginal && { kurztitelOriginal }) });
      continue;
    }
    const anlass = bisher.length === 0 ? 'neu' : bisher.length === 1 ? 'geaendert' : 'mehrdeutig';
    benoetigt.push({ eintrag, anlass });
  }

  const fehler: BundZuordnungsfehler[] = [];
  let abgebrochen = false;
  let fertig = 0;
  fortschritt?.(0, benoetigt.length);
  await parallelMitLimit(benoetigt, METADATEN_PARALLELITAET, async ({ eintrag, anlass }) => {
    if (abgebrochen || pruefeAbbruch?.()) {
      abgebrochen = true;
      return;
    }
    const melde = (fehlerart: BundZuordnungsfehler['fehlerart'], status?: number) =>
      fehler.push({
        abrufkennung: eintrag.abrufkennung,
        langtitel: eintrag.langtitel,
        anlass,
        fehlerart,
        ...(status !== undefined && { status }),
      });
    let abruf: BundMetadatenlieferung;
    try {
      abruf = await ladeMetadaten(eintrag.abrufkennung);
    } catch {
      if (pruefeAbbruch?.()) abgebrochen = true;
      else melde('verbindung');
      return;
    }
    fortschritt?.(++fertig, benoetigt.length);
    if (!abruf.ok) {
      melde(abruf.fehler.art, abruf.fehler.art === 'http' ? abruf.fehler.status : undefined);
      return;
    }
    const wahl = bestimmeKurztitel(eintrag, abruf.metadaten);
    if (!wahl.ok) melde(wahl.fehlerart);
    else {
      // Nur neu bestimmte Kurztitel durchlaufen die Korrekturtabelle.
      const kurztitel = korrigiereKurztitel(wahl.kurztitel);
      eintraege.push({
        ...eintrag,
        kurztitel,
        ...(kurztitel !== wahl.kurztitel && { kurztitelOriginal: wahl.kurztitel }),
      });
    }
  });
  if (abgebrochen || pruefeAbbruch?.()) return { erfolg: false, fehler: { art: 'abbruch' } };
  if (fehler.length) {
    fehler.sort((a, b) => a.abrufkennung.localeCompare(b.abrufkennung, 'de'));
    return { erfolg: false, fehler: { art: 'metadaten', zuordnungen: fehler } };
  }
  // Sortierung und Duplikat-/Kollisionsprüfung ohne erneute Kurztitelkorrektur.
  const sortiert = sortiereUndMarkiereDuplikate(eintraege, undefined, true);
  const xml = serialisiereImportindex(sortiert, NORMGEBER_DE_BUND, abrufbeginn);
  validiereImportindex(xml, NORMGEBER_DE_BUND);
  return { erfolg: true, ergebnis: { xml, anzahl: sortiert.length } };
}

type Abrufen = (
  url: string,
  optionen: { signal: AbortSignal },
) => Promise<Pick<Response, 'ok' | 'status' | 'arrayBuffer'>>;

interface BundImportindexAuftrag<Ergebnis> {
  /** Netzabruf mit Signal (Tauri- bzw. Node-Fetch). */
  abrufen: Abrufen;
  altXML: string;
  speichern: (xml: string, abrufbeginn: Date, anzahl: number) => Promise<Ergebnis>;
  signal?: AbortSignal;
  pruefeAbbruch?: () => boolean;
  fortschritt?: (fertig: number, gesamt: number) => void;
}

/** Amtliche Beschaffung: lädt das Inhaltsverzeichnis einmal (Q vor Abrufbeginn) und benötigte
 * Original-ZIPs über den bestehenden Bundes-Downloader; speichert nur vollständige Ergebnisse. */
export async function verarbeiteBundImportindex<Ergebnis>({
  abrufen,
  altXML,
  speichern,
  signal,
  pruefeAbbruch = () => signal?.aborted === true,
  fortschritt,
}: BundImportindexAuftrag<Ergebnis>): Promise<Lauf<Ergebnis>> {
  if (pruefeAbbruch()) return { erfolg: false, fehler: { art: 'abbruch' } };
  const abrufbeginn = new Date();
  let daten: ArrayBuffer;
  try {
    const antwort = await abrufen(BUND_TOC_URL, { signal: timeoutSignal(undefined, signal) });
    if (!antwort.ok) return { erfolg: false, fehler: { art: 'http', status: antwort.status } };
    daten = await antwort.arrayBuffer();
  } catch {
    if (pruefeAbbruch()) return { erfolg: false, fehler: { art: 'abbruch' } };
    return { erfolg: false, fehler: { art: 'verbindung' } };
  }
  let toc: string;
  try {
    toc = new TextDecoder('utf-8', { fatal: true }).decode(daten);
  } catch {
    return { erfolg: false, fehler: { art: 'toc', beschreibung: 'Kein gültiges UTF-8.' } };
  }
  return verarbeiteBundImportindexAusToc({
    toc,
    abrufbeginn,
    altXML,
    ladeMetadaten: (kennung) => ladeBundKopfmetadaten(kennung, signal, abrufen),
    speichern,
    pruefeAbbruch,
    fortschritt,
  });
}

interface BundTocAuftrag<Ergebnis> extends TocAuswertung {
  speichern: (xml: string, abrufbeginn: Date, anzahl: number) => Promise<Ergebnis>;
}

/** Bereits beschafftes Inhaltsverzeichnis (z. B. aus einem Quellarchiv) mit bestätigtem
 * Abrufbeginn und injiziertem Metadatenlieferanten; derselbe Kern wie beim amtlichen Abruf. */
export async function verarbeiteBundImportindexAusToc<Ergebnis>({
  speichern,
  ...auswertung
}: BundTocAuftrag<Ergebnis>): Promise<Lauf<Ergebnis>> {
  const pruefeAbbruch = auswertung.pruefeAbbruch ?? (() => false);
  if (pruefeAbbruch()) return { erfolg: false, fehler: { art: 'abbruch' } };
  const lauf = await erstelleBundImportindexAusToc(auswertung);
  if (!lauf.erfolg) return lauf;
  if (pruefeAbbruch()) return { erfolg: false, fehler: { art: 'abbruch' } };
  const { xml, anzahl } = lauf.ergebnis;
  return { erfolg: true, ergebnis: await speichern(xml, auswertung.abrufbeginn, anzahl) };
}
