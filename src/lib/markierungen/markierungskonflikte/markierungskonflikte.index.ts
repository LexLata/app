// Prüfung, Anzeige und Bearbeitung von Markierungskonflikten.

export {
  initialisiereMarkierungen,
  bereiteMarkierungsStartPruefungVor,
  pruefeAlleMarkierungen,
} from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher';
export { pruefeMarkierungenNachQuellenaktualisierung } from './konfliktspeicher/markierungskonflikteSpeicher.startaufgabe';

export type {
  MarkierungskonfliktAnzeigeErgebnis,
  AnzeigeGesetzKonflikte,
  AnzeigeKonfliktEintrag,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikteAnzeige';
export {
  baueKonfliktVorschau,
  baueKonfliktDetail,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikteAufbereitung';
export {
  konfliktzeilenVonEintrag,
  vergleicheKonfliktzeilen,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikteZeilen';
export type { Zeilenart } from '@/lib/markierungen/markierungskonflikte/markierungskonflikteZeilen';
export { ladeMarkierungskonflikteFuerAnzeige } from '@/lib/markierungen/markierungskonflikte/markierungskonflikteAnzeige';
export { pruefeKonfliktDetail } from '@/lib/markierungen/markierungskonflikte/markierungskonflikteDetail';
export type {
  KonfliktDetailErgebnis,
  MarkierungsAuswahl,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikteDetail';

export { ermittleFehlendeGesetze } from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/konfliktaktionen';
export { importFehlenderNormen } from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/konfliktaktionen.import';
export {
  loescheAusgewaehlt,
  loescheAlleMitKonflikten,
} from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/konfliktaktionen.loeschen';
export {
  aktualisiereVerknuepfungMitErgebnis,
  aktualisiereAusgangsVerknuepfungMitErgebnis,
  bietetSammelverknuepfungAn,
  verknuepfeMitAktuellenNormen,
} from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/konfliktaktionen.verknuepfen';
export type { ImportBerichtEintrag } from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/konfliktaktionen.import';
export type {
  AuswahlLoeschErgebnis,
  Loeschauftrag,
  SammelloeschErgebnis,
} from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/konfliktaktionen.loeschen';
export type { VerknuepfungsBericht } from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/konfliktaktionen.verknuepfen';

export type { VerknuepfungsZahlen } from './konfliktaktionen/markierungskonflikteAktionen';

/** Meldet neue gespeicherte Befunde nach Speicher- und Prüfruhe an die mobile Hauptansicht. Liefert die Abmeldung. */
export { beiNeuenMobilenMarkierungskonflikten } from './konfliktspeicher/markierungskonflikteSpeicher.fensterOeffnen';
