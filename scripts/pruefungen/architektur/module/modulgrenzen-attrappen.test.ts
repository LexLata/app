// modulgrenzen-attrappen.test.ts
// Modulgrenzen für Attrappen an einem Mini-Projekt: welche Ziele gemeldet werden und welche erlaubt sind.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  formatiereAppFund,
  pruefeAppRichtung,
  pruefeAttrappen,
} from './modulgrenzen-attrappen.mjs';

const skript = resolve(import.meta.dirname, 'modulgrenzen-attrappen.mjs');

const MODULGRENZEN = `module.exports = {
  EXTERNE_MODULE: [
    { pfad: 'src/lib/aussen' },
    { pfad: 'src/lib/aussen/innen' },
    { pfad: 'src/lib/fremd' },
    { pfad: 'src/lib/fremd/huelle', attrappeVonAussen: 'Hülle des Dateisystems' },
    { pfad: 'src/lib/fremd/teil' },
    { pfad: 'src/lib/bereich/oeffentlich' },
  ],
  DIREKTIMPORTE: [
    { von: 'src/lib/aussen/abgestimmt.test.ts', nach: 'src/lib/fremd/kern.ts', grund: 'abgestimmt' },
    { von: 'src/lib/aussen/abgestimmt.test.ts', nach: 'src/lib/bereich/intern/kern/kern.index.ts', grund: 'abgestimmt' },
  ],
};`;

const GRUNDDATEIEN: Record<string, string> = {
  'package.json': '{}',
  'scripts/pruefungen/architektur/module/modulgrenzen.cjs': MODULGRENZEN,
  'src/lib/aussen/aussen.index.ts': 'export {};',
  'src/lib/aussen/kern.ts': 'export {};',
  'src/lib/aussen/innen/innen.index.ts': 'export {};',
  'src/lib/aussen/innen/teil.ts': 'export {};',
  'src/lib/fremd/fremd.index.ts': 'export {};',
  'src/lib/fremd/kern.ts': 'export {};',
  'src/lib/fremd/ordner/index.ts': 'export {};',
  'src/lib/lose.ts': 'export {};',
  'src/lib/fremd/huelle/huelle.index.ts': 'export {};',
  'src/lib/fremd/huelle/datei.ts': 'export {};',
  'src/lib/fremd/teil/teil.index.ts': 'export {};',
  'src/lib/bereich/oeffentlich/oeffentlich.index.ts': 'export {};',
  'src/lib/bereich/intern/kern/kern.index.ts': 'export {};',
  'src/lib/bereich/intern/kern/datei.ts': 'export {};',
};

let wurzel: string | undefined;
afterEach(() => {
  if (wurzel) rmSync(wurzel, { recursive: true, force: true });
  wurzel = undefined;
});

function projekt(dateien: Record<string, string>): string {
  wurzel = mkdtempSync(join(tmpdir(), 'modulgrenzen-attrappen-'));
  for (const [pfad, inhalt] of Object.entries({ ...GRUNDDATEIEN, ...dateien })) {
    mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
    writeFileSync(join(wurzel, pfad), inhalt);
  }
  return wurzel;
}

function funde(test: string, datei = 'src/lib/aussen/probe.test.ts') {
  return pruefeAttrappen(projekt({ [datei]: test })).map(({ zeile, art, nach, modul }) => ({
    zeile,
    art,
    nach,
    modul,
  }));
}

