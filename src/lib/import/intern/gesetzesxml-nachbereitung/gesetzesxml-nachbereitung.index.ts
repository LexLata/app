// Reiner Satzaufbau und Verweistagging für GesetzesXML.

/** Baut Normtexte erneut auf, erhält vorhandene Verweise und meldet übersprungene Normen optional zurück.
 * Ungültiges XML wird unverändert zurückgegeben. Kein Datei- oder Netzwerkszugriff.
 */
export { tokenisiereGesetzesXML } from './gesetzesXMLSatzaufbau';
/** Entfernt alte Verweis-Hüllen vor erneutem Satzaufbau und Verweistagging. */
export { entferneBestehendeVerweise } from './verweisTagger.textblaetter';
export type { GesetzesreferenzMitLangtitel } from './verweisTagger';

/** Taggt ein lesbares GesetzesXML mit den für dessen Normgeber bereitgestellten Bezeichnungen. */
export { taggeGesetzesXMLMitKontext } from './gesetzesXMLTaggen';
/** Konvertiert und bereitet eine vorliegende Quelldatei nach; wirft bei fehlerhaftem XML. */
export { verarbeiteQuellenXML, type QuellenXMLVerarbeitung } from './quellenXMLVerarbeiten';
