// Hilfsfenster-Kontext, Speichern und bestätigte Übernahme der Historienaktion.

import type {
  VerweismarkierungKontext,
  KommentarKontext,
} from '@/lib/markierungen/hilfsfenster-aktionen/markierungen.hilfsfensterKontext';
export type { VerweismarkierungKontext, KommentarKontext };
export type { ZitatFehler } from '@/lib/markierungen/intern/eintragsbearbeitung/eintragsbearbeitung.index';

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

export {
  kommentarKontextAbholen,
  verweismarkierungKontextAbholen,
} from './markierungen.hilfsfensterKontext.abholen';
