// Liest das Einstellungen-Format einschließlich Struktur, Herkunft und bekannten Wertebereichen.
import { SaxesParser, type SaxesTagNS } from 'saxes';
import { istEinstellungswertGueltig } from './einstellungswerte';
import { istEinstellungstag } from './einstellungenZuordnung';
import type { Plattformart } from '@/lib/plattform/plattformart';

import { istSchemaDatum } from '@/lib/utils/xmlVerarbeitung';

const NORMALISIERTER_TEXT = (text: string) =>
  text.replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '');

function istAuswahlwertGueltig(tag: string | undefined, text: string): boolean {
  const wert = NORMALISIERTER_TEXT(text);
  switch (tag) {
    case 'nachbereitungBeiImport':
      return (
        wert === 'aus' || wert === 'verweise' || wert === 'saetze' || wert === 'saetze-und-verweise'
      );
    case 'euFassung':
      return (
        wert === 'original' ||
        wert === 'konsolidiert' ||
        wert === 'konsolidiert-mit-erwaegungsgruenden'
      );
    case 'euDurchfuehrungsaktSuche':
    case 'seitenleistenTastenkuerzel':
    case 'appUpdatesAutomatischSuchen':
      return wert === 'true' || wert === 'false';
    case undefined:
    default:
      return true;
  }
}

function hatUnerlaubteAuswahlattribute(tag: SaxesTagNS): boolean {
  return (
    [
      'nachbereitungBeiImport',
      'euFassung',
      'euDurchfuehrungsaktSuche',
      'appUpdatesAutomatischSuchen',
      'seitenleistenGroesse',
      'seitenleisteLinks',
      'tastaturModus',
    ].includes(tag.local) &&
    Object.values(tag.attributes).some((attr) => attr.uri !== 'http://www.w3.org/2000/xmlns/')
  );
}

function istBekanntesEinstellungselement(tag: SaxesTagNS): boolean {
  return tag.uri === '' && (tag.local === 'verarbeitungszeit' || istEinstellungstag(tag.local));
}

function liesHerkunft(tag: SaxesTagNS): Plattformart | undefined {
  if (
    tag.local !== 'einstellungen' ||
    tag.uri !== '' ||
    NORMALISIERTER_TEXT(tag.attributes.version?.value ?? '') !== '1'
  )
    return undefined;
  const herkunft = tag.attributes.plattform?.value;
  return herkunft === 'desktop' || herkunft === 'mobile' ? herkunft : undefined;
}

/** Ausschließlich der bestehende Einstellungen-Vertrag, kein allgemeiner
 * Schema-Validator. saxes prüft Wohlgeformtheit und Namensräume strikt;
 * unbekannte Erweiterungselemente dürfen beliebigen gemischten Inhalt haben.
 * Der Backup-Vertrag erlaubt XML ausschließlich ohne DTD. */
export function liesEinstellungenXML(xml: string): {
  plattform: Plattformart;
  werte: ReadonlyMap<string, string>;
} | null {
  let plattform: Plattformart | undefined;
  const werte = new Map<string, string>();
  let tiefe = 0;
  let gueltig = true;
  let bekanntesKind: string | undefined;
  let text = '';
  const gesehen = new Set<string>();
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => {
    gueltig = false;
  });
  parser.on('opentag', (tag) => {
    if (tiefe === 0) {
      plattform = liesHerkunft(tag);
    } else if (tiefe === 1) {
      bekanntesKind = istBekanntesEinstellungselement(tag) ? tag.local : undefined;
      text = '';
      if (bekanntesKind) {
        if (gesehen.has(bekanntesKind)) gueltig = false;
        gesehen.add(bekanntesKind);
        if (hatUnerlaubteAuswahlattribute(tag)) gueltig = false;
      }
    } else if (bekanntesKind) gueltig = false;
    tiefe += 1;
  });
  const leseText = (inhalt: string) => {
    if (tiefe === 1 && /[^ \t\r\n]/.test(inhalt)) gueltig = false;
    if (tiefe === 2) text += inhalt;
  };
  parser.on('text', leseText);
  parser.on('cdata', leseText);
  parser.on('closetag', () => {
    if (tiefe === 2) {
      if (bekanntesKind && bekanntesKind !== 'verarbeitungszeit') werte.set(bekanntesKind, text);
      if (bekanntesKind === 'verarbeitungszeit' && !istSchemaDatum(text)) gueltig = false;
      if (!istAuswahlwertGueltig(bekanntesKind, text)) gueltig = false;
      if (bekanntesKind && plattform && !istEinstellungswertGueltig(bekanntesKind, text, plattform))
        gueltig = false;
      bekanntesKind = undefined;
    }
    tiefe -= 1;
  });
  try {
    // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: SaxesParser prüft Einstellungen-XML; einstellungenBackup.schemaAbgleich.test.ts vergleicht dieselben Fälle mit RelaxNG.
    parser.write(xml).close();
    return gueltig && plattform && gesehen.has('verarbeitungszeit') ? { plattform, werte } : null;
  } catch {
    return null;
  }
}
