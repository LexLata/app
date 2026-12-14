// importindexValidierung.ts
// Gemeinsame strikte Formatprüfung vor Lesen und Installation eines Importindex.
import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { SaxesParser } from 'saxes';
import { leseGesetzZeitstempel } from '@/lib/domain/gesetz/gesetzInfos';
import { isoZeitstempel, xmlKind, xmlKinder } from '@/lib/utils/xmlVerarbeitung';
import type {
  ImportindexHerkunft,
  ImportindexKategorie,
  ImportindexSucheEintrag,
} from './importindexVertrag.types';

export class ImportindexFormatFehler extends Error {
  constructor(
    ursache = 'Format, Normgeber oder Zeitstempel sind ungültig.',
    optionen?: ErrorOptions,
  ) {
    super(
      `Ungültiges Importindex-XML: ${ursache} Bitte den Importindex wiederherstellen oder aktualisieren.`,
      optionen,
    );
    this.name = 'ImportindexFormatFehler';
  }
}

export function kategorieFuerDateiname(dateiname: string): ImportindexKategorie {
  if (dateiname === 'de-bund.xml') return NORMGEBER_DE_BUND;
  if (dateiname === 'de-bw.xml') return NORMGEBER_DE_BW;
  if (dateiname === 'eu.xml') return NORMGEBER_EU;
  throw new ImportindexFormatFehler('Unbekannter Importindexdateiname.');
}

export function dateinameFuerKategorie(kategorie: ImportindexKategorie): string {
  return `${kategorie}.xml`;
}

function verbieteAltesLinkFeld(inhalt: Element | undefined) {
  for (const gesetz of xmlKinder(inhalt, 'gesetz')) {
    if (xmlKinder(gesetz, 'link').length > 0)
      throw new ImportindexFormatFehler('Gesetz enthält das frühere Feld link statt abrufkennung.');
  }
}

function istHerkunft(wert: string): wert is ImportindexHerkunft {
  return wert === 'standard' || wert === 'nutzer' || wert === 'datenbank';
}

function validiereImportindexFormat(
  xml: string,
  erwartet: ImportindexKategorie | undefined,
  cloud: boolean,
) {
  try {
    // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: validiereImportindex prüft Importindex-XML auf Wohlgeformtheit ohne Anzeige; importindexValidierung.test.ts prüft ungültiges und gültiges XML.
    new SaxesParser({ xmlns: true }).write(xml).close();
  } catch {
    throw new ImportindexFormatFehler('XML ist nicht wohlgeformt.');
  }
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (root?.tagName !== 'importindex' || root.getAttribute('version') !== '1') {
    throw new ImportindexFormatFehler('Root oder Schemaversion stimmen nicht.');
  }
  const direkt = (name: string) => Array.from(root.children).filter((el) => el.tagName === name);
  const infos = direkt('infos');
  const normgeber = infos.length === 1 ? xmlKinder(infos[0], 'normgeber') : [];
  const datenquellen = infos.length === 1 ? xmlKinder(infos[0], 'datenquelle') : [];
  const abrufe = xmlKinder(infos[0], 'quellabrufzeit');
  const neuerungen = xmlKinder(infos[0], 'letzteNeuerung');
  const [q] = abrufe;
  const [n] = neuerungen;
  if (
    direkt('inhalt').length !== 1 ||
    normgeber.length !== 1 ||
    datenquellen.length !== 1 ||
    abrufe.length !== (cloud ? 0 : 1) ||
    !n ||
    neuerungen.length !== 1 ||
    xmlKinder(infos[0], 'verarbeitungszeit').length > 0
  ) {
    throw new ImportindexFormatFehler(
      cloud
        ? 'Die Cloud-Datei erfordert Inhalt, Normgeber, Datenquelle und letzte Neuerung ohne Quellabrufzeit.'
        : 'Inhalt und Infos müssen direkt und eindeutig vorliegen; Normgeber, Datenquelle, Quellabrufzeit und letzte Neuerung direkt und eindeutig in Infos.',
    );
  }
  verbieteAltesLinkFeld(direkt('inhalt')[0]);
  const code = normgeber[0]?.textContent?.trim();
  const kategorie: ImportindexKategorie | null =
    code === NORMGEBER_DE_BUND || code === NORMGEBER_DE_BW || code === NORMGEBER_EU ? code : null;
  const quellabrufzeit = leseGesetzZeitstempel(q?.textContent?.trim());
  const letzteNeuerung = leseGesetzZeitstempel(n.textContent?.trim());
  const herkunft = n.getAttribute('herkunft') ?? 'nutzer';
  if (
    !kategorie ||
    (cloud &&
      (doc.doctype ||
        root.getAttribute('xmlns') ||
        normgeber[0]?.children.length ||
        datenquellen[0]?.children.length ||
        datenquellen[0]?.textContent?.trim())) ||
    (erwartet && erwartet !== kategorie) ||
    (!cloud && !quellabrufzeit) ||
    (cloud && n.hasAttribute('herkunft')) ||
    !letzteNeuerung ||
    (quellabrufzeit && letzteNeuerung > quellabrufzeit) ||
    q?.children.length ||
    n.children.length ||
    q?.hasAttribute('herkunft') ||
    !istHerkunft(herkunft)
  )
    throw new ImportindexFormatFehler();
  const bestaetigteHerkunft: ImportindexHerkunft = herkunft;
  return { doc, kategorie, quellabrufzeit, letzteNeuerung, herkunft: bestaetigteHerkunft };
}

