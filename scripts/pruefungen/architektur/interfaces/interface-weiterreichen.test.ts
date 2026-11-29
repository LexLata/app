// interface-weiterreichen.test.ts
// Quelltextproben für umbenannte und von außerhalb des Modulordners weitergereichte
// Interface-Namen sowie für Logik (Anweisungen mit Laufzeitwirkung) in Interface-Dateien.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const regel = require('../../../../eslint-rules/interface-weiterreichen.cjs');
const wurzel = resolve(import.meta.dirname, '../../../..');
const INTERFACE = 'src/lib/beispiel/beispiel.index.ts';

function meldungen(quelle: string, datei = INTERFACE, projektwurzel = wurzel) {
  return new Linter({ cwd: projektwurzel })
    .verify(
      quelle,
      [
        {
          files: ['**/*.ts'],
          languageOptions: { parser: tseslint.parser },
          plugins: { lexlata: { rules: { weiterreichen: regel } } },
          rules: { 'lexlata/weiterreichen': 'error' },
        },
      ],
      { filename: resolve(projektwurzel, datei) },
    )
    .filter((m) => m.ruleId === 'lexlata/weiterreichen');
}

/** Meldungen zum Weiterreichen; Logik-Meldungen prüft ein eigener Block. */
function weitergabeMeldungen(quelle: string, datei = INTERFACE, projektwurzel = wurzel) {
  return meldungen(quelle, datei, projektwurzel).filter((m) => m.messageId !== 'logik');
}

// Eigene Projektwurzeln: Die Regel ordnet Fachbereiche nach dem Modulbestand der Wurzel ein.
const fixturen: string[] = [];
afterAll(() => {
  for (const ordner of fixturen) rmSync(ordner, { recursive: true, force: true });
});
function projekt(dateien: Record<string, string | { verweis: string }>): string {
  const w = realpathSync(mkdtempSync(join(tmpdir(), 'interface-weiterreichen-')));
  fixturen.push(w);
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(w, pfad)), { recursive: true });
    if (typeof inhalt === 'string') writeFileSync(join(w, pfad), inhalt);
    else symlinkSync(join(w, inhalt.verweis), join(w, pfad));
  }
  return w;
}
const BEREICH = projekt({ 'src/lib/bereich/intern/kern/kern.index.ts': 'export const kern = 1;' });

describe('Weiterreichen in Modul-Interfaces', () => {
  it.each([
    "export { x as y } from './beispiel.kern';",
    "export type { X as Y } from './beispiel.typen';",
    "import { x } from './beispiel.kern'; export { x as y };",
  ])('meldet die Umbenennung %s', (quelle) => {
    expect(weitergabeMeldungen(quelle)).toHaveLength(1);
  });

  it('erlaubt die Umbenennung des Default-Exports', () => {
    expect(weitergabeMeldungen("export { default as Beispiel } from './Beispiel';")).toEqual([]);
  });

  it.each([
    "export { x } from '@/lib/anderes/anderes.index';",
    "export { x } from '../anderes/anderes.index';",
    "export * from '@/lib/anderes/anderes.index';",
    "export type { X } from '@/lib/domain/typen';",
    "export { x } from 'fremdes-paket';",
    "import { x } from '@/lib/anderes/anderes.index'; export { x };",
    "import { x } from '@/lib/anderes/anderes.index'; export const y = x;",
    "import type { X } from '@/lib/domain/typen'; export type Y = X;",
    "import { type X } from 'fremdes-paket'; export type Y = X;",
  ])('meldet die Weitergabe von außerhalb des Modulordners: %s', (quelle) => {
    expect(weitergabeMeldungen(quelle)).toHaveLength(1);
  });

  it.each([
    "export { x } from './beispiel.kern';",
    "export * from './unter/unter.index';",
    "export { x } from '@/lib/beispiel/unter/unter.index';",
    "export type { X } from '@/lib/beispiel/beispiel.typen';",
    "import { x } from './beispiel.kern'; export { x };",
    'export const wert = 1;',
    "import { x } from './beispiel.kern'; export const y = x;",
    "import type { X } from './beispiel.typen'; export type Y = X;",
    "import { x } from '@/lib/anderes/anderes.index'; export const y = x + 1;",
    "import { x } from '@/lib/anderes/anderes.index'; export const y = () => x;",
    "import type { X } from '@/lib/domain/typen'; export type Y = Pick<X, 'a'>;",
    "import type { X } from '@/lib/domain/typen'; export type Y = X | undefined;",
  ])('erlaubt Namen aus dem eigenen Modulordner oder Submodulen: %s', (quelle) => {
    expect(weitergabeMeldungen(quelle)).toEqual([]);
  });

  it('greift nur in Interface-Dateien', () => {
    const quelle = "export { x as y } from '@/lib/anderes/anderes.index';";
    expect(weitergabeMeldungen(quelle, 'src/lib/beispiel/beispiel.kern.ts')).toEqual([]);
  });
});

