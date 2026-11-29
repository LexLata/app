// Gemeinsamer Markierungsspeicher für die Bearbeitung, den Import und die Konfliktprüfung.

export {
  ladeEintraege,
  ladeEintraegeFuerPruefung,
  BeschaedigteMarkierungsdateiFehler,
  leseMarkierungsXML,
  leseMarkierungsXMLFuerPruefung,
  leseMarkierungsXMLFuerExport,
  ermittleGesetzeMitMarkierungen,
  ladeMarkierungen,
} from './markierungSpeicher.lesen';
export {
  aendereEintraege,
  aendereEintraegeMitGesetzquellen,
  loescheEintraegeMitKonfliktquellen,
  ersetzeMarkierungsXML,
  loescheMarkierungsDateiOhneGesetz,
} from './markierungSpeicher.aendern';
export type { GesperrteGesetzquelle, Loeschentscheidung } from './markierungSpeicher.aendern';
export type { BearbeitungsStaende } from './markierungSpeicher.aktionen';
export {
  entferneMarkierung,
  aktualisiereZielnorm,
  aktualisiereKommentar,
} from './markierungSpeicher.aktionen';

// ---------------------------------------------------------------------------
// markierungSpeicher.hinzufuegen.ts – direktes Hinzufügen (Unterstreichen/
// Hervorheben ohne Hilfsfenster), inkl. Konfliktprüfung beim Einfügen.
// ---------------------------------------------------------------------------

export {
  bereichUeberlappt,
  pruefeMarkierungAnStelle,
  istIdentischeAllgemeineMarkierung,
  zeigeUeberlappungsBanner,
  hinzufuegenMarkierung,
} from './markierungSpeicher.hinzufuegen';
export type { HinzufuegenErgebnis } from './markierungSpeicher.hinzufuegen';

// ---------------------------------------------------------------------------
// markierungSpeicher.ereignisse.ts – Änderungs-Benachrichtigungen
// ---------------------------------------------------------------------------

export {
  beiMarkierungGeaendert,
  beiMarkierungenBulkGeaendert,
} from './markierungSpeicher.ereignisse';

// ---------------------------------------------------------------------------
// markierungSpeicher.undo.ts – Undo/Redo
// ---------------------------------------------------------------------------

export type {
  VerweisBearbeitenWerte,
  KommentarBearbeitenWerte,
  MarkierungsAktion,
} from './markierungSpeicher.undo';
export { fuehreRueckgaengigAus, fuehreWiederholenAus } from './markierungSpeicher.undo';

export type { EintragsAenderung, MarkierungsSchreibErgebnis } from './markierungSpeicher';

export type { AktualisierenErgebnis } from './markierungSpeicher';

export { gemeinsameBearbeitungsWerte } from './markierungSpeicher.undo';

export {
  findeMarkierungsAusgangselement,
  istMarkierungsAusgangsstelleZuordenbar,
  ladeGesetzeMitGepruefterAusgangsquelle,
} from './markierungsAusgangsquelle';
