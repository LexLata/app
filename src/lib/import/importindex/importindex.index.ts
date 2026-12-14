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

/** Gleicht alle drei Importindizes unabhängig mit demselben Datenbankindexsnapshot ab;
 * nur im regulären automatischen Datenbanklauf. Fehler eines Normgebers berühren die
 * übrigen nicht, kein Rückfall auf Originalquellen. Wirft nicht. */
export {
  gleicheImportindizesMitDatenbankAb,
  type ImportindexDatenbankabgleichErgebnis,
} from './importindexDatenbankabgleich';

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
/** Prüft und synchronisiert die mitgelieferten Indizes (gemeinsamer Startabgleich für
 * Start und Bedarf). Ein Einzelfehler verhindert nicht die übrigen Kategorien; das
 * Ergebnis unterscheidet vollständig, teilweise (übrige Quellen nutzbar) und
 * fehlgeschlagen. Ein laufender Versuch und ein vollständiges Ergebnis werden geteilt;
 * nach Teil- oder Fehlschlag wiederholt der nächste Aufruf. Wirft nicht.
 */
export { bereiteImportindizesVor } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
/** Installiert ausdrücklich den zuvor geprüften Bundle-Standard; kann bei
 * unbrauchbarer Ressource oder I/O-Fehlern werfen. Kein ungeprüftes Ersetzen.
 */
export { stelleStandardWieder } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
