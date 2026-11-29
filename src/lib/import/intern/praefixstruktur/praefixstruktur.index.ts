// praefixstruktur.index.ts
// Lesen und Schreiben von PräfixstrukturXML; nur für das Entwicklerwerkzeug (Präfixlauf).

/** Liest und validiert die Liste für den angegebenen Normgeber; Formatfehler werfen. */
export { liesPraefixstrukturXml } from './praefixstrukturXml';

/** Serialisiert eine Liste; übernimmt bei gleichem Inhalt die bisherige Verarbeitungszeit. */
export { schreibePraefixstrukturXml } from './praefixstrukturXml';
export type { PraefixstrukturEintrag } from './praefixstrukturXml';
