// Reiner Satzaufbau und Verweistagging für GesetzesXML.

/** Baut Normtexte erneut auf, erhält vorhandene Verweise und meldet übersprungene Normen optional zurück.
 * Ungültiges XML wird unverändert zurückgegeben. Kein Datei- oder Netzwerkszugriff.
 */
export { tokenisiereGesetzesXML } from './gesetzesXMLSatzaufbau';
/** Taggt idempotent mit der ausdrücklich übergebenen Referenzliste, auch leer.
 * Unbekannte Gesetzesnamen behalten die bisherige Eigenverweis-Zuordnung.
 * Reine XML-Verarbeitung; keine eigene Referenzbeschaffung oder Fehlerbanner.
 */
export { taggeVerweise } from './verweisTagger';
/** Entfernt alte Verweis-Hüllen vor erneutem Satzaufbau und Verweistagging. */
export { entferneBestehendeVerweise } from './verweisTagger';
export type { GesetzesreferenzMitLangtitel } from './verweisTagger';
