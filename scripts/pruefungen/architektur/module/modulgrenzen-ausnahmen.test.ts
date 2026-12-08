// modulgrenzen-ausnahmen.test.ts
// Prüft anhand aufgelöster Importe und gescannter Attrappen, welche Ausnahmen erforderlich sind.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const modulgrenzen = fileURLToPath(new URL('./modulgrenzen.cjs', import.meta.url));
const MODUL = 'src/kern';
const HUELLE = `${MODUL}/dateizugriff`;
const INTERFACE = `${HUELLE}/dateizugriff.index.ts`;
const TEST = 'src/aussen.test.ts';
const ALT = `${MODUL}/alt.ts`;
const NEU = `${MODUL}/neu.ts`;

let wurzel: string | undefined;
afterEach(() => {
  if (wurzel) rmSync(wurzel, { recursive: true, force: true });
  wurzel = undefined;
});

function pruefe(
  skript: string,
  dateien: Record<string, string>,
  direkteZiele: string[] = [],
  attrappeVonAussen = false,
  weitereModule: string[] = [],
) {
  wurzel = mkdtempSync(join(tmpdir(), 'lexlata-ausnahmen-'));
  const alleDateien = {
    'package.json': '{}',
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
    'scripts/pruefungen/architektur/module/modulgrenzen.cjs': `
      exports.EXTERNE_MODULE = [
        { pfad: '${MODUL}' },
        { pfad: '${HUELLE}', ${attrappeVonAussen ? "attrappeVonAussen: 'Dateisystem'," : ''} },
        ...${JSON.stringify(weitereModule.map((pfad) => ({ pfad })))},
      ];
      exports.DIREKTIMPORTE = ${JSON.stringify(
        direkteZiele.map((nach) => ({ von: TEST, nach, grund: 'Fixture' })),
      )};
    `,
    'scripts/pruefungen/architektur/module/dependency-cruiser.cjs': `
      const { modulRegeln, ladeModulbestand, fachbereichRegeln, typzugangRegeln, ENTWICKLERLAUF_REGELN } = require(${JSON.stringify(modulgrenzen)});
      const { module: modulliste, fachbereiche, direktimporte } = ladeModulbestand(process.cwd());
      module.exports = {
        forbidden: [
          ...modulRegeln(modulliste, direktimporte),
          ...fachbereichRegeln(fachbereiche, direktimporte),
          ...typzugangRegeln(fachbereiche),
          ...ENTWICKLERLAUF_REGELN,
        ],
        options: { tsPreCompilationDeps: true, tsConfig: { fileName: 'tsconfig.json' } },
      };
    `,
    [ALT]: 'export type Fachwert = number;',
    [NEU]: 'export const fachwert = 1;',
    [INTERFACE]: 'export const dateizugriff = 1;',
    [`${MODUL}/kern.index.ts`]: 'export const kern = 1;',
    ...dateien,
  };
  for (const [pfad, inhalt] of Object.entries(alleDateien)) {
    const ziel = join(wurzel, pfad);
    mkdirSync(dirname(ziel), { recursive: true });
    writeFileSync(ziel, inhalt);
  }
  return spawnSync(process.execPath, [fileURLToPath(new URL(skript, import.meta.url))], {
    cwd: wurzel,
    encoding: 'utf8',
  });
}

const importpruefung = './modulgrenzen-pruefen.mjs';
const attrappenpruefung = './modulgrenzen-attrappen.mjs';
const interfacePfad = './kern/dateizugriff/dateizugriff.index';
const attrappe = `vi.mock('${interfacePfad}');`;
const typisierteAttrappe = `vi.mock(import('${interfacePfad}'));`;
const dynamischerImport = `export const lade = () => import('${interfacePfad}');`;

describe('Laufzeitzugriffe auf Typdateien', () => {
  const typdatei = 'src/bereich/vertrag.types.ts';
  const pfad = './bereich/vertrag.types';

  it('erlaubt import() in einer reinen Typdefinition', () => {
    const lauf = pruefe(importpruefung, {
      'src/bereich/intern/vertrag.types.ts': 'export type T = number;',
      [typdatei]: "export type { T } from './intern/vertrag.types';",
      'src/aussen.ts': `export type T = import('${pfad}').T;`,
    });
    expect(lauf.stderr).toBe('');
    expect(lauf.status, lauf.stdout).toBe(0);
  });

  it.each([
    [TEST, `import {} from '${pfad}';`],
    [TEST, `export {} from '${pfad}';`],
    [TEST, `export type T = import('${pfad}').T; export const lade = () => import('${pfad}');`],
    [
      'src/aussen.ts',
      `export type T = import('${pfad}').T; export const lade = () => import('${pfad}');`,
    ],
  ])(
    'weist %s mit %s auch bei einem als Typzugriff erkannten Graph-Eintrag ab',
    (datei, inhalt) => {
      const lauf = pruefe(importpruefung, {
        'src/bereich/intern/vertrag.types.ts': 'export type T = number;',
        [typdatei]: "export type { T } from './intern/vertrag.types';",
        [datei]: inhalt,
      });
      expect(lauf.status).toBe(1);
      expect(lauf.stderr).toContain(datei);
      expect(lauf.stderr).toContain(typdatei);
    },
  );
});

