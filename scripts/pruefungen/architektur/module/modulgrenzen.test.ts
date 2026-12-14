import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pruefeBannergrenze } from './bannergrenze.mjs';
import { describe, expect, it } from 'vitest';

interface Direktimport {
  von: string;
  nach: string;
}

interface Modul {
  pfad: string;
}

interface Regel {
  name: string;
  from: { path?: string[]; pathNot?: string[] };
  to: { path: string[]; pathNot: string[] };
}

const require = createRequire(import.meta.url);
const { ladeModulbestand, fachbereichRegeln, modulRegeln } = require('./modulgrenzen.cjs') as {
  ladeModulbestand: (wurzel: string) => { module: Modul[]; direktimporte: Direktimport[] };
  fachbereichRegeln: (fachbereiche: string[], direktimporte: Direktimport[]) => Regel[];
  modulRegeln: (module: Modul[], direktimporte: Direktimport[]) => Regel[];
};

// Produktiver Modulbestand der Projektwurzel.
const { module: MODULE, direktimporte: DIREKTIMPORTE } = ladeModulbestand(
  resolve(import.meta.dirname, '../../../..'),
);
const regeln = modulRegeln(MODULE, DIREKTIMPORTE);

describe('präzise Modulgrenzen-Ausnahmen', () => {
  it('schützt Markierungen auch gegenüber App.tsx ohne Direktimport-Ausnahme', () => {
    expect(DIREKTIMPORTE.filter((eintrag) => eintrag.von === 'src/desktop/App.tsx')).toEqual([]);
    const markierungsRegel = fachbereichRegeln(['src/lib/markierungen'], DIREKTIMPORTE).find(
      (regel) => regel.name === 'intern-nur-im-fachbereich-src-lib-markierungen',
    );
    expect(markierungsRegel).toBeDefined();
    expect(markierungsRegel!.from.pathNot).not.toContain('^src/desktop/App\\.tsx$');
    expect(markierungsRegel!.to.path).toEqual(['^src/lib/markierungen/intern/']);
  });

  it('schützt private Messung auch gegenüber dem Einstellungshook', () => {
    expect(
      DIREKTIMPORTE.filter(
        (eintrag) => eintrag.von === 'src/hooks/einstellungen/useTextDarstellung.ts',
      ),
    ).toEqual([]);
    const regel = regeln.find(
      (regel) => regel.name === 'nur-gesetzestextansicht-index-darf-von-aussen-genutzt-werden',
    );
    expect(regel!.to.pathNot).toEqual([
      '^src/components/gesetzestextansicht/gesetzestextansicht\\.index\\.ts$',
    ]);
  });
});

it('schützt die Fassade der Darstellung ohne Direktimport-Ausnahme', () => {
  const pfad = 'src/lib/darstellung';
  expect(MODULE.some((eintrag) => eintrag.pfad === pfad)).toBe(true);
  const regel = regeln.find(
    (eintrag) => eintrag.name === 'nur-darstellung-index-darf-von-aussen-genutzt-werden',
  )!;
  expect(regel.from.pathNot).toEqual([`^${pfad}/`]);
  expect(DIREKTIMPORTE.filter((eintrag) => eintrag.nach.startsWith(`${pfad}/`))).toEqual([]);
});

