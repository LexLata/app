// Gemeinsame fachliche Bausteine für Kommentar und Verweis.

/** Entscheidet nach der gemeinsamen Rückfrage, ob ein Formular geschlossen werden darf.
 *  `speichern` meldet dabei nur den Abschluss und schließt selbst keine Oberfläche.
 *  Entwertung vor der Antwort verhindert eine verspätete Aktion. Eine bereits gestartete
 *  Speicherung und die Übernahme bestätigter Historienaktionen bleiben unabhängig. */
export { pruefeMarkierungsSchliessentscheidung } from './schliessentscheidung';
export type { RueckfrageStellen } from './schliessentscheidung';
