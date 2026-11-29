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
export type {
  Einstellung,
  Farbschema,
  UiGroesse,
  AutoAktualisierungsIntervall,
} from './einstellungszugriffe';
/** Nachbereitung beim Import: aus, Verweise, Sätze oder beides. */
export type { NachbereitungBeiImport } from './nachbereitungBeiImport';

/** Backup der exportierbaren Einstellungen im Datenordner.
 *  registriereEinstellungenBackupMeldung: meldet Schreibfehler (Text) und
 *  späteren Erfolg (undefined) an das Fenster; liefert die Abmeldung.
 *  stelleEinstellungenAusBackupWiederHer: übernimmt das Backup nur, wenn noch
 *  keine Einstellung gesetzt ist; liefert 'wiederhergestellt', 'nichts-zu-tun'
 *  oder 'fehler' statt zu werfen. */
export {
  registriereEinstellungenBackupMeldung,
  stelleEinstellungenAusBackupWiederHer,
} from './einstellungenBackup';
/** Einstellungs-XML und Zurücksetzen.
 *  setzeEinstellungenZurueck: entfernt alle Einstellungen samt Backup und
 *  aktualisiert die Anzeige; liefert { erfolgreich } statt zu werfen.
 *  wendeEinstellungenXMLAn: übernimmt eine Einstellungs-XML, meldet
 *  Einzelprobleme an den Empfänger, stößt das Backup an und liefert den
 *  Übernahmestand. */
export { setzeEinstellungenZurueck, wendeEinstellungenXMLAn } from './einstellungenSpeicher';

/** Einstellbare Farben mit Beschriftung. */
export { FARBWAHL_OPTIONEN } from './farbpalette';
/** Name einer einstellbaren Farbe. */
export type { Farbwahl } from './farbpalette';

/** Erstellt die Export-XML aus den ausdrücklich gesetzten, exportierbaren Einstellungen. */
export { baueEinstellungenXML } from './einstellungenXML';

/** Vergleicht eingehende Einstellungs-XML mit dem aktuellen exportierbaren Bestand.
 *  Ohne gesetzte exportierbare Werte ist der Bestand leer. Andernfalls entscheidet
 *  der XML-Inhalt ohne Verarbeitungszeit über Gleichheit oder Abweichung.
 *  Der Vergleich liest ausschließlich und behandelt nicht lesbare Werte als ungesetzt. */
export { vergleicheEinstellungsbestand } from './einstellungenXML';