describe('Weiterreichen aus intern/ eines Fachbereichs', () => {
  const OEFFENTLICH = 'src/lib/bereich/oeffentlich/oeffentlich.index.ts';

  it.each([
    "export { kern } from '../intern/kern/kern.index';",
    "export type { Kern } from '@/lib/bereich/intern/kern/kern.index';",
    "import { kern } from '../intern/kern/kern.index'; export { kern };",
    "export { default as Kern } from '../intern/kern/Kern';",
  ])('erlaubt einem öffentlichen Modul einzeln benannte Namen: %s', (quelle) => {
    expect(weitergabeMeldungen(quelle, OEFFENTLICH, BEREICH)).toEqual([]);
  });

  it.each([
    ["export * from '../intern/kern/kern.index';", 'pauschal'],
    ["export * as kern from '../intern/kern/kern.index';", 'pauschal'],
    ["import * as kern from '../intern/kern/kern.index'; export { kern };", 'pauschal'],
    ["import * as kern from '../intern/kern/kern.index'; export const k = kern;", 'pauschal'],
    ["export { kern as k } from '../intern/kern/kern.index';", 'umbenannt'],
    ["import { kern as k } from '../intern/kern/kern.index'; export { k };", 'umbenannt'],
    ["import { kern } from '../intern/kern/kern.index'; export const k = kern;", 'umbenannt'],
    ["import type { Kern } from '../intern/kern/kern.index'; export type K = Kern;", 'umbenannt'],
  ])('meldet %s', (quelle, messageId) => {
    expect(weitergabeMeldungen(quelle, OEFFENTLICH, BEREICH).map((m) => m.messageId)).toEqual([
      messageId,
    ]);
  });

  it.each([
    ['einem Submodul eines öffentlichen Moduls', 'src/lib/bereich/oeffentlich/teil/teil.index.ts'],
    [
      'einem internen Modul (Nachbar in intern/)',
      'src/lib/bereich/intern/anderes/anderes.index.ts',
    ],
    ['einem Modul eines anderen Fachbereichs', 'src/lib/fremd/modul/modul.index.ts'],
  ])('meldet das Weiterreichen in %s', (_fall, datei) => {
    const quelle = "export { kern } from '@/lib/bereich/intern/kern/kern.index';";
    expect(weitergabeMeldungen(quelle, datei, BEREICH).map((m) => m.messageId)).toEqual([
      'vonAussen',
    ]);
  });

  it('erlaubt das Weiterreichen nur, wenn der Elternordner im Bestand der Wurzel Fachbereich ist', () => {
    const quelle = "export { kern } from '../intern/kern/kern.index';";
    const ohneFachbereich = projekt({ 'src/lib/anderes/kern.ts': '' });
    expect(weitergabeMeldungen(quelle, OEFFENTLICH, ohneFachbereich)).toHaveLength(1);
    const verwiesen = projekt({
      'src/lib/echt/intern/kern/kern.index.ts': 'export const kern = 1;',
      'src/lib/bereich/intern': { verweis: 'src/lib/echt/intern' },
    });
    expect(weitergabeMeldungen(quelle, OEFFENTLICH, verwiesen)).toHaveLength(1);
  });
});

