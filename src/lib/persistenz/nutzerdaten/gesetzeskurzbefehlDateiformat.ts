// gesetzeskurzbefehlDateiformat.ts
// Dateiformat von gesetzeskurzbefehle.xml: plattformneutrale Einträge,
// XML-Aufbau und XML-Auslesen. Lesen/Schreiben der Datei selbst liegt in
// gesetzeskurzbefehlSpeicher.ts.
//
// PLATTFORM-ÜBERSETZUNG:
// Der Laufzeit-Typ Gesetzeskurzbefehl speichert die literal gedrückten Modifier
// (meta/ctrl) der jeweiligen Maschine. Auf der Datei wird davon abweichend
// ein plattformneutrales primaer/sekundaer-Paar abgelegt (primaer = ⌘ auf
// macOS, Strg auf Windows/Linux; sekundaer = jeweils der andere), damit ein
// auf dem Mac gesetztes ⌘E nach dem Kopieren der Datei auf Windows dort
// automatisch als Strg+E funktioniert, statt die dortige Windows-Taste zu
// verlangen. Die Übersetzung passiert ausschließlich beim Lesen/Schreiben
// (zuDateiFormat/ausDateiFormat) – überall sonst im Code wird weiterhin mit
// den literalen meta/ctrl-Feldern gearbeitet. Modifier stehen als Attribute
// an <taste>; nur wahre Werte werden als ="true" geschrieben.

import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  liesPflichtNormgeber,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  escapeXML,
  isoZeitstempel,
  liesXmlWurzel,
  optionaleXmlAttribut,
  xmlKind,
  xmlKinder,
  xmlText,
} from '@/lib/utils/xmlVerarbeitung';
import type { Gesetzeskurzbefehl } from './gesetzeskurzbefehlSpeicher';

export interface GesetzeskurzbefehlDateiEintrag {
  gesetz: Gesetzesreferenz;
  taste: string;
  primaer: boolean;
  sekundaer: boolean;
  shift: boolean;
  alt: boolean;
}

export function zuDateiFormat(
  k: Gesetzeskurzbefehl,
  istMac: boolean,
  gesetz: Gesetzesreferenz,
): GesetzeskurzbefehlDateiEintrag {
  return {
    gesetz,
    taste: k.taste,
    primaer: istMac ? k.meta : k.ctrl,
    sekundaer: istMac ? k.ctrl : k.meta,
    shift: k.shift,
    alt: k.alt,
  };
}

export function ausDateiFormat(
  e: GesetzeskurzbefehlDateiEintrag,
  istMac: boolean,
): Gesetzeskurzbefehl {
  return {
    taste: e.taste,
    meta: istMac ? e.primaer : e.sekundaer,
    ctrl: istMac ? e.sekundaer : e.primaer,
    shift: e.shift,
    alt: e.alt,
  };
}

export function baueGesetzeskurzbefehleXML(
  alle: Record<string, GesetzeskurzbefehlDateiEintrag>,
): string {
  const zeilen = Object.entries(alle)
    .map(([, e]) =>
      [
        '        <gesetzeskurzbefehl>',
        `            <gesetz${optionaleXmlAttribut('normgeber', e.gesetz.normgeber)}>${escapeXML(e.gesetz.kurztitel)}</gesetz>`,
        `            <taste${optionaleXmlAttribut('primaer', e.primaer ? 'true' : undefined)}${optionaleXmlAttribut('sekundaer', e.sekundaer ? 'true' : undefined)}${optionaleXmlAttribut('shift', e.shift ? 'true' : undefined)}${optionaleXmlAttribut('alt', e.alt ? 'true' : undefined)}>${escapeXML(e.taste)}</taste>`,
        '        </gesetzeskurzbefehl>',
      ].join('\n'),
    )
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gesetzeskurzbefehle version="1">',
    '    <infos>',
    `        <verarbeitungszeit>${isoZeitstempel(new Date())}</verarbeitungszeit>`,
    '    </infos>',
    '    <inhalt>',
    zeilen,
    '    </inhalt>',
    '</gesetzeskurzbefehle>',
  ].join('\n');
}

/** Liest die Einträge aus dem XML-Text. Einträge ohne Normgeber werden
 *  übersprungen; normgeberFehlt meldet, ob das vorkam. */
export function liesDateiEintraegeAusXML(xml: string): {
  eintraege: Record<string, GesetzeskurzbefehlDateiEintrag>;
  normgeberFehlt: boolean;
} {
  const eintraege: Record<string, GesetzeskurzbefehlDateiEintrag> = {};
  const inhalt = xmlKind(liesXmlWurzel(xml, 'gesetzeskurzbefehle'), 'inhalt');
  let normgeberFehlt = false;
  for (const el of xmlKinder(inhalt, 'gesetzeskurzbefehl')) {
    if (!xmlKind(el, 'gesetz')?.hasAttribute('normgeber')) {
      normgeberFehlt = true;
      continue;
    }
    const gesetz = xmlText(el, 'gesetz')?.trim();
    const referenz = {
      kurztitel: gesetz ?? '',
      normgeber: liesPflichtNormgeber(
        xmlKind(el, 'gesetz')?.getAttribute('normgeber') ?? undefined,
      ),
    };
    const tasteElement = xmlKind(el, 'taste');
    const taste = tasteElement?.textContent ?? undefined;
    if (gesetz && taste !== undefined) {
      eintraege[gesetzesreferenzSchluessel(referenz)] = {
        gesetz: referenz,
        taste,
        primaer: tasteElement?.getAttribute('primaer') === 'true',
        sekundaer: tasteElement?.getAttribute('sekundaer') === 'true',
        shift: tasteElement?.getAttribute('shift') === 'true',
        alt: tasteElement?.getAttribute('alt') === 'true',
      };
    }
  }
  return { eintraege, normgeberFehlt };
}