describe('Direktimport-Ausnahmen', () => {
  it.each([
    "export type { Fachwert } from '@/kern/alt';",
    "export const lade = () => import('./kern/alt');",
    "vi.mock('@/kern/alt');",
    "vi.mock(import('@/kern/alt'));",
    "vi.importActual('@/kern/alt');",
  ])('erkennt die nötige Kante bei %s', (inhalt) => {
    const lauf = pruefe(importpruefung, { [TEST]: inhalt }, [ALT]);
    expect(lauf.stderr).toBe('');
    expect(lauf.status).toBe(0);
  });

  it.each([
    ['entfernt', '', [ALT]],
    [
      'verschoben, mit weiterhin nötiger anderer Einzelkante',
      "export const lade = () => import('./kern/neu');",
      [ALT, NEU],
    ],
  ] as const)('meldet eine fehlende Kante (%s)', (_fall, inhalt, ziele) => {
    const lauf = pruefe(importpruefung, { [TEST]: inhalt }, [...ziele]);
    expect(lauf.status).toBe(1);
    expect(lauf.stderr).toContain(`${TEST} → ${ALT}`);
    expect(lauf.stderr).toContain('keine aufgelöste Kante');
    expect(lauf.stderr).not.toContain(`${TEST} → ${NEU}`);
  });

  it('meldet einen regulären Interface-Import als überholte Ausnahme', () => {
    const ziel = `${MODUL}/kern.index.ts`;
    const lauf = pruefe(importpruefung, { [TEST]: "export { kern } from './kern/kern.index';" }, [
      ziel,
    ]);
    expect(lauf.status).toBe(1);
    expect(lauf.stderr).toContain(`${TEST} → ${ziel}`);
    expect(lauf.stderr).toContain('ohne die Ausnahme zulässig');
  });

  it.each([attrappe, typisierteAttrappe])(
    'meldet die bereits gedeckte Einzelkante bei %s',
    (inhalt) => {
      const lauf = pruefe(importpruefung, { [TEST]: inhalt }, [INTERFACE], true);
      expect(lauf.status).toBe(1);
      expect(lauf.stderr).toContain(`${TEST} → ${INTERFACE}`);
      expect(lauf.stderr).toContain('ohne die Ausnahme zulässig');
    },
  );
});

