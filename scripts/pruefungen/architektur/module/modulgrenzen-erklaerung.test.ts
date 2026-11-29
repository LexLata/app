// modulgrenzen-erklaerung.test.ts
// Ein Fund der Modulgrenzen nennt in der Ausgabe von npm run pruefen:modulgrenzen
// zulässige Lösungswege und den Abstimmungsvorbehalt für Ausnahmen.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

interface Direktimport {
  von: string;
  nach: string;
  grund: string;
}

const require = createRequire(import.meta.url);
const { modulRegeln, fachbereichRegeln } = require('./modulgrenzen.cjs') as {
  modulRegeln: (module: { pfad: string }[], direktimporte: Direktimport[]) => object[];
  fachbereichRegeln: (fachbereiche: string[], direktimporte: Direktimport[]) => object[];
};

const FB = 'src/lib/bereich';
const MODULE = [{ pfad: 'src/lib/modul' }, { pfad: `${FB}/intern/kern` }];
const DIREKTIMPORTE: Direktimport[] = [
  { von: 'src/aussen/abgestimmt.ts', nach: 'src/lib/modul/erlaubt.ts', grund: 'Probegrund.' },
  { von: 'src/aussen/abgestimmt.ts', nach: `${FB}/intern/kern/erlaubt.ts`, grund: 'Probegrund.' },
];
const DATEIEN: Record<string, string> = {
  'src/lib/modul/modul.index.ts': "export { a } from './inneres';",
  'src/lib/modul/inneres.ts': 'export const a = 1;',
  'src/lib/modul/erlaubt.ts': 'export const b = 1;',
  [`${FB}/intern/kern/kern.index.ts`]: "export { k } from './kern';",
  [`${FB}/intern/kern/kern.ts`]: 'export const k = 1;',
  [`${FB}/intern/kern/erlaubt.ts`]: 'export const e = 1;',
  'src/aussen/modulfund.ts': "export { a } from '../lib/modul/inneres';",
  'src/aussen/internfund.ts': "export { k } from '../lib/bereich/intern/kern/kern';",
  'src/aussen/abgestimmt.ts':
    "export { a } from '../lib/modul/inneres'; export { k } from '../lib/bereich/intern/kern/kern';",
};

let wurzel: string | undefined;
afterEach(() => {
  if (wurzel) rmSync(wurzel, { recursive: true, force: true });
  wurzel = undefined;
});

/** Ausführlicher Bericht wie in modulgrenzen-pruefen.mjs. */
async function ausgabe(): Promise<string> {
  const { cruise } = await import('dependency-cruiser');
  wurzel = realpathSync(mkdtempSync(join(tmpdir(), 'modulgrenzen-erklaerung-')));
  for (const [pfad, inhalt] of Object.entries(DATEIEN)) {
    mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
    writeFileSync(join(wurzel, pfad), inhalt);
  }
  const ergebnis = await cruise(['src'], {
    baseDir: wurzel,
    tsPreCompilationDeps: true,
    outputType: 'err-long',
    validate: true,
    ruleSet: {
      forbidden: [...modulRegeln(MODULE, DIREKTIMPORTE), ...fachbereichRegeln([FB], DIREKTIMPORTE)],
    } as never,
  });
  // Farbcodes entfernen, Zeilenumbrüche der Ausgabe zusammenziehen.
  return stripVTControlCharacters(String(ergebnis.output)).replace(/\s+/g, ' ');
}

/** Text vom Fund der Regel bis zum nächsten Fund. */
function abschnitt(text: string, regel: string): string {
  const beginn = text.indexOf(`error ${regel}:`);
  expect(beginn, `Fund der Regel ${regel}`).toBeGreaterThanOrEqual(0);
  const ende = text.indexOf(' error ', beginn + 1);
  return text.slice(beginn, ende === -1 ? undefined : ende);
}

describe('Erklärung bei Funden der Modulgrenzen', () => {
  it.each([
    ['Basisregel eines Moduls', 'nur-modul-index-darf-von-aussen-genutzt-werden', 'Interface'],
    [
      'Direktimportregel eines Moduls',
      'nur-definierte-direktimporte-src-aussen-abgestimmt-ts-nach-modul',
      'Interface',
    ],
    [
      'Sperre für intern/',
      'intern-nur-im-fachbereich-src-lib-bereich',
      'öffentliches Modul des Fachbereichs',
    ],
    [
      'Direktimportregel für intern/',
      'nur-definierte-direktimporte-src-aussen-abgestimmt-ts-nach-src-lib-bereich-intern',
      'öffentliches Modul des Fachbereichs',
    ],
  ])('nennt bei der %s Lösungsweg und Abstimmungsvorbehalt', async (_fall, regel, weg) => {
    const text = abschnitt(await ausgabe(), regel);
    expect(text).toContain('Lösung:');
    expect(text).toContain(weg);
    expect(text).toContain('zuständige Modul verschieben');
    expect(text).toContain('sonst den Nutzer fragen');
    expect(text).toContain(
      'Keine Ausnahme in DIREKTIMPORTE ohne vorherige Abstimmung mit dem Nutzer',
    );
  });
});
