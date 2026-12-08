/** Gemeinsamer Aktions- und Historienkern der direkten Markierungsaktionen.
 * Je Hauptfenster genau eine Instanz (`useMarkierungsaktionen`): Desktop im
 * Adapter useMarkierungen, Mobile in MobileApp.
 *
 * - `markieren(gesetz, auswahl, typ)`: legt bei gültiger, vorab erfasster
 *   Auswahl eine Unterstreichung/Hervorhebung an; Ablehnungen und
 *   Speicherfehler erscheinen als Banner, nur bestätigte Anlagen kommen in die
 *   Historie.
 * - `loeschen(gesetz, eintrag)`: entfernt genau diesen Eintrag ohne Bestätigung.
 * - `rueckgaengig()` / `wiederholen()`: höchstens ein Auftrag zugleich; eine
 *   währenddessen bestätigte neue Aktion verwirft Redo endgültig. Das betroffene
 *   Gesetz wird bei vollständigem Erfolg zurückgegeben, sonst `undefined`.
 * - `uebernimmBestaetigteAktion(aktion)`: bereits persistierte Aktion genau
 *   einmal registrieren (verwirft Redo).
 * - `verfuegbarkeit()` und Option `onVerfuegbarkeitAendern`: Grundlage für
 *   Menüstatus beider Plattformen. Während eines Historienauftrags sind beide
 *   Richtungen gesperrt.
 * Änderungsmeldungen für die Markierungsanzeige erfolgen über das
 * Markierungsmodul. */
export { useMarkierungsaktionen } from './useMarkierungsaktionen';
export type { Markierungsaktionen, Markierungsverfuegbarkeit } from './useMarkierungsaktionen';
