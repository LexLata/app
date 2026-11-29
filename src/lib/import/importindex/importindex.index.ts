// Importindexverwaltung und fensterlokaler Suchbestand.

/** Liefert verfügbares Bund-/BW-/Europa-Angebot; Quellenfehler verwerfen nur
 * deren Treffer. Indexzugriff kann bei defektem Bestand den Standard installieren.
 * Installierte Gesetze werden hier nicht herausgefiltert; Aufrufer wählen Treffer.
 */
export {
  sucheKandidatenAlleQuellen,
  leseImportindexZwischenspeicher,
  istImportindexSuchbestandAktuell,
  istImportindexSuchbestandVollstaendig,
  beiImportindexInvalidiert,
} from './importindexZwischenspeicher';

/** Führt Live-Importindexaktualisierung mit Fortschrittsbanner durch. Sperre gilt im
 * selben Fenster je Kategorie. Abbruch vor Speicherbeginn erhält den Bestand;
 * ab Speicherbeginn ist das Schreiben abzuschließen und nicht mehr abbrechbar.
 * Im abbrechbaren Abschnitt nur lesen, nötigenfalls den geprüften Standard
 * im Arbeitsspeicher verwenden. Keine vorbereitende Standardinstallation;
 * auch beim Warten auf den Schreibabschnitt bleibt der Lauf abbrechbar.
 * Fehler/Abbruch/bereits laufender Vorgang ergeben erfolg:false mit Anzeigetext.
 */
export { aktualisiereImportindex } from './importindexAktualisierung';

export type {
  ImportindexExportDatei,
  ImportindexKategorie,
  ImportindexStatus,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
/** Liest Aktivstatus/Metadaten, installiert keinen Standard.
 * Nicht lesbare Metadaten ergeben null; aktiv bezeichnet nur die lokale Prozessmap.
 */
export { importindexStatus } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
/** Prüft importiertes Importindex-XML vor jeder Änderung des Bestands.
 * Übernimmt nur einen gültigen neueren Stand. Ungültige Eingabe wirft einen
 * verständlichen Formatfehler; I/O-Fehler können werfen. Kein Schreiben bei Fehler.
 */
export { uebernehmeImportindexDatei } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
/** Synchroner Status eines Indexprozesses im aktuellen Fenster. */
export { istImportindexAktiv } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
/** Liefert vorhandene Exportdateien; keine Installation, unlesbare Dateien auslassen. */
export { leseImportindizesFuerExport } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
/** Prüft und synchronisiert beide mitgelieferten Indizes beim Start;
 * ein Einzelfehler verhindert nicht die andere Kategorie.
 */
export { synchronisiereStartupImportindizes } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
/** Installiert ausdrücklich den zuvor geprüften Bundle-Standard; kann bei
 * unbrauchbarer Ressource oder I/O-Fehlern werfen. Kein ungeprüftes Ersetzen.
 */
export { stelleStandardWieder } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