describe('verschachtelte Ansichtssteuerungsgrenzen', () => {
  const basis = 'src/components/gesetzestextansicht/ansichtssteuerung';
  it.each(['ansichtssteuerung', 'struktur', 'scrollen'])(
    'schützt die Fassade von %s ohne Direktimport-Ausnahme',
    (modul) => {
      const pfad = modul === 'ansichtssteuerung' ? basis : `${basis}/${modul}`;
      expect(MODULE.some((eintrag) => eintrag.pfad === pfad)).toBe(true);
      const regel = regeln.find(
        (eintrag) => eintrag.name === `nur-${modul}-index-darf-von-aussen-genutzt-werden`,
      )!;
      expect(regel.from.pathNot).toEqual([`^${pfad}/`]);
      expect(regel.to.pathNot).toEqual([`^${pfad}/${modul}\\.index\\.ts$`]);
      expect(DIREKTIMPORTE.filter((eintrag) => eintrag.nach.startsWith(`${pfad}/`))).toEqual([]);
    },
  );
  it('lässt Hauptkomponente und Baum ausschließlich durch die gemeinsame äußere Fassade', () => {
    const regel = regeln.find(
      (eintrag) => eintrag.name === 'nur-ansichtssteuerung-index-darf-von-aussen-genutzt-werden',
    )!;
    for (const quelle of [
      'src/components/gesetzestextansicht/Gesetzestextansicht.tsx',
      'src/components/gesetzestextansicht/baum/Gesetzestextansicht.bausteine.tsx',
    ]) {
      expect(regel.from.pathNot!.some((regex) => new RegExp(regex).test(quelle))).toBe(false);
      expect(
        regel.to.pathNot.some((regex) =>
          new RegExp(regex).test(`${basis}/scrollen/scrollen.index.ts`),
        ),
      ).toBe(false);
      expect(
        regel.to.pathNot.some((regex) =>
          new RegExp(regex).test(`${basis}/ansichtssteuerung.index.ts`),
        ),
      ).toBe(true);
    }
  });
});

describe('lokale Textdarstellungsgrenze', () => {
  it.each([false, true])(
    'verwehrt direkte Wert-, Typ- und dynamische Importe, erlaubt Fassade und modulinterne Messung (Basispfad verlinkt: %s)',
    async (verlinkt) => {
      const { cruise } = await import('dependency-cruiser');
      const { mkdtemp, mkdir, writeFile, symlink, realpath, rm } = await import('node:fs/promises');
      const { tmpdir } = await import('node:os');
      const { join } = await import('node:path');
      const basis = 'src/components/gesetzestextansicht/text-darstellung';
      expect(MODULE.some((modul) => modul.pfad === basis)).toBe(true);
      const regel = regeln.find(
        (eintrag) => eintrag.name === 'nur-text-darstellung-index-darf-von-aussen-genutzt-werden',
      )!;
      expect(regel.from.pathNot).toEqual([
        `^${basis}/`,
        '^scripts/pruefungen/fachlogik/absatz-wiederholung\\.integration\\.test\\.ts$',
      ]);
      expect(regel.to.pathNot).toEqual([`^${basis}/text-darstellung\\.index\\.ts$`]);
      const temporaer = await mkdtemp(join(tmpdir(), 'lexlata-textdarstellung-grenze-'));
      const ordner = join(temporaer, 'dateien');
      const basispfad = verlinkt ? join(temporaer, 'verknuepfung') : ordner;
      try {
        await mkdir(join(ordner, basis), { recursive: true });
        // Junction funktioniert unter Windows ohne Rechte für symbolische Links.
        if (verlinkt) await symlink(ordner, basispfad, 'junction');
        await writeFile(
          join(ordner, basis, 'messung.ts'),
          'export const messen = 1; export type Messung = number;',
        );
        await writeFile(
          join(ordner, basis, 'text-darstellung.index.ts'),
          "export { messen } from './messung'; export type { Messung } from './messung';",
        );
        await writeFile(
          join(ordner, basis, 'modell.ts'),
          "import { messen } from './messung'; export const modell = messen;",
        );
        const aussen = 'src/components/gesetzestextansicht';
        const importe = {
          wert: "import { messen } from './text-darstellung/messung'; export const wert = messen;",
          typ: "import type { Messung } from './text-darstellung/messung'; export type Wert = Messung;",
          dynamisch: "export const lade = () => import('./text-darstellung/messung');",
          fassade:
            "import { messen } from './text-darstellung/text-darstellung.index'; export const wert = messen;",
        };
        for (const [name, inhalt] of Object.entries(importe)) {
          await writeFile(join(ordner, aussen, `${name}.ts`), inhalt);
        }
        const ergebnis = await cruise(['src'], {
          // Resolver löst Links auf; dieselbe Basis verhindert abweichende Relativpfade
          // insbesondere bei macOS-Tempverzeichnissen unter /var → /private/var.
          baseDir: await realpath(basispfad),
          tsPreCompilationDeps: true,
          outputType: 'json',
          validate: true,
          ruleSet: { forbidden: [{ ...regel, severity: 'error' }] },
        });
        const bericht = JSON.parse(String(ergebnis.output)) as {
          summary: { violations: { from: string; to: string; rule: { name: string } }[] };
        };
        expect(bericht.summary.violations.map((verstoss) => verstoss.from).sort()).toEqual(
          ['dynamisch', 'typ', 'wert'].map((name) => `${aussen}/${name}.ts`),
        );
        expect(
          bericht.summary.violations.every((verstoss) => verstoss.rule.name === regel.name),
        ).toBe(true);
      } finally {
        await rm(temporaer, { recursive: true, force: true });
      }
    },
  );
});

