// Reiner Satzaufbau und Verweistagging für GesetzesXML.

/** Baut Normtexte erneut auf, erhält vorhandene Verweise und meldet übersprungene Normen optional zurück.
 * Ungültiges XML wird unverändert zurückgegeben. Kein Datei- oder Netzwerkszugriff.
 */
export { tokenisiereGesetzesXML } from './gesetzesXMLSatzaufbau';
/** Taggt Normzahlen idempotent mit den übergebenen vorbereiteten Gesetzesbezeichnungen, auch leer.
 * Unbekannte Gesetzesnamen behalten die bisherige Eigenverweis-Zuordnung.
 * Optionale Ausgangsstruktur entscheidet mehrdeutige Eigenverweise. Kein Quellenzugriff.
 */
export { taggeVerweise } from './verweisTagger';
/** Entfernt alte Verweis-Hüllen vor erneutem Satzaufbau und Verweistagging. */
export { entferneBestehendeVerweise } from './verweisTagger.textblaetter';
export type { GesetzesreferenzMitLangtitel } from './verweisTagger';
