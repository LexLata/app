// scripts/pruefungen/plattform/rust-appdata-guard.mjs
//
// Pendant zur TS-Regel "tauri-path-nur-in-pfadhelfern" in
// scripts/pruefungen/architektur/module/dependency-cruiser.cjs, nur für die Rust-Seite: local_data_dir(),
// app_data_dir() und BaseDirectory::AppData dürfen ausschließlich in lib.rs
// (innerhalb von app_daten_basis_pfad()) verwendet werden – app_data_dir() würde
// den Ordner nach dem Identifier "org.lexlata" statt "LexLata" benennen.
// dependency-cruiser prüft nur JS/TS, daher diese einfache Textsuche.
//
// Aufruf: node scripts/pruefungen/plattform/rust-appdata-guard.mjs (npm run pruefen:rust-appdata)

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Optionaler Wurzelordner als Argument (für Tests).
const WURZEL = process.argv[2] ?? fileURLToPath(new URL('../../..', import.meta.url));
const QUELLEN = join(WURZEL, 'src-tauri', 'src');
const ERLAUBT = 'src-tauri/src/lib.rs';
const MUSTER = /app_data_dir\(|BaseDirectory::AppData|\.local_data_dir\(/;

const treffer = [];
for (const eintrag of readdirSync(QUELLEN, { recursive: true, withFileTypes: true })) {
  if (!eintrag.isFile() || !eintrag.name.endsWith('.rs')) continue;
  const pfad = relative(WURZEL, join(eintrag.parentPath, eintrag.name)).split(sep).join('/');
  if (pfad === ERLAUBT) continue;
  readFileSync(join(WURZEL, pfad), 'utf8')
    .split('\n')
    .forEach((zeile, index) => {
      if (MUSTER.test(zeile)) treffer.push(`${pfad}:${index + 1}:${zeile.trim()}`);
    });
}

if (treffer.length) {
  console.error(
    '❌ AppData-Pfadauflösung außerhalb von app_daten_basis_pfad() in lib.rs gefunden:',
  );
  for (const zeile of treffer) console.error(zeile);
  console.error(
    '\n   Bitte stattdessen app_daten_basis_pfad(&app) aus lib.rs verwenden/erweitern,\n' +
      '   statt lokal erneut local_data_dir()/app_data_dir()/BaseDirectory::AppData aufzurufen.',
  );
  process.exitCode = 1;
} else {
  console.log('✅ AppData-Pfadauflösung (Rust): nur in lib.rs (Wrapper).');
}
