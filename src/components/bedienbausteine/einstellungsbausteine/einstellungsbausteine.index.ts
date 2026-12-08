// einstellungen.index.ts
// Gemeinsame Layout- und Eingabebausteine für Einstellungsansichten (Desktop-
// Einstellungsfenster und mobile Einstellungen), ohne Bindung an ein Fenster.

/** Zeile „Beschriftung links, Bedienelement rechts“; bricht bei schmaler Breite um. */
export { EinstellungenZeile } from './EinstellungenZeile';
/** Beschriftete Checkbox-Zeile; die ganze Zeile ist das Touch-Ziel. */
export { EinstellungenCheckboxZeile } from './EinstellungenCheckboxZeile';
/** Hauptkategorie mit Überschrift und Trennlinie. */
export { EinstellungenKategorieAbschnitt } from './EinstellungenKategorieAbschnitt';
/** Einheitliches natives Auswahlfeld. */
export { EinstellungenSelect } from './EinstellungenSelect';
/** Auswahlfeld der Farbpalette (Farbwahl) mit Farbvorschau. */
export { FarbAuswahlDropdown } from './FarbAuswahlDropdown';
