// Prüft und schreibt das gemeinsame Staging für Cloud-Importindizes.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import {
  datenbankImportindexpfad,
  schreibeDatenbankindex,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  importindexCloudXml,
  importindexEintragsschluessel,
  importindexFachinhalt,
  importindexXmlFuerReferenzen,
  validiereImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type {
  BundImportindexAbruffehler,
  EuImportindexAbruffehler,
} from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import {
  liesDatenbankbestand,
  pruefeCloudAusgabepfad,
  pruefeSchreibschema,
  schreibeStagingDateien,
  type Datenbankbestand,
} from './cloudBestand';
import { zaehleGemeinsameVorkommen } from './cloudPlausibilitaet';

type Zeitangaben = Pick<
  Datenbankindex['importindizes'][number],
  'quellabrufzeit' | 'letzteNeuerung'
>;

function pruefeImportindexPlausibilitaet(
  alt: string[],
  neu: string[],
  neuAlsMoeglicherweiseEntferntMarkiert?: number,
) {
  const gleicheEintraege = zaehleGemeinsameVorkommen(alt, neu);
  const gruende = [];
  if (10 * Math.abs(neu.length - alt.length) > alt.length) gruende.push('anzahlabweichung');
  if (10 * gleicheEintraege < 7 * Math.max(alt.length, neu.length)) gruende.push('ueberlappung');
  if (10 * (neuAlsMoeglicherweiseEntferntMarkiert ?? 0) > alt.length)
    gruende.push('moeglicherweise-entfernt');
  return {
    gruende,
    anzahlAlt: alt.length,
    anzahlNeu: neu.length,
    gleicheEintraege,
    ...(neuAlsMoeglicherweiseEntferntMarkiert !== undefined && {
      neuAlsMoeglicherweiseEntferntMarkiert,
    }),
  };
}

/** Grundbestandstitel, der im neuen Bundes-Importindex nicht mehr genau eine Abrufkennung hat. */
export interface Grundbestandskonflikt {
  kurztitel: string;
  bisher: string[];
  neu: string[];
}

export interface CloudImportindexAuftrag {
  repository: string;
  bestand: string;
  ausgabe: string;
  abrufen: typeof fetch;
  signal?: AbortSignal;
  /** Im Workflow einmal gelesener und geprüfter Bestand; Einzelläufe lesen ihn selbst. */
  datenbankbestand?: Datenbankbestand;
}

export interface CloudImportindexErgebnis {
  normgeber: ImportindexKategorie;
  art: 'unveraendert' | 'geaendert' | 'neu' | 'auffaellig' | 'fehler';
  alt?: Zeitangaben;
  neu?: Zeitangaben;
  datei?: string;
  /** BW: neue Einträge, deren Dokumentseite nicht gelesen werden konnte; sie fehlen im Index. */
  permalinkFehlgeschlagen?: number;
  plausibilitaet?: ReturnType<typeof pruefeImportindexPlausibilitaet>;
  fehler?:
    | BundImportindexAbruffehler
    | EuImportindexAbruffehler
    | { art: 'uebersicht' | 'leer' | 'dokument'; beschreibung: string }
    | { art: 'grundbestand'; konflikte: Grundbestandskonflikt[] }
    /** Bundesquelle nicht geöffnet bzw. bestätigt; Ursache im Herkunftsnachweis. */
    | { art: 'quelle' }
    /** Quellenstand älter als der bestätigte bzw. mitgelieferte Importindex; Bestand bleibt. */
    | { art: 'aeltererQuellenstand' };
}

/** Erwartbarer fachlicher Befund; nur er wird in ein reguläres Fehlerergebnis überführt. */
class AeltererQuellenstand extends Error {
  constructor() {
    super('Seit Abrufbeginn liegt ein neuerer Importindex vor.');
  }
}

interface StagingVorschlag {
  ziel: string;
  dateien: Map<string, string>;
  index: Datenbankindex;
  ausgangsindex: Datenbankindex;
  /** Tatsächliche Prüfzeit; nicht der Quellabrufbeginn. */
  pruefzeit: Date;
  auffaellig: boolean;
  signal?: AbortSignal;
}

async function schreibeImportindexVorschlag({
  ziel,
  dateien,
  index,
  ausgangsindex,
  pruefzeit,
  auffaellig,
  signal,
}: StagingVorschlag) {
  const indexXML = schreibeDatenbankindex(index, pruefzeit);
  if (!auffaellig) {
    await schreibeStagingDateien(ziel, dateien, indexXML, signal);
    return;
  }
  await schreibeStagingDateien(
    ziel,
    new Map(),
    schreibeDatenbankindex(ausgangsindex, pruefzeit),
    signal,
  );
  await schreibeStagingDateien(join(ziel, 'pruefung'), dateien, indexXML, signal);
}

/** Sekundengenaues Q; ein Abrufbeginn nach der Prüfzeit ist unzulässig. */
function quellabrufzeitVor(abrufbeginn: Date, pruefzeit: Date) {
  const quellabrufzeit = new Date(isoZeitstempel(abrufbeginn));
  if (quellabrufzeit > pruefzeit) throw new Error('Der Abrufbeginn liegt in der Zukunft.');
  return quellabrufzeit;
}

