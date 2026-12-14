// Bestimmt den Fachinhalt von Importindizes und wandelt Cloud-Dateien um.
import { isoZeitstempel, xmlKind, xmlKinder } from '@/lib/utils/xmlVerarbeitung';

/** Vergleicht Fachinhalt mit stabiler Attributreihenfolge und ohne XML-Einrückung. */
export function importindexFachinhalt(doc: Document): string {
  const wurzel = doc.importNode(doc.documentElement, true);
  const infos = xmlKind(wurzel, 'infos');
  xmlKind(infos, 'quellabrufzeit')?.remove();
  xmlKind(infos, 'letzteNeuerung')?.remove();
  return JSON.stringify(elementinhalt(wurzel));
}

function istElement(knoten: Node): knoten is Element {
  return knoten.nodeType === knoten.ELEMENT_NODE;
}

function istImportindexWurzel(element: Element | null) {
  return element?.tagName === 'importindex' && element.parentElement === null;
}

function ungeordneteStandardfelder(element: Element): readonly string[] {
  const eltern = element.parentElement;
  if (istImportindexWurzel(element)) return ['infos', 'inhalt'];
  if (element.tagName === 'infos' && istImportindexWurzel(eltern))
    return ['normgeber', 'datenquelle'];
  if (
    element.tagName === 'gesetz' &&
    eltern?.tagName === 'inhalt' &&
    istImportindexWurzel(eltern.parentElement)
  )
    return ['langtitel', 'kurztitel', 'abrufkennung'];
  return [];
}

function elementinhalt(element: Element): unknown {
  const attribute = Array.from(element.attributes, ({ name, value }) => [name, value]).sort();
  const inhalt: unknown[] = [];
  const standardfelder = ungeordneteStandardfelder(element);
  const feldwerte: { rang: number; wert: unknown }[] = [];
  let text = '';
  for (const kind of element.childNodes) {
    if (istElement(kind)) {
      if (text.trim()) inhalt.push(text);
      text = '';
      const wert = elementinhalt(kind);
      const rang = standardfelder.indexOf(kind.tagName);
      if (rang >= 0) feldwerte.push({ rang, wert });
      else inhalt.push(wert);
    } else if (kind.nodeType === kind.TEXT_NODE || kind.nodeType === kind.CDATA_SECTION_NODE) {
      text += kind.nodeValue ?? '';
    }
  }
  if (text.trim()) inhalt.push(text);
  feldwerte.sort((a, b) => a.rang - b.rang);
  return [element.tagName, attribute, feldwerte.map(({ wert }) => wert), inhalt];
}

export function importindexEintragsschluessel(doc: Document): string[] {
  return xmlKinder(xmlKind(doc.documentElement, 'inhalt'), 'gesetz').map((eintrag) =>
    JSON.stringify(elementinhalt(eintrag)),
  );
}

export function importindexCloudXml(doc: Document, letzteNeuerung: Date): string {
  const kopie = doc.importNode(doc.documentElement, true);
  const infos = xmlKind(kopie, 'infos');
  xmlKind(infos, 'quellabrufzeit')?.remove();
  const n = xmlKind(infos, 'letzteNeuerung');
  if (!n) throw new Error('Letzte Neuerung des Importindex fehlt.');
  n.removeAttribute('herkunft');
  // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: schreibt Zeitstempel im Cloud-Importindex; cloudImportindexBund.test.ts und cloudImportindexBw.test.ts prüfen deren Dateivertrag.
  n.textContent = isoZeitstempel(letzteNeuerung);
  return new XMLSerializer().serializeToString(kopie);
}

/** Bereitet Cloud-XML für Auswertungspfade auf, die den lokalen Dateivertrag erwarten. */
export function importindexXmlFuerReferenzen(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const infos = xmlKind(doc.documentElement, 'infos');
  const n = xmlKind(infos, 'letzteNeuerung');
  if (!infos || !n) throw new Error('Letzte Neuerung des Importindex fehlt.');
  const q = doc.createElement('quellabrufzeit');
  // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: temporäres Importindex-XML zur Verweisauswertung; cloudImportindexBund.test.ts prüft die Cloud-Datei und die lesbare Referenz.
  q.textContent = n.textContent;
  // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: Ausgabe nur durch XML-Serialisierung zur Verweisauswertung; cloudImportindexBund.test.ts prüft die Cloud-Datei und die lesbare Referenz.
  infos.insertBefore(q, n);
  return new XMLSerializer().serializeToString(doc);
}
