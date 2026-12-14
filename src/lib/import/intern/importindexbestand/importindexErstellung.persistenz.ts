// importindexErstellung.persistenz.ts
// Bestätigt Abrufzeit, Inhaltsstand und Herkunft beim Schreiben des lokalen Importindex.
import { importindexFachinhalt, importindexXmlFuerReferenzen } from './importindexInhalt';
import { vergleicheDatenbankzeiten } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { meldeImportindexGeschrieben } from './importindexAenderung';

import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { SaxesParser } from 'saxes';
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import {
  sicherstelleOrdner,
  appDatenLesen,
  appDatenImportindexExistiert,
  appDatenSchreiben,
} from '@/lib/persistenz/kern/kern.index';

import {
  validiereImportindex,
  validiereCloudImportindex,
  pruefeVorhandenenImportindex,
  dateinameFuerKategorie,
} from './importindexValidierung';
import type { ImportindexHerkunft } from './importindexVertrag.types';
import { mitImportindexSchreibabschnitt } from './importindexSchreibkoordination';

type Zeitstempelfeld = 'quellabrufzeit' | 'letzteNeuerung';

/** Bestimmt nur den direkten Zeitstempel unter infos. SAX-Positionen erlauben
 *  die Änderung, ohne andere Inhalte, Attribute oder die Formatierung anzufassen. */
function zeitstempelBereich(
  xml: string,
  feld: Zeitstempelfeld,
): { start: number; inhaltStart: number; inhaltEnde: number } | null {
  const parser = new SaxesParser({ xmlns: true });
  const pfad: string[] = [];
  let start = 0;
  let inhaltStart = 0;
  let zeitStart = 0;
  let bereich: ReturnType<typeof zeitstempelBereich> = null;
  parser.on('opentagstart', () => {
    start = xml.lastIndexOf('<', parser.position - 1);
  });
  parser.on('opentag', (tag) => {
    pfad.push(tag.name);
    if (pfad.join('/') === `importindex/infos/${feld}`) {
      inhaltStart = parser.position;
      zeitStart = start;
    }
  });
  parser.on('closetag', () => {
    if (pfad.join('/') === `importindex/infos/${feld}` && !bereich) {
      bereich = {
        start: zeitStart,
        inhaltStart,
        inhaltEnde: xml.lastIndexOf('</', parser.position - 1),
      };
    }
    pfad.pop();
  });
  // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: zeitstempelBereich liest Importindex-XML mit SaxesParser für originale Zeichenpositionen; importindexErstellung.persistenz.test.ts prüft Metadaten und Persistenz.
  parser.write(xml).close();
  return bereich;
}

function mitZeitstempel(xml: string, feld: Zeitstempelfeld, zeit: string): string {
  const bereich = zeitstempelBereich(xml, feld);
  if (!bereich) throw new Error(`Fehlender Importindex-Zeitstempel: ${feld}`);
  return xml.slice(0, bereich.inhaltStart) + zeit + xml.slice(bereich.inhaltEnde);
}

/** AppData-Unterordner für die Importindizes und die BW-Vorversionssicherung. */
export function importindexAppDataPfad(dateiname: string): string {
  return `importindizes/${dateiname}`;
}

/** Meldet nur bei bestätigtem Fehlen einen leeren Bestand. */
export async function leseImportindexRohbestand(pfad: string): Promise<string | null> {
  try {
    return await appDatenLesen(pfad);
  } catch (ursache) {
    if ((await appDatenImportindexExistiert(pfad)) !== false) throw ursache;
    return null;
  }
}

