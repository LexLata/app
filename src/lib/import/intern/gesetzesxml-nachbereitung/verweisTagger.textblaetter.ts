// Liest den Normtext mit Quellpositionen. Die Nachbereitung serialisiert das
// XML nicht erneut, damit auch Entity-Schreibweisen und Inline-Hüllen erhalten bleiben.
import { unescapeXML } from '@/lib/utils/xmlVerarbeitung';

interface XmlElement {
  name: string;
  strukturell: boolean;
  start: number;
  inhaltStart: number;
  inhaltEnde?: number;
  ende?: number;
  eltern?: XmlElement;
}

interface Quellbereich {
  start: number;
  ende: number;
  element: XmlElement;
}

interface TextblattMitPositionen {
  text: string;
  positionen: Array<Quellbereich | undefined>;
  ausgeblendeteCdata: number[];
}
const STRUKTUR = new Set(['text', 'absatz', 'unterabsatz', 'satz', 'nummer', 'litera']);
const XML_TEILE =
  /<!--[\s\S]*?(?:-->|$)|<\?[\s\S]*?(?:\?>|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<(?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+/g;
const ELEMENTNAME = /^<\/?([^\s/><?!]+)(?=[\s/>])/;
const ENTITIES = /&(?:#(\d+)|#x([\da-fA-F]+)|amp|lt|gt|quot|apos);/g;

export function entferneBestehendeVerweise(xml: string): string {
  return xml.replace(XML_TEILE, (teil) =>
    ELEMENTNAME.exec(teil)?.[1]?.toLowerCase() === 'verweis' ? '' : teil,
  );
}

function dekodiereEntity(roh: string, dezimal?: string, hex?: string): string {
  if (dezimal === undefined && hex === undefined) return unescapeXML(roh);
  const code = hex === undefined ? Number(dezimal) : parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : roh;
}

/** NFC gilt im Darstellungsparser für XML vor dem Dekodieren der Entities. */
function* nfcAbschnitte(roh: string): Iterable<{ text: string; start: number; ende: number }> {
  if (roh === roh.normalize('NFC')) {
    let start = 0;
    for (const text of roh) {
      const ende = start + text.length;
      yield { text, start, ende };
      start = ende;
    }
  } else {
    for (const { segment, index } of new Intl.Segmenter().segment(roh)) {
      yield { text: segment.normalize('NFC'), start: index, ende: index + segment.length };
    }
  }
}

function fuegeRohtextAn(
  blatt: TextblattMitPositionen,
  roh: string,
  start: number,
  element: XmlElement,
): void {
  let ab = 0;
  for (const entity of roh.matchAll(ENTITIES)) {
    const index = entity.index;
    fuegeNormaltextAn(blatt, roh.slice(ab, index), start + ab, element);
    ab = index + entity[0].length;
    fuegeAn(blatt, dekodiereEntity(entity[0], entity[1], entity[2]), {
      start: start + index,
      ende: start + ab,
      element,
    });
  }
  fuegeNormaltextAn(blatt, roh.slice(ab), start + ab, element);
}

function fuegeNormaltextAn(
  blatt: TextblattMitPositionen,
  roh: string,
  start: number,
  element: XmlElement,
): void {
  for (const abschnitt of nfcAbschnitte(roh)) {
    fuegeAn(blatt, abschnitt.text, {
      start: start + abschnitt.start,
      ende: start + abschnitt.ende,
      element,
    });
  }
}

function fuegeAn(blatt: TextblattMitPositionen, text: string, quelle?: Quellbereich): void {
  blatt.text += text;
  for (let i = 0; i < text.length; i++) blatt.positionen.push(quelle);
}

interface XmlLesestand {
  element?: XmlElement;
  textTiefe: number;
}

function erfasseElement(zustand: XmlLesestand, name: string, teil: string, start: number): boolean {
  const { element } = zustand;
  const ende = start + teil.length;
  if (teil.startsWith('</')) {
    if (name !== element?.name) return false;
    element.inhaltEnde = start;
    element.ende = ende;
    zustand.element = element.eltern;
    if (name === 'text') zustand.textTiefe--;
    return element.strukturell;
  }
  const strukturell = name === 'text' || (element?.strukturell === true && STRUKTUR.has(name));
  if (!teil.endsWith('/>')) {
    if (name === 'text') zustand.textTiefe++;
    zustand.element = { name, strukturell, start, inhaltStart: ende, eltern: element };
  }
  return strukturell;
}

function fuegeTextknotenAn(
  blatt: TextblattMitPositionen,
  teil: string,
  start: number,
  element: XmlElement,
): void {
  if (!teil.startsWith('<')) fuegeRohtextAn(blatt, teil, start, element);
  else if (teil.startsWith('<![CDATA[')) {
    // Der Darstellungsparser übernimmt CDATA nur in Inline-Hüllen. Ein neuer
    // Verweis darf bis dahin ausgeblendete Zeichen nicht sichtbar machen.
    if (element.strukturell) blatt.ausgeblendeteCdata.push(blatt.text.length);
    else fuegeAn(blatt, teil.slice(9, -3).normalize('NFC'));
  }
}

export function* leseTextblaetter(xml: string): Iterable<TextblattMitPositionen> {
  const zustand: XmlLesestand = { textTiefe: 0 };
  let blatt: TextblattMitPositionen = { text: '', positionen: [], ausgeblendeteCdata: [] };
  for (const treffer of xml.matchAll(XML_TEILE)) {
    const [teil] = treffer;
    const start = treffer.index;
    const name = ELEMENTNAME.exec(teil)?.[1]?.toLowerCase();
    if (name) {
      const textblattgrenze = erfasseElement(zustand, name, teil, start);
      if (textblattgrenze && blatt.text) {
        yield blatt;
        blatt = { text: '', positionen: [], ausgeblendeteCdata: [] };
      }
      if (zustand.textTiefe > 0 && name === 'zeilenumbruch' && !teil.startsWith('</')) {
        fuegeAn(blatt, '\n');
      }
    } else if (zustand.textTiefe > 0 && zustand.element) {
      fuegeTextknotenAn(blatt, teil, start, zustand.element);
    }
  }
  if (blatt.text) yield blatt;
}

function* xmlGrenzen(position: number, element: XmlElement, seite: 'start' | 'ende') {
  let eltern: XmlElement | undefined = element;
  while (eltern) {
    yield { position, eltern };
    if (seite === 'start' && eltern.inhaltStart === position) position = eltern.start;
    else if (seite === 'ende' && eltern.inhaltEnde === position && eltern.ende !== undefined) {
      position = eltern.ende;
    } else break;
    eltern = eltern.eltern;
  }
}

/** Gemeinsame Elternebene lässt sich nur an vollständigen XML-Kindgrenzen
 * erreichen. Ein Tag darf weder Entities aufteilen noch Inline-Tags kreuzen. */
export function findeXmlBereich(blatt: TextblattMitPositionen, start: number, ende: number) {
  const erstes = blatt.positionen[start];
  const letztes = blatt.positionen[ende - 1];
  if (
    !erstes ||
    !letztes ||
    erstes === blatt.positionen[start - 1] ||
    letztes === blatt.positionen[ende] ||
    blatt.ausgeblendeteCdata.some((position) => start < position && position < ende)
  )
    return undefined;

  for (const anfang of xmlGrenzen(erstes.start, erstes.element, 'start')) {
    for (const schluss of xmlGrenzen(letztes.ende, letztes.element, 'ende')) {
      if (anfang.eltern === schluss.eltern)
        return { start: anfang.position, ende: schluss.position };
    }
  }
  return undefined;
}