interface Abgleichszusatz {
  markiert?: number;
  permalinkFehlgeschlagen?: number;
}

type ImportindexLauf = (
  speichern: (
    xml: string,
    abrufbeginn: Date,
    zusatz?: Abgleichszusatz,
  ) => Promise<CloudImportindexErgebnis>,
  altXML: string,
  basis: Datenbankbestand,
) => Promise<
  | { erfolg: true; ergebnis: CloudImportindexErgebnis }
  | { erfolg: false; fehler: NonNullable<CloudImportindexErgebnis['fehler']> }
>;

function fortgeschriebenerIndex(
  index: Datenbankindex,
  eintrag: Datenbankindex['importindizes'][number],
  ersetzen: boolean,
  verarbeitungszeit: Date,
): Datenbankindex {
  return {
    ...index,
    verarbeitungszeit,
    importindizes: ersetzen
      ? index.importindizes.map((alt) => (alt.normgeber === eintrag.normgeber ? eintrag : alt))
      : [...index.importindizes, eintrag],
  };
}

export async function aktualisiereCloudImportindex(
  normgeber: ImportindexKategorie,
  { repository, bestand, ausgabe, signal, datenbankbestand }: CloudImportindexAuftrag,
  verarbeite: ImportindexLauf,
): Promise<CloudImportindexErgebnis> {
  const pfad = datenbankImportindexpfad(normgeber);
  const [basis, schema, ziel] = await Promise.all([
    datenbankbestand ?? liesDatenbankbestand({ repository, bestand }, new Date()),
    readFile(join(repository, 'docs/schema/importindex.rng'), 'utf8'),
    pruefeCloudAusgabepfad(bestand, ausgabe),
  ]);
  const alt = basis.index.importindizes.find((eintrag) => eintrag.normgeber === normgeber);
  const altXML = basis.dateien.get(pfad);
  const altXMLLokal =
    altXML === undefined
      ? await readFile(join(repository, 'src-tauri/resources', pfad), 'utf8')
      : importindexXmlFuerReferenzen(altXML);
  const altStand = validiereImportindex(altXMLLokal, normgeber);
  const altEintraege = importindexEintragsschluessel(altStand.doc);
  if (!altEintraege.length) throw new Error(`Bestand des Importindex (${normgeber}) ist leer.`);
  const verarbeiteMitStandschutz: ImportindexLauf = (...argumente) =>
    verarbeite(...argumente).catch((fehler: unknown) => {
      if (!(fehler instanceof AeltererQuellenstand)) throw fehler;
      return { erfolg: false, fehler: { art: 'aeltererQuellenstand' } };
    });

  const lauf = await verarbeiteMitStandschutz(
    async (xml, abrufbeginn, { markiert, permalinkFehlgeschlagen } = {}) => {
      const kandidat = validiereImportindex(xml, normgeber);
      await pruefeSchreibschema(xml, schema);
      // Q stammt aus der Quelle; Bestandsprüfung, Serialisierung und Verarbeitungszeit
      // verwenden die tatsächliche Prüfzeit, damit ein älteres gültiges Q neben neueren
      // Ständen anderer Normgeber zulässig bleibt.
      const pruefzeit = new Date();
      const quellabrufzeit = quellabrufzeitVor(abrufbeginn, pruefzeit);
      if ((alt?.quellabrufzeit ?? altStand.letzteNeuerung) > quellabrufzeit)
        throw new AeltererQuellenstand();
      const unveraendert =
        importindexFachinhalt(altStand.doc) === importindexFachinhalt(kandidat.doc);
      const neu = {
        quellabrufzeit,
        letzteNeuerung: unveraendert ? altStand.letzteNeuerung : quellabrufzeit,
      };
      const plausibilitaet = pruefeImportindexPlausibilitaet(
        altEintraege,
        importindexEintragsschluessel(kandidat.doc),
        markiert,
      );
      const auffaellig = plausibilitaet.gruende.length > 0;
      const dateien = new Map<string, string>();
      if (!unveraendert || altXML === undefined)
        dateien.set(
          pfad,
          importindexCloudXml(unveraendert ? altStand.doc : kandidat.doc, neu.letzteNeuerung),
        );
      const index = fortgeschriebenerIndex(
        basis.index,
        { normgeber, ...neu },
        alt !== undefined,
        alt && unveraendert ? basis.index.verarbeitungszeit : pruefzeit,
      );
      basis.pruefe(index, new Map([...basis.dateien, ...dateien]), pruefzeit);
      await schreibeImportindexVorschlag({
        ziel,
        dateien,
        index,
        ausgangsindex: basis.index,
        pruefzeit,
        auffaellig,
        signal,
      });
      return {
        normgeber,
        alt,
        neu,
        plausibilitaet,
        ...(permalinkFehlgeschlagen ? { permalinkFehlgeschlagen } : {}),
        art: auffaellig ? 'auffaellig' : !alt ? 'neu' : unveraendert ? 'unveraendert' : 'geaendert',
        ...(dateien.size > 0 && { datei: pfad }),
      };
    },
    altXMLLokal,
    basis,
  );
  return lauf.erfolg ? lauf.ergebnis : { normgeber, art: 'fehler', alt, fehler: lauf.fehler };
}
