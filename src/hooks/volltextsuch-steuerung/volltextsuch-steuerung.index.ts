// volltextsuch-steuerung.index.ts
// Gemeinsame Steuerung der Volltextsuche auf Desktop und Mobile.

/**
 * Suchtext, Treffer und Markierung für genau einen Suchbereich (Gesetz oder Gesamtbestand).
 * Zeigt höchstens 200 Treffer; die Markierung folgt dem Treffer und beginnt nach Suchtext- oder
 * Bereichswechsel oben, der Suchtext bleibt beim Bereichswechsel erhalten. Der Aufrufer kann
 * die Eingabe führen oder für einen neuen Aufruf einen anfänglichen Suchtext übergeben.
 * Liefert Platzhalter
 * und Hinweise (Fortschritt, weitere Treffer, kein Treffer); „Kein Treffer“ erst bei vollständigem
 * Bestand. Bei aktiviertem Wechselangebot kann der lokale Importindex bedarfsgerecht
 * gelesen werden. Die Vorschau liefert die Aktionszeile ohne Ziel. Vor der Ausführung
 * prüft liesWaehlbareZeile, ob ihr zugrunde liegender Index weiterhin gültig ist; aktiviereZeile
 * führt die gewählte Zeile plattformgleich aus (Wechsel zum Normmodus oder Treffer).
 */
export { useVolltextsuche } from './useVolltextsuche';
/** Platzhalter des Suchfelds für den tatsächlichen Suchbereich (alle Gesetze oder ein Gesetz). */
export { volltextPlatzhalter } from './useVolltextsuche';
export type { VolltextSuchbereich, Volltexttreffer, Volltextsuche } from './useVolltextsuche';

/** Hält den Suchtext aller installierten Gesetze. Der Index entsteht ab erster Anforderung aus dem
 *  installierten Bestand, folgt Gesetzesänderungen und -löschungen und meldet seine Vollständigkeit. */
export { useVolltextSuchtext, type VolltextSuchstand } from './useVolltextSuchtext';
