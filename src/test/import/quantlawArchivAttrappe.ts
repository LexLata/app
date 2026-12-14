// Formatgetreues lokales QuantLaw-Archiv (Git-Repository mit Branch `data`) für Cloud-Tests:
// `data/toc.xml`, `data/items/<Abrufkennung>/<doknr>.xml`, `data/log.md`, `data/not_found.txt`.
import { execFile } from 'node:child_process';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

/** Lokale Protokollzeit des Standardarchivs; mit Commit-Offset +01:00 ist Q 03:01:41 UTC. */
export const QUANTLAW_PROTOKOLLZEIT = '2026-12-13T04:01:41';

/** Original-XML mit Kopf-Norm (`doknr`, Metadaten, `langue`) und einer Einzelnorm. */
export function quantlawOriginal(
  doknr: string,
  langue: string,
  metadaten: string,
  text = 'Ein erster Satz.',
) {
  return `<?xml version="1.0" encoding="UTF-8"?><dokumente builddate="20261212" doknr="${doknr}"><norm builddate="20261212" doknr="${doknr}"><metadaten>${metadaten}<langue>${langue}</langue></metadaten></norm><norm doknr="${doknr}-1"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>${text}</P></Content></text></textdaten></norm></dokumente>`;
}

export interface QuantlawArchivstand {
  toc: [kennung: string, titel: string][];
  /** Pfad unterhalb von `data/items/` → Inhalt. */
  dateien: Record<string, string>;
  nichtGefunden?: string[];
  symlinks?: Record<string, string>;
  log?: string;
  autordatum?: string;
  /** Lokale Protokollzeit; Standard `QUANTLAW_PROTOKOLLZEIT`. */
  zeit?: string;
}

async function git(cwd: string, env: Record<string, string>, ...args: string[]) {
  const { stdout } = await promisify(execFile)(
    'git',
    ['-c', 'user.name=Scraper', '-c', 'user.email=scraper@example.test', ...args],
    { cwd, env: { ...process.env, ...env } },
  );
  return stdout.trim();
}

/** Legt unterhalb von `ordner` ein Archiv mit Branch `data` an und liefert URL und Commit. */
export async function legeQuantlawArchivAn(ordner: string, stand: QuantlawArchivstand) {
  const ziel = join(ordner, `archiv-${Math.random().toString(36).slice(2)}`);
  const daten = join(ziel, 'data');
  const zeit = stand.zeit ?? QUANTLAW_PROTOKOLLZEIT;
  const toc = stand.toc
    .map(
      ([kennung, titel]) =>
        `<item><title>${titel}</title><link>http://www.gesetze-im-internet.de/${kennung}/xml.zip</link></item>`,
    )
    .join('');
  const dateien: Record<string, string> = {
    'toc.xml': `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE items SYSTEM "gii-toc.dtd"><items>${toc}</items>`,
    'log.md': stand.log ?? `- 2026-12-11T04:02:05\n- ${zeit}\n`,
    'not_found.txt': (stand.nichtGefunden ?? []).map((kennung) => `${kennung}\n`).join(''),
    ...Object.fromEntries(
      Object.entries(stand.dateien).map(([pfad, xml]) => [`items/${pfad}`, xml]),
    ),
  };
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    await mkdir(dirname(join(daten, pfad)), { recursive: true });
    await writeFile(join(daten, pfad), inhalt);
  }
  await mkdir(join(daten, 'items'), { recursive: true });
  for (const [pfad, ziel] of Object.entries(stand.symlinks ?? {})) {
    await mkdir(dirname(join(daten, 'items', pfad)), { recursive: true });
    await symlink(ziel, join(daten, 'items', pfad));
  }
  const datum = stand.autordatum ?? `${zeit}+01:00`;
  const env = { GIT_AUTHOR_DATE: datum, GIT_COMMITTER_DATE: `${zeit}+01:00` };
  await git(ziel, env, 'init', '--quiet');
  await git(ziel, env, 'checkout', '--quiet', '-b', 'data');
  await git(ziel, env, 'add', '.');
  await git(ziel, env, 'commit', '--quiet', '-m', `scrape ${zeit}`);
  return { url: pathToFileURL(ziel).href, commit: await git(ziel, env, 'rev-parse', 'HEAD') };
}
