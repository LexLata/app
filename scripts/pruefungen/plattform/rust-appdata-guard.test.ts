// rust-appdata-guard.test.ts
// AppData-Pfadauflösung in Rust nur in lib.rs.
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

let wurzel: string | undefined;
afterEach(async () => {
  if (wurzel) await rm(wurzel, { recursive: true, force: true });
  wurzel = undefined;
});

async function pruefe(dateien: Record<string, string>) {
  wurzel = await mkdtemp(join(tmpdir(), 'lexlata-appdata-'));
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    await mkdir(join(wurzel, pfad, '..'), { recursive: true });
    await writeFile(join(wurzel, pfad), inhalt);
  }
  return spawnSync(
    process.execPath,
    ['scripts/pruefungen/plattform/rust-appdata-guard.mjs', wurzel],
    {
      encoding: 'utf8',
    },
  );
}

it('erlaubt die AppData-Auflösung in lib.rs', async () => {
  const ergebnis = await pruefe({ 'src-tauri/src/lib.rs': 'app.path().app_data_dir()\n' });
  expect(ergebnis.status).toBe(0);
});

it.each(['app.path().app_data_dir()', 'BaseDirectory::AppData', 'app.path().local_data_dir()'])(
  'meldet %s außerhalb von lib.rs mit Datei und Zeile',
  async (aufruf) => {
    const ergebnis = await pruefe({
      'src-tauri/src/lib.rs': '',
      'src-tauri/src/fenster/a.rs': `fn a() {}\n${aufruf};\n`,
    });
    expect(ergebnis.status).toBe(1);
    expect(ergebnis.stderr).toContain('src-tauri/src/fenster/a.rs:2:');
  },
);
