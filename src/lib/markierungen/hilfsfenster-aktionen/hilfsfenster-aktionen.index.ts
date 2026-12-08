// Anfragedaten, Speichern und bestätigte Übernahme der Historienaktion für Kommentar und Verweis.

export type {
  KommentarAnfrage,
  KommentarKontext,
  VerweismarkierungAnfrage,
  VerweismarkierungKontext,
} from './markierungen.hilfsfensterKontext';
export type { VerweistextFehler } from '@/lib/markierungen/intern/eintragsbearbeitung/eintragsbearbeitung.index';

export {
  speichereVerweismarkierung,
  versucheFehlendeGesetzeImportieren,
} from '@/lib/markierungen/hilfsfenster-aktionen/verweismarkierungAktionen';
export type {
  SpeichernErgebnisVerweismarkierung,
  ImportVersuchErgebnis,
} from '@/lib/markierungen/hilfsfenster-aktionen/verweismarkierungAktionen';
export { speichereKommentar } from '@/lib/markierungen/hilfsfenster-aktionen/kommentarAktionen';
export type { SpeichernErgebnisKommentar } from '@/lib/markierungen/hilfsfenster-aktionen/kommentarAktionen';

export {
  registriereMarkierungsHistorienEmpfang,
  wiederholeMarkierungsUebertragung,
  verwerfeMarkierungsUebertragung,
} from './markierungsUebertragung';
export type { MarkierungsUebertragung } from './markierungsUebertragung';
