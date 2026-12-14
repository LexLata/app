// Reine Kodierung plattformübergreifender Dateinamen für Kurztitel und Gesetzesreferenzen.
import type { Gesetzesreferenz } from './gesetzTypes';

function kodiereKurztitel(kurztitel: string): string {
  // Die ausdrücklich vereinbarten Steuerzeichen müssen ebenfalls kodiert werden.
  return kurztitel.replace(
    // eslint-disable-next-line no-control-regex -- Windows verbietet U+0000 bis U+001F im Dateinamen; die Zeichenklasse kodiert genau diese Steuerzeichen umkehrbar.
    /[%<>:"/\\|?*\u0000-\u001f]|[. ](?=[. ]*$)/g,
    (zeichen) => `%${zeichen.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
}

function sichereWindowsName(name: string): string {
  if (/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name)) {
    return `%${name.charCodeAt(0).toString(16).toUpperCase()}${name.slice(1)}`;
  }
  return name;
}

export function kodierteDateiBasis(ref: Gesetzesreferenz): string {
  return sichereWindowsName(`${kodiereKurztitel(ref.kurztitel)}_${ref.normgeber}`);
}

/** Plattformübergreifender XML-Dateiname des Kurztitels ohne Normgeber-Suffix. */
export function kurztitelDateiname(kurztitel: string): string {
  if (!kurztitel) throw new Error('Der Kurztitel darf nicht leer sein.');
  return sichereWindowsName(`${kodiereKurztitel(kurztitel)}.xml`);
}
