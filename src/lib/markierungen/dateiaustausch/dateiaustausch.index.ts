/** Prüft eine MarkierungsXML und übernimmt bei fehlendem Bestand ihre lesbaren Einträge.
 * Liefert die Ausschlussbefunde und bei abweichendem Bestand die Gesetzesreferenz.
 * Ungültiges XML und Fehler der Dateizuordnung werfen. */
export { klassifiziereMarkierungsDatei } from './markierungsImport';

/** Prüft eine bereits klassifizierte MarkierungsXML am aktuellen Bestand und führt die
 * gewählte Aktion aus. Das Flag steuert bei Zusammenführung, welche Einträge bei einer
 * Überlappung Vorrang haben. Der Befund enthält die tatsächliche Aktion und Meldungen
 * oder die Ursache einer gescheiterten Speicherung. Ungültiges XML und Fehler der
 * Dateizuordnung werfen. */
export { wendeMarkierungsImportEntscheidungAn } from './markierungsImport';

/** Liefert die gespeicherten MarkierungsXML mit ihren Dateinamen für den allgemeinen Export. */
export { leseMarkierungsXMLFuerExport } from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
