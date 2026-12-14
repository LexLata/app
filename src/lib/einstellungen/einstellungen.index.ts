/**
 * Einstellungen lesen, ändern und beobachten. Das Modul besitzt die Ablage,
 * die Einstellungs-XML und deren Backup. React-Hooks liegen in hooks/einstellungen.
 */
export {
  einstellungen,
  leseEuFassung,
  leseNachbereitungBeiImport,
  leseLetztenExportOrdner,
  merkeLetztenExportOrdner,
} from './einstellungszugriffe';
/** uebernehmeEinstellungen: speichert mehrere Werte gebündelt und meldet Beobachtern
 *  und Backup erst den Endstand; liefert übernommene und fehlgeschlagene Namen. */
export { uebernehmeEinstellungen } from './einstellungszugriffe';
/** standardwert: Wert einer Einstellung ohne ausdrückliche Wahl auf dieser Plattform
 *  (z. B. für die Vorschau eines vorgemerkten Zurücksetzens). */
export { standardwert } from './einstellungszugriffe';
export type {
  Einstellung,
  Einstellungswerte,
  Einstellungsuebernahme,
  Farbschema,
  UiGroesse,
  DirektAktualisierungsintervall,
} from './einstellungszugriffe';
/** Unterstützte Wunschgrößen und Modi in Anzeigereihenfolge. */
export { SEITENLEISTEN_GROESSEN, MOBILE_TASTATUR_MODI } from './einstellungswerte';
export type {
  SeitenleistenGroesse,
  MobileTastaturModus,
  DatenbankAktualisierungsintervall,
} from './einstellungswerte';

/** Nachbereitung beim Import: aus, Verweise, Sätze oder beides. */
export type { NachbereitungBeiImport } from './nachbereitungBeiImport';

/** Backup der exportierbaren Einstellungen im Datenordner.
 *  registriereEinstellungenBackupMeldung: meldet Schreibfehler (Text) und
 *  späteren Erfolg (undefined) an das Fenster; liefert die Abmeldung.
 *  stelleEinstellungenAusBackupWiederHer: übernimmt das Backup nur, wenn noch
 *  keine Einstellung gesetzt ist und das Backup übertragbare Werte enthält;
 *  liefert 'wiederhergestellt', 'nichts-zu-tun'
 *  oder 'fehler' statt zu werfen und meldet Sicherungs- und Speicherbefunde. */
export {
  registriereEinstellungenBackupMeldung,
  stelleEinstellungenAusBackupWiederHer,
} from './einstellungenBackup';
/** Einstellungs-XML und Zurücksetzen.
 *  setzeEinstellungenZurueck: entfernt das Backup und die eigenen Einstellungen
 *  einschließlich letztem Exportordner, speichert optionale Folgeänderungen unter
 *  derselben Sperre, meldet Beobachtern nur den Endstand und liefert bei Erfolg
 *  das Ergebnis der Folgeänderungen, sonst den Grund (Backup oder Speicher).
 *  wendeEinstellungenXMLAn: übernimmt eine Einstellungs-XML und meldet
 *  Einzelprobleme an den Empfänger. Beim Leeren des Bestands löscht es zuerst
 *  das Backup, sonst stößt es nötige Sicherungen als Folgelauf an. Liefert den
 *  Übernahmestand. Bei ungültiger XML wird das Promise vor Änderungen abgelehnt. */
export { setzeEinstellungenZurueck, wendeEinstellungenXMLAn } from './einstellungenSpeicher';

/** Einstellbare Farben mit Beschriftung. */
export { FARBWAHL_OPTIONEN } from './farbpalette';
/** Name einer einstellbaren Farbe. */
export type { Farbwahl } from './farbpalette';

/** Erstellt die Export-XML aus den ausdrücklich gesetzten, exportierbaren Einstellungen. */
export { baueEinstellungenXML } from './einstellungenXML';

/** Vergleicht geprüfte Einstellungs-XML mit dem Übernahmeumfang des Zielbestands.
 *  Fremde Dateien ohne übertragbare Werte ergeben 'nicht-uebertragbar'.
 *  Fehlende und nicht lesbare Werte zählen als ungesetzt. Ungültige XML wirft. */
export { vergleicheEinstellungsbestand } from './einstellungenXML';

/** Eingabefehler im Einstellungen-Format, bevor Einstellungen geändert wurden. */
export { UngueltigeEinstellungenXML } from './einstellungenXML';