describe('Modulgrenzen für Attrappen', () => {
  it('meldet vi.mock auf eine innere Datei eines fremden Moduls mit Alias-Pfad', () => {
    expect(funde(`vi.mock('@/lib/fremd/kern', () => ({}));`)).toEqual([
      { zeile: 1, art: 'vi.mock', nach: 'src/lib/fremd/kern.ts', modul: 'src/lib/fremd' },
    ]);
  });

  it('meldet vi.doMock, vi.importActual, importOriginal-Ziel und dynamisches import()', () => {
    const test = [
      `vi.doMock('../fremd/kern.ts', () => ({}));`,
      `const echt = await vi.importActual<typeof import('@/lib/fremd/kern')>('@/lib/fremd/kern');`,
      `vi.mock('@/lib/fremd/kern', async (importOriginal) => ({ ...(await importOriginal()) }));`,
      `const m = await import('@/lib/fremd/kern');`,
      `vi.mock(import('@/lib/fremd/ordner'), () => ({}));`,
    ].join('\n');
    expect(funde(test).map(({ zeile, art, nach }) => `${zeile} ${art} ${nach}`)).toEqual([
      '1 vi.doMock src/lib/fremd/kern.ts',
      '2 vi.importActual src/lib/fremd/kern.ts',
      '3 vi.mock src/lib/fremd/kern.ts',
      '4 import() src/lib/fremd/kern.ts',
      '5 vi.mock src/lib/fremd/ordner/index.ts',
    ]);
  });

  it('erlaubt das eigene Modul, fremde Interfaces, lose Dateien und externe Pakete', () => {
    const test = [
      `vi.mock('./kern', () => ({}));`,
      `vi.mock('@/lib/fremd/fremd.index', () => ({}));`,
      `vi.mock('@/lib/aussen/innen/innen.index', () => ({}));`,
      `vi.mock('@/lib/lose', () => ({}));`,
      `vi.mock('@tauri-apps/api/core', () => ({}));`,
      `await import('react');`,
    ].join('\n');
    expect(funde(test)).toEqual([]);
  });

  it('meldet den Zugriff des äußeren Moduls auf das Innere seines Submoduls', () => {
    expect(funde(`vi.mock('./innen/teil', () => ({}));`)).toEqual([
      {
        zeile: 1,
        art: 'vi.mock',
        nach: 'src/lib/aussen/innen/teil.ts',
        modul: 'src/lib/aussen/innen',
      },
    ]);
  });

  it('erlaubt dem Submodul das Innere des umgebenden Moduls wie bei gewöhnlichen Importen', () => {
    const datei = 'src/lib/aussen/innen/probe.test.ts';
    expect(funde(`vi.mock('../kern', () => ({}));`, datei)).toEqual([]);
    expect(funde(`vi.mock('./teil', () => ({}));`, datei)).toEqual([]);
  });

  it('erlaubt von außen nur das Interface eines Submoduls mit Attrappenvermerk', () => {
    expect(funde(`vi.mock('@/lib/fremd/huelle/huelle.index', () => ({}));`)).toEqual([]);
    expect(funde(`vi.mock('@/lib/fremd/huelle/datei', () => ({}));`)).toEqual([
      { zeile: 1, art: 'vi.mock', nach: 'src/lib/fremd/huelle/datei.ts', modul: 'src/lib/fremd' },
    ]);
    expect(funde(`vi.mock('@/lib/fremd/teil/teil.index', () => ({}));`)).toEqual([
      {
        zeile: 1,
        art: 'vi.mock',
        nach: 'src/lib/fremd/teil/teil.index.ts',
        modul: 'src/lib/fremd',
      },
    ]);
  });

  it('sperrt intern/ eines Fachbereichs von außen, auch das Interface eines internen Moduls', () => {
    const intern = { zeile: 1, art: 'vi.mock', modul: 'src/lib/bereich/intern' };
    expect(funde(`vi.mock('@/lib/bereich/intern/kern/kern.index', () => ({}));`)).toEqual([
      { ...intern, nach: 'src/lib/bereich/intern/kern/kern.index.ts' },
    ]);
    expect(funde(`vi.mock('@/lib/bereich/intern/kern/datei', () => ({}));`)).toEqual([
      { ...intern, nach: 'src/lib/bereich/intern/kern/datei.ts' },
    ]);
    expect(funde(`vi.mock('@/lib/bereich/oeffentlich/oeffentlich.index', () => ({}));`)).toEqual(
      [],
    );
  });

  it('erlaubt innerhalb des Fachbereichs nur das Interface eines internen Moduls', () => {
    const datei = 'src/lib/bereich/oeffentlich/probe.test.ts';
    expect(funde(`vi.mock('../intern/kern/kern.index', () => ({}));`, datei)).toEqual([]);
    expect(funde(`vi.mock('../intern/kern/datei', () => ({}));`, datei)).toEqual([
      {
        zeile: 1,
        art: 'vi.mock',
        nach: 'src/lib/bereich/intern/kern/datei.ts',
        modul: 'src/lib/bereich/intern/kern',
      },
    ]);
  });

  it('erfasst ein neues internes Modul ohne Eintrag', () => {
    const neu = {
      'src/lib/bereich/intern/neu/neu.index.ts': 'export {};',
      'src/lib/bereich/intern/neu/datei.ts': 'export {};',
    };
    const datei = 'src/lib/bereich/oeffentlich/probe.test.ts';
    const test = [
      `vi.mock('../intern/neu/neu.index', () => ({}));`,
      `vi.mock('../intern/neu/datei', () => ({}));`,
    ].join('\n');
    expect(
      pruefeAttrappen(projekt({ ...neu, [datei]: test })).map(({ zeile, modul }) => ({
        zeile,
        modul,
      })),
    ).toEqual([{ zeile: 2, modul: 'src/lib/bereich/intern/neu' }]);
  });

  it('bricht bei einem internen Modulordner ohne Interface ab', () => {
    const ort = projekt({ 'src/lib/bereich/intern/neu/datei.ts': 'export {};' });
    const lauf = spawnSync(process.execPath, [skript], { cwd: ort, encoding: 'utf8' });
    expect(lauf.status).not.toBe(0);
    expect(lauf.stderr).toContain(
      'src/lib/bereich/intern/neu: internes Modul ohne Interface neu.index.ts (fehlt).',
    );
  });

  it('erlaubt einen abgestimmten Direktimport auch in intern/', () => {
    const ziel = `vi.mock('@/lib/bereich/intern/kern/kern.index', () => ({}));`;
    expect(funde(ziel, 'src/lib/aussen/abgestimmt.test.ts')).toEqual([]);
  });

  it('erlaubt abgestimmte Direktimporte nur für die genannte Kante', () => {
    expect(
      funde(`vi.mock('@/lib/fremd/kern', () => ({}));`, 'src/lib/aussen/abgestimmt.test.ts'),
    ).toEqual([]);
  });

  it('prüft Testhilfen unter src/test, aber keine Produktionsdateien', () => {
    const ziel = `await import('@/lib/fremd/kern');`;
    expect(funde(ziel, 'src/test/hilfe.ts')).toHaveLength(1);
    expect(funde(ziel, 'src/lib/aussen/produktion.ts')).toEqual([]);
  });

  it('meldet Attrappen- und Importziele ohne festes Zeichenkettenliteral', () => {
    const test = [
      `const pfad = '@/lib/fremd/kern';`,
      `vi.mock(pfad, () => ({}));`,
      'vi.doMock(`@/lib/${pfad}`, () => ({}));',
      `await vi.importActual(pfad);`,
      `await vi.importMock(pfad);`,
      `await import(pfad);`,
      `vi.mock(import(pfad), () => ({}));`,
      'vi.mock(`@/lib/fremd/fremd.index`, () => ({}));',
    ].join('\n');
    expect(funde(test)).toEqual([
      { zeile: 2, art: 'vi.mock', nach: undefined, modul: undefined },
      { zeile: 3, art: 'vi.doMock', nach: undefined, modul: undefined },
      { zeile: 4, art: 'vi.importActual', nach: undefined, modul: undefined },
      { zeile: 5, art: 'vi.importMock', nach: undefined, modul: undefined },
      { zeile: 6, art: 'import()', nach: undefined, modul: undefined },
      { zeile: 7, art: 'vi.mock', nach: undefined, modul: undefined },
    ]);
  });

  it('erkennt umbenanntes vi und den Zugriff über den Namensraum vitest', () => {
    const test = [
      `import { vi as v } from 'vitest';`,
      `import * as vitest from 'vitest';`,
      `v.mock('@/lib/fremd/kern', () => ({}));`,
      `vitest.vi.doMock('@/lib/fremd/kern', () => ({}));`,
      `await v.importActual(pfad);`,
    ].join('\n');
    expect(funde(test).map(({ zeile, art, nach }) => `${zeile} ${art} ${nach}`)).toEqual([
      '3 vi.mock src/lib/fremd/kern.ts',
      '4 vi.doMock src/lib/fremd/kern.ts',
      '5 vi.importActual undefined',
    ]);
  });

  it('normalisiert Zielpfade vor der Prüfung', () => {
    const test = [
      `vi.mock('@/lib/../lib/fremd/kern', () => ({}));`,
      `vi.mock('@/lib/fremd/./kern', () => ({}));`,
      `vi.mock('@/lib/aussen/../fremd/kern', () => ({}));`,
    ].join('\n');
    expect(funde(test).map(({ zeile, nach }) => `${zeile} ${nach}`)).toEqual([
      '1 src/lib/fremd/kern.ts',
      '2 src/lib/fremd/kern.ts',
      '3 src/lib/fremd/kern.ts',
    ]);
  });

  it('erlaubt das Interface mit Attrappenvermerk nur als Attrappe, nicht als Import', () => {
    const ziel = '@/lib/fremd/huelle/huelle.index';
    const test = [
      `vi.mock('${ziel}', () => ({}));`,
      `vi.doMock('${ziel}', () => ({}));`,
      `await vi.importMock('${ziel}');`,
      `vi.mock(import('${ziel}'), () => ({}));`,
      `await vi.importActual('${ziel}');`,
      `await import('${ziel}');`,
    ].join('\n');
    expect(funde(test).map(({ zeile, art }) => `${zeile} ${art}`)).toEqual([
      '5 vi.importActual',
      '6 import()',
    ]);
  });

  it('prüft auch Tests und Werkzeuge unter scripts', () => {
    const ziel = `await import('@/lib/fremd/kern');`;
    expect(funde(ziel, 'scripts/pruefungen/probe.test.ts')).toHaveLength(1);
    expect(funde(ziel, 'scripts/werkzeuge/werkzeug.ts')).toHaveLength(1);
    expect(funde(ziel, 'scripts/werkzeuge/werkzeug.mjs')).toHaveLength(1);
  });

  it('nennt bei einem Ziel ohne festes Literal Ort und Grund', () => {
    const ort = projekt({ 'src/lib/aussen/probe.test.ts': `const p = 'x';\nvi.mock(p);` });
    const lauf = spawnSync(process.execPath, [skript], { cwd: ort, encoding: 'utf8' });
    expect(lauf.status).toBe(1);
    expect(lauf.stderr).toContain('src/lib/aussen/probe.test.ts:2');
    expect(lauf.stderr).toContain('kein festes Zeichenkettenliteral');
  });

  it('nennt bei Funden Ort, Regel, zulässige Lösungen und unzulässige Umgehungen', () => {
    const ort = projekt({ 'src/lib/aussen/probe.test.ts': `vi.mock('@/lib/fremd/kern');` });
    const lauf = spawnSync(process.execPath, [skript], { cwd: ort, encoding: 'utf8' });
    expect(lauf.status).toBe(1);
    expect(lauf.stderr).toContain('src/lib/aussen/probe.test.ts:1');
    expect(lauf.stderr).toContain('src/lib/fremd/fremd.index.ts');
    expect(lauf.stderr).toContain('nur über dessen Interface');
    expect(lauf.stderr).toContain('Interface des fremden Moduls als Attrappe');
    expect(lauf.stderr).toContain('echt laufen lassen');
    expect(lauf.stderr).toContain('fachlich zuständige Modul verschieben');
    expect(lauf.stderr).toContain('keine Bestandsliste');
    expect(lauf.stderr).toContain('ohne vorherige Abstimmung');
    expect(lauf.stderr).toContain('kein Vermerk attrappeVonAussen in EXTERNE_MODULE');
    expect(lauf.stderr).toContain('kein Testzugang');
  });

  it('meldet ohne Fund Erfolg', () => {
    const ort = projekt({
      'src/lib/aussen/probe.test.ts': `vi.mock('@/lib/fremd/fremd.index'); vi.mock('@/lib/fremd/huelle/huelle.index');`,
    });
    const lauf = spawnSync(process.execPath, [skript], { cwd: ort, encoding: 'utf8' });
    expect(lauf.status).toBe(0);
    expect(lauf.stdout).toContain('keine Funde');
  });
});

