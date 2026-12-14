// gesetzDownloadBund.ts
// Download und Konvertierung ohne Bestand, Nachbereitung oder Speicherung.
import { fetch } from '@tauri-apps/plugin-http';
import type { ImportFortschritt } from '@/lib/import/intern/importvertrag.types';
import {
  istVerbindungsFehler,
  istBerechtigungsFehler,
  timeoutSignal,
  pruefeAktualisierungsabbruch,
  pruefeHttpAbbruch,
  formuliereVerbindungsFehler,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { leseBundKopfmetadaten, type BundKopfmetadaten } from './bundMetadaten';
// Download-URL. Früher gab es hier zusätzlich einen EG-Präfix-/Suffix-
// Fallback (…/eg<kürzel>/xml.zip, …/<kürzel>eg/xml.zip) für den Fall, dass
// nur der Kern-Kürzelteil eingegeben wurde – dieses Problem wird inzwischen
// anderweitig gelöst (Importindex-Auflösung liefert bereits das korrekte,
// download-fähige Kürzel), der Fallback ist daher entfallen. Das hält auch
// den Timeout-Fall einfach: nur noch EIN Versuch statt bis zu drei
// sequenziellen.
type Abrufen = (
  url: string,
  optionen: { signal: AbortSignal },
) => Promise<Pick<Response, 'ok' | 'status' | 'arrayBuffer'>>;

const downloadUrl = (abrufkennung: string): string =>
  `https://www.gesetze-im-internet.de/${abrufkennung.toLowerCase()}/xml.zip`;

/**
 * Entpackt ein ZIP-Archiv und liefert alle XML-Dateien in Archivreihenfolge.
 * fflate ist eine reine JS-ZIP-Bibliothek; DecompressionStream kennt keine ZIP-Container.
 */
async function extrahiereXMLDateien(
  zipDaten: ArrayBuffer,
): Promise<[{ name: string; xml: string }, ...{ name: string; xml: string }[]]> {
  const { unzipSync } = await import('fflate');
  const entpackt = unzipSync(new Uint8Array(zipDaten));
  const decoder = new TextDecoder('utf-8');
  const dateien = Object.keys(entpackt)
    .filter((name) => name.endsWith('.xml'))
    .map((name) => ({ name, xml: decoder.decode(entpackt[name]) }));
  const [erste, ...weitere] = dateien;
  if (!erste) throw new Error('Keine XML-Datei im ZIP gefunden.');
  return [erste, ...weitere];
}

type Abruffehler = {
  fehler: string;
  fehlerGrund: 'keineVerbindung' | 'download';
  status?: number;
};

/** Download und ZIP-Entpacken ohne Wiederholung. Request und Body teilen sich
 * die gemeinsame Frist. HTTP-Status und Fehlerursache bleiben im Text erhalten;
 * der übergebene Fehlertext benennt den Erstimport-/Aktualisierungskontext.
 * Timeouts sind Verbindungsfehler; Berechtigungsabweisungen und sonstige
 * Body-Lesefehler bleiben Downloadfehler. */
export async function ladeUndEntpackeVonGesetzeImInternet(
  kuerzel: string,
  kurztitel: string,
  downloadFehlerText: string,
  fortschritt?: (f: ImportFortschritt) => void,
  benutzersignal?: AbortSignal,
  abrufen: Abrufen = fetch,
): Promise<
  | { xmlString: string; fehler?: never; fehlerGrund?: never }
  | {
      xmlString?: never;
      fehler: string;
      fehlerGrund: 'keineVerbindung' | 'download' | 'entpacken';
    }
> {
  fortschritt?.({ phase: 'download', meldung: `${kurztitel} wird geladen …` });
  const zip = await ladeZip(kuerzel, downloadFehlerText, benutzersignal, abrufen);
  if ('fehler' in zip) return { fehler: zip.fehler, fehlerGrund: zip.fehlerGrund };
  pruefeAktualisierungsabbruch(benutzersignal);
  fortschritt?.({ phase: 'entpacken', meldung: 'ZIP wird entpackt …' });
  try {
    return { xmlString: (await extrahiereXMLDateien(zip.zipDaten))[0].xml };
  } catch (e) {
    return { fehler: `ZIP konnte nicht entpackt werden: ${String(e)}`, fehlerGrund: 'entpacken' };
  }
}

export type BundKopfmetadatenAbruf =
  | { ok: true; metadaten: BundKopfmetadaten }
  | {
      ok: false;
      fehler: { art: 'http'; status: number } | { art: 'verbindung' | 'zip' | 'metadaten' };
    };

/** Lädt das Original-ZIP über denselben Downloadweg und liest die Kopf-Metadaten.
 * Enthält das ZIP mehrere XML-Dateien, zählt nur die Datei `<doknr>.xml`, deren
 * Dokument-doknr zum Dateinamen passt; sonst Metadatenfehler. Benutzerabbruch wirft. */
export async function ladeBundKopfmetadaten(
  abrufkennung: string,
  benutzersignal?: AbortSignal,
  abrufen: Abrufen = fetch,
): Promise<BundKopfmetadatenAbruf> {
  const zip = await ladeZip(abrufkennung, 'ZIP-Abruf fehlgeschlagen.', benutzersignal, abrufen);
  if ('fehler' in zip) {
    if (zip.status !== undefined) return { ok: false, fehler: { art: 'http', status: zip.status } };
    return {
      ok: false,
      fehler: { art: zip.fehlerGrund === 'keineVerbindung' ? 'verbindung' : 'zip' },
    };
  }
  pruefeAktualisierungsabbruch(benutzersignal);
  let dateien: { name: string; xml: string }[];
  try {
    dateien = await extrahiereXMLDateien(zip.zipDaten);
  } catch {
    return { ok: false, fehler: { art: 'zip' } };
  }
  const kandidaten: BundKopfmetadaten[] = [];
  for (const { name, xml } of dateien) {
    try {
      const metadaten = leseBundKopfmetadaten(xml);
      if (dateien.length === 1 || name.split('/').pop() === `${metadaten.doknr}.xml`)
        kandidaten.push(metadaten);
    } catch {
      // Ungültige Dateien zählen nicht als Kandidat; ohne Kandidat folgt ein Metadatenfehler.
    }
  }
  const [metadaten] = kandidaten;
  return metadaten && kandidaten.length === 1
    ? { ok: true, metadaten }
    : { ok: false, fehler: { art: 'metadaten' } };
}

async function ladeZip(
  kuerzel: string,
  downloadFehlerText: string,
  benutzersignal: AbortSignal | undefined,
  abrufen: Abrufen,
): Promise<{ zipDaten: ArrayBuffer } | Abruffehler> {
  const url = downloadUrl(kuerzel);
  const signal = timeoutSignal(undefined, benutzersignal);
  const istTimeout = (fehler: unknown) =>
    (fehler instanceof Error || fehler instanceof DOMException) && fehler.name === 'TimeoutError';
  const downloadFehler = (ursache: unknown, beimLesen = false): Abruffehler => {
    if (
      !istBerechtigungsFehler(ursache) &&
      (istTimeout(ursache) || (signal.aborted && istTimeout(signal.reason)))
    ) {
      const grund = signal.aborted ? String(signal.reason) : '';
      const details =
        grund && grund !== String(ursache) ? `${String(ursache)}; ${grund}` : String(ursache);
      return {
        fehler: `Zeitüberschreitung beim Download von gesetze-im-internet.de. Ursache: ${details}`,
        fehlerGrund: 'keineVerbindung',
      };
    }
    if (!beimLesen && istVerbindungsFehler(ursache))
      return {
        fehler: `${formuliereVerbindungsFehler(url)} Ursache: ${String(ursache)}`,
        fehlerGrund: 'keineVerbindung',
      };
    return {
      fehler: `${downloadFehlerText} Ursache: ${String(ursache)}`,
      fehlerGrund: 'download',
    };
  };
  let response: Awaited<ReturnType<typeof abrufen>>;
  try {
    response = await abrufen(url, { signal });
  } catch (e) {
    pruefeHttpAbbruch(signal, e);
    return downloadFehler(e);
  }

  if (!response.ok)
    return {
      fehler: `${downloadFehlerText} HTTP ${response.status}.`,
      fehlerGrund: 'download',
      status: response.status,
    };

  try {
    return { zipDaten: await response.arrayBuffer() };
  } catch (e) {
    pruefeHttpAbbruch(signal, e);
    return downloadFehler(e, true);
  }
}
