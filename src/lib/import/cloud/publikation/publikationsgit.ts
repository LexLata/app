// Führt Publikationsbefehle in einem eigenen, temporären Klon des Datenrepositorys aus.
import { execFile } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const ausfuehren = promisify(execFile);
const main = 'refs/heads/main';
const mainKopie = 'refs/remotes/origin/main';

export type Publikationsziel = string | { githubRepository: string; token: string };

async function git(ordner: string, ziel: Publikationsziel, ...argumente: string[]) {
  // Repository-Auswahl ausschließlich über das Arbeitsverzeichnis. Zugangs- und Benutzerkonfiguration bleibt verfügbar.
  const env = { ...process.env };
  for (const name of [
    'GIT_DIR',
    'GIT_WORK_TREE',
    'GIT_COMMON_DIR',
    'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    'GIT_NAMESPACE',
  ]) {
    delete env[name];
  }
  const lokal = typeof ziel === 'string';
  if (!lokal) {
    // Der Header gilt ausschließlich für das Datenrepo. Jeder Git-Aufruf erhält eine eigene Umgebung.
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = 'http.https://github.com/LexLata/gesetze.git.extraHeader';
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${Buffer.from(`x-access-token:${ziel.token}`).toString('base64')}`;
    env.GIT_TERMINAL_PROMPT = '0';
  }
  const { stdout } = await ausfuehren(
    'git',
    [
      '--literal-pathspecs',
      '-c',
      'commit.gpgSign=false',
      '-c',
      'protocol.allow=never',
      '-c',
      lokal ? 'protocol.file.allow=always' : 'protocol.https.allow=always',
      '-c',
      'http.followRedirects=false',
      '-c',
      'core.autocrlf=false',
      '-c',
      'user.name=LexLata',
      '-c',
      'user.email=lexlata@users.noreply.github.com',
      ...argumente,
    ],
    { cwd: ordner, env, maxBuffer: 8 * 1024 * 1024 },
  ).catch((ursache: unknown) => {
    if (lokal) throw ursache;
    throw new Error(`Git-Publikation fehlgeschlagen (${argumente[0]}).`, { cause: ursache });
  });
  return stdout;
}

export interface Publikationsklon {
  ordner: string;
  git: (...argumente: string[]) => Promise<string>;
}

export async function mitPublikationsklon<T>(
  datenrepo: Publikationsziel,
  arbeit: (klon: Publikationsklon) => Promise<T>,
) {
  let quelle: string;
  if (typeof datenrepo === 'string') {
    quelle = await realpath(datenrepo);
    if (
      (await git(quelle, datenrepo, 'rev-parse', '--is-bare-repository')).trim() !== 'true' ||
      (await realpath((await git(quelle, datenrepo, 'rev-parse', '--absolute-git-dir')).trim())) !==
        quelle
    )
      throw new Error('Das lokale Publikationsziel muss ein Bare-Repository sein.');
  } else {
    if (datenrepo.githubRepository.toLowerCase() !== 'lexlata/gesetze' || !datenrepo.token)
      throw new Error('Ungültiges öffentliches Publikationsziel oder fehlendes Workflow-Token.');
    quelle = 'https://github.com/LexLata/gesetze.git';
  }
  const ordner = await mkdtemp(join(tmpdir(), 'lexlata-publikation-'));
  try {
    await git(
      ordner,
      datenrepo,
      'clone',
      '--no-local',
      '--no-checkout',
      '--single-branch',
      '--branch',
      'main',
      '--',
      quelle,
      '.',
    );
    await git(
      ordner,
      datenrepo,
      'config',
      'core.hooksPath',
      join(ordner, '.git', 'lexlata-keine-hooks'),
    );
    return await arbeit({ ordner, git: (...argumente) => git(ordner, datenrepo, ...argumente) });
  } finally {
    await rm(ordner, { recursive: true, force: true });
  }
}

export async function holePublikationsbasis({ git }: Publikationsklon) {
  await git('fetch', '--no-tags', 'origin', `${main}:${mainKopie}`);
  return (await git('rev-parse', mainKopie)).trim();
}

export async function setzePublikationsbasis({ git }: Publikationsklon, commit: string) {
  await git('checkout', '--detach', '--force', commit);
  await git('clean', '-fdx');
}

export async function committePublikation({ git }: Publikationsklon, meldung: string) {
  await git('add', '--all', '--force');
  await git('commit', '-m', meldung);
  return (await git('rev-parse', 'HEAD')).trim();
}

/** Auch ein Transportfehler nach angenommenem Push darf keinen zweiten Commit auslösen. */
export async function pushPublikationNachMain(klon: Publikationsklon, commit: string) {
  try {
    await klon.git('push', '--no-follow-tags', 'origin', `${commit}:${main}`);
  } catch {
    const aktuell = await holePublikationsbasis(klon);
    const gemeinsam = (await klon.git('merge-base', commit, aktuell)).trim();
    if (gemeinsam !== commit) return false;
  }
  return true;
}
