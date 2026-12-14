// Gemeinsame Bestandsprüfung, Nachbereitungskontext und Staging-Ausgabe der Cloud-Läufe.
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { validateXML } from 'xmllint-wasm';
import {
  hatImportindex,
  IMPORTINDEX_KATEGORIEN,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import {
  datenbankImportindexpfad,
  leseDatenbankindex,
  leseGrundbestand,
  pruefeDatenbankbestand,
  schreibeDatenbankindex,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import type { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { aktiveCloudNormgeber } from './cloudKonfiguration';
import {
  validiereCloudImportindex,
  importindexXmlFuerReferenzen,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { mitReferenzKontext } from '@/lib/import/intern/importabschluss/importabschluss.index';

export interface CloudAuftrag {
  repository: string;
  bestand: string;
  ausgabe: string;
  /** Im Workflow einmal gelesener und geprüfter Bestand; Einzelläufe lesen ihn selbst. */
  datenbankbestand?: Datenbankbestand;
}

const INDEXDATEI = 'datenbankindex.xml';
const leseText = (pfad: string) => readFile(pfad, 'utf8');

async function liesBestandsdateien(ordner: string) {
  const aktiveBereiche = (await readdir(ordner, { withFileTypes: true })).filter(({ name }) => {
    const ordnername = kurztitelVergleichsform(name);
    return ordnername === 'importindizes' || hatImportindex(ordnername);
  });
  const aktiveDateien = (
    await Promise.all(
      aktiveBereiche.map(async (bereich) => {
        if (!bereich.isDirectory())
          throw new Error(`Unzulässiger Bestandsbereich: ${bereich.name}.`);
        const eintraege = await readdir(join(ordner, bereich.name), {
          recursive: true,
          withFileTypes: true,
        });
        return eintraege
          .filter((eintrag) => !eintrag.isDirectory())
          .map((eintrag) => {
            const datei = join(eintrag.parentPath, eintrag.name);
            const pfad = relative(ordner, datei).split(sep).join('/');
            if (!eintrag.isFile()) throw new Error(`Unzulässige Bestandsdatei: ${pfad}.`);
            return { datei, pfad };
          });
      }),
    )
  ).flat();
  const dateien = await Promise.all(
    aktiveDateien.map(async ({ datei, pfad }) => [pfad, await leseText(datei)] as const),
  );
  return new Map(dateien);
}

async function liesIndex(ordner: string, jetzt: Date): Promise<Datenbankindex> {
  const datei = join(ordner, INDEXDATEI);
  const info = await lstat(datei).catch((fehler: NodeJS.ErrnoException) => {
    if (fehler.code !== 'ENOENT') throw fehler;
  });
  if (!info) return { verarbeitungszeit: jetzt, gesetze: [], importindizes: [] };
  if (!info.isFile()) throw new Error('Datenbankindex ist keine reguläre Datei.');
  return leseDatenbankindex(await leseText(datei), jetzt);
}

export async function pruefeSchreibschema(xml: string, schema: string): Promise<void> {
  const ergebnis = await validateXML({ xml, schema, extension: 'relaxng' });
  if (!ergebnis.valid) {
    throw new Error(ergebnis.errors.map(({ message }) => message).join(' '));
  }
}

function pruefeImportindexdatei(
  xml: string,
  normgeber: ImportindexKategorie,
  pfad: string,
  jetzt: Date,
) {
  try {
    const stand = validiereCloudImportindex(xml, normgeber);
    if (stand.letzteNeuerung > jetzt) throw new Error('Letzte Neuerung liegt in der Zukunft.');
    return stand;
  } catch (ursache) {
    throw new Error(`Datenbankbestand: ${pfad}: Ungültiges Importindex-XML.`, { cause: ursache });
  }
}

/** Lehnt Angebote und Dateien deaktivierter Normgeber ab, statt sie still zu löschen oder weiterzuführen. */
function pruefeAktiveTeilmenge(
  index: Datenbankindex,
  dateien: ReadonlyMap<string, string>,
  aktiv: readonly ImportindexKategorie[],
) {
  const inaktiv = IMPORTINDEX_KATEGORIEN.filter((normgeber) => !aktiv.includes(normgeber));
  const importindexpfade = new Map(
    inaktiv.map((normgeber) => [
      kurztitelVergleichsform(datenbankImportindexpfad(normgeber)),
      normgeber,
    ]),
  );
  const fund =
    [...index.gesetze, ...index.importindizes].find(({ normgeber }) =>
      inaktiv.some((kategorie) => kategorie === normgeber),
    )?.normgeber ??
    [...dateien.keys()]
      .map((pfad) => {
        const vergleichspfad = kurztitelVergleichsform(pfad);
        const bereich = vergleichspfad.split('/')[0] ?? '';
        return (
          inaktiv.find((normgeber) => normgeber === bereich) ?? importindexpfade.get(vergleichspfad)
        );
      })
      .find((normgeber) => normgeber !== undefined);
  if (fund)
    throw new Error(
      `Datenbankbestand enthält Daten des in der Cloud-Konfiguration deaktivierten Normgebers ${fund}. ` +
        'Das Datenrepository muss kontrolliert neu initialisiert oder sein Bestand bereinigt werden (siehe Betreiberanleitung).',
    );
}

export async function liesDatenbankbestand(
  { repository, bestand }: Pick<CloudAuftrag, 'repository' | 'bestand'>,
  jetzt: Date,
  meldeGrundbestand?: (grundbestand: ReturnType<typeof leseGrundbestand>) => void,
) {
  const bestandsordner = await realpath(bestand);
  const listenpfad = join(bestandsordner, 'grundbestand.xml');
  if (!(await lstat(listenpfad)).isFile())
    throw new Error('Grundbestand ist keine reguläre Datei.');
  const grundbestand = leseGrundbestand(await leseText(listenpfad));
  meldeGrundbestand?.(grundbestand);
  const [index, dateien] = await Promise.all([
    liesIndex(bestandsordner, jetzt),
    liesBestandsdateien(bestandsordner),
  ]);
  const aktiv = aktiveCloudNormgeber();
  function pruefe(index: Datenbankindex, dateien: Map<string, string>, validierungszeit = jetzt) {
    pruefeAktiveTeilmenge(index, dateien, aktiv);
    const bootstrap = aktiv.filter(
      (normgeber) => !index.importindizes.some((angebot) => angebot.normgeber === normgeber),
    );
    pruefeDatenbankbestand(
      grundbestand,
      index,
      Array.from(dateien, ([pfad, xml]) => ({ pfad, xml })),
      bootstrap,
    );
    for (const normgeber of IMPORTINDEX_KATEGORIEN) {
      const pfad = datenbankImportindexpfad(normgeber);
      const xml = dateien.get(pfad);
      if (xml === undefined) continue;
      const stand = pruefeImportindexdatei(xml, normgeber, pfad, validierungszeit);
      const eintrag = index.importindizes.find((angebot) => angebot.normgeber === normgeber);
      if (eintrag && eintrag.letzteNeuerung.getTime() !== stand.letzteNeuerung.getTime())
        throw new Error(
          `Datenbankbestand: ${pfad}: Letzte Neuerung stimmt nicht mit dem Datenbankindex überein.`,
        );
    }
  }
  pruefe(index, dateien);
  const importindexdateien = [...dateien].filter(([pfad]) => pfad.startsWith('importindizes/'));
  if (importindexdateien.length) {
    const schema = await leseText(join(repository, 'docs/schema/importindex.rng'));
    await Promise.all(
      importindexdateien.map(([pfad, xml]) =>
        pruefeSchreibschema(importindexXmlFuerReferenzen(xml), schema).catch((cause: unknown) => {
          throw new Error(`Datenbankbestand: ${pfad}: Ungültiges Importindex-XML.`, { cause });
        }),
      ),
    );
  }
  return { grundbestand, index, dateien, pruefe, bestandsordner };
}

export type Datenbankbestand = Awaited<ReturnType<typeof liesDatenbankbestand>>;

export async function liesBestand<Normgeber extends ImportindexKategorie>(
  { repository, bestand, datenbankbestand }: CloudAuftrag,
  jetzt: Date,
  normgeber: Normgeber,
) {
  const [basis, schema] = await Promise.all([
    datenbankbestand ?? liesDatenbankbestand({ repository, bestand }, jetzt),
    leseText(join(repository, 'docs/schema/gesetz-schreibschema.rng')),
  ]);
  const { grundbestand, index, dateien } = basis;
  const titel: string[] = grundbestand.gesetze[normgeber] ?? [];
  const altNachTitel = new Map(
    index.gesetze
      .filter((gesetz) => gesetz.normgeber === normgeber)
      .map((gesetz) => [kurztitelVergleichsform(gesetz.kurztitel), gesetz] as const),
  );
  const liesRessource = (pfad: string) => {
    const bestandspfad = pfad.slice('resources/'.length);
    const ausBestand = pfad.startsWith('resources/importindizes/') && dateien.get(bestandspfad);
    return ausBestand
      ? Promise.resolve(importindexXmlFuerReferenzen(ausBestand))
      : leseText(join(repository, pfad.startsWith('resources/') ? 'src-tauri' : '', pfad));
  };
  return {
    ...basis,
    normgeber,
    titel,
    altNachTitel,
    schema,
    liesRessource,
  };
}

export type CloudBestand = Awaited<ReturnType<typeof liesBestand>>;
export async function mitCloudReferenzen<T>(
  bestand: CloudBestand,
  arbeit: (kontext: Parameters<typeof taggeGesetzesXMLMitKontext>[3]) => Promise<T>,
): Promise<T> {
  const diagnosen: string[] = [];
  const ergebnis = await mitReferenzKontext(
    async (kontext) => {
      const bezeichnungen = await kontext.gesetzesbezeichnungenFuer(bestand.normgeber);
      return arbeit({ gesetzesbezeichnungenFuer: () => Promise.resolve(bezeichnungen) });
    },
    (meldung) => diagnosen.push(meldung.text),
    bestand.liesRessource,
  );
  if (diagnosen.length > 0) throw new Error(diagnosen.join('\n'));
  return ergebnis;
}

type Indexgesetz = Datenbankindex['gesetze'][number];
export interface CloudStagingAenderungen {
  neueEintraege: Map<string, Indexgesetz>;
  neueDateien: Map<string, string>;
}

function stagingIndex(
  bestand: CloudBestand,
  ausgang: Datenbankindex,
  { neueEintraege, neueDateien }: CloudStagingAenderungen,
  jetzt: Date,
  altDateien: Map<string, string>,
) {
  const rest = new Map(neueEintraege);
  const gesetze = ausgang.gesetze.map((gesetz) => {
    if (gesetz.normgeber !== bestand.normgeber) return gesetz;
    const schluessel = kurztitelVergleichsform(gesetz.kurztitel);
    const neu = rest.get(schluessel);
    rest.delete(schluessel);
    return neu ?? gesetz;
  });
  gesetze.push(...rest.values());
  const index = { ...ausgang, verarbeitungszeit: jetzt, gesetze };
  bestand.pruefe(index, new Map([...altDateien, ...neueDateien]), jetzt);
  return index;
}

export async function schreibeStagingDateien(
  ziel: string,
  dateien: Map<string, string>,
  indexXML: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  await mkdir(ziel);
  for (const [pfad, xml] of dateien) {
    signal?.throwIfAborted();
    const zieldatei = join(ziel, pfad);
    await mkdir(dirname(zieldatei), { recursive: true });
    await writeFile(zieldatei, xml, { flag: 'wx' });
  }
  signal?.throwIfAborted();
  await writeFile(join(ziel, INDEXDATEI), indexXML, { flag: 'wx' });
}

export async function schreibeStaging(
  ausgabe: string,
  bestand: CloudBestand,
  aenderungen: CloudStagingAenderungen,
  jetzt: Date,
  signal?: AbortSignal,
  zurPruefung?: CloudStagingAenderungen,
) {
  const index = stagingIndex(bestand, bestand.index, aenderungen, jetzt, bestand.dateien);
  const indexXML = schreibeDatenbankindex(index, jetzt);
  const pruefIndexXML = zurPruefung?.neueDateien.size
    ? schreibeDatenbankindex(
        stagingIndex(
          bestand,
          index,
          zurPruefung,
          jetzt,
          new Map([...bestand.dateien, ...aenderungen.neueDateien]),
        ),
        jetzt,
      )
    : undefined;

  const zielpfad = await pruefeCloudAusgabepfad(bestand.bestandsordner, ausgabe);
  await schreibeStagingDateien(zielpfad, aenderungen.neueDateien, indexXML, signal);
  if (zurPruefung && pruefIndexXML) {
    await schreibeStagingDateien(
      join(zielpfad, 'pruefung'),
      zurPruefung.neueDateien,
      pruefIndexXML,
      signal,
    );
  }
}

/** Prüft das Ziel auch bei noch nicht vorhandenen Ordnern und über symbolische Verzeichnisse hinweg. */
export async function pruefeCloudAusgabepfad(
  bestand: string,
  ausgabe: string,
  weitereReservierteBereiche: readonly string[] = [],
) {
  async function kanonischerPfad(pfad: string): Promise<string> {
    try {
      return await realpath(pfad);
    } catch (fehler) {
      if (!(fehler instanceof Error) || !('code' in fehler) || fehler.code !== 'ENOENT')
        throw fehler;
      const elternordner = dirname(pfad);
      if (elternordner === pfad) throw fehler;
      return join(await kanonischerPfad(elternordner), relative(elternordner, pfad));
    }
  }

  const [basis, ziel] = await Promise.all([
    kanonischerPfad(resolve(bestand)),
    kanonischerPfad(resolve(ausgabe)),
  ]);
  const bereich = kurztitelVergleichsform(relative(basis, ziel).split(sep)[0] ?? '');
  if (
    !bereich ||
    hatImportindex(bereich) ||
    bereich === 'importindizes' ||
    weitereReservierteBereiche.includes(bereich)
  ) {
    throw new Error('Das Ausgabeziel darf nicht im aktiven Datenbankbestand liegen.');
  }
  return ziel;
}
