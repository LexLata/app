// gesetzesimport.index.ts
// Öffentlicher Zugang zum Gesetzesimport, zur Aktualisierung und zur Reparatur.

// ---------------------------------------------------------------------------
// 1. Gesetze importieren (Internet + Datei-Rohverarbeitung)
// ---------------------------------------------------------------------------

/** Importiert je Eingabe vollständig und speichert erfolgreiche Gesetze.
 * Ohne Normgeberwahl Bund→BW nur bei fehlendem Bundeseintrag; explizite
 * Normgeber bleiben verbindlich. Weitere Angaben liefern nichtVerfuegbar. EU und mitgelieferte GesetzesXML-Dateien benötigen { kurztitel, abrufkennung} mit CELEX oder Dateiname.
 * Bestandsprüfung und Sperre verwenden den tatsächlichen Normgeber; neuere Bundle-Versionen dürfen ersetzen.
 * Einzelne Importfehler werden gesammelt; Referenzfehler hindern das Tagging
 * nicht; ihre gebündelte Diagnose sowie Lade-/Speicherbefunde gehen an den
 * optionalen vierten Meldungsempfänger. Ohne Empfänger gilt die Hauptfensteranzeige.
 * Fortschritt: laden mit optionaler Meldung, ok mit Gesetz, fehler mit ImportFehler.
 * Callbackfehler werden erst nach Ende aller gestarteten Arbeiten geworfen.
 * Registrierungen/Sperren liegen intern; manuelle Koordinationsfehler lassen
 * die Arbeit wie bisher zu. Batch-Ergebnisse folgen der Abschlussreihenfolge.
 */
export { importiereGesetze } from './quellenimport/quellenimport';
/** Repariert konkrete Dateiziele nach ihrer Quelle, einschließlich bestehender
 * Sicherungs-/Archivierungsregeln. Referenzfehler allein berechtigen nicht zur
 * Archivierung. Ergebnisse beschreiben jeden tatsächlich erreichten Zielzustand.
 */
export { repariereGesetze } from './reparatur/gesetzReparatur';
/** Vollständiger Datei-Sammelvorgang mit interner Registrierung und einem
 * gemeinsamen Referenzkontext. Die Arbeit erhält eine begrenzte Dateioperation
 * und kann damit ihre bestehende Reihenfolge einschließlich anderer Dateiformate
 * beibehalten. Die Dateioperation verarbeitet den vorliegenden Gesetztext und
 * speichert neue Gesetze; Änderungen eines vorhandenen Gesetzes bleiben Konflikte
 * zur Nutzerentscheidung. nachbereitungBeiImport wirkt nur auf GesetzesXML.
 * Referenzfehler lassen Tagging und Import weiterlaufen; Format-/Speicherfehler
 * bleiben Fehler. Genau ein Referenzfehlerbanner nach
 * Abschluss, sofern nötig; der globale Schemaversion-Hinweis ist davon unabhängig
 * und bleibt auch nach erfolgreicher Wiederherstellung erhalten. Kein
 * öffentlicher Diagnosekontext.
 * Die übergebene Operation darf nur während der Arbeit verwendet werden;
 * alle gestarteten Aufrufe sind vor deren Ende abzuwarten. Freigabe im finally,
 * Arbeitsfehler bleiben erhalten. Leere Arbeit erzeugt kein Referenzfehlerbanner.
 */
export { mitGesetzDateiImport } from './dateiimport/gesetzDateiVerarbeitung';
/** Reine Erkennung, keine Validierung/Installation und keine Nebenwirkungen. */
export { erkenneGesetzDateiFormat, istHtmlDatei } from './dateiimport/gesetzDateiFormat';
export type {
  GesetzReparaturZiel,
  ImportFehler,
  ImportFehlerGrund,
  ImportEinzelErgebnis,
  AktualisierungsErgebnis,
  AktualisierungsKategorie,
} from '@/lib/import/intern/importvertrag.types';
export type { GesetzReparaturErgebnis } from './reparatur/reparatur.types';
export type { AktualisierbareGesetzeErgebnis } from './aktualisierung/aktualisierung.types';
export type { GesetzDateiErgebnis, GesetzDateiFormat } from './dateiimport/dateiimport.types';

// ---------------------------------------------------------------------------
// 2. Gesetze aktualisieren
// ---------------------------------------------------------------------------