describe('Keine Logik in Modul-Interfaces', () => {
  it.each([
    "import { x } from './beispiel.kern';",
    "import type { X } from './beispiel.typen';",
    "import './beispiel.stil.css';",
    "export { x } from './beispiel.kern';",
    "export * from './unter/unter.index';",
    "import { x } from './beispiel.kern'; export { x };",
    "export type { X } from './beispiel.typen';",
    "export { default as Beispiel } from './Beispiel';",
    'export type Ergebnis = { wert: number };',
    'type Hilfe = string; export type Ergebnis = Hilfe[];',
    'export interface Eintrag { name: string }',
    'interface Intern { a: 1 } export type Aussen = Intern;',
    'export default interface Standard { a: string }',
    'export namespace Formen { export type Form = string; }',
    "declare module 'fremdes-paket' { export const x: number; }",
    '/** Kommentar */\n// Zeilenkommentar',
    '',
  ])('erlaubt %s', (quelle) => {
    expect(meldungen(quelle)).toEqual([]);
  });

  it.each([
    'export function berechne() { return 1; }',
    'function hilfe() {} export { hilfe };',
    'export async function lade() {}',
    'export class Speicher {}',
    'class Intern {} export { Intern };',
    'export enum Art { A }',
    'export const enum Art { A }',
    'enum Art { A } export { Art };',
    'export const wert = 1;',
    'const wert = 1; export { wert };',
    'let zaehler = 0; export { zaehler };',
    "import { x } from './beispiel.kern'; export const y = x;",
    "import { x } from './beispiel.kern'; export const y = () => x;",
    "import { x } from './beispiel.kern'; x();",
    "'use client';",
    'export default 42;',
    'export default function Ansicht() {}',
    'export default class Ansicht {}',
    "import { x } from './beispiel.kern'; export default x;",
    'export namespace Werte { export const a = 1; }',
    'export = {};',
    "import fs = require('node:fs');",
  ])('meldet Logik: %s', (quelle) => {
    expect(meldungen(quelle).map((m) => m.messageId)).toEqual(['logik']);
  });

  it('nennt den Lösungsweg', () => {
    expect(meldungen('export const wert = 1;')[0]?.message).toContain(
      'in eine Implementierungsdatei des Modulordners verschieben und hier weiterreichen',
    );
  });

  it('meldet Logik und Weitergabe von außen getrennt', () => {
    const quelle = "import { x } from '@/lib/anderes/anderes.index'; export const y = x;";
    expect(meldungen(quelle).map((m) => m.messageId)).toEqual(['logik', 'vonAussen']);
  });

  it('greift nur in Interface-Dateien', () => {
    expect(meldungen('export const wert = 1;', 'src/lib/beispiel/beispiel.kern.ts')).toEqual([]);
  });
});