export function setzeHerkunft(xml: string, herkunft: ImportindexHerkunft): string {
  const bereich = zeitstempelBereich(xml, 'letzteNeuerung');
  if (!bereich) return xml;
  const tag = xml.slice(bereich.start, bereich.inhaltStart);
  let gefunden = false;
  let angepasst = tag.replace(
    /(\s+)([^\s=/>]+)(\s*=\s*)(["'])(.*?)\4/gs,
    (attribut, abstand: string, name: string, gleich: string) => {
      if (name !== 'herkunft') return attribut;
      gefunden = true;
      return `${abstand}${name}${gleich}"${herkunft}"`;
    },
  );
  if (!gefunden) angepasst = angepasst.replace(/>$/, ` herkunft="${herkunft}">`);
  return xml.slice(0, bereich.start) + angepasst + xml.slice(bereich.inhaltStart);
}

/** Optionen werden innerhalb der Koordination vor dem ersten Backup/Schreiben geprüft. */
export interface ImportindexSpeicherOptionen {
  sichereVorherigeVersion?: boolean;
  erwarteterBestand?: string | null;
  pruefeAbbruch?: () => boolean;
  beginneSpeichern?: () => void;
}

export async function speichereImportindexAktualisierung(
  kategorie: ImportindexKategorie,
  xml: string,
  abrufbeginn: Date,
  optionen?: ImportindexSpeicherOptionen,
): Promise<{ unveraendert: boolean }> {
  const kandidat = validiereImportindex(xml, kategorie);
  const abrufzeit = isoZeitstempel(abrufbeginn);
  return mitImportindexSchreibabschnitt(kategorie, async (token) => {
    const dateiname = dateinameFuerKategorie(kategorie);
    const vorherigesXml = await leseImportindexRohbestand(importindexAppDataPfad(dateiname));
    if (optionen?.pruefeAbbruch?.()) throw new Error('Indexaktualisierung abgebrochen.');
    if (
      optionen &&
      'erwarteterBestand' in optionen &&
      vorherigesXml !== optionen.erwarteterBestand
    ) {
      throw new Error(
        'Der Importindex wurde während der Vorbereitung verändert. Bitte den Abgleich erneut starten.',
      );
    }
    const bestand = pruefeVorhandenenImportindex(vorherigesXml, kategorie);
    if (bestand && bestand.quellabrufzeit > new Date(abrufzeit)) {
      throw new Error('Seit Abrufbeginn liegt ein neuerer Importindex vor.');
    }

    const unveraendert =
      bestand !== undefined &&
      importindexFachinhalt(bestand.doc) === importindexFachinhalt(kandidat.doc);
    const basis =
      unveraendert && vorherigesXml !== null
        ? vorherigesXml
        : mitZeitstempel(xml, 'letzteNeuerung', abrufzeit);
    const aktualisiert = setzeHerkunft(
      mitZeitstempel(basis, 'quellabrufzeit', abrufzeit),
      'nutzer',
    );
    validiereImportindex(aktualisiert, kategorie);
    if (optionen?.pruefeAbbruch?.()) throw new Error('Indexaktualisierung abgebrochen.');
    optionen?.beginneSpeichern?.();
    await sicherstelleOrdner('importindizes');
    if (optionen?.sichereVorherigeVersion && !unveraendert && vorherigesXml !== null) {
      await appDatenSchreiben(
        importindexAppDataPfad(`${dateiname}.vorherige-version`),
        vorherigesXml,
      );
    }
    await appDatenSchreiben(importindexAppDataPfad(dateiname), aktualisiert, token);
    meldeImportindexGeschrieben(kategorie, !unveraendert);
    return { unveraendert };
  });
}

/** Bestätigte Zeiten eines Datenbankangebots; xml ist die geladene Cloud-Datei ohne Q. */
export interface DatenbankImportindexstand {
  quellabrufzeit: Date;
  letzteNeuerung: Date;
  xml?: string;
}

/** ueberholt: Der Bestand hat sich seit der Entscheidung für den Download geändert. */
export type DatenbankImportindexUebernahme =
  | {
      art: 'nichtErforderlich' | 'bestaetigt' | 'aktualisiert' | 'ungueltigesAngebot' | 'ueberholt';
    }
  | { art: 'downloadErforderlich'; rohbestand: string | null };

interface DatenbankUebernahmeOptionen {
  /** Rohbestand aus downloadErforderlich; jede zwischenzeitliche Schreibung gewinnt. */
  erwarteterBestand?: string | null;
  pruefeAbbruch?: () => boolean;
}

/** Entscheidet unter dem appweiten Schreibabschnitt anhand des aktuellen Bestands nach
 * der Zeitmatrix. Ohne geladene Datei wird nur eine Bestätigung bei gleicher N
 * geschrieben, sonst downloadErforderlich gemeldet. Gleicher Fachinhalt gleicht
 * nur Q/N und Herkunft an. Wirft bei Lese-, Format- oder Schreibfehlern. */
export function uebernehmeDatenbankImportindex(
  kategorie: ImportindexKategorie,
  angebot: DatenbankImportindexstand & { xml: string },
  optionen?: DatenbankUebernahmeOptionen,
): Promise<Exclude<DatenbankImportindexUebernahme, { art: 'downloadErforderlich' }>>;
export function uebernehmeDatenbankImportindex(
  kategorie: ImportindexKategorie,
  angebot: DatenbankImportindexstand,
  optionen?: DatenbankUebernahmeOptionen,
): Promise<DatenbankImportindexUebernahme>;
export async function uebernehmeDatenbankImportindex(
  kategorie: ImportindexKategorie,
  angebot: DatenbankImportindexstand,
  { erwarteterBestand, pruefeAbbruch }: DatenbankUebernahmeOptionen = {},
): Promise<DatenbankImportindexUebernahme> {
  const kandidat = angebot.xml === undefined ? undefined : cloudAlsLokal(kategorie, angebot.xml);
  return mitImportindexSchreibabschnitt(kategorie, async (token) => {
    const pfad = importindexAppDataPfad(dateinameFuerKategorie(kategorie));
    const vorherigesXml = await leseImportindexRohbestand(pfad);
    if (erwarteterBestand !== undefined && vorherigesXml !== erwarteterBestand)
      return { art: 'ueberholt' };
    const bestand = pruefeVorhandenenImportindex(vorherigesXml, kategorie);
    const entscheidung = vergleicheDatenbankzeiten(bestand ?? {}, angebot);
    if (entscheidung === 'keineUebernahme') return { art: 'nichtErforderlich' };
    if (entscheidung === 'ungueltigesAngebot') return { art: entscheidung };
    const unveraendert =
      bestand !== undefined &&
      (entscheidung === 'bestaetigen' ||
        (kandidat !== undefined &&
          importindexFachinhalt(bestand.doc) === importindexFachinhalt(kandidat.doc)));
    const basis = unveraendert ? vorherigesXml : kandidat?.xml;
    if (basis === undefined || basis === null)
      return { art: 'downloadErforderlich', rohbestand: vorherigesXml };
    const aktualisiert = setzeHerkunft(
      mitZeitstempel(
        mitZeitstempel(basis, 'letzteNeuerung', isoZeitstempel(angebot.letzteNeuerung)),
        'quellabrufzeit',
        isoZeitstempel(angebot.quellabrufzeit),
      ),
      'datenbank',
    );
    validiereImportindex(aktualisiert, kategorie);
    if (pruefeAbbruch?.()) throw new Error('Indexabgleich abgebrochen.');
    await sicherstelleOrdner('importindizes');
    await appDatenSchreiben(pfad, aktualisiert, token);
    meldeImportindexGeschrieben(kategorie, !unveraendert);
    return { art: unveraendert ? 'bestaetigt' : 'aktualisiert' };
  });
}

function cloudAlsLokal(kategorie: ImportindexKategorie, xml: string) {
  validiereCloudImportindex(xml, kategorie);
  const lokal = importindexXmlFuerReferenzen(xml);
  return { xml: lokal, doc: validiereImportindex(lokal, kategorie).doc };
}
