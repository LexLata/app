// weiterreichen-eindeutig.test.ts
// Eindeutiger Besitzer weitergereichter Namen aus intern/ an einem Mini-Projekt mit Fachbereich.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { pruefeWeiterreichen } from './weiterreichen-eindeutig.mjs';

const { ermittleModulbestand } = createRequire(import.meta.url)('../module/modulgrenzen.cjs') as {
  ermittleModulbestand: (
    wurzel: string,
    konfiguration: { externeModule: { pfad: string }[] },
  ) => { fachbereiche: string[] };
};

const FB = 'src/lib/bereich';
// Die internen Module kern und xml erkennt der Modulbestand selbst.
const EXTERNE_MODULE = [{ pfad: `${FB}/eins` }, { pfad: `${FB}/zwei` }];

/** Funde im Projekt mit dessen Modulbestand. */
const pruefe = (w: string, weitere: { pfad: string }[] = []) =>
  pruefeWeiterreichen(
    w,
    ermittleModulbestand(w, { externeModule: [...EXTERNE_MODULE, ...weitere] }),
  );
const GRUND: Record<string, string> = {
  [`${FB}/intern/kern/kern.index.ts`]: 'export const a = 1; export const b = 2; export type T = 1;',
  [`${FB}/intern/xml/xml.index.ts`]: 'export const a = 3;',
  [`${FB}/eins/eins.index.ts`]: "export { a } from '../intern/kern/kern.index';",
  [`${FB}/zwei/zwei.index.ts`]: "export { b } from '../intern/kern/kern.index';",
};

let wurzel: string | undefined;
afterEach(() => {
  if (wurzel) rmSync(wurzel, { recursive: true, force: true });
  wurzel = undefined;
});

function projekt(dateien: Record<string, string>): string {
  wurzel = mkdtempSync(join(tmpdir(), 'weiterreichen-'));
  for (const [pfad, inhalt] of Object.entries({ ...GRUND, ...dateien })) {
    mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
    writeFileSync(join(wurzel, pfad), inhalt);
  }
  return wurzel;
}

describe('Weiterreichen aus intern/ mit eindeutigem Besitzer', () => {
  it('lässt verschiedene Namen in verschiedenen öffentlichen Modulen zu', () => {
    expect(pruefe(projekt({}))).toEqual([]);
  });

  it.each([
    ['direkt', "export { a } from '@/lib/bereich/intern/kern/kern.index';"],
    ['über einen Import', "import { a } from '../intern/kern/kern.index'; export { a };"],
    ['als Typ', "export type { a } from '../intern/kern/kern.index';"],
    ['aus einem anderen internen Modul', "export { a } from '../intern/xml/xml.index';"],
  ])('meldet denselben Namen in zwei öffentlichen Modulen (%s)', (_fall, quelle) => {
    expect(pruefe(projekt({ [`${FB}/zwei/zwei.index.ts`]: quelle }))).toEqual([
      {
        fachbereich: FB,
        name: 'a',
        interfaces: [`${FB}/eins/eins.index.ts`, `${FB}/zwei/zwei.index.ts`],
      },
    ]);
  });

  it.each([
    ['einen eigenen Namen gleichen Namens', 'export const a = 5;'],
    ['einen Namen aus einem eigenen Submodul', "export { a } from './teil/teil.index';"],
    [
      'einen importierten, aber nicht weitergereichten Namen',
      "import { a } from '../intern/kern/kern.index'; export const c = a + 1;",
    ],
  ])('zählt %s nicht als Weiterreichen', (_fall, quelle) => {
    expect(
      pruefe(
        projekt({
          [`${FB}/zwei/zwei.index.ts`]: quelle,
          [`${FB}/zwei/teil/teil.index.ts`]: 'export const a = 6;',
        }),
        [{ pfad: `${FB}/zwei/teil` }],
      ),
    ).toEqual([]);
  });

  it('meldet dieselbe Typweitergabe in Modul-Interface und öffentlichem Typzugang', () => {
    expect(
      pruefe(
        projekt({
          [`${FB}/intern/vertrag.types.ts`]: 'export type T = number;',
          [`${FB}/eins/eins.index.ts`]: "export type { T } from '../intern/vertrag.types';",
          [`${FB}/vertrag.types.ts`]:
            "export type { T }; import type { T } from './intern/vertrag.types';",
        }),
      ),
    ).toEqual([
      {
        fachbereich: FB,
        name: 'T',
        interfaces: [`${FB}/eins/eins.index.ts`, `${FB}/vertrag.types.ts`],
      },
    ]);
  });

  it('beendet sich mit Exit-Code 1 und nennt Name und Interfaces', () => {
    const w = projekt({
      'package.json': '{}',
      [`${FB}/zwei/zwei.index.ts`]: "export { a } from '../intern/kern/kern.index';",
      'scripts/pruefungen/architektur/module/modulgrenzen.cjs': `module.exports = { EXTERNE_MODULE: ${JSON.stringify(EXTERNE_MODULE)} };`,
    });
    const lauf = spawnSync(
      process.execPath,
      [resolve(import.meta.dirname, 'weiterreichen-eindeutig.mjs')],
      { cwd: w, encoding: 'utf8' },
    );
    expect(lauf.status).toBe(1);
    expect(lauf.stderr).toContain(
      `„a“ wird mehrfach aus intern/ weitergereicht: ${FB}/eins/eins.index.ts, ${FB}/zwei/zwei.index.ts`,
    );
  });
});