/** Reine Auswahl, Zeitermittlung und Nachrichtenformatierung; keine Aktualisierung. */
export { ermittleFaelligeGesetze } from './aktualisierung/aktualisierungsKandidaten';
/** Liest benötigte Indizes einmal; unlesbarer Index verwirft die gesamte Auswahl, ohne Aktualisierung. */
export { ermittleAktualisierbareGesetze } from './aktualisierung/aktualisierungsKandidaten';
/** Filtert über Kurz- und Langtitel in Eingabereihenfolge und liefert das Label der Sammelaktion. */
export { filtereAktualisierungskandidaten } from './aktualisierung/aktualisierungsKandidaten';
/** Reine Zeitermittlung ohne Dateizugriffe. */
export { ermittleFruehesteVerarbeitungszeit } from './aktualisierung/aktualisierungsKandidaten';
/** Formatiert Ergebnisse erfolgreicher Aktualisierungen ohne Nebenwirkungen. */
export { baueAktualisierungsNachricht } from './aktualisierung/aktualisierungsNachricht';
/** Aktualisiert Bund/BW/EU anhand des Normgebers mit interner Registrierung/Sperre.
 * Unveränderter Inhalt bewahrt die Darstellung/Element-IDs und frischt nur das
 * Prüfdatum auf.
 * Fehler werden zurückgegeben; Fehler eines Fortschritt-Callbacks können werfen.
 * Der optionale dritte Meldungsempfänger erhält Lade-/Speicherbefunde und die
 * gemeinsame Referenzdiagnose. Ohne Empfänger gilt die Hauptfensteranzeige.
 * Aufrufe mit Abbruchsignal unterscheiden Abbruch, übersprungene Referenzen
 * und native Startablehnung. Aufrufe ohne Signal behandeln die Ablehnung als Fehler.
 */
export { aktualisiereGesetz } from './aktualisierung/gesetzAktualisierung';
/** Aktualisiert einen manuellen Batch; isoliert Einzel-/Teilfehler.
 * Fortschritt und fehlgeschlagene Gesetze enthalten die vollständige Ausgangsreferenz.
 * Bei ok enthält ergebnis die Kategorie, bei fehler den ImportFehler.
 * Callbackfehler erst nach allen gestarteten Arbeiten und interner Freigabe werfen.
 * Der optionale dritte Meldungsempfänger sammelt Hinweise und Fehler mit Gesetzesreferenz.
 * Ein optionales Abbruchsignal stoppt neue Entnahmen. Das Ergebnis enthält
 * tatsächlich geprüfte, übersprungene, abgebrochene und unbegonnene Referenzen.
 */
export { aktualisiereGesetze } from './aktualisierung/gesetzAktualisierung';
/** Startet einen automatischen Batch nur nach erfolgreicher atomarer Registrierung.
 * Laufende Vorgänge oder Koordinationsfehler ergeben zurueckgestellt ohne Arbeit.
 * Registrierung umfasst Indexvorprüfung und Aktualisierung und wird bei jedem Abschluss freigegeben.
 * Ein unlesbarer benötigter Index ergibt importindexNichtLesbar ohne Quellenabruf.
 * Ohne Kandidaten erfolgreiches leeres Ergebnis ohne Meldung; kein verschachtelter Vorgang.
 * Der optionale zweite Meldungsempfänger erhält dieselben Befunde wie der manuelle Batch.
 * Ein optionales Abbruchsignal wirkt auch während der Quellen- und Indexvorprüfung.
 * Die optionale Beobachtung erhält die feste Auswahl nach der Vorprüfung und den Fortschritt je Gesetz.
 */
export { aktualisiereGesetzeAutomatisch } from './aktualisierung/gesetzAktualisierung';

export type { ImportFehlerKategorie } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
/** Allgemeiner Hinweis auf eine fehlende Internetverbindung. */
export { FEHLERTEXT_KEINE_VERBINDUNG } from '@/lib/import/intern/quellenabruf/quellenabruf.index';

export type { GesetzDateiImport } from './dateiimport/dateiimport.types';

/** Vollständige Kandidaten und Import eines unverändert gewählten Ziels. */
export {
  ladeGesetzeskandidaten,
  importiereGesetzesreferenz,
  importiereGesetzesreferenzen,
} from './quellenimport/gesetzesreferenzImport';

export type { GesetzesreferenzImportErgebnis } from './quellenimport/gesetzesreferenzImport';
