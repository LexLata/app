// Prüft einen unveränderten Prüfbranch und seinen ursprünglichen Basiscommit gegen aktuelles main.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { liesDatenbankbestand } from '@/lib/import/cloud/cloudBestand';
import {
  holePublikationsbasis,
  mitPublikationsklon,
  setzePublikationsbasis,
} from './publikationsgit';
import { publikationsindex, pruefePublikationswechsel } from './publikationswechsel';
import type { Workflow } from './stagingLesen';

interface GitPrueffreigabe {
  repository: string;
  datenrepo: string;
  basiscommit: string;
  branch: string;
  workflow: Workflow;
}

export async function pruefeCloudPruefbranchFreigabe({
  repository,
  datenrepo,
  basiscommit,
  branch,
  workflow,
}: GitPrueffreigabe) {
  const praefix = `pruefung/${workflow}/`;
  if (
    !/^[a-f\d]{40}$/u.test(basiscommit) ||
    !branch.startsWith(praefix) ||
    !/^[a-zA-Z0-9-]+$/u.test(branch.slice(praefix.length))
  )
    throw new Error('Ungültiger Basiscommit oder Prüfbranch.');

  return mitPublikationsklon(datenrepo, async (klon) => {
    if ((await holePublikationsbasis(klon)) !== basiscommit)
      throw new Error('Der ursprüngliche Basiscommit entspricht nicht dem aktuellen main.');
    const ref = `refs/heads/${branch}`;
    await klon.git('fetch', '--no-tags', 'origin', ref);
    const commit = (await klon.git('rev-parse', 'FETCH_HEAD')).trim();
    if (
      (await klon.git('rev-list', '--parents', '-1', commit)).trim() !== `${commit} ${basiscommit}`
    )
      throw new Error('Der Prüfcommit hat nicht den erwarteten ursprünglichen Basiscommit.');

    await setzePublikationsbasis(klon, basiscommit);
    const basis = await liesDatenbankbestand({ repository, bestand: klon.ordner }, new Date());
    const diff = (await klon.git('diff', '--raw', '--no-renames', '-z', basiscommit, commit)).split(
      '\0',
    );
    diff.pop();
    const geaendert: string[] = [];
    for (let i = 0; i < diff.length; i += 2) {
      const [metadaten, pfad] = [diff[i], diff[i + 1]];
      if (
        !metadaten ||
        !pfad ||
        !/^:(000000|100644) 100644 [a-f\d]+ [a-f\d]+ [AM]$/u.test(metadaten)
      )
        throw new Error('Der Prüfbranch enthält unzulässige Dateiänderungen.');
      geaendert.push(pfad);
    }
    if (!geaendert.includes(publikationsindex))
      throw new Error('Der Datenbankindex fehlt im Prüfbranch.');
    await setzePublikationsbasis(klon, commit);
    const index = await readFile(join(klon.ordner, publikationsindex), 'utf8');
    const dateien = new Map<string, string>();
    for (const pfad of geaendert) {
      if (pfad !== publikationsindex)
        dateien.set(pfad, await readFile(join(klon.ordner, pfad), 'utf8'));
    }
    await pruefePublikationswechsel(repository, basis, workflow, index, dateien);
    if ((await klon.git('ls-remote', '--heads', 'origin', ref)).trim() !== `${commit}\t${ref}`)
      throw new Error('Der Prüfbranch hat sich während der Prüfung geändert.');
    if ((await holePublikationsbasis(klon)) !== basiscommit)
      throw new Error('main hat sich während der Prüfung geändert.');
    return { basiscommit, commit };
  });
}
