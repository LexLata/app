// Liest und validiert die kuratierte Gesetzesliste für Entwicklerlauf und Datenbank.
import {
  hatImportindex,
  IMPORTINDEX_KATEGORIEN,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { kurztitelDateiname } from '@/lib/domain/gesetz/gesetzDateinamenKodierung';
import { leseKanonischenZeitstempel, xmlBaum, type Knoten } from './datenbankXmlBaum';

type GrundbestandGesetze = Partial<Record<ImportindexKategorie, string[]>>;

export interface Grundbestand {
  /** Letzte inhaltliche Änderung der von Hand gepflegten Liste. */
  geaendert: Date;
  /** Fehlt ein Normgeber, wird er nicht verarbeitet. Reihenfolge wie in der Datei. */
  gesetze: GrundbestandGesetze;
}

class GrundbestandFormatFehler extends Error {
  constructor(ursache: string) {
    super(`Ungültiger Grundbestand: ${ursache}`);
    this.name = 'GrundbestandFormatFehler';
  }
}

function einziges(eltern: Knoten, name: string): Knoten {
  const treffer = eltern.kinder.filter((k) => k.name === name);
  const [einzig] = treffer;
  if (treffer.length !== 1 || !einzig)
    throw new GrundbestandFormatFehler(
      `<${name}> muss genau einmal in <${eltern.name}> stehen (gefunden: ${treffer.length}).`,
    );
  return einzig;
}

/** Strenge Prüfung ohne Teilübernahme: jeder Verstoß verwirft die ganze Liste. */
export function leseGrundbestand(xml: string): Grundbestand {
  const wurzel = xmlBaum(xml, 'Grundbestand');
  if (wurzel.name !== 'grundbestand')
    throw new GrundbestandFormatFehler(
      `Wurzelelement muss <grundbestand> sein, nicht <${wurzel.name}>.`,
    );
  const { version } = wurzel.attribute;
  if (version === undefined) throw new GrundbestandFormatFehler('Attribut version fehlt.');
  if (version !== '1')
    throw new GrundbestandFormatFehler(`Version ${version} wird nicht unterstützt (erwartet: 1).`);
  for (const kind of wurzel.kinder) {
    if (kind.name !== 'infos' && kind.name !== 'inhalt')
      throw new GrundbestandFormatFehler(`Unbekanntes Element <${kind.name}> in <grundbestand>.`);
  }
  pruefeKnoten(wurzel, ['version']);
  const infos = einziges(wurzel, 'infos');
  pruefeKnoten(infos);
  const geaendertKnoten = einziges(infos, 'geaendert');
  pruefeKnoten(geaendertKnoten, [], true);
  const zeitText = geaendertKnoten.zeicheninhalt.trim();
  const geaendert = leseKanonischenZeitstempel(zeitText);
  if (!geaendert)
    throw new GrundbestandFormatFehler(
      `<geaendert> „${zeitText}“ ist kein UTC-Zeitstempel der Form JJJJ-MM-TTThh:mm:ssZ.`,
    );
  const gesetze: GrundbestandGesetze = {};
  const inhalt = einziges(wurzel, 'inhalt');
  pruefeKnoten(inhalt);
  for (const gruppe of inhalt.kinder) {
    const normgeber = gruppe.name;
    if (!hatImportindex(normgeber))
      throw new GrundbestandFormatFehler(
        `Unbekanntes Normgeberelement <${gruppe.name}>; zulässig: ${IMPORTINDEX_KATEGORIEN.join(', ')}.`,
      );
    if (gesetze[normgeber])
      throw new GrundbestandFormatFehler(`Normgeberelement <${gruppe.name}> steht mehrfach.`);
    pruefeKnoten(gruppe);
    gesetze[normgeber] = leseGesetze(gruppe);
  }
  return { geaendert, gesetze };
}

function leseGesetze(gruppe: Knoten): string[] {
  const gesehen = new Set<string>();
  const dateinamen = new Set<string>();
  return gruppe.kinder.map((gesetz) => {
    if (gesetz.name !== 'gesetz')
      throw new GrundbestandFormatFehler(
        `Unbekanntes Element <${gesetz.name}> in <${gruppe.name}>.`,
      );
    pruefeKnoten(gesetz, [], true);
    const kurztitel = gesetz.zeicheninhalt.trim();
    if (!kurztitel) throw new GrundbestandFormatFehler(`Leerer Kurztitel in <${gruppe.name}>.`);
    const schluessel = kurztitelVergleichsform(kurztitel);
    if (gesehen.has(schluessel))
      throw new GrundbestandFormatFehler(`Doppelter Kurztitel in <${gruppe.name}>: ${kurztitel}.`);
    gesehen.add(schluessel);
    const dateiname = kurztitelVergleichsform(kurztitelDateiname(kurztitel));
    if (dateinamen.has(dateiname))
      throw new GrundbestandFormatFehler(`Doppelter Dateiname in <${gruppe.name}>: ${kurztitel}.`);
    dateinamen.add(dateiname);
    return kurztitel;
  });
}

function pruefeKnoten(knoten: Knoten, attribute: string[] = [], text = false): void {
  if (
    Object.keys(knoten.attribute).some((name) => !attribute.includes(name)) ||
    (text ? knoten.kinder.length > 0 : knoten.zeicheninhalt.trim() !== '')
  ) {
    throw new GrundbestandFormatFehler(`Unerlaubte Angaben in <${knoten.name}>.`);
  }
}
