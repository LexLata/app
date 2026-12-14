// Reine Schnittstelle für Grundbestand, Datenbankindex, Repository-Pfade und Bestandsprüfung.

/** Liest den Grundbestand und verwirft ungültige Listen insgesamt. */
export { leseGrundbestand } from './grundbestandLesen';

/** Lesen und Schreiben prüfen den gesamten Index gegen den übergebenen Prüfzeitpunkt. */
export { DatenbankindexVersionFehler, leseDatenbankindex } from './datenbankindex';
export { schreibeDatenbankindex } from './datenbankindexSchreiben';
export type { Datenbankindex } from './datenbankindex';

/** Relative Repository-Pfade und getrennte Kodierung für URLs. */
export {
  datenbankGesetzespfad,
  EU_FASSUNGEN,
  datenbankImportindexpfad,
  datenbankUrlpfad,
} from './datenbankpfade';

/** Prüft den Grundbestand, den Index und den aktiven Bestand vor einem Lauf. */
export { pruefeDatenbankbestand } from './datenbankVorpruefung';

/** Prüft Cloud-Gesetzeskopf, Gesetzesreferenz und Fassungsart; liest N und Stichtag. */
export { liesDatenbankGesetzesdatei } from './datenbankGesetzesdatei';

/** Vergleicht die bestätigten Q/N nach der Zeitmatrix, ohne Dateizugriff. */
export { vergleicheDatenbankzeiten } from './datenbankZeitvergleich';

/** Uhrtoleranz der App (1 Stunde); die Cloud prüft ohne Toleranz. */
export { appPruefzeitpunkt } from './datenbankZeitvergleich';
