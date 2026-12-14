// Prüft einen Datenwechsel gegen den Git-Ausgangsbestand und das Schreibschema.
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { liesDatenbankbestand, pruefeSchreibschema } from '@/lib/import/cloud/cloudBestand';
import { leseDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { importindexXmlFuerReferenzen } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { angebote, zeitangaben } from './publikationsangebote';
import type { Workflow } from './stagingLesen';

type Bestand = Awaited<ReturnType<typeof liesDatenbankbestand>>;

export const publikationsindex = 'datenbankindex.xml';

export function gleichePublikationsbasis(a: Bestand, b: Bestand) {
  return (
    isDeepStrictEqual(a.grundbestand, b.grundbestand) &&
    isDeepStrictEqual(a.index.gesetze, b.index.gesetze) &&
    isDeepStrictEqual(a.index.importindizes, b.index.importindizes) &&
    a.dateien.size === b.dateien.size &&
    [...a.dateien].every(
      ([pfad, xml]) =>
        xml.replaceAll('\r\n', '\n') === b.dateien.get(pfad)?.replaceAll('\r\n', '\n'),
    )
  );
}

function pruefeAngebotswechsel(
  basis: Bestand,
  index: ReturnType<typeof leseDatenbankindex>,
  importindizes: boolean,
  aenderungen: Map<string, string>,
) {
  const alt = angebote(basis.index);
  const neu = angebote(index);
  const eigenerEintrag = (pfad: string) => pfad.startsWith('importindizes/') === importindizes;
  const geaendert = new Set<string>();
  for (const [pfad, angebot] of neu) {
    const vorher = zeitangaben(alt.get(pfad));
    const nachher = zeitangaben(angebot);
    if (!nachher) throw new Error(`Fehlender Angebotsstand: ${pfad}.`);
    const gleich = isDeepStrictEqual(vorher, nachher);
    if (
      (!gleich && !eigenerEintrag(pfad)) ||
      (vorher && nachher.quellabrufzeit < vorher.quellabrufzeit) ||
      (aenderungen.has(pfad) && !eigenerEintrag(pfad))
    ) {
      throw new Error(`Unzulässiger Angebotswechsel: ${pfad}.`);
    }
    if (!gleich || (aenderungen.has(pfad) && aenderungen.get(pfad) !== basis.dateien.get(pfad)))
      geaendert.add(pfad);
  }
  if ([...alt.keys()].some((pfad) => !neu.has(pfad)))
    throw new Error('Der Publikationssatz entfernt ein bestehendes Datenbankangebot.');
  if (!geaendert.size || [...aenderungen.keys()].some((pfad) => !geaendert.has(pfad)))
    throw new Error('Der Publikationssatz enthält keine zugeordneten Datenänderungen.');
}

export async function pruefePublikationswechsel(
  repository: string,
  basis: Bestand,
  workflow: Workflow,
  indexXML: string,
  aenderungen: Map<string, string>,
) {
  const index = leseDatenbankindex(indexXML, new Date());
  const importindizes = workflow === 'importindizes';
  pruefeAngebotswechsel(basis, index, importindizes, aenderungen);
  basis.pruefe(index, new Map([...basis.dateien, ...aenderungen]));
  if (!aenderungen.size) return;
  const schema = await readFile(
    join(repository, 'docs/schema', importindizes ? 'importindex.rng' : 'gesetz-schreibschema.rng'),
    'utf8',
  );
  for (const [pfad, xml] of aenderungen) {
    await pruefeSchreibschema(
      importindizes ? importindexXmlFuerReferenzen(xml) : xml,
      schema,
    ).catch((cause: unknown) => {
      throw new Error(`Ungültiges Schreibschema: ${pfad}.`, { cause });
    });
  }
}

export async function schreibePublikationsdatei(
  wurzel: string,
  pfad: string,
  text: string,
  neu: boolean,
) {
  const teile = pfad.split('/');
  if (
    teile.some(
      (teil) =>
        !teil || teil === '.' || teil === '..' || /^\.git$/iu.test(teil) || /[:\\]/u.test(teil),
    )
  )
    throw new Error('Unzulässiger Publikationspfad.');
  const dateiname = teile.pop();
  if (!dateiname) throw new Error('Leerer Publikationspfad.');
  let ordner = wurzel;
  for (const teil of teile) {
    ordner = join(ordner, teil);
    await mkdir(ordner).catch((fehler: NodeJS.ErrnoException) => {
      if (fehler.code !== 'EEXIST') throw fehler;
    });
    if (!(await lstat(ordner)).isDirectory())
      throw new Error(`Unzulässiger Publikationsordner: ${pfad}.`);
  }
  const ziel = join(ordner, dateiname);
  if (!neu) {
    const info = await lstat(ziel).catch((fehler: NodeJS.ErrnoException) => {
      if (fehler.code !== 'ENOENT') throw fehler;
    });
    if (info && !info.isFile()) throw new Error(`Unzulässige Publikationsdatei: ${pfad}.`);
  }
  await writeFile(ziel, text, { flag: neu ? 'wx' : 'w' });
}
