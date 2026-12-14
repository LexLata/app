// Startet den BW-Browsertest mit lokal installiertem Chromium (Nutzerabnahme, nicht Teil von npm run pruefen).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const vitest = fileURLToPath(new URL('../../../node_modules/vitest/vitest.mjs', import.meta.url));
const { status } = spawnSync(
  process.execPath,
  [vitest, 'run', 'src/lib/import/cloud/cloudBwBrowser.integration.test.ts'],
  { stdio: 'inherit', env: { ...process.env, LEXLATA_BW_BROWSERTEST: '1' } },
);
process.exitCode = status ?? 1;
