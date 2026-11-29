// modulauswertung.test.ts
// Modulauswertung an einem Mini-Projekt mit Dachmodul, Fachbereich und bekannten Aufrufern.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { liesModuldaten, werteModulAus, werteUebersichtAus } from './modulauswertung.mjs';

const skript = resolve(import.meta.dirname, 'modulauswertung.mjs');

const DIREKTIMPORTE = [
  { von: 'scripts/pruefung.test.ts', nach: 'src/lib/dach/b/b.kern.ts', grund: 'Test' },
  { von: 'scripts/pruefung.test.ts', nach: 'src/lib/fremd/fremd.ts', grund: 'Test' },
];

const DATEIEN: Record<string, string> = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      strict: true,
      noEmit: true,
      paths: { '@/*': ['./src/*'] },
    },
    include: ['src'],
  }),
  'scripts/pruefungen/architektur/module/modulgrenzen.cjs': `module.exports = { DIREKTIMPORTE: ${JSON.stringify(DIREKTIMPORTE)} };`,

  // Dachmodul mit Submodulen a und b und einer eigenen Funktion.
  'src/lib/dach/dach.index.ts': `
export { a1 } from './a/a.index';
export type { A2 } from './a/a.index';
export { b1 } from './b/b.index';
export function eigen() { return 0; }
`,
  'src/lib/dach/a/a.index.ts': `
export { a1, a3 } from './a.kern';
export type { A2 } from './a.kern';
`,
  'src/lib/dach/a/a.kern.ts': `
export const a1 = 1;
export interface A2 { wert: number }
export const a3 = 3;
`,
  'src/lib/dach/b/b.index.ts': `export { b1, b2 } from './b.kern';`,
  'src/lib/dach/b/b.kern.ts': `
import { a3 } from '../a/a.index';
export const b1 = a3;
export const b2 = 2;
`,

  // Aufrufer des Dachmoduls.
  'src/components/fenster/fenster.index.ts': `export { fensterWert } from './teil/nutzer';`,
  'src/components/fenster/teil/nutzer.ts': `
import { a1, b1 } from '@/lib/dach/dach.index';
export const fensterWert = a1 + b1;
`,
  'src/hooks/haken.ts': `
import { eigen, type A2 } from '@/lib/dach/dach.index';
export const haken: A2 = { wert: eigen() };
`,
  'src/hooks/haken.test.ts': `
import { a1 } from '@/lib/dach/dach.index';
export const probe = a1;
`,
  'src/main.ts': `
import { eigen } from '@/lib/dach/dach.index';
eigen();
`,

  // Fachbereich: zwei öffentliche Module reichen k1 aus dem internen Kern weiter.
  'src/lib/fach/oeffentlich/oeffentlich.index.ts': `
export { k1 } from '../intern/kern/kern.index';
export { o1 } from './o';
`,
  'src/lib/fach/oeffentlich/o.ts': `
import { k2 } from '../intern/kern/kern.index';
export const o1 = k2;
`,
  'src/lib/fach/zweites/zweites.index.ts': `export { k1 } from '../intern/kern/kern.index';`,
  'src/lib/fach/intern/kern/kern.index.ts': `export { k1, k2 } from './kern';`,
  'src/lib/fach/intern/kern/kern.ts': `
export const k1 = 1;
export const k2 = 2;
`,
  'src/lib/typen/intern/vertrag.types.ts':
    'export type Weitergereicht = string; export type NurIntern = number;',
  'src/lib/typen/vertrag.types.ts': `
export type { Weitergereicht } from './intern/vertrag.types';
export type Ungenutzt = number;
`,
  'src/lib/anderes/typen.ts': `
import type { Weitergereicht } from '@/lib/typen/vertrag.types';
export type Aufrufer = Weitergereicht;
`,
  'src/lib/typen/zweites/zweites.types.ts': 'export type Modultyp = boolean;',
  'src/lib/anderes/nutzt.ts': `
import { o1 } from '@/lib/fach/oeffentlich/oeffentlich.index';
import { k1 } from '@/lib/fach/zweites/zweites.index';
export const summe = o1 + k1;
`,
};

let projekt: string;
let interfaces: ReturnType<typeof liesModuldaten>['interfaces'];