describe('Richtung gemeinsamer Code → App in Tests', () => {
  const APP_DATEIEN = {
    'src/desktop/fenster.ts': 'export {};',
    'src/mobile/screen.ts': 'export {};',
    'src/lib/kern.ts': 'export {};',
  };
  const AUSNAHMEN = {
    MOBILE_TESTQUELLE: '^src/components/erlaubt\\.test\\.tsx$',
    MOBILE_TESTZIEL: '^src/mobile/screen\\.ts$',
  };
  function appFunde(dateien: Record<string, string>) {
    return pruefeAppRichtung(projekt({ ...APP_DATEIEN, ...dateien }), AUSNAHMEN).map(
      ({ datei, zeile, art, kette }) => ({ datei, zeile, art, kette }),
    );
  }

  it('meldet vi.mock auf desktop/ und importActual auf mobile/ in Tests aller gemeinsamen Bereiche', () => {
    expect(
      appFunde({
        'src/components/a.test.tsx': `vi.mock('@/desktop/fenster', () => ({}));`,
        'src/hooks/b.test.ts': `\nconst x = await vi.importActual('@/mobile/screen');`,
        'src/lib/c.test.ts': `vi.doMock('../desktop/fenster');`,
      }),
    ).toEqual([
      {
        datei: 'src/components/a.test.tsx',
        zeile: 1,
        art: 'vi.mock',
        kette: ['src/desktop/fenster.ts'],
      },
      {
        datei: 'src/hooks/b.test.ts',
        zeile: 2,
        art: 'vi.importActual',
        kette: ['src/mobile/screen.ts'],
      },
      { datei: 'src/lib/c.test.ts', zeile: 1, art: 'vi.doMock', kette: ['src/desktop/fenster.ts'] },
    ]);
  });

  it('meldet den mittelbaren Weg über Testhilfen in src/test, statisch und per Attrappe', () => {
    expect(
      appFunde({
        'src/test/statisch.ts': `import { x } from '@/test/weiter';`,
        'src/test/weiter.ts': `import { y } from '@/desktop/fenster';`,
        'src/test/attrappe.ts': `vi.mock('@/mobile/screen', () => ({}));`,
        'src/lib/d.test.ts': `import '@/test/statisch';\nimport '@/test/attrappe';`,
      }),
    ).toEqual([
      {
        datei: 'src/lib/d.test.ts',
        zeile: 1,
        art: 'import',
        kette: ['src/test/statisch.ts', 'src/test/weiter.ts', 'src/desktop/fenster.ts'],
      },
      {
        datei: 'src/lib/d.test.ts',
        zeile: 2,
        art: 'import',
        kette: ['src/test/attrappe.ts', 'src/mobile/screen.ts'],
      },
    ]);
  });

  it('lässt statische Direktimporte der Importprüfung, Tests in den Apps und Testhilfen ohne App-Bezug zu', () => {
    expect(
      appFunde({
        'src/lib/e.test.ts': `import '@/desktop/fenster';`,
        'src/desktop/f.test.ts': `vi.mock('@/mobile/screen'); import '@/test/app';`,
        'src/test/app.ts': `import '@/desktop/fenster';`,
        'src/test/neutral.ts': `import '@/lib/kern';`,
        'src/lib/g.test.ts': `import '@/test/neutral'; vi.mock('@/lib/kern');`,
      }),
    ).toEqual([]);
  });

  it('erlaubt die benannte Ausnahme nur mit ihrem Ziel', () => {
    expect(
      appFunde({
        'src/components/erlaubt.test.tsx': `vi.mock('@/mobile/screen');\nvi.mock('@/desktop/fenster');`,
        'src/lib/verweis.test.ts': `vi.importActual('@/desktop/fenster');`,
      }),
    ).toEqual([
      {
        datei: 'src/components/erlaubt.test.tsx',
        zeile: 2,
        art: 'vi.mock',
        kette: ['src/desktop/fenster.ts'],
      },
      {
        datei: 'src/lib/verweis.test.ts',
        zeile: 1,
        art: 'vi.importActual',
        kette: ['src/desktop/fenster.ts'],
      },
    ]);
  });

  it('nennt Ort, Zugriff und Weg und scheitert im Gesamtlauf mit Regel und Lösungen', () => {
    expect(
      formatiereAppFund({
        datei: 'src/lib/d.test.ts',
        zeile: 3,
        art: 'import',
        ziel: '@/test/statisch',
        kette: ['src/test/statisch.ts', 'src/desktop/fenster.ts'],
      }),
    ).toContain(
      "src/lib/d.test.ts:3  import '@/test/statisch' erreicht über src/test/statisch.ts die App-Datei src/desktop/fenster.ts",
    );
    const ort = projekt({ ...APP_DATEIEN, 'src/lib/h.test.ts': `vi.mock('@/desktop/fenster');` });
    const lauf = spawnSync(process.execPath, [skript], { cwd: ort, encoding: 'utf8' });
    expect(lauf.status).toBe(1);
    expect(lauf.stderr).toContain("src/lib/h.test.ts:1  vi.mock('@/desktop/fenster')");
    expect(lauf.stderr).toContain('APP_TESTAUSNAHMEN');
    expect(lauf.stderr).toContain('Testhilfe ohne App-Bezug abspalten');
  });
});