export function validiereImportindex(xml: string, erwartet?: ImportindexKategorie) {
  const stand = validiereImportindexFormat(xml, erwartet, false);
  if (!stand.quellabrufzeit) throw new ImportindexFormatFehler();
  return { ...stand, quellabrufzeit: stand.quellabrufzeit };
}

export function validiereCloudImportindex(xml: string, erwartet: ImportindexKategorie) {
  const { doc, letzteNeuerung } = validiereImportindexFormat(xml, erwartet, true);
  const infos = xmlKind(doc.documentElement, 'infos');
  if (xmlKind(infos, 'letzteNeuerung')?.textContent !== isoZeitstempel(letzteNeuerung)) {
    throw new ImportindexFormatFehler(
      'Die letzte Neuerung der Cloud-Datei muss sekundengenau in UTC vorliegen.',
    );
  }
  const gesetze = xmlKinder(xmlKind(doc.documentElement, 'inhalt'), 'gesetz');
  if (
    !gesetze.length ||
    gesetze.some(
      (gesetz) =>
        ['kurztitel', 'abrufkennung'].some((feld) => {
          const werte = xmlKinder(gesetz, feld);
          return (
            werte.length !== 1 || !werte[0]?.textContent?.trim() || werte[0].children.length > 0
          );
        }) ||
        xmlKinder(gesetz, 'langtitel').length !== 1 ||
        xmlKind(gesetz, 'langtitel')?.children.length,
    )
  )
    throw new ImportindexFormatFehler(
      'Die Cloud-Datei muss vollständige Gesetzeseinträge enthalten.',
    );
  return { doc, letzteNeuerung };
}

/** Ein gelesener, aber ungültiger Bestand hat keine bestätigten Metadaten. */
export function pruefeVorhandenenImportindex(xml: string | null, kategorie: ImportindexKategorie) {
  if (xml === null) return undefined;
  try {
    return validiereImportindex(xml, kategorie);
  } catch (ursache) {
    if (!(ursache instanceof ImportindexFormatFehler)) throw ursache;
    return undefined;
  }
}

export function parseImportindex(
  xml: string,
  erwartet?: ImportindexKategorie,
): ImportindexSucheEintrag[] {
  return eintraegeAusImportindex(validiereImportindex(xml, erwartet));
}

/** Extrahiert Einträge aus einem innerhalb desselben Aufrufs geprüften Dokument. */
export function eintraegeAusImportindex({
  doc,
}: ReturnType<typeof validiereImportindex>): ImportindexSucheEintrag[] {
  const eintraege: ImportindexSucheEintrag[] = [];
  for (const el of xmlKinder(xmlKind(doc.documentElement, 'inhalt'), 'gesetz')) {
    const kurztitel = el.querySelector(':scope > kurztitel')?.textContent?.trim() ?? '';
    const langtitel = el.querySelector(':scope > langtitel')?.textContent?.trim() ?? '';
    const abrufkennung = el.querySelector(':scope > abrufkennung')?.textContent?.trim() ?? '';
    if (!kurztitel || !abrufkennung) continue;
    const typ = el.getAttribute('typ');
    eintraege.push({ kurztitel, langtitel, abrufkennung, ...(typ ? { typ } : {}) });
  }
  return eintraege;
}