beforeAll(() => {
  projekt = mkdtempSync(join(tmpdir(), 'lexlata-modulauswertung-'));
  for (const [pfad, inhalt] of Object.entries(DATEIEN)) {
    mkdirSync(dirname(join(projekt, pfad)), { recursive: true });
    writeFileSync(join(projekt, pfad), inhalt);
  }
  const moduldaten = liesModuldaten(projekt);
  interfaces = moduldaten.interfaces;
  expect(moduldaten.direktimporte).toEqual(DIREKTIMPORTE);
});

afterAll(() => rmSync(projekt, { recursive: true, force: true }));

describe('Auswertung eines Dachmoduls', () => {
  const auswertung = () =>
    werteModulAus({ interfaces, ordner: 'src/lib/dach', direktimporte: DIREKTIMPORTE });

  it('nennt je Name des Interfaces Herkunft und Aufrufer außerhalb, nach Produktivcode und Tests getrennt', () => {
    const { art, oeffentlich } = auswertung();
    expect(art).toBe('Dachmodul');
    expect(oeffentlich).toHaveLength(1);
    expect(oeffentlich[0].pfad).toBe('src/lib/dach/dach.index.ts');
    expect(oeffentlich[0].namen).toEqual([
      {
        name: 'a1',
        herkunft: 'a',
        produktiv: ['src/components/fenster/teil/nutzer.ts'],
        tests: ['src/hooks/haken.test.ts'],
      },
      { name: 'A2', herkunft: 'a', produktiv: ['src/hooks/haken.ts'], tests: [] },
      {
        name: 'b1',
        herkunft: 'b',
        produktiv: ['src/components/fenster/teil/nutzer.ts'],
        tests: [],
      },
      {
        name: 'eigen',
        herkunft: 'eigen',
        produktiv: ['src/hooks/haken.ts', 'src/main.ts'],
        tests: [],
      },
    ]);
  });

  it('zählt je Submodul weitergereichte und nur intern genutzte Namen samt verwendender Submodule', () => {
    expect(auswertung().intern).toEqual([
      {
        modul: 'a',
        pfad: 'src/lib/dach/a/a.index.ts',
        gesamt: 3,
        weitergereicht: [
          { name: 'a1', von: ['dach'] },
          { name: 'A2', von: ['dach'] },
        ],
        nurIntern: [{ name: 'a3', genutztVon: ['b'] }],
      },
      {
        modul: 'b',
        pfad: 'src/lib/dach/b/b.index.ts',
        gesamt: 2,
        weitergereicht: [{ name: 'b1', von: ['dach'] }],
        nurIntern: [{ name: 'b2', genutztVon: [] }],
      },
    ]);
  });

  it('gruppiert Aufrufer im Produktivcode nach Bereich und genutztem Submodul', () => {
    expect(auswertung().bereiche).toEqual([
      {
        bereich: 'components/fenster/teil',
        module: [
          { modul: 'a', anzahl: 1 },
          { modul: 'b', anzahl: 1 },
        ],
      },
      {
        bereich: 'hooks',
        module: [
          { modul: 'a', anzahl: 1 },
          { modul: 'eigen', anzahl: 1 },
        ],
      },
      { bereich: 'src', module: [{ modul: 'eigen', anzahl: 1 }] },
    ]);
  });

  it('nennt nur die Direktimport-Ausnahmen in den Ordner', () => {
    expect(auswertung().direktimporte).toEqual([
      { von: 'scripts/pruefung.test.ts', nach: 'b/b.kern.ts' },
    ]);
  });
});

describe('Auswertung eines Fachbereichs', () => {
  const auswertung = () =>
    werteModulAus({ interfaces, ordner: 'src/lib/fach/', direktimporte: DIREKTIMPORTE });

  it('trennt öffentliche Module von Modulen unter intern/', () => {
    const { art, oeffentlich, intern } = auswertung();
    expect(art).toBe('Fachbereich');
    expect(oeffentlich.map((m) => m.modul)).toEqual(['oeffentlich', 'zweites']);
    expect(intern.map((m) => m.modul)).toEqual(['intern/kern']);
  });

  it('nennt Herkunft und Aufrufer der öffentlichen Namen', () => {
    const { oeffentlich } = auswertung();
    expect(oeffentlich[0].namen).toEqual([
      { name: 'k1', herkunft: 'intern/kern', produktiv: [], tests: [] },
      { name: 'o1', herkunft: 'eigen', produktiv: ['src/lib/anderes/nutzt.ts'], tests: [] },
    ]);
    expect(oeffentlich[1].namen).toEqual([
      { name: 'k1', herkunft: 'intern/kern', produktiv: ['src/lib/anderes/nutzt.ts'], tests: [] },
    ]);
  });

  it('nennt alle öffentlichen Module, die einen internen Namen weiterreichen', () => {
    expect(auswertung().intern[0]).toMatchObject({
      gesamt: 2,
      weitergereicht: [{ name: 'k1', von: ['oeffentlich', 'zweites'] }],
      nurIntern: [{ name: 'k2', genutztVon: ['oeffentlich'] }],
    });
  });

  it('gruppiert Aufrufer nach öffentlichem Modul', () => {
    expect(auswertung().bereiche).toEqual([
      {
        bereich: 'lib/anderes',
        module: [
          { modul: 'oeffentlich', anzahl: 1 },
          { modul: 'zweites', anzahl: 1 },
        ],
      },
    ]);
  });
});

