// formatieren.test.ts
// Lokal formatiert der Prüflauf, in der CI prüft er nur.
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';

let ordner: string | undefined;
afterEach(async () => {
  if (ordner) await rm(ordner, { recursive: true, force: true });
  ordner = undefined;
});

async function lauf(ci: boolean) {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-format-'));
  await mkdir(join(ordner, 'scripts', 'pruefungen', 'codequalitaet'), { recursive: true });
  await writeFile(
    join(ordner, 'scripts', 'pruefungen', 'codequalitaet', 'formatieren.mjs'),
    await readFile('scripts/pruefungen/codequalitaet/formatieren.mjs'),
  );
  await symlink(resolve('node_modules'), join(ordner, 'node_modules'), 'junction');
  await writeFile(join(ordner, 'a.ts'), 'const  a = {b:1}\n');
  const env: NodeJS.ProcessEnv = { ...process.env, CI: ci ? 'true' : '' };
  const ergebnis = spawnSync(
    process.execPath,
    ['scripts/pruefungen/codequalitaet/formatieren.mjs'],
    {
      cwd: ordner,
      env,
      encoding: 'utf8',
    },
  );
  return { status: ergebnis.status, inhalt: await readFile(join(ordner, 'a.ts'), 'utf8') };
}

it('formatiert lokal und meldet Erfolg', async () => {
  const ergebnis = await lauf(false);
  expect(ergebnis.status).toBe(0);
  expect(ergebnis.inhalt).toBe('const a = { b: 1 };\n');
});

it('prüft in der CI nur und scheitert an unformatierten Dateien', async () => {
  const ergebnis = await lauf(true);
  expect(ergebnis.status).not.toBe(0);
  expect(ergebnis.inhalt).toBe('const  a = {b:1}\n');
});
