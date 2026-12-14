// bundquelle.index.ts
// Originalquelle Bundesrecht (gesetze-im-internet.de): ZIP-Abruf und Kopf-Metadaten des
// Original-XML. Keine Konvertierung, kein Bestand, keine Speicherung.

/** Lädt das Original-ZIP einer Abrufkennung und entpackt das erste XML ohne Wiederholung.
 * Fehler (Verbindung/Timeout, HTTP, Entpacken) als Ergebnis mit dem übergebenen
 * Kontext-Fehlertext; Benutzerabbruch wirft. */
export { ladeUndEntpackeVonGesetzeImInternet } from './gesetzDownloadBund';

/** Lädt das Original-ZIP einer Abrufkennung über denselben Downloadweg und liefert die
 * Kopf-Metadaten (amtabk, jurabk, kurzue, Langbezeichnung) für die Importindexerstellung.
 * HTTP-, Verbindungs-, ZIP- und Metadatenfehler als Ergebnis; Benutzerabbruch wirft. */
export { ladeBundKopfmetadaten, type BundKopfmetadatenAbruf } from './gesetzDownloadBund';
export type { BundKopfmetadaten } from './bundMetadaten';
/** Liest die Kopf-Metadaten eines bereits vorliegenden Original-XML; wirft bei ungültigem
 * XML, fehlender `doknr` oder nicht eindeutiger Kopf-Norm. */
export { leseBundKopfmetadaten } from './bundMetadaten';

/** Kopf-Norm eines Original-Bundes-XML = Norm, deren `doknr` der Dokument-`doknr` entspricht. */
export { istKopfnorm } from './bundMetadaten';