describe('Auswertung von Fachbereichs-Typdateien', () => {
  it('erfasst die öffentlichen Typnamen, ihre Herkunft und ihre Aufrufer', () => {
    const { art, oeffentlich, intern } = werteModulAus({
      interfaces,
      ordner: 'src/lib/typen',
      direktimporte: DIREKTIMPORTE,
    });
    expect(art).toBe('Fachbereich');
    expect(oeffentlich).toEqual([
      {
        modul: 'vertrag.types.ts',
        pfad: 'src/lib/typen/vertrag.types.ts',
        typzugang: 'oeffentlich',
        namen: [
          { name: 'Ungenutzt', herkunft: 'eigen', produktiv: [], tests: [] },
          {
            name: 'Weitergereicht',
            herkunft: 'intern/vertrag.types.ts',
            produktiv: ['src/lib/anderes/typen.ts'],
            tests: [],
          },
        ],
      },
    ]);
    expect(intern).toMatchObject([{ pfad: 'src/lib/typen/intern/vertrag.types.ts', gesamt: 2 }]);
  });

  it('zählt nur öffentliche Typzugänge in der Übersicht', () => {
    const uebersicht = werteUebersichtAus({ interfaces, direktimporte: DIREKTIMPORTE });
    expect(uebersicht.filter((m) => m.pfad.startsWith('src/lib/typen/'))).toMatchObject([
      { pfad: 'src/lib/typen/vertrag.types.ts', namen: 2, ungenutzt: 1 },
    ]);
  });
});

describe('Übersicht und Aufruf', () => {
  it('zählt je Interface Namen, nur von Tests genutzte, ungenutzte, Submodule und Ausnahmen', () => {
    const uebersicht = werteUebersichtAus({ interfaces, direktimporte: DIREKTIMPORTE });
    expect(uebersicht.find((m) => m.ordner === 'src/lib/dach')).toEqual({
      ordner: 'src/lib/dach',
      pfad: 'src/lib/dach/dach.index.ts',
      namen: 4,
      nurTests: 0,
      ungenutzt: 0,
      submodule: 2,
      ausnahmen: 1,
    });
    expect(uebersicht.find((m) => m.ordner === 'src/lib/dach/b')).toMatchObject({
      namen: 2,
      ungenutzt: 1,
      submodule: 0,
    });
  });

  it('meldet einen Ordner ohne Module als Fehler', () => {
    expect(() =>
      werteModulAus({ interfaces, ordner: 'src/hooks', direktimporte: DIREKTIMPORTE }),
    ).toThrow(/weder Interface noch Module/);
  });

  it('gibt den Bericht zu einem Ordner und ohne Angabe die Übersicht aus', () => {
    const lauf = (...args: string[]) =>
      spawnSync(process.execPath, [skript, ...args], { cwd: projekt, encoding: 'utf8' });
    const modul = lauf('src/lib/dach/');
    expect(modul.status).toBe(0);
    expect(modul.stdout).toContain('Dachmodul src/lib/dach – 2 Submodule');
    expect(modul.stdout).toContain('scripts/pruefung.test.ts → b/b.kern.ts');
    const uebersicht = lauf();
    expect(uebersicht.status).toBe(0);
    expect(uebersicht.stdout).toMatch(/4\s+0\s+0\s+2\s+1\s+src\/lib\/dach\n/);
    const fehler = lauf('src/hooks');
    expect(fehler.status).toBe(1);
    expect(fehler.stderr).toContain('weder Interface noch Module');
  });
});
