// Verbindlicher XML-Vertrag des Datenbankindex und seiner Gesetzes- und Importindexangebote.
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  hatImportindex,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { leseKanonischenZeitstempel, xmlBaum, type Knoten } from './datenbankXmlBaum';
import { datenbankGesetzespfad, EU_FASSUNGEN } from './datenbankpfade';

interface Bestaetigungszeiten {
  letzteNeuerung: Date;
  quellabrufzeit: Date;
}

export type DatenbankangebotEU = Bestaetigungszeiten &
  (
    | { fassung: 'original'; stichtag?: never }
    | { fassung: Exclude<EuFassung, 'original'>; stichtag: string }
  );

type Datenbankgesetz = { kurztitel: string } & (
  | ({ normgeber: Exclude<ImportindexKategorie, typeof NORMGEBER_EU> } & Bestaetigungszeiten)
  | { normgeber: typeof NORMGEBER_EU; angebote: readonly DatenbankangebotEU[] }
);

type Datenbankimportindex = { normgeber: ImportindexKategorie } & Bestaetigungszeiten;

export interface Datenbankindex {
  verarbeitungszeit: Date;
  gesetze: readonly Datenbankgesetz[];
  importindizes: readonly Datenbankimportindex[];
}

export class DatenbankindexVersionFehler extends Error {
  constructor(version: string | undefined) {
    super(`Datenbankindex: Schemaversion ${version ?? 'fehlt'} (erwartet: 1).`);
    this.name = 'DatenbankindexVersionFehler';
  }
}

function fehler(meldung: string): never {
  throw new Error(`Datenbankindex: ${meldung}`);
}

function pruefeStruktur(knoten: Knoten, kinder: string[], attribute: string[] = []): void {
  if (knoten.zeicheninhalt.trim() || knoten.kinder.some((kind) => !kinder.includes(kind.name))) {
    fehler(`Unerlaubter Inhalt in <${knoten.name}>.`);
  }
  if (Object.keys(knoten.attribute).some((name) => !attribute.includes(name))) {
    fehler(`Unerlaubte Attribute in <${knoten.name}>.`);
  }
}

function einzeln(knoten: Knoten, name: string): Knoten {
  const treffer = knoten.kinder.filter((kind) => kind.name === name);
  if (treffer.length !== 1 || !treffer[0]) {
    fehler(`<${name}> muss genau einmal in <${knoten.name}> stehen.`);
  }
  return treffer[0];
}

function text(knoten: Knoten, name: string): string {
  const element = einzeln(knoten, name);
  if (
    element.kinder.length ||
    Object.keys(element.attribute).length ||
    !element.zeicheninhalt.trim()
  ) {
    fehler(`<${name}> muss nichtleeren Text enthalten.`);
  }
  return element.zeicheninhalt;
}

function normgeber(knoten: Knoten): ImportindexKategorie {
  const wert = text(knoten, 'normgeber');
  if (!hatImportindex(wert)) fehler(`Unzulässiger Normgeber: ${wert}.`);
  return wert;
}

function zeitpunkt(knoten: Knoten, name: string, jetzt: Date): Date {
  const wert = text(knoten, name);
  const datum = leseKanonischenZeitstempel(wert);
  if (!datum || !(datum <= jetzt))
    fehler(`<${name}> ist kein gültiger UTC-Zeitstempel bis zum Prüfzeitpunkt: ${wert}.`);
  return datum;
}

const ZEITFELDER = ['letzteNeuerung', 'quellabrufzeit'];

function bestaetigungszeiten(knoten: Knoten, jetzt: Date): Bestaetigungszeiten {
  const letzteNeuerung = zeitpunkt(knoten, 'letzteNeuerung', jetzt);
  const quellabrufzeit = zeitpunkt(knoten, 'quellabrufzeit', jetzt);
  if (letzteNeuerung > quellabrufzeit) fehler('Die letzte Neuerung liegt nach der Quellabrufzeit.');
  return { letzteNeuerung, quellabrufzeit };
}

