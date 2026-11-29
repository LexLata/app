// markierungskonflikteXML.lesen.ts
//
// Reine Lesefunktionen für MarkierungskonflikteXML: Konfliktarten im XML,
// gespeicherte Konflikteinträge samt Vorschauangaben. Ungültige Blöcke
// (fehlende Pflichtangaben, unzulässige Kombinationen) werden verworfen.

import type {
  Ausgangsvorschau,
  EigenerKonflikt,
  KonfliktEintrag,
  ZielKonfliktMitNormen,
  ZielnormAngabe,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import { ausgangsnormSchluessel } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import { liesXmlWurzel, xmlKind, xmlKinder, xmlText } from '@/lib/utils/xmlVerarbeitung';
import { liesAusgangsstelle, liesZeichenbereich, TYP_VON_TAG } from './markierungsXML';
import { parseTextpfad, liesXmlBereich } from './markierungsXML.textpfad';
import type { Textpfad, Textstelle } from '@/lib/domain/textpfad/textpfad.index';
import { textpfadSchluessel } from '@/lib/domain/textpfad/textpfad.index';
import { liesPflichtNormgeber } from '@/lib/domain/gesetz/gesetzesreferenz';

export const XML_KONFLIKTART = {
  gesetzFehlt: 'gesetz-fehlt',
  nichtamtlicheTitelXmlFehlt: 'nichtamtliche-titel-xml-fehlt',
  bezugstextFehltOderUnpassend: 'bezugstext-fehlt-oder-unpassend',
  pauschalerBezugFehlt: 'pauschaler-bezug-fehlt',
  pauschalerBezugUnpassend: 'pauschaler-bezug-unpassend',
  zielGesetzFehlt: 'ziel-gesetz-fehlt',
  zielNormUnpassend: 'ziel-norm-unpassend',
  zielNormFehlt: 'ziel-norm-fehlt',
} as const;

function liesXmlKonfliktart(wert: string) {
  return Object.keys(XML_KONFLIKTART)
    .filter((wert): wert is keyof typeof XML_KONFLIKTART => Object.hasOwn(XML_KONFLIKTART, wert))
    .find((art) => XML_KONFLIKTART[art] === wert);
}

/** Gelesener Konflikteintrag mit sämtlichen gespeicherten Angaben. */
export interface GeparsterKonfliktEintrag extends KonfliktEintrag {
  /** Zum Abgleich mit identitaetsSchluessel() einer live geladenen
   *  MarkierungsEintrag – siehe dort. */
  schluessel: string;
}

/**
 * nichtamtlicheTitelXmlFehlt (siehe markierungskonfliktPruefung.ts) steht auf Gesetz-Ebene,
 * NICHT innerhalb eines Markierungsblocks (siehe baueGesetzBlock) – daher
 * hier ein einfacher Test auf den gesamten <gesetz>-Blockinhalt statt Teil
 * von parseKonfliktEintraege().
 */
export function parseNichtamtlicheTitelXmlFehlt(gesetzBlockRoh: string): boolean {
  return xmlKinder(liesXmlWurzel(gesetzBlockRoh, 'gesetz'), 'konflikt').some(
    (el) => el.getAttribute('typ') === XML_KONFLIKTART.nichtamtlicheTitelXmlFehlt,
  );
}

/** Normkonflikte benötigen mindestens eine Bezeichnung; sonst ungültig (undefined). */
function parseZielnormen(
  el: Element,
  typ: ZielKonfliktMitNormen['typ'],
): ZielnormAngabe[] | undefined {
  if (typ === 'zielGesetzFehlt') return [];
  const angaben = xmlKinder(el, 'bezeichnung').map((b): ZielnormAngabe => ({
    bezeichnung: b.textContent ?? '',
    befund:
      typ === 'zielNormUnpassend'
        ? 'unpassend'
        : b.getAttribute('mehrdeutig') === 'true'
          ? 'nichtEindeutig'
          : 'fehlt',
  }));
  return angaben.length > 0 && angaben.every((a) => a.bezeichnung.trim() !== '')
    ? angaben
    : undefined;
}

/** Zielkonflikt mit Zielnormen; null bei ungültigem Normkonflikt, undefined bei unbekannter Art. */
function parseZielKonflikt(
  el: Element,
  gesetz: string,
  wort: keyof typeof XML_KONFLIKTART | undefined,
): ZielKonfliktMitNormen | null | undefined {
  const typ =
    wort === 'zielGesetzFehlt' || wort === 'zielNormUnpassend' || wort === 'zielNormFehlt'
      ? wort
      : undefined;
  if (!typ) return undefined;
  const bezeichnungen = parseZielnormen(el, typ);
  if (!bezeichnungen) return null;
  return {
    gesetz: {
      kurztitel: gesetz,
      normgeber: liesPflichtNormgeber(el.getAttribute('normgeber') ?? undefined),
    },
    typ,
    bezeichnungen,
  };
}

function parseZielKonflikteUndEigen(block: Element):
  | {
      eigenerKonflikt: EigenerKonflikt | undefined;
      zielKonflikte: ZielKonfliktMitNormen[];
    }
  | undefined {
  let eigenerKonflikt: EigenerKonflikt | undefined;
  const zielKonflikte: ZielKonfliktMitNormen[] = [];
  for (const el of xmlKinder(block, 'konflikt')) {
    const gesetz = el.getAttribute('gesetz');
    const wort = liesXmlKonfliktart(el.getAttribute('typ') ?? '');
    if (gesetz !== null) {
      if (!el.hasAttribute('normgeber')) continue;
      const ziel = parseZielKonflikt(el, gesetz, wort);
      if (ziel === null) return undefined;
      if (ziel) zielKonflikte.push(ziel);
    } else if (
      wort === 'bezugstextFehltOderUnpassend' ||
      wort === 'pauschalerBezugFehlt' ||
      wort === 'pauschalerBezugUnpassend'
    )
      eigenerKonflikt = wort;
  }
  return { eigenerKonflikt, zielKonflikte };
}

/** `aktuell` und `mehrdeutig` an der Ausgangsstelle; undefined bei unzulässiger Kombination. */
function parseAusgangsvorschau(block: Element): Ausgangsvorschau | undefined {
  const el = xmlKind(block, 'bezeichnung') ?? xmlKind(block, 'gliederungskennzahl');
  const aktuell = el?.getAttribute('aktuell') ?? undefined;
  const mehrdeutig = el?.getAttribute('mehrdeutig') === 'true';
  if (aktuell !== undefined && mehrdeutig) return undefined;
  return {
    ...(aktuell !== undefined ? { ausgangsstelleAktuell: aktuell } : {}),
    ...(mehrdeutig ? { ausgangsstelleMehrdeutig: true as const } : {}),
  };
}

function parseTextstelle(block: Element): Textstelle | undefined {
  const element = xmlKind(block, 'textstelle');
  const zeichenbereich = liesZeichenbereich(element, 'zeichenbereich');
  const pfad = parseTextpfad(element);
  if (!zeichenbereich || !pfad) return undefined;
  return {
    pfad,
    zeichenbereichStart: Number(zeichenbereich[1]),
    zeichenbereichEnde: Number(zeichenbereich[2]),
  };
}

function bestimmeSchluesselRest(
  markierungstyp: string,
  textstelle: Textstelle | undefined,
  block: Element,
): string {
  if (textstelle)
    return `z:${textstelle.zeichenbereichStart}-${textstelle.zeichenbereichEnde}|${textpfadSchluessel(textstelle.pfad)}`;
  if (markierungstyp === 'kommentar') return `t:${xmlText(block, 'kommentartext') ?? ''}`;
  return `v:${xmlText(block, 'verweistext') ?? ''}`;
}

export type GespeicherterKonfliktEintrag = GeparsterKonfliktEintrag & Pick<Textpfad, 'bereich'>;

/** Wie beim Markierungsleser werden unbekannte Bereichsangaben ignoriert. */
function parseGespeichertenBereich(block: Element): Textpfad['bereich'] {
  const bereich = xmlText(xmlKind(block, 'textstelle'), 'bereich');
  return liesXmlBereich(bereich);
}

/** Liest einen Markierungsblock; Blöcke ohne vereinbarte Pflichtangaben oder mit
 *  unzulässigen Kombinationen gelten wie bisher fehlerhafte Blöcke als ungültig. */
function parseEinzelnenKonfliktBlock(block: Element): GespeicherterKonfliktEintrag | undefined {
  if (
    xmlKinder(block, 'konflikt').some(
      (el) => el.hasAttribute('gesetz') && !el.hasAttribute('normgeber'),
    )
  )
    return undefined;
  const kennung = liesAusgangsstelle(block);
  if (!kennung) return undefined;
  const konflikte = parseZielKonflikteUndEigen(block);
  const ausgangsvorschau = parseAusgangsvorschau(block);
  if (!konflikte || !ausgangsvorschau) return undefined;
  const tag = block.tagName;
  if (!Object.hasOwn(TYP_VON_TAG, tag)) return undefined;
  const markierungstyp = TYP_VON_TAG[tag];
  if (!markierungstyp) return undefined;
  const angaben = parseMarkierungsangaben(block, markierungstyp);
  if (!angaben) return undefined;
  const rest = bestimmeSchluesselRest(markierungstyp, angaben.textstelle, block);
  return {
    ...kennung,
    ...ausgangsvorschau,
    markierungstyp,
    bereich: parseGespeichertenBereich(block),
    ...konflikte,
    ...angaben,
    schluessel: `${ausgangsnormSchluessel(kennung)}|${markierungstyp}|${rest}`,
  };
}

/** Textstelle mit Bezugstext, Kommentartext (nur pauschaler Kommentar) und
 *  Verweistext (jede Verweismarkierung); undefined bei fehlender Pflichtangabe. */
function parseMarkierungsangaben(
  block: Element,
  markierungstyp: KonfliktEintrag['markierungstyp'],
):
  Pick<KonfliktEintrag, 'textstelle' | 'bezugstext' | 'kommentarText' | 'verweistext'> | undefined {
  const textstelle = parseTextstelle(block);
  const textbezugPflicht =
    xmlKind(block, 'textstelle') !== undefined ||
    markierungstyp === 'unterstreichung' ||
    markierungstyp === 'hervorhebung';
  if (textbezugPflicht && !textstelle) return undefined;
  const bezugstext = xmlText(block, 'bezugstext');
  const verweistext = xmlText(block, 'verweistext');
  if (textstelle && bezugstext === undefined) return undefined;
  if (markierungstyp === 'verweismarkierung' && verweistext === undefined) return undefined;
  return {
    ...(textstelle ? { textstelle, bezugstext } : {}),
    ...(!textstelle && markierungstyp === 'kommentar'
      ? { kommentarText: xmlText(block, 'kommentartext') ?? '' }
      : {}),
    ...(markierungstyp === 'verweismarkierung' ? { verweistext } : {}),
  };
}

export function parseKonfliktEintraege(gesetzBlockRoh: string): GespeicherterKonfliktEintrag[] {
  const gesetz = liesXmlWurzel(gesetzBlockRoh, 'gesetz');
  if (!gesetz.hasAttribute('normgeber')) return [];
  return Array.from(gesetz.children)
    .filter((el) => Object.hasOwn(TYP_VON_TAG, el.tagName))
    .map(parseEinzelnenKonfliktBlock)
    .filter((e): e is GespeicherterKonfliktEintrag => e !== undefined);
}
