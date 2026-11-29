// scripts/pruefungen/codequalitaet/formatieren.mjs
// Erste Prüfung von npm run pruefen/vollpruefen: formatiert lokal alle Dateien mit
// Prettier, damit die folgenden Prüfungen den Stand sehen, den auch ein Commit erhält.
// In der CI (Umgebungsvariable CI) wird nur geprüft: Ein unformatiert eingecheckter
// Stand soll dort auffallen statt still korrigiert zu werden.
//
// Aufruf: node scripts/pruefungen/codequalitaet/formatieren.mjs (npm run pruefen:format)

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const prettier = fileURLToPath(
  new URL('../../../node_modules/prettier/bin/prettier.cjs', import.meta.url),
);
const modus = process.env.CI ? '--check' : '--write';
const { status, error } = spawnSync(
  process.execPath,
  [prettier, modus, '--cache', '--log-level', 'warn', '.'],
  { stdio: 'inherit', cwd: fileURLToPath(new URL('../../..', import.meta.url)) },
);
if (error) console.error(`Prettier nicht gestartet: ${error.message}`);
process.exitCode = error ? 1 : (status ?? 1);
