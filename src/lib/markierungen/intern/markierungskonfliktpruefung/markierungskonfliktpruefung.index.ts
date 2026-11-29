// Ausgangsstellenauflösung und reine Konfliktprüfung.
export type {
  EigenerKonflikt,
  ZielKonflikt,
  ZielKonfliktMitNormen,
  ZielnormAngabe,
  ZielnormBefund,
  Ausgangsvorschau,
  KonfliktEintrag,
  GesetzKonflikte,
} from './markierungskonfliktPruefung';

export {
  findeElementZuBezeichnung,
  ausgangsstelleNichtEindeutigMeldung,
  loeseAusgangsstelleAuf,
  bestimmeAusgangsvorschau,
  bestimmeMarkierungsangaben,
  berechneZielKonflikte,
  ordneZielKonflikte,
  klassifiziereZielnorm,
  identitaetsSchluessel,
  ausgangsnormSchluessel,
  pruefeEigenenKonflikt,
  pruefeNichtamtlicheTitelXmlFehlt,
  pruefeMarkierung,
  pruefeMarkierungenEinesGesetzes,
} from './markierungskonfliktPruefung';
