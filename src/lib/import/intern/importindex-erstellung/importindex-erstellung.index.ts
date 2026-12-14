// Normgeberspezifische Erstellung von Importindexinhalten aus Originalquellen
// (gesetze-im-internet.de, landesrecht-bw.de, EUR-Lex/Cellar) für App und Cloud.
// Abruf, Warten und Speichern stellen die Aufrufer als Ports bereit; Speicherung,
// Validierung und Dateiformat bleiben beim Importindexbestand.

/** Lädt das amtliche XML-Inhaltsverzeichnis einmal (Q = Abrufbeginn), übernimmt Kurztitel
 * aus dem übergebenen validierten Altindex bei gleicher Abrufkennung und gleichem Langtitel
 * und lädt sonst Original-Metadaten (höchstens zwei ZIP-Abrufe gleichzeitig). Speichert nur
 * vollständige, validierte Ergebnisse über den Speicher-Port; TOC-, HTTP-, Verbindungs-,
 * Abbruch- und Zuordnungsfehler (je Abrufkennung) als BundImportindexAbruffehler. */
export {
  BUND_TOC_URL,
  verarbeiteBundImportindex,
  type BundImportindexAbruffehler,
  type BundMetadatenlieferung,
  type BundZuordnungsfehler,
} from './bundImportindexKern';
/** Derselbe Kern für ein bereits beschafftes Inhaltsverzeichnis (Quellarchiv) mit bestätigtem
 * Abrufbeginn und lokalem Metadatenlieferanten; kein Netzzugriff im Kern. */
export { verarbeiteBundImportindexAusToc } from './bundImportindexKern';
/** Prüft ein Archiv-Original gegen TOC-Eintrag und erwartete Importindex-Zuordnung
 * (Identität über Langtitel, Kurztitel nach Priorität und Korrektur); kein Netzzugriff. */
export { pruefeBundOriginalzuordnung } from './bundImportindexKern';
/** Liest das Bundes-Inhaltsverzeichnis (gii-toc.xml) vollständig oder wirft BundTocFehler
 * bei ungültigem Format, unsicheren Links oder widersprüchlichen Einträgen. */
export { leseBundToc, BundTocFehler, type BundTocEintrag } from './bundToc';
/** Gleicht den vorhandenen BW-Bestand mit den Übersichtsseiten ab und wendet den
 * Änderungsplan blockweise auf das geprüfte Roh-XML an; mehrdeutige Blocktreffer
 * bleiben unverändert. Schreiben nur über den Speicher-Port. */
export { verarbeiteBwImportindex, type BwImportindexAbruffehler } from './bwImportindexKern';
/** Basisadresse des BW-Portals für Abrufe der Aufrufer. */
export { LANDESRECHT_BW_URL } from './bwImportindexKern.parsing';
/** Erstellt aus vollständigen und validierten Cellar-Seiten einen EU-Importindex;
 * Seitenfehler gehen als EuImportindexAbruffehler an den Fehler-Port. */
export {
  EU_IMPORTINDEX_ENDPOINT,
  verarbeiteEuImportindex,
  type EuImportindexAbruffehler,
} from './euImportindexKern';
