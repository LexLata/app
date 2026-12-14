// Kopfangaben gezielt bearbeiten, ohne übriges GesetzesXML neu zu serialisieren.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { escapeXML } from '@/lib/utils/xmlVerarbeitung';

type Kopfangabe = {
  name: string;
  von: number;
  bis: number;
  inhaltVon: number;
  inhaltBis: number;
};

/** Erfasst die Bereiche direkter Infos-Kinder im wohlgeformten GesetzesXML. */
function gesetzesXMLKopfangaben(xml: string): Kopfangabe[] {
  const pfad: { name: string; von: number; inhaltVon: number }[] = [];
  const kopfangaben: Kopfangabe[] = [];
  const tokens =
    /<(?:!--[\s\S]*?--|!\[CDATA\[[\s\S]*?\]\]|\?[\s\S]*?\?|(?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  for (const { 0: token, index } of xml.matchAll(tokens)) {
    const name = /^<\/?([\w:.-]+)/.exec(token)?.[1];
    if (!name) continue;
    const bis = index + token.length;
    const istEnde = token.startsWith('</');
    const anfang = istEnde ? pfad.pop() : { name, von: index, inhaltVon: bis };
    const abgeschlossen = istEnde || token.endsWith('/>');
    if (!abgeschlossen && anfang) {
      pfad.push(anfang);
      continue;
    }
    if (anfang && istGesetzesXMLInfos(pfad)) {
      kopfangaben.push({ ...anfang, bis, inhaltBis: istEnde ? index : bis });
    }
  }
  return kopfangaben;
}

function istGesetzesXMLInfos(pfad: { name: string }[]): boolean {
  return pfad.length === 2 && pfad[0]?.name === 'gesetz' && pfad[1]?.name === 'infos';
}

export function mitGesetzesXMLReferenz(xml: string, referenz: Gesetzesreferenz): string {
  for (const { name, inhaltVon, inhaltBis, bis } of gesetzesXMLKopfangaben(xml).reverse()) {
    if (inhaltVon === bis || (name !== 'kurztitel' && name !== 'normgeber')) continue;
    xml = xml.slice(0, inhaltVon) + escapeXML(referenz[name]) + xml.slice(inhaltBis);
  }
  return xml;
}

/** Nach Bestandsauflösung beide XMLs auf dieselbe Referenzschreibweise beziehen. */
export function gesetzesXMLOhneVeraenderlicheFelder(
  xml: string,
  referenz?: Gesetzesreferenz,
): string {
  if (referenz) xml = mitGesetzesXMLReferenz(xml, referenz);
  return ohneGesetzesXMLImportmetadaten(xml).replace(/<gesetz\b[^>]*>/, (wurzel) =>
    wurzel.replace(/\s+id="[^"]*"/, ''),
  );
}

/** Entfernt Q, N und den Importweg aus dem Kopf, der übrige Dateiinhalt bleibt erhalten. */
export function ohneGesetzesXMLImportmetadaten(xml: string): string {
  const metadaten = gesetzesXMLKopfangaben(xml).filter(
    ({ name }) => name === 'quellabrufzeit' || name === 'letzteNeuerung' || name === 'importweg',
  );
  const bereiche: { von: number; bis: number }[] = [];
  for (const { von, bis } of metadaten) {
    const vorher = bereiche.at(-1);
    // Bei einer Ergänzung muss die native Operation die übrigen Bytes erhalten.
    // Mehrere Metadatenfelder können so direkt nebeneinander stehen.
    if (vorher && /^[ \t]*$/.test(xml.slice(vorher.bis, von))) vorher.bis = bis;
    else bereiche.push({ von, bis });
  }
  for (const { von, bis } of bereiche.reverse()) {
    // Eine eigene Metadatenzeile hinterlässt beim Entfernen keinen Einrückungsunterschied.
    const zeilenanfang = xml.lastIndexOf('\n', von - 1) + 1;
    const zeilenende = /^[ \t]*\r?\n/.exec(xml.slice(bis));
    const eigeneZeile = zeilenende && /^[ \t]*$/.test(xml.slice(zeilenanfang, von));
    xml =
      xml.slice(0, eigeneZeile ? zeilenanfang : von) +
      xml.slice(eigeneZeile ? bis + zeilenende[0].length : bis);
  }
  return xml;
}

/** Ersetzt vorhandene Kopfangaben und ergänzt fehlende Elemente ohne Änderungen am übrigen XML. */
export function mitGesetzesXMLImportmetadaten(
  xml: string,
  metadaten: Partial<Record<'quellabrufzeit' | 'letzteNeuerung' | 'importweg', string>>,
): string {
  const felder = gesetzesXMLKopfangaben(xml);
  const position = felder.at(-1)?.bis;
  if (position === undefined) return xml;
  const element = (name: string, wert: string) => `<${name}>${wert}</${name}>`;
  const fehlend = Object.entries(metadaten)
    .filter(([name]) => !felder.some((feld) => feld.name === name))
    .map(([name, wert]) => element(name, wert))
    .join('');
  xml = xml.slice(0, position) + fehlend + xml.slice(position);
  for (const { name, von, bis } of felder.reverse()) {
    const wert = Object.entries(metadaten).find(([feld]) => feld === name)?.[1];
    if (typeof wert === 'string') xml = xml.slice(0, von) + element(name, wert) + xml.slice(bis);
  }
  return xml;
}