describe('Menügrenze', () => {
  it('verbietet statische und dynamische Direktimporte und erlaubt Fassade sowie interne Zugriffe', async () => {
    const { cruise } = await import('dependency-cruiser');
    const { mkdtemp, mkdir, writeFile, realpath, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const basis = 'src/desktop/lib/plattform/menu';
    expect(MODULE.some((modul) => modul.pfad === basis)).toBe(true);
    expect(DIREKTIMPORTE.filter(({ nach }) => nach.startsWith(`${basis}/`))).toEqual([]);
    const regel = regeln.find(
      (eintrag) => eintrag.name === 'nur-menu-index-darf-von-aussen-genutzt-werden',
    )!;
    const temporaer = await mkdtemp(join(tmpdir(), 'lexlata-menu-grenze-'));
    try {
      await mkdir(join(temporaer, basis), { recursive: true });
      const dateien = {
        [`${basis}/menuAktivZustandStore.ts`]: 'export const istAktiv = () => true;',
        [`${basis}/menu.index.ts`]: "export { istAktiv } from './menuAktivZustandStore';",
        [`${basis}/menueZustandSync.ts`]:
          "import { istAktiv } from './menuAktivZustandStore'; export const status = istAktiv();",
        'src/statisch.ts':
          "import { istAktiv } from './desktop/lib/plattform/menu/menuAktivZustandStore'; export const status = istAktiv();",
        'src/dynamisch.ts':
          "export const lade = () => import('./desktop/lib/plattform/menu/menuAktivZustandStore');",
        'src/fassade.ts':
          "import { istAktiv } from './desktop/lib/plattform/menu/menu.index'; export const status = istAktiv();",
      };
      for (const [pfad, inhalt] of Object.entries(dateien)) {
        await writeFile(join(temporaer, pfad), inhalt);
      }
      const ergebnis = await cruise(['src'], {
        baseDir: await realpath(temporaer),
        tsPreCompilationDeps: true,
        outputType: 'json',
        validate: true,
        ruleSet: { forbidden: [{ ...regel, severity: 'error' }] },
      });
      const bericht = JSON.parse(String(ergebnis.output)) as {
        summary: { violations: { from: string; rule: { name: string } }[] };
      };
      expect(bericht.summary.violations.map((verstoss) => verstoss.from).sort()).toEqual([
        'src/dynamisch.ts',
        'src/statisch.ts',
      ]);
      expect(
        bericht.summary.violations.every((verstoss) => verstoss.rule.name === regel.name),
      ).toBe(true);
    } finally {
      await rm(temporaer, { recursive: true, force: true });
    }
  });
});

describe('verschachtelte Hilfsfenstergrenzen', () => {
  it('schützt beide Grenzen bei statischen und dynamischen Importen', async () => {
    const { cruise } = await import('dependency-cruiser');
    const { mkdtemp, mkdir, writeFile, realpath, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const basis = 'src/desktop/components/hilfsfenster';
    const innen = `${basis}/einstellungsfenster`;
    const grenzen = [basis, innen].map((pfad) => {
      expect(MODULE.some((modul) => modul.pfad === pfad)).toBe(true);
      return regeln.find(
        (regel) =>
          regel.name === `nur-${pfad.split('/').pop()}-index-darf-von-aussen-genutzt-werden`,
      )!;
    });
    expect(
      DIREKTIMPORTE.filter(({ nach }) => nach.startsWith(`${basis}/`)).map(({ von, nach }) => ({
        von,
        nach,
      })),
    ).toEqual([]);
    const temporaer = await mkdtemp(join(tmpdir(), 'lexlata-hilfsfenster-grenze-'));
    try {
      await mkdir(join(temporaer, innen), { recursive: true });
      const dateien = {
        [`${basis}/VerweismarkierungFenster.ts`]: 'export const Wurzel = 1;',
        [`${innen}/EinstellungenFenster.ts`]: 'export const EinstellungenFenster = 1;',
        [`${innen}/einstellungsfenster.index.ts`]:
          "export { EinstellungenFenster } from './EinstellungenFenster';",
        [`${basis}/hilfsfenster.index.ts`]:
          "export const lade = () => import('./einstellungsfenster/einstellungsfenster.index');",
        [`${basis}/intern-erlaubt.ts`]:
          "import { EinstellungenFenster } from './einstellungsfenster/einstellungsfenster.index'; export const wurzel = EinstellungenFenster;",
        [`${basis}/intern-statisch.ts`]:
          "import { EinstellungenFenster } from './einstellungsfenster/EinstellungenFenster'; export const wurzel = EinstellungenFenster;",
        [`${basis}/intern-dynamisch.ts`]:
          "export const lade = () => import('./einstellungsfenster/EinstellungenFenster');",
        'src/statisch.ts':
          "import { Wurzel } from './desktop/components/hilfsfenster/VerweismarkierungFenster'; export const wurzel = Wurzel;",
        'src/dynamisch.ts':
          "export const lade = () => import('./desktop/components/hilfsfenster/VerweismarkierungFenster');",
        'src/fassade.ts':
          "export const lade = () => import('./desktop/components/hilfsfenster/hilfsfenster.index');",
        'src/innere-fassade-statisch.ts':
          "import { EinstellungenFenster } from './desktop/components/hilfsfenster/einstellungsfenster/einstellungsfenster.index'; export const wurzel = EinstellungenFenster;",
        'src/innere-fassade-dynamisch.ts':
          "export const lade = () => import('./desktop/components/hilfsfenster/einstellungsfenster/einstellungsfenster.index');",
      };
      for (const [pfad, inhalt] of Object.entries(dateien))
        await writeFile(join(temporaer, pfad), inhalt);
      const ergebnis = await cruise(['src'], {
        baseDir: await realpath(temporaer),
        tsPreCompilationDeps: true,
        outputType: 'json',
        validate: true,
        ruleSet: { forbidden: grenzen.map((regel) => ({ ...regel, severity: 'error' })) },
      });
      const bericht = JSON.parse(String(ergebnis.output)) as {
        summary: { violations: { from: string; rule: { name: string } }[] };
      };
      expect(bericht.summary.violations.map(({ from, rule }) => [from, rule.name]).sort()).toEqual(
        [
          [`${basis}/intern-dynamisch.ts`, grenzen[1]!.name],
          [`${basis}/intern-statisch.ts`, grenzen[1]!.name],
          ['src/dynamisch.ts', grenzen[0]!.name],
          ['src/statisch.ts', grenzen[0]!.name],
          ['src/innere-fassade-statisch.ts', grenzen[0]!.name],
          ['src/innere-fassade-dynamisch.ts', grenzen[0]!.name],
        ].sort(),
      );
    } finally {
      await rm(temporaer, { recursive: true, force: true });
    }
  });
});

describe('Fensterkommunikationsgrenze', () => {
  it('prüft aufgelöste Wert-, Typ-, dynamische, Reexport- und interne Rückimporte', async () => {
    const { cruise } = await import('dependency-cruiser');
    const { mkdtemp, mkdir, writeFile, realpath, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const basis = 'src/lib/plattform/fensterkommunikation';
    expect(MODULE.some((modul) => modul.pfad === basis)).toBe(true);
    expect(DIREKTIMPORTE.filter(({ nach }) => nach.startsWith(`${basis}/`))).toEqual([]);
    const grenzen = regeln.filter(
      (regel) =>
        regel.name === 'nur-fensterkommunikation-index-darf-von-aussen-genutzt-werden' ||
        regel.name === 'kein-interner-fassadenimport-src-lib-plattform-fensterkommunikation',
    );
    expect(grenzen).toHaveLength(2);
    const temporaer = await mkdtemp(join(tmpdir(), 'lexlata-kommunikation-grenze-'));
    try {
      await mkdir(join(temporaer, basis), { recursive: true });
      const intern = './lib/plattform/fensterkommunikation/ereignisAnbindung';
      const fassade = './lib/plattform/fensterkommunikation/fensterkommunikation.index';
      const dateien = {
        [`${basis}/ereignisAnbindung.ts`]:
          'export const empfang = 1; export type Nutzlast = string;',
        [`${basis}/fensterkommunikation.index.ts`]:
          "export { empfang } from './ereignisAnbindung'; export type { Nutzlast } from './ereignisAnbindung';",
        [`${basis}/intern.ts`]:
          "import { empfang } from './ereignisAnbindung'; export const wert = empfang;",
        [`${basis}/rueckimport.ts`]: "export { empfang } from './fensterkommunikation.index';",
        [`${basis}/interface.test.ts`]:
          "import { empfang } from './fensterkommunikation.index'; export const test = empfang;",
        'src/wert.ts': `import { empfang } from '${intern}'; export const wert = empfang;`,
        'src/typ.ts': `import type { Nutzlast } from '${intern}'; export type Typ = Nutzlast;`,
        'src/dynamisch.ts': `export const lade = () => import('${intern}');`,
        'src/reexport.ts': `export { empfang } from '${intern}';`,
        'src/fassade.ts': `export { empfang } from '${fassade}'; export type { Nutzlast } from '${fassade}';`,
        'src/fassade-dynamisch.ts': `export const lade = () => import('${fassade}');`,
      };
      for (const [pfad, inhalt] of Object.entries(dateien))
        await writeFile(join(temporaer, pfad), inhalt);
      const ergebnis = await cruise(['src'], {
        baseDir: await realpath(temporaer),
        tsPreCompilationDeps: true,
        outputType: 'json',
        validate: true,
        ruleSet: { forbidden: grenzen.map((regel) => ({ ...regel, severity: 'error' })) },
      });
      const bericht = JSON.parse(String(ergebnis.output)) as {
        summary: { violations: { from: string; rule: { name: string } }[] };
      };
      expect(bericht.summary.violations.map(({ from, rule }) => [from, rule.name]).sort()).toEqual(
        [
          ...['wert', 'typ', 'dynamisch', 'reexport'].map((name) => [
            `src/${name}.ts`,
            grenzen.find((r) => r.name.startsWith('nur-'))!.name,
          ]),
          [`${basis}/rueckimport.ts`, grenzen.find((r) => r.name.startsWith('kein-'))!.name],
        ].sort(),
      );
    } finally {
      await rm(temporaer, { recursive: true, force: true });
    }
  });
});

describe('Bannergrenze', () => {
  it('weist direkte und dynamische Importe, Weiterexport und eine Zwischenschaltung zurück', async () => {
    const { cruise } = await import('dependency-cruiser');
    const { mkdtemp, mkdir, writeFile, realpath, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join, dirname } = await import('node:path');
    const bannerregeln = require('./dependency-cruiser.cjs').forbidden.filter(
      (eintrag: { name: string }) => eintrag.name.startsWith('bannerhost-'),
    );
    expect(bannerregeln).toHaveLength(4);
    const temporaer = await mkdtemp(join(tmpdir(), 'lexlata-bannergrenze-'));
    try {
      const dateien = {
        'src/desktop/components/hauptfenster/meldungsanzeige/BannerHost.tsx':
          'export const BannerHost = () => null;',
        'src/desktop/components/hauptfenster/meldungsanzeige/meldungsanzeige.index.ts':
          "export { BannerHost } from './BannerHost';",
        'src/components/banner-bausteine/banner-bausteine.index.ts':
          'export const MeldungsgliederungAnzeige = () => null; export const BannerInhaltAnzeige = () => null;',
        'src/components/dateiaustausch-bedienung/DateiImportOverlayInhalt.tsx':
          "import { MeldungsgliederungAnzeige } from '../banner-bausteine/banner-bausteine.index'; export const Overlay = MeldungsgliederungAnzeige;",
        'src/desktop/components/hilfsfenster/Privat.tsx':
          "import { BannerHost } from '../hauptfenster/meldungsanzeige/BannerHost'; export const Fenster = BannerHost;",
        'src/desktop/components/hauptfenster/meldungsanzeige/Privat.tsx':
          "import { BannerHost } from './BannerHost'; export const Zwischen = BannerHost;",
        'src/desktop/App.tsx':
          "import { BannerHost } from './components/hauptfenster/meldungsanzeige/meldungsanzeige.index'; export const App = BannerHost;",
        'src/mobile/MobileApp.tsx':
          "import { MobileBannerHost } from './banner/MobileBannerHost'; export const MobileApp = MobileBannerHost;",
        'src/components/banner-bausteine/Zwischen.tsx':
          "export { MobileBannerHost } from '../../mobile/banner/MobileBannerHost';",
        'src/mobile/screens/Indirekt.tsx': "export { App } from '../../desktop/App';",
        'src/mobile/banner/MobileBannerHost.tsx':
          "import { BannerInhaltAnzeige } from '../../components/banner-bausteine/banner-bausteine.index'; export const MobileBannerHost = BannerInhaltAnzeige;",
        'src/mobile/screens/Beliebig.tsx':
          "import { BannerHost } from '../../desktop/components/hauptfenster/meldungsanzeige/meldungsanzeige.index'; export const Screen = BannerHost;",
        'src/desktop/components/hauptfenster/meldungsanzeige/BannerHost.test.tsx':
          "import { BannerHost } from './meldungsanzeige.index'; export const pruefung = BannerHost;",
        'src/desktop/components/hauptfenster/meldungsanzeige/BannerHost.grenze.test.tsx':
          "import { BannerHost } from './meldungsanzeige.index'; export const pruefung = BannerHost;",
        'src/desktop/components/hilfsfenster/Direkt.tsx':
          "import { BannerHost } from '../hauptfenster/meldungsanzeige/meldungsanzeige.index'; export const Fenster = BannerHost;",
        'src/desktop/components/hilfsfenster/Dynamisch.tsx':
          "export const lade = () => import('../hauptfenster/meldungsanzeige/meldungsanzeige.index');",
        'src/desktop/components/hauptfenster/weiterexport.ts':
          "export { BannerHost } from './meldungsanzeige/meldungsanzeige.index';",
        'src/desktop/components/hauptfenster/Zwischen.tsx':
          "import { BannerHost } from './meldungsanzeige/meldungsanzeige.index'; export const Zwischen = BannerHost;",
        'src/desktop/components/hilfsfenster/Indirekt.tsx':
          "import { Zwischen } from '../hauptfenster/Zwischen'; export const Fenster = Zwischen;",
        'src/desktop/components/hauptfenster/Beliebig.test.tsx':
          "import { BannerHost } from './meldungsanzeige/meldungsanzeige.index'; export const pruefung = BannerHost;",
      };
      for (const [pfad, inhalt] of Object.entries(dateien)) {
        await mkdir(dirname(join(temporaer, pfad)), { recursive: true });
        await writeFile(join(temporaer, pfad), inhalt);
      }
      const ergebnis = await cruise(['src'], {
        baseDir: await realpath(temporaer),
        tsPreCompilationDeps: true,
        outputType: 'json',
        validate: true,
        ruleSet: { forbidden: bannerregeln },
      });
      const bericht = JSON.parse(String(ergebnis.output));
      expect(bericht.summary.violations.map((v: { from: string }) => v.from).sort()).toEqual(
        [
          'src/desktop/components/hauptfenster/Beliebig.test.tsx',
          'src/desktop/components/hauptfenster/Zwischen.tsx',
          'src/desktop/components/hauptfenster/weiterexport.ts',
          'src/desktop/components/hauptfenster/meldungsanzeige/Privat.tsx',
          'src/desktop/components/hilfsfenster/Direkt.tsx',
          'src/desktop/components/hilfsfenster/Dynamisch.tsx',
          'src/desktop/components/hilfsfenster/Privat.tsx',
          'src/components/banner-bausteine/Zwischen.tsx',
          'src/mobile/screens/Indirekt.tsx',
          'src/mobile/screens/Beliebig.tsx',
        ].sort(),
      );

      expect(pruefeBannergrenze(bericht.modules, temporaer)).toEqual([]);
      const datei = 'src/components/dateiaustausch-bedienung/DateiImportOverlayInhalt.tsx';
      const pfad = '../banner-bausteine/banner-bausteine.index';
      for (const umgehung of [
        `import { BannerInhaltAnzeige } from '${pfad}';`,
        `import { MeldungsgliederungAnzeige, BannerInhaltAnzeige as Inhalt } from '${pfad}';`,
        `import * as meldungen from '${pfad}';`,
        `import '${pfad}';`,
        `export { BannerInhaltAnzeige } from '${pfad}';`,
        `export * from '${pfad}';`,
        `void import('${pfad}');`,
      ]) {
        await writeFile(join(temporaer, datei), dateien[datei] + '\n' + umgehung);
        expect(pruefeBannergrenze(bericht.modules, temporaer)).toEqual([
          expect.stringContaining(`${datei}:2:`),
        ]);
      }
    } finally {
      await rm(temporaer, { recursive: true, force: true });
    }
  });
});

it('begrenzt Direktimporte auf die einzeln freigegebenen Dateien', () => {
  expect(DIREKTIMPORTE.map(({ von, nach }) => ({ von, nach }))).toEqual([
    {
      von: 'src/test/import/dateiImportTesthilfe.ts',
      nach: 'src/lib/import-export/datei-import/gesetzDateiImport.ts',
    },
    {
      von: 'src/components/gesetzestextansicht/baum/ueberschriftText.integration.test.tsx',
      nach: 'src/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
      nach: 'src/components/gesetzestextansicht/text-darstellung/text-darstellung.index.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
      nach: 'src/lib/markierungen/intern/markierungs-xml/markierungs-xml.index.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
      nach: 'src/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
      nach: 'src/lib/import/intern/importabschluss/importabschluss.index.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
      nach: 'src/lib/markierungen/markierungskonflikte/markierungskonflikteAufbereitung.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
      nach: 'src/lib/markierungen/intern/markierungs-xml/markierungs-xml.index.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
      nach: 'src/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktPruefung.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
      nach: 'src/lib/import/gesetzesimport/dateiimport/gesetzDateiVerarbeitung.ts',
    },
    {
      von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
      nach: 'src/lib/import-export/datei-import/formatErkennung.ts',
    },
    {
      von: 'scripts/werkzeuge/entwicklerlauf/praefixdiagnoseAuswertung.ts',
      nach: 'src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts',
    },
    {
      von: 'scripts/werkzeuge/entwicklerlauf/praefixdiagnoseAuswertung.test.ts',
      nach: 'src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts',
    },
    {
      von: 'scripts/werkzeuge/messungen/adressierbarkeit.ts',
      nach: 'src/lib/domain/norm/normAufloesung.ts',
    },
    {
      von: 'scripts/werkzeuge/messungen/adressierbarkeit.ts',
      nach: 'src/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktPruefung.ts',
    },
    {
      von: 'scripts/werkzeuge/ressourcen/pruefeEuropaKuratiertAuswertung.ts',
      nach: 'src/lib/import/intern/importindexbestand/importindexVertrag.types.ts',
    },
    {
      von: 'scripts/werkzeuge/ressourcen/pruefeEuropaKuratiertAuswertung.ts',
      nach: 'src/lib/import/intern/importindexbestand/importindexValidierung.ts',
    },
    {
      von: 'scripts/werkzeuge/ressourcen/pruefeEuropaKuratiertAuswertung.ts',
      nach: 'src/lib/import/intern/importindexbestand/europaKuratiert.ts',
    },
    {
      von: 'scripts/werkzeuge/entwicklerlauf/grundbestand.ts',
      nach: 'src/lib/import/intern/importindexbestand/importindexValidierung.ts',
    },
    {
      von: 'scripts/werkzeuge/entwicklerlauf/grundbestand.ts',
      nach: 'src/lib/import/intern/importindexbestand/europaKuratiert.ts',
    },
    {
      von: 'scripts/werkzeuge/entwicklerlauf/verweisdiagnose/verweisdiagnoseAblauf.ts',
      nach: 'src/lib/import/entwicklerlauf/entwicklerlaufReferenzen.ts',
    },
    {
      von: 'scripts/werkzeuge/entwicklerlauf/gesetzePlanung.ts',
      nach: 'src/lib/import/entwicklerlauf/euHerkunft.ts',
    },
    {
      von: 'scripts/werkzeuge/entwicklerlauf/praefixstrukturenPlanung.ts',
      nach: 'src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts',
    },
  ]);
});
