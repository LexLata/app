// Geprüfter Importindexbestand mit XML-Format und gemeinsamer Schreibkoordination.

export type { ImportindexKategorie, ImportindexSucheEintrag } from './importindexSuche';
/** Metadaten ohne Standardinstallation; unlesbare Felder ergeben null. */
export { importindexStatus } from './importindexSuche';
/** Strikter Inhaltzugriff mit demselben Wiederherstellungsweg; endgültige Fehler
 * werfen. Leere Liste ist von einem nicht lesbaren Verzeichnis zu unterscheiden.
 */
export { alleImportindexEintraege } from './importindexSuche';
/** Prüft XML/Quelle/Zeit vor Änderung; ungültige Eingabe lässt den Bestand unangetastet. */
export { uebernehmeImportindexDatei } from './importindexSuche';
/** Synchroner Status des aktuellen Fensters, keine fensterübergreifende Sperre. */
export { istImportindexAktiv } from './importindexErstellungSteuerung';
/** Reiner Export vorhandener lesbarer Dateien ohne Standardinstallation. */
export { leseImportindizesFuerExport, type ImportindexExportDatei } from './importindexExport';
/** Deduplizierter Startabgleich für Start und Bedarf; nur vollständige Ergebnisse
 * werden wiederverwendet, sonst wiederholt der nächste Aufruf. Wirft nicht. */
export { bereiteImportindizesVor } from './importindexVorinstallation';
/** Explizite geprüfte Standardinstallation, wirft bei unbrauchbarer Ressource/I/O-Fehler. */
export { stelleStandardWieder } from './importindexVorinstallation';

// ---------------------------------------------------------------------------
// Interne Verträge für Quellen, Nachbereitung und Dispatch.
// ---------------------------------------------------------------------------

/** null nur bei fehlendem Treffer in einem lesbaren Importindex; endgültiger Importindexfehler wirft. */
export { sucheImImportindex } from './importindexSuche';
/** null nur bei fehlendem Treffer in einem lesbaren Importindex; endgültiger Importindexfehler wirft. */
export { sucheImImportindexPerLangtitel } from './importindexSuche';
/** Formatfehler eines Importindex mit verständlicher Ursache. */
export { ImportindexFormatFehler } from './importindexSuche';

/** Ergebnis eines Erstellungs- oder Abgleichslaufs im bestehenden Indexergebnisformat. */
export type { ImportindexErstellungErgebnis } from './importindexVertrag.types';
/** Eintragsform der Importindex-Erstellung mit allen im XML mitgeführten Attributen. */
export type { ImportindexEintrag, KurztitelArt } from './importindexSerialisierung';
/** Serialisiert Einträge als Importindex-XML mit Metadaten; keine Speicherung oder I/O-Zugriffe. */
export { serialisiereImportindex } from './importindexSerialisierung';
/** Bestehender gemeinsamer Speicherabschluss; validiert vor Ersetzen, bewahrt
 * BW-Attribute/Backupregeln und wirft bei Schreibfehlern.
 */
export { speichereImportindexAktualisierung } from './importindexErstellung.persistenz';
/** Datenbankübernahme im selben appweiten Schreibabschnitt; prüft den aktuellen Bestand
 * unter Sperre erneut nach der Q/N-Zeitmatrix. Wirft bei Lese-, Format- oder Schreibfehlern. */
export { uebernehmeDatenbankImportindex } from './importindexErstellung.persistenz';

/** Registriert eine Kategorie im aktuellen Fenster, stellt den Bannerkontext
 * bereit und gibt garantiert im finally frei. Bereits aktiv ergibt erfolg:false
 * ohne zweite Arbeit. Überraschende geworfene Fehler als Importindexfehler behandeln
 * und Banner abschließen; kein dauerhaft laufendes Banner hinterlassen.
 * Die Arbeit liefert Abbruch/Erfolg/Fehler im bestehenden Indexergebnisformat.
 * Die Prozessregistrierung ist unabhängig von der kurzen Schreibkoordination:
 * vorbereitende Leseschritte dürfen nicht auf das Ende des eigenen Live-Laufs
 * warten. Beim Warten auf den Schreibabschnitt vor beginneSpeichern bleibt der
 * Lauf abbrechbar. Wiederanzeige eines versteckten Banners
 * nach beginneSpeichern stellt die Abbrechen-Schaltfläche nicht wieder her.
 */
export { mitImportindexVorgang } from './importindexErstellungSteuerung';
/** Liest validierte Grundlage und aktuellen Rohbestand zusammen, ohne Installation.
 * Liefert den Snapshot für die erneute Speicherprüfung; fehlende gültige Grundlage wirft. */
export { leseImportindexAbgleichsSnapshot } from './importindexZugriff';

/** Validiert Importindex-XML und liefert verwendbare Einträge; keine I/O-Nebenwirkungen.
 * Ungültige Struktur/Quelle/Version/Zeit wirft ImportindexFormatFehler. */
export { parseImportindex } from './importindexValidierung';
/** Reine Auflösung eines Grundbestandstitels zur eindeutigen Bundes-Abrufkennung. */
export { istGueltigeBundAbrufkennung, loeseBundAbrufkennungAuf } from './bundAbrufkennung';

export type { VerzeichnisFehler } from './importindexVertrag.types';

/** Liest eine Referenzquelle. Bund/BW werden bei defektem Bestand einmal durch
 * einen geprüften Standard ersetzt und erneut gelesen. Endgültige I/O-/Formatfehler
 * erscheinen als Diagnosen neben den verbleibenden Einträgen, nicht als Throw.
 * Europarecht vereint kuratierte CELEX-Angebote mit mitgelieferten GesetzesXML-Dateien (derzeit EMRK, Normgeber Europarat); Parserimplementierungen
 * werden nicht geladen. Diese Operation zeigt selbst kein Nachbereitungsbanner.
 * Mit übergebenem Ressourcenleser werden nur die bereitgestellten Stände geprüft.
 * Der globale Schemaversion-Hinweis beim Persistenzlesen ist davon unabhängig
 * und bleibt auch nach erfolgreicher Wiederherstellung erhalten.
 */
export { leseReferenzVerzeichnis } from './importindexZugriff';
/** Liefert Europa-Angebot für die bestehende Suche; Teilfehler werfen nicht und
 * bleiben über leseReferenzVerzeichnis für die Nachbereitung zugänglich.
 */
export { leseEuropaVerzeichnis } from './europaVerzeichnis';

export type { ImportindexStatus } from './importindexSuche';

/** Benachrichtigt ausschließlich nach erfolgreicher Indexschreibung; mit Abmeldung. */
export { beiImportindexGeschrieben, importindexAbsender } from './importindexAenderung';
/** Diagnostischer Inhaltzugriff, auch für die kuratierte EU-Überlagerung. */
export { leseImportindexEintraegeMitDiagnosen } from './importindexZugriff';
export { istImportquelleVerfuegbar } from './importindexZugriff';

export { ueberlagereEuImportangebote } from './europaKuratiert';
export { validiereImportindex, validiereCloudImportindex } from './importindexValidierung';
export {
  importindexFachinhalt,
  importindexEintragsschluessel,
  importindexCloudXml,
  importindexXmlFuerReferenzen,
} from './importindexInhalt';
