// exportnamen-eindeutig.test.ts
// Projektweit eindeutige Exportnamen eigener Deklarationen unter src/.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { doppelteExportnamen, istGeprueft } from './exportnamen-eindeutig.mjs';

const pruefe = (dateien: Record<string, string>) =>
  doppelteExportnamen(Object.entries(dateien).map(([pfad, quelltext]) => ({ pfad, quelltext })));

describe('doppelteExportnamen', () => {
  it('lässt verschiedene Namen in verschiedenen Dateien zu', () => {
    expect(
      pruefe({ 'src/a.ts': 'export const a = 1;', 'src/b.ts': 'export const b = 1;' }),
    ).toEqual([]);
  });

  it.each([
    ['Funktion', 'export function x() {}'],
    ['Konstante', 'export const x = 1;'],
    ['Variable mit Destrukturierung', 'export const { x } = { x: 1 };'],
    ['Klasse', 'export class x {}'],
    ['Typ', 'export type x = 1;'],
    ['Interface', 'export interface x { a: 1 }'],
    ['Enum', 'export enum x { A }'],
    ['Komponente', 'export function x() { return null; }'],
    ['Standardexport mit Namen', 'export default function x() {}'],
    ['Standardexport einer Klasse', 'export default class x {}'],
    ['nachträglicher Export einer eigenen Deklaration', 'const x = 1; export { x };'],
    ['nachträglicher Typexport', 'type x = 1; export type { x };'],
    ['umbenannter Export einer eigenen Deklaration', 'const y = 1; export { y as x };'],
  ])('meldet denselben Namen in zwei Dateien (%s)', (_fall, quelle) => {
    expect(
      pruefe({ 'src/b.tsx': quelle, 'src/a.ts': 'export const x = 1;', 'src/c.ts': '' }),
    ).toEqual([{ name: 'x', dateien: ['src/a.ts', 'src/b.tsx'] }]);
  });

  it('fasst mehr als zwei Dateien zu einem Fund zusammen und sortiert nach Namen', () => {
    expect(
      pruefe({
        'src/c.ts': 'export const z = 1; export const x = 1;',
        'src/a.ts': 'export const x = 1; export type z = 1;',
        'src/b.ts': 'export function x() {}',
      }),
    ).toEqual([
      { name: 'x', dateien: ['src/a.ts', 'src/b.ts', 'src/c.ts'] },
      { name: 'z', dateien: ['src/a.ts', 'src/c.ts'] },
    ]);
  });

  it('zählt Überladungen und Typ-Wert-Paare innerhalb einer Datei nur einmal', () => {
    expect(
      pruefe({
        'src/a.ts':
          'export function x(a: string): void; export function x(a: number): void; export function x(a: unknown) {} export type x = 1;',
      }),
    ).toEqual([]);
  });

  it.each([
    ['Weitergabe aus anderer Datei', "export { x } from './a';"],
    ['Typweitergabe', "export type { x } from './a';"],
    ['Sammelweitergabe', "export * from './a';"],
    ['Weitergabe eines importierten Namens', "import { x } from './a'; export { x };"],
    ['Weitergabe eines Standardimports', "import x from './a'; export { x };"],
    ['Weitergabe eines Namensraumimports', "import * as x from './a'; export { x };"],
    ['nicht exportierte Deklaration', 'const x = 1;'],
    ['anonymer Standardexport', 'export default function () {}'],
  ])('zählt keine bloße Weitergabe oder fremde Deklaration (%s)', (_fall, quelle) => {
    expect(pruefe({ 'src/a.ts': 'export const x = 1;', 'src/b.ts': quelle })).toEqual([]);
  });
});

describe('istGeprueft', () => {
  it.each([
    ['src/lib/a.ts', true],
    ['src/components/A.tsx', true],
    ['src/test/hilfe.ts', true],
    ['src/lib/a.test.ts', false],
    ['src/components/A.test.tsx', false],
    ['src/lib/a.integration.test.ts', false],
    ['src/lib/modul/modul.index.ts', false],
    ['src/typen.d.ts', false],
    ['src/lib/a.mjs', false],
    ['scripts/a.ts', false],
  ])('%s → %s', (pfad, erwartet) => {
    expect(istGeprueft(pfad)).toBe(erwartet);
  });
});

describe('Aufruf als Skript', () => {
  const skript = resolve('scripts/pruefungen/architektur/interfaces/exportnamen-eindeutig.mjs');
  let wurzel: string | undefined;
  afterEach(() => {
    if (wurzel) rmSync(wurzel, { recursive: true, force: true });
    wurzel = undefined;
  });

  function lauf(dateien: Record<string, string>) {
    wurzel = mkdtempSync(join(tmpdir(), 'exportnamen-'));
    spawnSync('git', ['init', '-q'], { cwd: wurzel });
    for (const [pfad, inhalt] of Object.entries(dateien)) {
      mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
      writeFileSync(join(wurzel, pfad), inhalt);
    }
    return spawnSync('node', [skript], { cwd: wurzel, encoding: 'utf8' });
  }

  it('meldet Name, alle Dateien und den Lösungsweg und endet mit Exit-Code 1', () => {
    const ergebnis = lauf({
      'src/a.ts': 'export const doppelt = 1;',
      'src/b/b.ts': 'export function doppelt() {}',
      'src/b/b.test.ts': 'export const doppelt = 2;',
      'src/b/b.index.ts': "export { doppelt } from './b';",
    });
    expect(ergebnis.status).toBe(1);
    expect(ergebnis.stderr).toContain('„doppelt“');
    expect(ergebnis.stderr).toContain('src/a.ts');
    expect(ergebnis.stderr).toContain('src/b/b.ts');
    expect(ergebnis.stderr).not.toContain('b.test.ts');
    expect(ergebnis.stderr).toContain(
      'Namen nach Verantwortung unterscheiden oder doppelte Logik zusammenlegen; keine Ausnahme',
    );
  });

  it('endet ohne Funde mit Exit-Code 0', () => {
    const ergebnis = lauf({ 'src/a.ts': 'export const a = 1;', 'src/b.ts': 'export const b = 1;' });
    expect(ergebnis.stderr).not.toContain('exportiert');
    expect(ergebnis.status).toBe(0);
  });
});
