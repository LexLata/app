// fachbereichsgrenze.test.ts
// Modulbestand und Fachbereiche an Mini-Projekten: automatische Erkennung interner Module,
// Strukturfehler, Symlinks, unabhängige Wurzeln und die Sperre für Zugriffe von außerhalb.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

interface Direktimport {
  von: string;
  nach: string;
  grund: string;
}

interface Modul {
  pfad: string;
  [option: string]: unknown;
}
interface Konfiguration {
  externeModule?: Modul[];
  interneModuloptionen?: Modul[];
}
interface Bestand {
  module: Modul[];
  fachbereiche: string[];
}

const require = createRequire(import.meta.url);
const {
  erfasseModulbestand,
  ermittleModulbestand,
  ladeModulbestand,
  fachbereichsTypdatei,
  fachbereichRegeln,
  typzugangRegeln,
} = require('./modulgrenzen.cjs') as {
  erfasseModulbestand: (wurzel: string, k: Konfiguration) => Bestand & { fehler: string[] };
  ermittleModulbestand: (wurzel: string, k: Konfiguration) => Bestand;
  ladeModulbestand: (wurzel: string) => Bestand;
  fachbereichsTypdatei: (
    bestand: Bestand,
    pfad: string,
  ) => { fachbereich: string; intern: boolean } | undefined;
  typzugangRegeln: (fachbereiche: string[]) => object[];
  fachbereichRegeln: (fachbereiche: string[], direktimporte: Direktimport[]) => object[];
};

const FB = 'src/lib/bereich';
const EXTERN: Konfiguration = { externeModule: [{ pfad: `${FB}/oeffentlich` }] };

let wurzeln: string[] = [];
afterEach(() => {
  for (const w of wurzeln) rmSync(w, { recursive: true, force: true });
  wurzeln = [];
});

type Inhalt = string | { verweis: string } | { ordner: true } | undefined;

/** Mini-Projekt; `{ verweis: ziel }` legt einen symbolischen Verweis an, `{ ordner: true }` einen leeren Ordner. */
function projekt(dateien: Record<string, Inhalt>): string {
  const w = realpathSync(mkdtempSync(join(tmpdir(), 'fachbereichsgrenze-')));
  wurzeln.push(w);
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    if (inhalt === undefined) continue;
    const ziel = join(w, pfad);
    mkdirSync(dirname(ziel), { recursive: true });
    if (typeof inhalt === 'string') writeFileSync(ziel, inhalt);
    else if ('verweis' in inhalt) symlinkSync(join(w, inhalt.verweis), ziel);
    else mkdirSync(ziel);
  }
  return w;
}

const GRUND: Record<string, Inhalt> = {
  [`${FB}/oeffentlich/oeffentlich.index.ts`]:
    "export { kern } from '../intern/kern/kern.index'; export const eigen = 1;",
  [`${FB}/intern/kern/kern.index.ts`]: "export { kern } from './kern';",
  [`${FB}/intern/kern/kern.ts`]: 'export const kern = 1;',
};

const fehlerVon = (dateien: Record<string, Inhalt>, konfiguration: Konfiguration = EXTERN) =>
  erfasseModulbestand(projekt({ ...GRUND, ...dateien }), konfiguration).fehler;

