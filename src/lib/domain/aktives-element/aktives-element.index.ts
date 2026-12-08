// aktives-element.index.ts
// Öffentliche Grenze der flüchtigen aktiven Norm.
/** Liest den fensterlokalen Stand oder null; bei gleichem Inhalt bleibt die Snapshotidentität stabil. */
export { liesSpeicherbareNorm } from './aktivesElementZustand';
/** Die sichtbare Gesetzestextansicht schreibt über ihre Hülle und leert beim Verdecken oder Abbau
 * mit null; bei nicht speicherbarem aktivem Element übergibt sie dessen Bewertung zusätzlich.
 * Inhaltliche Änderungen der speicherbaren Norm benachrichtigen alle Abonnenten synchron. */
export { schreibeSpeicherbareNorm } from './aktivesElementZustand';
/** Abonniert Änderungen ohne sofortigen Aufruf und liefert die Abmeldung. */
export { abonniereSpeicherbareNorm } from './aktivesElementZustand';
/** Eindeutig speicherbare Norm mit Gesetzesreferenz, vollständiger Bezeichnung und Favoritenstatus. */
export type { SpeicherbareNorm } from './aktivesElementZustand';
/** Aktives Element des angezeigten Gesetzes aus dem Stand: speicherbare Norm, nicht speicherbares
 * Element mit Grund oder null (kein aktives Element oder anderes Gesetz). */
export { liesAktivesElement } from './aktivesElementZustand';
/** Bewertet ein Element: speicherbar mit voller Bezeichnung, Überschrift oder Kurzform-Fehler;
 * null, wenn die Norm keine prüfbare Kurzform hat. */
export { pruefeSpeicherbarkeit } from './speicherbarkeit';
export type { Speicherbarkeit, NichtSpeicherbaresElement } from './speicherbarkeit';
