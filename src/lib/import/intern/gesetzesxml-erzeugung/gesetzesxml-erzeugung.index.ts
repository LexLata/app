// Reiner Aufbau von GesetzesXML aus der Quelltextstruktur.

/** Gliederungsebenen aus quellspezifisch gesammelten Gliederungskennzahlen bestimmen. */
export {
  GliederungsebenenErmittler,
  ebeneAusGliederungskennzahl,
} from './gliederungsebenenErmittler';
export type { ImpAbsatz, ImpElement, ImpEintrag, ListenZustand } from './importTextstruktur';
/** Reine Normalisierung und Absatznummernerkennung ohne Nebenwirkungen. */
export { normalisiereBezeichnung, extrahiereAbsatznummer } from './importTextstruktur';
/** Tokenisiert Text in Sätze; aktiv:false erhält ungeteilten Text. */
export { tokenize } from './satzTokenizer';
/** Baut Inhalts-XML aus gesammelten Absätzen, ohne Nachbereitung/Speichern. */
export { baueText } from './xmlSerialisierung';
/** Baut GesetzesXML aus GesetzInfos/Normen; kein Dateizugriff. */
export { baueGesetzesXML } from './gesetzesXMLBauer';
export type { GesammelteNorm } from './gesetzesXMLBauer';
/** Eindeutiger Parsererfolg mit XML oder Parserfehler. */
export type { ImportErgebnis } from './importErgebnis.types';