describe('Modulbestand und Fachbereiche', () => {
  it('erkennt Fachbereiche und interne Module ohne Eintrag, sortiert und projektrelativ', () => {
    const w = projekt({
      ...GRUND,
      'src/components/anderer/intern/teil/teil.index.ts': 'export {};',
      'src/components/anderer/intern/vertrag.types.ts': 'export type T = 1;',
      'src/lib/ohne/modul/modul.index.ts': 'export {};',
    });
    expect(
      ermittleModulbestand(w, {
        externeModule: [{ pfad: 'src/lib/ohne/modul' }, { pfad: `${FB}/oeffentlich` }],
      }),
    ).toEqual({
      fachbereiche: ['src/components/anderer', FB],
      module: [
        { pfad: 'src/components/anderer/intern/teil' },
        { pfad: `${FB}/intern/kern` },
        { pfad: `${FB}/oeffentlich` },
        { pfad: 'src/lib/ohne/modul' },
      ],
    });
  });

  it('übernimmt Optionen externer und interner Module unverändert', () => {
    const w = projekt(GRUND);
    const intern = { pfad: `${FB}/intern/kern`, attrappeVonAussen: 'Grund' };
    const extern = { pfad: `${FB}/oeffentlich`, zusammensetzung: ['x.ts'] };
    expect(
      ermittleModulbestand(w, { externeModule: [extern], interneModuloptionen: [intern] }).module,
    ).toEqual([intern, extern]);
  });

  it('erlaubt reine Typdateien in intern/ und normale Ordner in internen Modulen', () => {
    expect(
      fehlerVon({
        [`${FB}/intern/vertrag.types.ts`]: 'export type T = 1;',
        [`${FB}/intern/kern/teil/hilfe.ts`]: 'export const h = 1;',
      }),
    ).toEqual([]);
  });

  it.each<[string, Record<string, Inhalt>, string]>([
    [
      'Fachbereich mit eigenem Interface (Dachmodul)',
      { [`${FB}/bereich.index.ts`]: 'export {};' },
      'hat ein eigenes Interface',
    ],
    [
      'lose Datei direkt in intern/',
      { [`${FB}/intern/lose.ts`]: 'export {};' },
      `${FB}/intern/lose.ts: intern/ enthält nur Modulordner`,
    ],
    [
      'internes Modul ohne Interface',
      { [`${FB}/intern/kern/kern.index.ts`]: undefined },
      `${FB}/intern/kern: internes Modul ohne Interface kern.index.ts (fehlt)`,
    ],
    [
      'leeren internen Modulordner',
      { [`${FB}/intern/leer`]: { ordner: true } },
      `${FB}/intern/leer: internes Modul ohne Interface leer.index.ts (fehlt)`,
    ],
    [
      'internes Modul mit umbenanntem Interface',
      { [`${FB}/intern/kern/kern.index.ts`]: undefined, [`${FB}/intern/kern/Kern.index.ts`]: '' },
      `${FB}/intern/kern: internes Modul ohne Interface kern.index.ts (fehlt)`,
    ],
    [
      'internes Modul mit Interface als Verzeichnis',
      {
        [`${FB}/intern/kern/kern.index.ts`]: undefined,
        [`${FB}/intern/kern/kern.index.ts/a.ts`]: '',
      },
      `${FB}/intern/kern: internes Modul ohne Interface kern.index.ts (ist keine reguläre Datei)`,
    ],
    [
      'externes Modul ohne Interface',
      { [`${FB}/oeffentlich/oeffentlich.index.ts`]: undefined, [`${FB}/oeffentlich/a.ts`]: '' },
      `${FB}/oeffentlich: Modul ohne Interface oeffentlich.index.ts (fehlt)`,
    ],
    [
      'externes Modul mit umbenanntem Interface',
      {
        [`${FB}/oeffentlich/oeffentlich.index.ts`]: undefined,
        [`${FB}/oeffentlich/index.ts`]: '',
      },
      `${FB}/oeffentlich: Modul ohne Interface oeffentlich.index.ts (fehlt)`,
    ],
    [
      'externes Modul mit Interface als Verzeichnis',
      {
        [`${FB}/oeffentlich/oeffentlich.index.ts`]: undefined,
        [`${FB}/oeffentlich/oeffentlich.index.ts/a.ts`]: '',
      },
      `${FB}/oeffentlich: Modul ohne Interface oeffentlich.index.ts (ist keine reguläre Datei)`,
    ],
    [
      'namenskonformes externes Interface ohne Eintrag',
      { 'src/lib/neu/neu.index.ts': 'export {};' },
      'src/lib/neu/neu.index.ts: namenskonformes Interface ohne Eintrag in EXTERNE_MODULE',
    ],
    [
      'Interface eines Unterordners eines internen Moduls ohne Eintrag',
      { [`${FB}/intern/kern/teil/teil.index.ts`]: 'export {};' },
      `${FB}/intern/kern/teil/teil.index.ts: namenskonformes Interface ohne Eintrag`,
    ],
    [
      'als Verweis angelegten internen Modulordner',
      { [`${FB}/intern/kopie`]: { verweis: `${FB}/intern/kern` } },
      `${FB}/intern/kopie: symbolischer Verweis in intern/`,
    ],
    [
      'als Verweis angelegte Typdatei in intern/',
      {
        'src/vertrag.types.ts': 'export type T = 1;',
        [`${FB}/intern/vertrag.types.ts`]: { verweis: 'src/vertrag.types.ts' },
      },
      `${FB}/intern/vertrag.types.ts: symbolischer Verweis in intern/`,
    ],
    [
      'als Verweis angelegtes internes Interface',
      { [`${FB}/intern/kern/kern.index.ts`]: { verweis: `${FB}/intern/kern/kern.ts` } },
      `${FB}/intern/kern: internes Modul ohne Interface kern.index.ts (ist keine reguläre Datei)`,
    ],
    [
      'als Verweis angelegtes externes Interface',
      { [`${FB}/oeffentlich/oeffentlich.index.ts`]: { verweis: `${FB}/intern/kern/kern.ts` } },
      `${FB}/oeffentlich: Modul ohne Interface oeffentlich.index.ts (ist keine reguläre Datei)`,
    ],
  ])('meldet %s', (_fall, aenderung, meldung) => {
    expect(fehlerVon(aenderung).join('\n')).toContain(meldung);
  });

  it.each<[string, Konfiguration, string]>([
    [
      'doppelte externe Einträge',
      { externeModule: [{ pfad: `${FB}/oeffentlich` }, { pfad: `${FB}/oeffentlich` }] },
      `${FB}/oeffentlich: mehrfach in EXTERNE_MODULE`,
    ],
    [
      'verwaisten externen Eintrag',
      { externeModule: [{ pfad: `${FB}/oeffentlich` }, { pfad: 'src/lib/weg' }] },
      'src/lib/weg: in EXTERNE_MODULE eingetragen, aber kein Ordner vorhanden',
    ],
    [
      'internes Modul in EXTERNE_MODULE',
      { externeModule: [{ pfad: `${FB}/oeffentlich` }, { pfad: `${FB}/intern/kern` }] },
      `${FB}/intern/kern: interne Module werden automatisch erkannt`,
    ],
    [
      'verwaiste interne Option',
      { ...EXTERN, interneModuloptionen: [{ pfad: `${FB}/intern/weg`, attrappeVonAussen: 'x' }] },
      `${FB}/intern/weg: in INTERNE_MODULOPTIONEN eingetragen, aber kein internes Modul`,
    ],
    [
      'doppelte interne Optionen',
      {
        ...EXTERN,
        interneModuloptionen: [
          { pfad: `${FB}/intern/kern`, attrappeVonAussen: 'x' },
          { pfad: `${FB}/intern/kern`, attrappeVonAussen: 'y' },
        ],
      },
      `${FB}/intern/kern: mehrfach in INTERNE_MODULOPTIONEN`,
    ],
    [
      'leere interne Option',
      { ...EXTERN, interneModuloptionen: [{ pfad: `${FB}/intern/kern` }] },
      `${FB}/intern/kern: Eintrag in INTERNE_MODULOPTIONEN ohne Option`,
    ],
  ])('meldet %s', (_fall, konfiguration, meldung) => {
    expect(fehlerVon({}, konfiguration).join('\n')).toContain(meldung);
  });

  it('meldet einen als Verweis angelegten externen Modulordner', () => {
    const fehler = fehlerVon(
      { 'src/lib/kopie': { verweis: `${FB}/oeffentlich` } },
      { externeModule: [{ pfad: `${FB}/oeffentlich` }, { pfad: 'src/lib/kopie' }] },
    );
    expect(fehler).toEqual([
      'src/lib/kopie: in EXTERNE_MODULE eingetragen, aber kein realer Ordner.',
    ]);
  });

  it('akzeptiert ein eingetragenes Interface im Unterordner eines internen Moduls', () => {
    expect(
      fehlerVon(
        { [`${FB}/intern/kern/teil/teil.index.ts`]: 'export {};' },
        { externeModule: [{ pfad: `${FB}/oeffentlich` }, { pfad: `${FB}/intern/kern/teil` }] },
      ),
    ).toEqual([]);
  });

  it('folgt keinem Verweis auf einen Fachbereich und keinem Verweis namens intern/', () => {
    const w = projekt({
      ...GRUND,
      'src/lib/spiegel': { verweis: FB },
      'src/lib/anders/intern': { verweis: `${FB}/intern` },
    });
    const bestand = ermittleModulbestand(w, EXTERN);
    expect(bestand.fachbereiche).toEqual([FB]);
    expect(fachbereichsTypdatei(bestand, 'src/lib/anders/vertrag.types.ts')).toBeUndefined();
    expect(fachbereichsTypdatei(bestand, 'src/lib/anders/intern/vertrag.types.ts')).toBeUndefined();
    expect(fachbereichsTypdatei(bestand, 'src/lib/spiegel/vertrag.types.ts')).toBeUndefined();
  });

  it('wirft bei Strukturfehlern mit allen Meldungen', () => {
    const w = projekt({ ...GRUND, [`${FB}/intern/lose.ts`]: '', 'src/lib/neu/neu.index.ts': '' });
    expect(() => ermittleModulbestand(w, EXTERN)).toThrow(
      /Modulbestand fehlerhaft:\n.*lose\.ts.*\n.*neu\.index\.ts/,
    );
  });

  it('ermittelt den Bestand jeder Wurzel aus deren eigener Konfiguration und Dateibaum', () => {
    const konfiguration = (module: string[]) =>
      `exports.EXTERNE_MODULE = ${JSON.stringify(module.map((pfad) => ({ pfad })))};`;
    const a = projekt({
      ...GRUND,
      'scripts/pruefungen/architektur/module/modulgrenzen.cjs': konfiguration([
        `${FB}/oeffentlich`,
      ]),
    });
    const b = projekt({
      'src/x/intern/y/y.index.ts': '',
      'src/z/z.index.ts': '',
      'scripts/pruefungen/architektur/module/modulgrenzen.cjs': konfiguration(['src/z']),
    });
    const bestandA = ladeModulbestand(a);
    const bestandB = ladeModulbestand(b);
    expect(bestandA).toMatchObject({
      fachbereiche: [FB],
      module: [{ pfad: `${FB}/intern/kern` }, { pfad: `${FB}/oeffentlich` }],
    });
    expect(bestandB).toMatchObject({
      fachbereiche: ['src/x'],
      module: [{ pfad: 'src/x/intern/y' }, { pfad: 'src/z' }],
    });
    expect(fachbereichsTypdatei(bestandA, `${FB}/vertrag.types.ts`)).toEqual({
      fachbereich: FB,
      intern: false,
    });
    expect(fachbereichsTypdatei(bestandB, `${FB}/vertrag.types.ts`)).toBeUndefined();
    expect(fachbereichsTypdatei(bestandB, 'src/x/intern/vertrag.types.ts')).toEqual({
      fachbereich: 'src/x',
      intern: true,
    });
    expect(fachbereichsTypdatei(bestandB, 'src/x/y/vertrag.types.ts')).toBeUndefined();
  });
});