function leseAngebot(knoten: Knoten, jetzt: Date): DatenbankangebotEU {
  pruefeStruktur(knoten, ZEITFELDER, ['fassung', 'stichtag']);
  const { fassung, stichtag } = knoten.attribute;
  const variante = EU_FASSUNGEN.find((wert) => wert === fassung);
  if (!variante) fehler(`Unzulässiges EU-Fassungsangebot: ${fassung ?? 'fehlt'}.`);
  const zeiten = bestaetigungszeiten(knoten, jetzt);
  if (variante === 'original' && stichtag === undefined) return { fassung: variante, ...zeiten };
  if (variante !== 'original' && stichtag) {
    const datum = leseKanonischenZeitstempel(`${stichtag}T00:00:00Z`);
    if (datum && datum <= jetzt) return { fassung: variante, stichtag, ...zeiten };
  }
  return fehler(`Unzulässiger Stichtag für ${variante}: ${stichtag ?? 'fehlt'}.`);
}

function leseGesetz(knoten: Knoten, jetzt: Date): Datenbankgesetz {
  const kurztitel = text(knoten, 'kurztitel').trim();
  const gesetzNormgeber = normgeber(knoten);
  if (gesetzNormgeber === NORMGEBER_EU) {
    pruefeStruktur(knoten, ['kurztitel', 'normgeber', 'angebot']);
    const angebote = knoten.kinder
      .filter(({ name }) => name === 'angebot')
      .map((kind) => leseAngebot(kind, jetzt));
    if (!angebote.length) fehler(`Kein EU-Fassungsangebot für ${kurztitel}.`);
    return { kurztitel, normgeber: gesetzNormgeber, angebote };
  }
  pruefeStruktur(knoten, ['kurztitel', 'normgeber', ...ZEITFELDER]);
  return { kurztitel, normgeber: gesetzNormgeber, ...bestaetigungszeiten(knoten, jetzt) };
}

function pruefeEindeutigkeit(index: Datenbankindex): void {
  const referenzen = new Set<string>();
  const pfade = new Set<string>();
  for (const gesetz of index.gesetze) {
    const schluessel = gesetzesreferenzSchluessel(gesetz);
    if (referenzen.has(schluessel))
      fehler(`Doppelte Gesetzesreferenz: ${gesetz.normgeber} / ${gesetz.kurztitel}.`);
    referenzen.add(schluessel);
    const varianten =
      gesetz.normgeber === NORMGEBER_EU
        ? gesetz.angebote.map(({ fassung }) => fassung)
        : [undefined];
    for (const fassung of varianten) {
      const pfad = datenbankGesetzespfad(gesetz.normgeber, gesetz.kurztitel, fassung);
      const vergleichspfad = kurztitelVergleichsform(pfad);
      if (pfade.has(vergleichspfad)) fehler(`Doppelter Dateipfad: ${pfad}.`);
      pfade.add(vergleichspfad);
    }
  }
  const normgeber = index.importindizes.map((eintrag) => eintrag.normgeber);
  if (new Set(normgeber).size !== normgeber.length) fehler('Doppelter Importindex-Normgeber.');
}

/** Liest genau einen vollständigen Index; der Prüfzeitpunkt bestimmt die Obergrenze für Datumsangaben. */
export function leseDatenbankindex(xml: string, jetzt: Date): Datenbankindex {
  const wurzel = xmlBaum(xml, 'Datenbankindex');
  if (wurzel.name !== 'datenbankindex') fehler('Wurzelelement <datenbankindex> fehlt.');
  if (wurzel.attribute.version !== '1')
    throw new DatenbankindexVersionFehler(wurzel.attribute.version);
  pruefeStruktur(wurzel, ['infos', 'inhalt'], ['version']);
  const infos = einzeln(wurzel, 'infos');
  const inhalt = einzeln(wurzel, 'inhalt');
  pruefeStruktur(infos, ['verarbeitungszeit']);
  pruefeStruktur(inhalt, ['gesetz', 'importindex']);
  const verarbeitungszeit = zeitpunkt(infos, 'verarbeitungszeit', jetzt);
  const gesetze: Datenbankgesetz[] = [];
  const importindizes: Datenbankimportindex[] = [];
  for (const knoten of inhalt.kinder) {
    if (knoten.name === 'gesetz') {
      gesetze.push(leseGesetz(knoten, jetzt));
    } else {
      pruefeStruktur(knoten, ['normgeber', ...ZEITFELDER]);
      importindizes.push({ normgeber: normgeber(knoten), ...bestaetigungszeiten(knoten, jetzt) });
    }
  }
  const index = { verarbeitungszeit, gesetze, importindizes };
  pruefeEindeutigkeit(index);
  return index;
}
