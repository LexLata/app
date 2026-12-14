// App-Startaufgaben: gemeinsamer Startanschluss der Plattformwurzeln und Bedarfspfad der
// Importindexvorbereitung; Reihenfolge, native Besitzerkoordination und Fehlervertrag bleiben intern.
export { useAppStartAufgaben } from './useAppStartAufgaben';
/** Zahl der nativen Startschritte (Abgleich mit Rust automatisch geprüft). */
export { STARTAUFGABEN_ANZAHL } from './startschritte';
/** Fensterlokale Öffnen-Bereithaltung (Indexcache) und anschließendes Vorladen in gemeinsamer
 * Reihenfolge; Pflichtanschluss: Fensterstart-Stand und Startanschluss aus useAppStartAufgaben.
 * Rückgabe: Indexcache der aktuellen Generation vollständig bereit. */
export { useOeffnenBereithaltung, type Fensterstart } from './useOeffnenBereithaltung';