describe('Reine Typdateien eines Fachbereichs', () => {
  const FB = 'src/lib/markierungen';

  it.each([
    ['numerisch.types.ts', 'export interface Zahl { wert: number };'],
    ['intern/numerisch.types.ts', 'export type Zahl = number;'],
    ['numerisch.types.ts', "export type { Zahl } from './intern/numerisch.types';"],
    [
      'numerisch.types.ts',
      "import type { Zahl } from './intern/numerisch.types'; export type { Zahl };",
    ],
    [
      'weitere.types.ts',
      "import type { Zahl } from './intern/numerisch.types'; type Lokal = Zahl; export type Ergebnis = Lokal | undefined;",
    ],
    [
      'weitere.types.ts',
      "import type { Zahl } from './intern/numerisch.types'; type Lokal<Zahl = string> = Zahl; export type Ergebnis = Lokal;",
    ],
  ])('erlaubt Typinhalt in %s', (datei, quelle) => {
    expect(meldungen(quelle, `${FB}/${datei}`)).toEqual([]);
  });

  it.each([
    'export const zahl = 1;',
    "import './intern/werte';",
    "import { zahl } from './intern/werte';",
    "export { zahl } from './intern/werte';",
    'declare namespace Werte { const zahl: number; }',
  ])('meldet Laufzeitinhalt in öffentlichen und internen Typdateien: %s', (quelle) => {
    for (const ordner of [FB, `${FB}/intern`]) {
      expect(meldungen(quelle, `${ordner}/numerisch.types.ts`).map((m) => m.messageId)).toContain(
        'typdateiLogik',
      );
    }
  });

  it.each([
    "export type * from './intern/numerisch.types';",
    "export type * as Zahlen from './intern/numerisch.types';",
    "import type * as Zahlen from './intern/numerisch.types'; export type { Zahlen };",
  ])('meldet eine pauschale Weitergabe: %s', (quelle) => {
    expect(meldungen(quelle, `${FB}/numerisch.types.ts`).map((m) => m.messageId)).toContain(
      'pauschal',
    );
  });

  it.each([
    "export type Zahl = import('./intern/numerisch.types').Zahl;",
    "export type Kopie = Zahl; import type { Zahl } from './intern/numerisch.types';",
    "import type * as Zahlen from './intern/numerisch.types'; type Zahl = Zahlen.Zahl; export type { Zahl };",
  ])('erfordert einen ausdrücklich benannten Typexport: %s', (quelle) => {
    expect(meldungen(quelle, `${FB}/numerisch.types.ts`).map((m) => m.messageId)).toContain(
      'benennen',
    );
  });

  it.each([
    "import type { Zahl } from './intern/numerisch.types'; type Lokal = Zahl; export type Zweit = Lokal;",
    "type Lokal = Zahl; type Zweit = Lokal; export type { Zweit }; import type { Zahl } from './intern/numerisch.types';",
    "import type { Zahl } from './intern/numerisch.types'; namespace Lokal { type Intern = Zahl; export type Zwischen = Intern; } export type Zweit = Lokal.Zwischen;",
  ])('erkennt einen zweiten öffentlichen Zugang über lokale Typaliasse: %s', (quelle) => {
    expect(
      meldungen(
        "export type { Zahl } from './intern/numerisch.types';",
        `${FB}/numerisch.types.ts`,
      ),
    ).toEqual([]);
    expect(meldungen(quelle, `${FB}/weitere.types.ts`).map((m) => m.messageId)).toEqual([
      'benennen',
    ]);
  });

  it('wendet die Fachbereichsregel nicht auf Typdateien innerhalb von Modulen an', () => {
    expect(meldungen('export const wert = 1;', `${FB}/dateiimport/werte.types.ts`)).toEqual([]);
  });

  it('ordnet Typdateien nach dem Modulbestand der geprüften Wurzel ein', () => {
    const logik = (datei: string, projektwurzel: string) =>
      meldungen('export const wert = 1;', datei, projektwurzel).map((m) => m.messageId);
    const ohne = projekt({ 'src/lib/leer.ts': '' });
    const verwiesen = projekt({
      'src/lib/echt/intern/kern/kern.index.ts': 'export const kern = 1;',
      'src/lib/bereich/intern': { verweis: 'src/lib/echt/intern' },
    });
    expect(logik('src/lib/bereich/werte.types.ts', BEREICH)).toEqual(['typdateiLogik']);
    expect(logik('src/lib/bereich/intern/werte.types.ts', BEREICH)).toEqual(['typdateiLogik']);
    expect(logik(`${FB}/werte.types.ts`, BEREICH)).toEqual([]);
    expect(logik(`${FB}/werte.types.ts`, ohne)).toEqual([]);
    expect(logik('src/lib/bereich/werte.types.ts', verwiesen)).toEqual([]);
    expect(logik('src/lib/bereich/intern/werte.types.ts', verwiesen)).toEqual([]);
  });
});

const { default: konfiguration } = (await import('../../../../eslint.config.js')) as {
  default: { files?: string[]; rules?: object; ignores?: string[] }[];
};

describe('Konfiguration der Weiterreich-Regel', () => {
  const eintrag = konfiguration.find(
    (teil) => teil.rules && 'lexlata/interface-weiterreichen' in teil.rules,
  );

  it('gilt für alle Interface-Dateien ohne Ausnahme', () => {
    expect(eintrag).toMatchObject({ files: ['src/**/*.{index,types}.ts'] });
    expect(eintrag?.ignores).toBeUndefined();
  });
});
