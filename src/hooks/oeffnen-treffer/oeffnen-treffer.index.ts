// oeffnen-treffer.index.ts
// Gemeinsame Vorschlagsermittlung der Öffnen-Ansichten auf Desktop und Mobile.

/** Treffer einer Suchanfrage mit Zeilenschlüsseln, Hinweiszuständen und Auswahlprüfung.
 * Lädt den Importindex nur bei Bedarf und folgt dessen Invalidierungen; liest Anzeigezeitpunkte
 * und Artikelkontext einmal beim Einhängen, die EU-Einstellung laufend. waehlbar() ist false,
 * solange der benötigte Index lädt, und für Importangebote eines inzwischen ungültigen Index.
 * Keine Nebenwirkung außer dem Lesen des Importindex; Ladefehler erscheinen als Hinweis. */
export { useOeffnenTreffer } from './useOeffnenTreffer';
export type { OeffnenTrefferZeile, OeffnenHinweise } from './useOeffnenTreffer';

/** Importzustand je Trefferzeile: waehle() startet über die übergebene Öffnung einen Auftrag mit
 * Rückmeldungen (Ladesymbol, Sperrhinweis, Fehler) ohne Fortschrittsbanner; zeile() liefert
 * die Anzeige einer Zeile, statusmeldung den Text für Bildschirmleser. Erneutes Wählen derselben
 * Zeile wiederholt nur einen wiederholbaren Fehler; Rückmeldungen abgelöster Auswahlen entfallen. */
export { useTrefferImport } from './useTrefferImport';
/** Gesetzesreferenz (mit tatsächlichem Normgeber) und Suchauftrag eines Importangebots. */
export { importangebotsziel } from './useTrefferImport';

/** Liest den gemeinsamen Importindex bei Bedarf. Der lokale Abgleich mit dem
 * mitgelieferten Standardindex ist zulässig. Kein Netzabruf oder Gesetzesimport.
 * Liefert verfügbare Teile und entwertet den Bestand bei Indexänderungen.
 * Mit nurBeiBedarf liest und beobachtet der Hook den Bestand erst bei Bedarf. */
export { useImportindexSuchbestand } from './useImportindexSuchbestand';
