// oeffnen-treffer.index.ts
// Gemeinsame Vorschlagsermittlung der Öffnen-Ansichten auf Desktop und Mobile.

/** Hinweiszustände der Normmodus-Trefferliste (siehe useNormmodusAuswahl). */
export type { OeffnenHinweise } from './useOeffnenTreffer';

/** Gesetzesreferenz (mit tatsächlichem Normgeber) und Suchauftrag eines Importangebots. */
export { importangebotsziel } from './useTrefferImport';

/** Liest den gemeinsamen Importindex bei Bedarf. Der lokale Abgleich mit dem
 * mitgelieferten Standardindex ist zulässig. Kein Netzabruf oder Gesetzesimport.
 * Liefert verfügbare Teile und entwertet den Bestand bei Indexänderungen.
 * Mit nurBeiBedarf liest und beobachtet der Hook den Bestand erst bei Bedarf. */
export { useImportindexSuchbestand } from './useImportindexSuchbestand';

/** Gemeinsame Trefferauswahl des Normmodus auf Desktop und Mobile: Vorschläge, Importanzeige,
 * Startmeldung bis zur ersten Eingabeänderung, Wechselangebot bei keinem Treffer und
 * aktiviere(index, neuerTab). Markierung an der Zeile (erste Zeile vorab, nach Eingabeänderung
 * oder Wegfall der Zeile wieder die erste). Aktiviert nichts, solange das Eingabefeld neuer ist als die Liste.
 * Installierte Treffer und Importangebote gehen an die Zielaktionen des Adapters.
 * Vorschläge: Importindex nur bei Bedarf, Anzeigezeitpunkte und Artikelkontext einmal beim
 * Einhängen; nicht wählbar, solange der benötigte Index lädt oder ungültig wurde. Importanzeige
 * je Zeile (Ladesymbol, Sperrhinweis, Fehler); erneutes Wählen derselben Zeile wiederholt nur
 * einen wiederholbaren Fehler, Rückmeldungen abgelöster Auswahlen entfallen. */
export { useNormmodusAuswahl, type NormmodusAuswahl } from './useNormmodusAuswahl';
