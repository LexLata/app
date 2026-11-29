// Gespeicherte Markierungen lesen und einzelne Markierungen bearbeiten.
export {
  entferneMarkierung,
  fuehreRueckgaengigAus,
  fuehreWiederholenAus,
  hinzufuegenMarkierung,
  ladeMarkierungen,
  zeigeUeberlappungsBanner,
} from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
export type {
  HinzufuegenErgebnis,
  MarkierungsAktion,
  MarkierungsSchreibErgebnis,
} from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';

export {
  ausgangsstelleNichtEindeutigMeldung,
  findeElementZuBezeichnung,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
export { istMarkierungsAusgangsstelleZuordenbar } from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';

export {
  beurteileMarkierungsauswahl,
  istMarkierungsvorschauBlockiert,
  ladeMarkierungenNachXmlId,
  legeDirekteMarkierungAn,
} from '@/lib/markierungen/eintrag/direkteMarkierungen';

export {
  empfangeMarkierungsAnzeigeAenderungen,
  meldeMarkierungsaenderungNachBearbeitung,
} from '@/lib/markierungen/intern/anzeigeaenderung/anzeigeaenderung.index';
