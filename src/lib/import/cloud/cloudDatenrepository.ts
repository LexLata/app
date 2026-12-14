// Erzeugt den einmalig zu übernehmenden Anfangsbestand aus mitgelieferten Ressourcen aktiver Normgeber.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  datenbankImportindexpfad,
  leseGrundbestand,
  schreibeDatenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  importindexCloudXml,
  validiereCloudImportindex,
  validiereImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { pruefeSchreibschema, schreibeStagingDateien } from './cloudBestand';
import { aktiveCloudNormgeber } from './cloudKonfiguration';

export async function bereiteCloudDatenrepositoryVor(repository: string, ausgabe: string) {
  const jetzt = new Date();
  const lies = (pfad: string) => readFile(join(repository, pfad), 'utf8');
  const vorlagen = 'scripts/werkzeuge/cloud/datenrepository';
  const [
    grundbestand,
    grundbestandschema,
    indexschema,
    importindexschema,
    readme,
    gesetzesworkflow,
    importindexworkflow,
  ] = await Promise.all([
    lies('docs/doku/testdaten/grundbestand.xml'),
    lies('docs/schema/grundbestand.rng'),
    lies('docs/schema/datenbankindex.rng'),
    lies('docs/schema/importindex.rng'),
    lies(`${vorlagen}/README.md`),
    lies(`${vorlagen}/workflows/gesetze.yml`),
    lies(`${vorlagen}/workflows/importindizes.yml`),
  ]);
  const { gesetze } = leseGrundbestand(grundbestand);
  const index = schreibeDatenbankindex(
    { verarbeitungszeit: jetzt, gesetze: [], importindizes: [] },
    jetzt,
  );
  await pruefeSchreibschema(grundbestand, grundbestandschema);
  await pruefeSchreibschema(index, indexschema);

  const dateien = new Map([
    ['grundbestand.xml', grundbestand],
    ['README.md', readme],
    ['.github/workflows/gesetze.yml', gesetzesworkflow],
    ['.github/workflows/importindizes.yml', importindexworkflow],
  ]);
  // Grundbestand vollständig übernehmen, Importindizes nur für aktive Normgeber.
  for (const normgeber of aktiveCloudNormgeber()) {
    if (!gesetze[normgeber]?.length)
      throw new Error(`Grundbestand enthält keine Gesetze für ${normgeber}.`);
    const pfad = datenbankImportindexpfad(normgeber);
    try {
      const xml = await lies(`src-tauri/resources/${pfad}`);
      const { doc, letzteNeuerung, quellabrufzeit } = validiereImportindex(xml, normgeber);
      if (quellabrufzeit > jetzt) throw new Error('Quellabrufzeit liegt in der Zukunft.');
      await pruefeSchreibschema(xml, importindexschema);
      const cloudXml = importindexCloudXml(doc, letzteNeuerung);
      validiereCloudImportindex(cloudXml, normgeber);
      dateien.set(pfad, cloudXml);
    } catch (ursache) {
      const meldung = ursache instanceof Error ? ursache.message : String(ursache);
      throw new Error(`Mitgelieferter Importindex ${pfad}: ${meldung}`, { cause: ursache });
    }
  }

  await schreibeStagingDateien(ausgabe, dateien, index);
}
