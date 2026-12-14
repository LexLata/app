// Veröffentlicht vorbereitete Sätze und hängt bei Konkurrenz ausschließlich den Laufbericht an.
import { basename } from 'node:path';
import { liesDatenbankbestand } from '@/lib/import/cloud/cloudBestand';
import { gitLaufbericht, type GitPublikationssatz } from './gitLaufbericht';
import {
  committePublikation,
  holePublikationsbasis,
  mitPublikationsklon,
  pushPublikationNachMain,
  setzePublikationsbasis,
  type Publikationsklon,
  type Publikationsziel,
} from './publikationsgit';
import {
  gleichePublikationsbasis,
  publikationsindex,
  pruefePublikationswechsel,
  schreibePublikationsdatei,
} from './publikationswechsel';

interface GitPublikationsauftrag {
  repository: string;
  datenrepo: Publikationsziel;
  satz: GitPublikationssatz;
}

async function schreibeSatz(
  klon: Publikationsklon,
  { repository, satz }: GitPublikationsauftrag,
  daten: NonNullable<GitPublikationssatz['normal']>,
  basis: Awaited<ReturnType<typeof liesDatenbankbestand>>,
) {
  await pruefePublikationswechsel(repository, basis, satz.workflow, daten.index, daten.dateien);
  for (const [pfad, xml] of daten.dateien)
    await schreibePublikationsdatei(klon.ordner, pfad, xml, false);
  await schreibePublikationsdatei(klon.ordner, publikationsindex, daten.index, false);
}

async function publizierePruefbranch(
  klon: Publikationsklon,
  auftrag: GitPublikationsauftrag,
  commit: string,
) {
  const { satz } = auftrag;
  if (!satz.pruefung) return undefined;
  if ((await holePublikationsbasis(klon)) !== commit)
    throw new Error('Die Basis des Prüfbranches ist bereits veraltet.');
  const branch = `pruefung/${satz.workflow}/${basename(satz.berichtspfad, '.json')}`;
  const ref = `refs/heads/${branch}`;
  if ((await klon.git('ls-remote', '--heads', 'origin', ref)).trim())
    throw new Error('Für diesen Lauf existiert bereits ein Prüfbranch.');
  const basis = await liesDatenbankbestand(
    { repository: auftrag.repository, bestand: klon.ordner },
    new Date(),
  );
  await schreibeSatz(klon, auftrag, satz.pruefung, basis);
  const pruefcommit = await committePublikation(klon, 'Zur Prüfung zurückgehaltene Daten');
  await klon.git('push', '--no-follow-tags', 'origin', `${pruefcommit}:${ref}`);
  return { branch, basiscommit: commit, commit: pruefcommit };
}

async function haengeBerichtAn(
  klon: Publikationsklon,
  { satz, repository }: GitPublikationsauftrag,
  grund: NonNullable<Parameters<typeof gitLaufbericht>[2]>,
) {
  for (let versuch = 0; versuch < 3; versuch++) {
    const basiscommit = await holePublikationsbasis(klon);
    await setzePublikationsbasis(klon, basiscommit);
    const basis = await liesDatenbankbestand(
      { repository, bestand: klon.ordner },
      new Date(),
    ).catch(() => undefined);
    await schreibePublikationsdatei(
      klon.ordner,
      satz.berichtspfad,
      gitLaufbericht(satz, basiscommit, grund, basis?.index),
      true,
    );
    const commit = await committePublikation(klon, 'Laufbericht ohne Datenänderungen');
    if (await pushPublikationNachMain(klon, commit)) return { commit, grund };
  }
  throw new Error('Der Laufbericht konnte nach drei Push-Versuchen nicht angehängt werden.');
}

async function bereiteRegulaerenCommitVor(
  klon: Publikationsklon,
  auftrag: GitPublikationsauftrag,
  basiscommit: string,
) {
  const { repository, satz } = auftrag;
  if (satz.basis) {
    const basis = await liesDatenbankbestand({ repository, bestand: klon.ordner }, new Date());
    if (!gleichePublikationsbasis(satz.basis, basis))
      throw new Error(
        'Der geprüfte Datenbankbestand stimmt nicht mit dem Git-Basiscommit überein.',
      );
    if (satz.normal) await schreibeSatz(klon, auftrag, satz.normal, basis);
  }
  await schreibePublikationsdatei(
    klon.ordner,
    satz.berichtspfad,
    gitLaufbericht(satz, basiscommit),
    true,
  );
  return committePublikation(klon, 'Cloud-Lauf veröffentlichen');
}

export async function veroeffentlicheCloudPublikationssatz(auftrag: GitPublikationsauftrag) {
  return mitPublikationsklon(auftrag.datenrepo, async (klon) => {
    const basiscommit = await holePublikationsbasis(klon);
    if (basiscommit !== auftrag.satz.laufbericht.basiscommit)
      return haengeBerichtAn(klon, auftrag, 'basis-veraltet');

    await setzePublikationsbasis(klon, basiscommit);
    const commit = await bereiteRegulaerenCommitVor(klon, auftrag, basiscommit).catch(
      () => undefined,
    );
    if (!commit) return haengeBerichtAn(klon, auftrag, 'publikationssatz');
    if ((await holePublikationsbasis(klon)) !== basiscommit)
      return haengeBerichtAn(klon, auftrag, 'basis-veraltet');
    if (!(await pushPublikationNachMain(klon, commit)))
      return haengeBerichtAn(klon, auftrag, 'git-publikation');

    try {
      return { commit, pruefbranch: await publizierePruefbranch(klon, auftrag, commit) };
    } catch {
      return { commit, prueffehler: 'Der Prüfbranch konnte nicht veröffentlicht werden.' };
    }
  });
}
