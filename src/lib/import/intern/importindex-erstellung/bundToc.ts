// Fachlicher Vertrag des amtlichen XML-Inhaltsverzeichnisses (gii-toc.xml) von
// gesetze-im-internet.de: `items` > `item` mit `title` und `link`. Reine Auswertung
// ohne Netzzugriff; eine externe DTD wird nicht nachgeladen.
import { normalisiereWS } from '@/lib/utils/leerraum';

export interface BundTocEintrag {
  /** Langtitel aus `item/title`, nur im Leerraum normalisiert. */
  langtitel: string;
  /** Aus dem geprüften `item/link` gelesene Abrufkennung (unverändert kodiert). */
  abrufkennung: string;
}

/** Formatfehler des Inhaltsverzeichnisses; `beschreibung` enthält keine Quelltexte. */
export class BundTocFehler extends Error {}

const LINK_MUSTER = /^https?:\/\/www\.gesetze-im-internet\.de\/([^/?#]+)\/xml\.zip$/u;
const KENNUNG_MUSTER = /^(?:[a-z0-9_-]|%[0-9a-f]{2})+$/iu;

/** Prüft eine Abrufkennung als einzelnes, ungefährliches Pfadsegment. Prozentkodierungen
 * sind erlaubt, solange sie dekodiert weder Pfadtrenner, Punkte, Prozentzeichen noch
 * Steuerzeichen ergeben (keine Pfadtraversierung oder Doppelkodierung). */
function istSichereBundAbrufkennung(kennung: string): boolean {
  if (!KENNUNG_MUSTER.test(kennung)) return false;
  let dekodiert: string;
  try {
    dekodiert = decodeURIComponent(kennung);
  } catch {
    return false;
  }
  // eslint-disable-next-line no-control-regex -- Steuerzeichen in dekodierten Kennungen bewusst ablehnen
  return !/[/\\.%\u0000-\u001f\u007f]/u.test(dekodiert);
}

function abrufkennungAusLink(link: string): string {
  const treffer = LINK_MUSTER.exec(link);
  const kennung = treffer?.[1];
  if (!kennung || !istSichereBundAbrufkennung(kennung))
    throw new BundTocFehler('Unzulässiger Link im Inhaltsverzeichnis.');
  return kennung;
}

const ELEMENT = 1;
const TEXT = 3;
const CDATA = 4;
const KOMMENTAR = 8;

/** Strukturebene: nur erwartete Elemente, Kommentare und Leerraum. */
function pruefeStrukturebene(element: Element, erlaubt: readonly string[]): void {
  for (const knoten of Array.from(element.childNodes)) {
    if (knoten.nodeType === KOMMENTAR) continue;
    if (knoten.nodeType === TEXT && !(knoten.nodeValue ?? '').trim()) continue;
    if (knoten.nodeType === ELEMENT && erlaubt.includes(knoten.nodeName)) continue;
    throw new BundTocFehler(`Unerwarteter Inhalt in <${element.localName}>.`);
  }
}

/** Textfeld: nur Text, CDATA und Kommentare, keine verschachtelten Elemente. */
function textfeld(feld: Element): string {
  const teile: string[] = [];
  for (const knoten of Array.from(feld.childNodes)) {
    if (knoten.nodeType === KOMMENTAR) continue;
    if (knoten.nodeType !== TEXT && knoten.nodeType !== CDATA)
      throw new BundTocFehler(`Unerwarteter Inhalt in <${feld.localName}>.`);
    teile.push(knoten.nodeValue ?? '');
  }
  return normalisiereWS(teile.join(''));
}

function einzigesKind(item: Element, name: string): string {
  const kinder = Array.from(item.children).filter((kind) => kind.localName === name);
  const [kind] = kinder;
  if (!kind || kinder.length !== 1)
    throw new BundTocFehler(`Eintrag ohne eindeutiges Element <${name}>.`);
  return textfeld(kind);
}

/** Liest das Inhaltsverzeichnis vollständig oder wirft BundTocFehler: ungültiges oder leeres
 * XML, unerwartete Struktur, fehlende Pflichtfelder, unzulässige Links und widersprüchliche
 * Titel zu derselben Abrufkennung. Identische Mehrfacheinträge werden zusammengefasst; die
 * Reihenfolge folgt dem ersten Vorkommen. */
export function leseBundToc(xml: string): BundTocEintrag[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const wurzel = doc.documentElement;
  if (!wurzel || doc.querySelector('parsererror'))
    throw new BundTocFehler('Inhaltsverzeichnis ist kein gültiges XML.');
  if (wurzel.localName !== 'items')
    throw new BundTocFehler('Inhaltsverzeichnis hat eine unerwartete Wurzel.');
  pruefeStrukturebene(wurzel, ['item']);
  const nachKennung = new Map<string, BundTocEintrag>();
  for (const item of Array.from(wurzel.children)) {
    pruefeStrukturebene(item, ['title', 'link']);
    const langtitel = einzigesKind(item, 'title');
    const link = einzigesKind(item, 'link');
    if (!langtitel || !link) throw new BundTocFehler('Eintrag ohne Titel oder Link.');
    const abrufkennung = abrufkennungAusLink(link);
    const schluessel = abrufkennung.toLowerCase();
    const vorhanden = nachKennung.get(schluessel);
    if (vorhanden && (vorhanden.langtitel !== langtitel || vorhanden.abrufkennung !== abrufkennung))
      throw new BundTocFehler(`Widersprüchliche Einträge zur Abrufkennung ${abrufkennung}.`);
    if (!vorhanden) nachKennung.set(schluessel, { langtitel, abrufkennung });
  }
  if (!nachKennung.size) throw new BundTocFehler('Inhaltsverzeichnis enthält keine Einträge.');
  return [...nachKennung.values()];
}