describe('Attrappen-Ausnahmen', () => {
  it.each([
    attrappe,
    typisierteAttrappe,
    `import { vi } from 'vitest'; vi.mock(import('${interfacePfad}'));`,
    `import { vi as v } from 'vitest'; v.mock(import('${interfacePfad}'));`,
    `import * as vitest from 'vitest'; vitest.vi.mock(import('${interfacePfad}'));`,
  ])('erlaubt die von außen wirksame Attrappe %s in beiden Prüfungen', (inhalt) => {
    for (const skript of [importpruefung, attrappenpruefung]) {
      const lauf = pruefe(skript, { [TEST]: inhalt }, [], true);
      expect(lauf.stderr).toBe('');
      expect(lauf.status, lauf.stdout).toBe(0);
    }
  });

  it.each([
    dynamischerImport,
    `import { vi } from 'vitest'; export function f(vi: { mock: (value: unknown) => void }) { vi.mock(import('${interfacePfad}')); }`,
    `import { vi as v } from 'vitest'; export function f(v: { mock: (value: unknown) => void }) { v.mock(import('${interfacePfad}')); }`,
    `export function f(vi: { mock: (value: unknown) => void }) { vi.mock(import('${interfacePfad}')); }`,
    `import * as vitest from 'vitest'; export function f(vitest: { vi: { mock: (value: unknown) => void } }) { vitest.vi.mock(import('${interfacePfad}')); }`,
    `${typisierteAttrappe}\n${dynamischerImport}`,
    `${typisierteAttrappe}\nexport const lade = () => import('@/${interfacePfad.slice(2)}');`,
    `${typisierteAttrappe}\nexport { dateizugriff } from '${interfacePfad}';`,
  ])('verwirft den echten Import auf das Attrappenziel bei %s', (inhalt) => {
    const lauf = pruefe(importpruefung, { [TEST]: inhalt }, [], true);
    expect(lauf.status).toBe(1);
    expect(lauf.stdout).toContain('nur-kern-index-darf-von-aussen-genutzt-werden');
    expect(lauf.stdout).toContain(TEST);
    expect(lauf.stdout).toContain(INTERFACE);
  });

  it.each([
    ['letzte typisierte Attrappe entfernt', { [TEST]: dynamischerImport }, []],
    [
      'innerhalb der regulären Grenze',
      { [`${MODUL}/innen.test.ts`]: "vi.mock('./dateizugriff/dateizugriff.index');" },
      [],
    ],
    ['bereits durch Einzelkante gedeckt', { [TEST]: attrappe }, [INTERFACE]],
    [
      'nur importActual',
      { [TEST]: "vi.importActual('./kern/dateizugriff/dateizugriff.index');" },
      [],
    ],
  ] satisfies [string, Record<string, string>, string[]][])(
    'meldet eine überholte Freigabe (%s)',
    (_fall, dateien, ziele) => {
      const lauf = pruefe(attrappenpruefung, dateien, ziele, true);
      expect(lauf.status).toBe(1);
      expect(lauf.stderr).toContain(INTERFACE);
      expect(lauf.stderr).toContain('Keine Attrappe benötigt diese Freigabe');
    },
  );

  it('lässt einen gewöhnlichen Import durch attrappeVonAussen weiterhin scheitern', () => {
    const lauf = pruefe(
      importpruefung,
      { [TEST]: "export { dateizugriff } from './kern/dateizugriff/dateizugriff.index';" },
      [],
      true,
    );
    expect(lauf.status).toBe(1);
    expect(lauf.stdout).toContain('nur-kern-index-darf-von-aussen-genutzt-werden');
  });
});

describe('Laufzeitgrenze des Entwicklerlaufs', () => {
  const modul = 'src/lib/import/entwicklerlauf';
  const ziel = `${modul}/entwicklerlauf.index.ts`;
  const pfad = './lib/import/entwicklerlauf/entwicklerlauf.index';
  const dynamisch = `export const lade = () => import('${pfad}');`;
  const statisch = `export { starteEntwicklerlauf } from '${pfad}';`;
  const appPfad = `.${pfad}`;

  it.each([
    [
      'src/desktop/App.tsx',
      `export const lade = () => import('${appPfad}');`,
      'app-ohne-entwicklerlaufsteuerung',
    ],
    [
      'src/desktop/App.tsx',
      `export { starteEntwicklerlauf } from '${appPfad}';`,
      'app-ohne-entwicklerlaufsteuerung',
    ],
    ['src/main.tsx', statisch, 'entwicklerlauf-einstieg-nur-dynamisch'],
  ])('verwirft den Laufzeitimport aus %s', (quelle, inhalt, regel) => {
    const lauf = pruefe(
      importpruefung,
      {
        [quelle]: inhalt,
        [ziel]: 'export const starteEntwicklerlauf = () => {};',
      },
      [],
      false,
      [modul],
    );
    expect(lauf.status).toBe(1);
    expect(lauf.stdout + lauf.stderr).toContain(regel);
  });

  it('erlaubt main.tsx den dynamischen Einstieg', () => {
    const lauf = pruefe(
      importpruefung,
      {
        'src/main.tsx': dynamisch,
        [ziel]: 'export const starteEntwicklerlauf = () => {};',
      },
      [],
      false,
      [modul],
    );
    expect(lauf.status).toBe(0);
  });
});

describe('Neues internes Modul ohne Eintrag', () => {
  const dateien = (importzeile: string) => ({
    'src/bereich/intern/neu/neu.index.ts': "export { wert } from './wert';",
    'src/bereich/intern/neu/wert.ts': 'export const wert = 1;',
    'src/bereich/nutzer.ts': `${importzeile} export const kopie = wert;`,
  });

  it('erlaubt den Import über das Interface', () => {
    const lauf = pruefe(importpruefung, dateien("import { wert } from './intern/neu/neu.index';"));
    expect(lauf.stdout + lauf.stderr).not.toContain('nur-neu-index');
    expect(lauf.status).toBe(0);
  });

  it('verwirft den Direktimport in das Innere', () => {
    const lauf = pruefe(importpruefung, dateien("import { wert } from './intern/neu/wert';"));
    expect(lauf.status).toBe(1);
    expect(lauf.stdout).toContain('nur-neu-index-darf-von-aussen-genutzt-werden');
  });
});