describe('Sperre für intern/', () => {
  async function verstoesse(dateien: Record<string, string>, direktimporte: Direktimport[] = []) {
    const { cruise } = await import('dependency-cruiser');
    const w = projekt({ ...GRUND, ...dateien });
    // Die Sperre hängt allein an den Fachbereichen; Strukturfehler prüft der Block oben.
    const fachbereiche = erfasseModulbestand(w, EXTERN).fachbereiche;
    const regeln = [
      ...fachbereichRegeln(fachbereiche, direktimporte),
      ...typzugangRegeln(fachbereiche),
    ];
    const ergebnis = await cruise(['src'], {
      baseDir: w,
      tsPreCompilationDeps: true,
      outputType: 'json',
      validate: true,
      ruleSet: { forbidden: regeln } as never,
    });
    const bericht = JSON.parse(String(ergebnis.output)) as {
      summary: { violations: { from: string; to: string }[] };
    };
    return bericht.summary.violations.map(({ from, to }) => `${from} -> ${to}`).sort();
  }

  it('verwehrt statische, Typ- und dynamische Zugriffe von außerhalb, auch auf das Interface', async () => {
    expect(
      await verstoesse({
        'src/aussen/statisch.ts': `import { kern } from '../lib/bereich/intern/kern/kern.index'; export const a = kern;`,
        'src/aussen/gemischt.ts':
          "export type T = import('../lib/bereich/vertrag.types').T; export const lade = () => import('../lib/bereich/vertrag.types');",
        'src/aussen/typ.ts': `import type { kern } from '../lib/bereich/intern/kern/kern'; export type T = typeof kern;`,
        'src/aussen/dynamisch.ts': `export const lade = () => import('../lib/bereich/intern/kern/kern.index');`,
      }),
    ).toEqual([
      `src/aussen/dynamisch.ts -> ${FB}/intern/kern/kern.index.ts`,
      `src/aussen/statisch.ts -> ${FB}/intern/kern/kern.index.ts`,
      `src/aussen/typ.ts -> ${FB}/intern/kern/kern.ts`,
    ]);
  });

  it('erlaubt Zugriffe innerhalb des Fachbereichs und das öffentliche Modul von außen', async () => {
    expect(
      await verstoesse({
        [`${FB}/zweites/zweites.index.ts`]: `export { kern } from '../intern/kern/kern.index';`,
        'src/aussen/fassade.ts': `import { kern } from '../lib/bereich/oeffentlich/oeffentlich.index'; export const a = kern;`,
      }),
    ).toEqual([]);
  });

  it('erlaubt öffentliche Typzugriffe und sperrt externe Typzugriffe auf die interne Typdatei', async () => {
    expect(
      await verstoesse({
        [`${FB}/intern/vertrag.types.ts`]: 'export interface T { wert: string }',
        [`${FB}/vertrag.types.ts`]: "export type { T } from './intern/vertrag.types';",
        'src/aussen/oeffentlich.ts':
          "import type { T } from '../lib/bereich/vertrag.types'; export type U = T;",
        'src/aussen/intern.ts':
          "import type { T } from '../lib/bereich/intern/vertrag.types'; export type U = T;",
      }),
    ).toEqual([`src/aussen/intern.ts -> ${FB}/intern/vertrag.types.ts`]);
  });

  it('sperrt statische und dynamische Laufzeitzugriffe auf Typdateien des Fachbereichs', async () => {
    expect(
      await verstoesse({
        [`${FB}/intern/vertrag.types.ts`]: 'export type T = string;',
        [`${FB}/vertrag.types.ts`]: "export type { T } from './intern/vertrag.types';",
        [`${FB}/oeffentlich/nutzt.ts`]:
          "import '../intern/vertrag.types'; export { wert } from './werte.types';",
        [`${FB}/oeffentlich/werte.types.ts`]: 'export const wert = 1;',
        'src/aussen/nutzt.ts': "export const lade = () => import('../lib/bereich/vertrag.types');",
        'src/aussen/gemischt.ts':
          "export type T = import('../lib/bereich/vertrag.types').T; export const lade = () => import('../lib/bereich/vertrag.types');",
        'src/aussen/typ.ts': "export type T = import('../lib/bereich/vertrag.types').T;",
      }),
    ).toEqual([
      `src/aussen/nutzt.ts -> ${FB}/vertrag.types.ts`,
      `${FB}/oeffentlich/nutzt.ts -> ${FB}/intern/vertrag.types.ts`,
    ]);
  });

  it('lässt eine Direktimport-Ausnahme nur für genau ihre Kante zu', async () => {
    const ausnahme = {
      von: 'src/aussen/abgestimmt.ts',
      nach: `${FB}/intern/kern/kern.ts`,
      grund: 'abgestimmt',
    };
    expect(
      await verstoesse(
        {
          'src/aussen/abgestimmt.ts': `import { kern } from '../lib/bereich/intern/kern/kern'; import { kern as k } from '../lib/bereich/intern/kern/kern.index'; export const a = kern + k;`,
          'src/aussen/andere.ts': `import { kern } from '../lib/bereich/intern/kern/kern'; export const a = kern;`,
        },
        [ausnahme],
      ),
    ).toEqual([
      `src/aussen/abgestimmt.ts -> ${FB}/intern/kern/kern.index.ts`,
      `src/aussen/andere.ts -> ${FB}/intern/kern/kern.ts`,
    ]);
  });
});
