// Kopf-Metadaten eines Original-Bundes-XML (gii-norm.dtd) für die Importindexerstellung.
// Liest nur Abkürzungen, Kurz- und Langbezeichnung der Kopf-Norm; keine Konvertierung.
import { normalisiereWS } from '@/lib/utils/leerraum';

export interface BundKopfmetadaten {
  doknr: string;
  /** Amtliche Abkürzungen (`amtabk`), normalisiert, ohne Leerwerte und Dubletten. */
  amtabk: string[];
  /** juris-Abkürzungen (`jurabk`), normalisiert, ohne Leerwerte und Dubletten. */
  jurabk: string[];
  /** Kurzbezeichnungen (`kurzue`), normalisiert, ohne Leerwerte und Dubletten. */
  kurzue: string[];
  /** Sichtbarer Text der Langbezeichnung (`langue`) ohne Fußnotenverweise. */
  langtitel: string;
  /** `langue` enthält einen Fußnotenverweis (`FnR`). */
  langtitelMitFussnote: boolean;
}

/** Kopf-Norm = Norm, deren `doknr` der Dokument-`doknr` entspricht. Gemeinsam mit dem
 * Konverter, der daraus die Gesetz-Metadaten liest. */
export function istKopfnorm(norm: Element, dokumentDoknr: string): boolean {
  return (norm.getAttribute('doknr') ?? '') === dokumentDoknr;
}

function werte(metadaten: Element, name: string): string[] {
  const liste = Array.from(metadaten.children)
    .filter((kind) => kind.localName === name)
    .map((kind) => normalisiereWS(kind.textContent ?? ''))
    .filter(Boolean);
  return [...new Set(liste)];
}

function istElement(knoten: Node): knoten is Element {
  return knoten.nodeType === 1;
}

function sichtbarerText(element: Element): string {
  let text = '';
  for (const kind of Array.from(element.childNodes)) {
    if (kind.nodeType === 3) text += kind.textContent ?? '';
    else if (istElement(kind) && kind.localName !== 'FnR') text += sichtbarerText(kind);
  }
  return text;
}

/** Liest die Kopf-Metadaten oder wirft bei ungültigem XML, fehlender Dokument-`doknr` oder
 * nicht genau einer unmittelbaren Kopf-Norm mit Metadaten. */
export function leseBundKopfmetadaten(xml: string): BundKopfmetadaten {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const wurzel = doc.documentElement;
  if (!wurzel || doc.querySelector('parsererror') || wurzel.localName !== 'dokumente')
    throw new Error('Original-XML ist ungültig.');
  const doknr = wurzel.getAttribute('doknr') ?? '';
  if (!doknr) throw new Error('Original-XML ohne doknr.');
  const kopfnormen = Array.from(wurzel.children).filter(
    (kind) => kind.localName === 'norm' && istKopfnorm(kind, doknr),
  );
  const [kopfnorm] = kopfnormen;
  if (!kopfnorm || kopfnormen.length !== 1)
    throw new Error('Original-XML ohne eindeutige Kopf-Norm.');
  const metadaten = Array.from(kopfnorm.children).filter((kind) => kind.localName === 'metadaten');
  const [meta] = metadaten;
  if (!meta || metadaten.length !== 1) throw new Error('Kopf-Norm ohne eindeutige Metadaten.');
  const langue = Array.from(meta.children).filter((kind) => kind.localName === 'langue');
  if (langue.length > 1) throw new Error('Kopf-Norm mit mehreren Langbezeichnungen.');
  return {
    doknr,
    amtabk: werte(meta, 'amtabk'),
    jurabk: werte(meta, 'jurabk'),
    kurzue: werte(meta, 'kurzue'),
    langtitel: langue[0] ? normalisiereWS(sichtbarerText(langue[0])) : '',
    langtitelMitFussnote: langue[0] ? langue[0].getElementsByTagName('FnR').length > 0 : false,
  };
}
