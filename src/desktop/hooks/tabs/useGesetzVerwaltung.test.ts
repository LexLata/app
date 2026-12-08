// @vitest-environment jsdom
// Ein Fehler beim Laden der Gesetzeskurzbefehle lässt die Zuordnung leer und
// erzeugt weder beim Start noch beim erneuten Laden eine abgelehnte Promise.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Gesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';

const ladeAlleGesetzeskurzbefehle = vi.fn();
const mocks = vi.hoisted(() => ({
  laden: vi.fn(),
  repariere: vi.fn(),
  warte: vi.fn(),
  listen: vi.fn(),
  xml: vi.fn(),
  save: vi.fn(),
  write: vi.fn(),
  loesche: vi.fn(),
  kurzbefehlLoeschen: vi.fn(),
  pruefeGesetzExistenz: vi.fn(),
}));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', () => ({
  ladeAlleGesetze: mocks.laden,
  ladeGesetzesXML: mocks.xml,
  ergaenzeMitgelieferteNichtamtlicheTitel: async () => {},
  leseGesetzInfos: () => ({ kurztitel: 'BGB', normgeber: 'de-bund' }),
  warteAufSpeicherBatchAbschluss: mocks.warte,
  loescheGesetz: mocks.loesche,
  pruefeGesetzExistenz: mocks.pruefeGesetzExistenz,
}));
vi.mock('@/lib/import/gesetzesimport/gesetzesimport.index', () => ({
  repariereGesetze: mocks.repariere,
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: mocks.save }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeTextFile: mocks.write }));
vi.mock('@/desktop/lib/plattform/menu/menu.index', () => ({ setzeAktiv: vi.fn() }));

// Bereinigung der Ausgewählten Gesetze: eigener Verhaltenstest in
// useGesetzVerwaltung.ausgewaehlteGesetze.test.ts.
vi.mock('@/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher', () => ({
  bereinigeAusgewaehlteGesetzeNachLoeschung: async () => true,
}));
vi.mock('@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher', () => ({
  ladeAlleGesetzeskurzbefehle: (...args: unknown[]) => ladeAlleGesetzeskurzbefehle(...args),
  loescheGesetzeskurzbefehl: mocks.kurzbefehlLoeschen,
}));

import { useGesetzVerwaltung } from './useGesetzVerwaltung';
import { alleBannerSchliessen, bannerDauerMs, leseBannerStand } from '@/lib/banner/banner.index';

const dom = domTestWurzel();
async function renderVerwaltung(params: Parameters<typeof useGesetzVerwaltung>[0]) {
  let aktuell!: ReturnType<typeof useGesetzVerwaltung>;
  function Probe() {
    aktuell = useGesetzVerwaltung(params);
    return null;
  }
  await act(async () => dom.root.render(createElement(Probe)));
  return new Proxy(aktuell, {
    get(_ziel, feld) {
      const wert = Reflect.get(aktuell, feld);
      return typeof wert === 'function'
        ? async (...argumente: unknown[]) => {
            let ergebnis: unknown;
            await act(async () => {
              ergebnis = await Reflect.apply(wert, undefined, argumente);
            });
            return ergebnis;
          }
        : wert;
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  alleBannerSchliessen();
  ladeAlleGesetzeskurzbefehle.mockReset().mockResolvedValue({});
  mocks.laden.mockReset();
  mocks.pruefeGesetzExistenz.mockReset().mockResolvedValue('fehlt');
  mocks.repariere.mockReset();
  mocks.warte.mockReset().mockResolvedValue(undefined);
  mocks.listen.mockReset().mockResolvedValue(vi.fn());
  let nummer = 0;
  const handler = new Map<number, unknown>();
  Object.assign(window, {
    __TAURI_INTERNALS__: {
      transformCallback: (callback: unknown) => {
        handler.set(++nummer, callback);
        return nummer;
      },
      invoke: async (befehl: string, args: { event: string; handler: number }) => {
        if (befehl === 'plugin:event|listen') {
          await mocks.listen(args.event, handler.get(args.handler));
          return args.handler;
        }
      },
    },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
  });
});

describe('Gesetzeskurzbefehle bei Lesefehler', () => {
  it('lässt die Zuordnung beim ersten Laden und beim erneuten Laden leer', async () => {
    ladeAlleGesetzeskurzbefehle.mockRejectedValue(new Error('Gesetzeskurzbefehle nicht lesbar'));
    const verwaltung = await renderVerwaltung({
      gesetzeTabsSchliessen: vi.fn(),
    });

    expect(verwaltung.gesetzeskurzbefehle).toEqual({});

    await expect(verwaltung.handleGesetzeskurzbefehleGeaendert()).resolves.toBeUndefined();
    expect(verwaltung.gesetzeskurzbefehle).toEqual({});
    expect(ladeAlleGesetzeskurzbefehle).toHaveBeenCalledTimes(2);
  });
});

describe('Gesetzexport', () => {
  it.each(['dialog', 'schreiben', 'abbruch'] as const)(
    'behandelt %s ohne austretende Rejection',
    async (fall) => {
      mocks.xml.mockResolvedValue('<gesetz />');
      mocks.save.mockReset().mockResolvedValue(fall === 'abbruch' ? null : '/export.xml');
      mocks.write.mockReset().mockResolvedValue(undefined);
      if (fall === 'dialog') mocks.save.mockRejectedValue(new Error('Dialogfehler'));
      if (fall === 'schreiben') mocks.write.mockRejectedValue(new Error('Platte voll'));
      const verwaltung = await renderVerwaltung({
        gesetzeTabsSchliessen: vi.fn(),
      });
      await expect(
        verwaltung.handleExportieren({ kurztitel: 'bgb', normgeber: 'de-bund' }),
      ).resolves.toBeUndefined();
      if (fall === 'abbruch') {
        expect(leseBannerStand()).toEqual([]);
        expect(mocks.write).not.toHaveBeenCalled();
      } else {
        expect(leseBannerStand()).toEqual([
          expect.objectContaining({
            text: 'Die Datei konnte nicht exportiert werden.',
            typ: 'fehler',
          }),
        ]);
        // P2-A3: fehlgeschlagener Export bleibt stehen.
        expect(leseBannerStand().map((b) => bannerDauerMs(b))).toEqual([undefined]);
      }
    },
  );
});

describe('Löschen (P2-A3)', () => {
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund' };
  const stgb = { kurztitel: 'StGB', normgeber: 'de-bund' };
  const bgbSchluessel = gesetzesreferenzSchluessel(bgb);
  const stgbSchluessel = gesetzesreferenzSchluessel(stgb);
  const bgbBefehl = { taste: 'b', meta: true, ctrl: false, alt: false, shift: false };
  const stgbBefehl = { ...bgbBefehl, taste: 's' };
  const bestand = { [bgbSchluessel]: bgbBefehl, [stgbSchluessel]: stgbBefehl };

  function meldeGlobaleLoeschung() {
    const melde = mocks.listen.mock.calls.find(([name]) => name === 'gesetze-geloescht')?.[1];
    expect(melde).toBeTypeOf('function');
    return act(async () => melde({ payload: [bgb] }));
  }

  it('lädt nach fremder Löschung ohne eigenen Kurzbefehl-Änderungsevent neu', async () => {
    let antworteAlt!: (stand: Record<string, Gesetzeskurzbefehl>) => void;
    const alterStand = new Promise<Record<string, Gesetzeskurzbefehl>>((fertig) => {
      antworteAlt = fertig;
    });
    ladeAlleGesetzeskurzbefehle
      .mockReturnValueOnce(alterStand)
      .mockResolvedValueOnce({ [stgbSchluessel]: stgbBefehl });
    const verwaltung = await renderVerwaltung({ gesetzeTabsSchliessen: vi.fn() });
    await meldeGlobaleLoeschung();
    expect(verwaltung.gesetzeskurzbefehle).toEqual({ [stgbSchluessel]: stgbBefehl });
    await act(async () => antworteAlt({}));
    expect(verwaltung.gesetzeskurzbefehle).toEqual({ [stgbSchluessel]: stgbBefehl });
  });

  it.each(['Bereinigungsfehler', 'Lesefehler'])(
    'entfernt nach fremder Löschung auch bei %s nur die gelöschte Referenz',
    async (fehler) => {
      ladeAlleGesetzeskurzbefehle.mockResolvedValue(bestand);
      const verwaltung = await renderVerwaltung({ gesetzeTabsSchliessen: vi.fn() });
      expect(verwaltung.gesetzeskurzbefehle).toEqual(bestand);
      if (fehler === 'Lesefehler') {
        ladeAlleGesetzeskurzbefehle.mockRejectedValueOnce(new Error('nicht lesbar'));
      }
      await meldeGlobaleLoeschung();
      expect(verwaltung.gesetzeskurzbefehle).toEqual({ [stgbSchluessel]: stgbBefehl });

      await verwaltung.handleGesetzeskurzbefehleGeaendert();
      expect(verwaltung.gesetzeskurzbefehle).toEqual({ [stgbSchluessel]: stgbBefehl });

      const neuImportiert = { ...bestand, [bgbSchluessel]: { ...bgbBefehl, taste: 'n' } };
      mocks.pruefeGesetzExistenz.mockResolvedValue('vorhanden');
      ladeAlleGesetzeskurzbefehle.mockResolvedValue(neuImportiert);
      await verwaltung.handleGesetzeskurzbefehleGeaendert();
      expect(verwaltung.gesetzeskurzbefehle).toEqual(neuImportiert);
    },
  );

  it('meldet ein fehlgeschlagenes Löschen als Bedienhinweis für 5 s', async () => {
    mocks.loesche.mockRejectedValue(new Error('gesperrt'));
    const verwaltung = await renderVerwaltung({ gesetzeTabsSchliessen: vi.fn() });
    await verwaltung.handleLoeschen({ kurztitel: 'bgb', normgeber: 'de-bund' });
    expect(leseBannerStand().map((b) => [b.art, bannerDauerMs(b)])).toEqual([
      ['bedienhinweis', 5000],
    ]);
  });

  it('lässt den Hinweis stehen, wenn gelöscht, aber andere Fenster nicht benachrichtigt wurden', async () => {
    mocks.loesche.mockResolvedValue({ benachrichtigung: 'fehlgeschlagen', fehler: new Error('x') });
    const verwaltung = await renderVerwaltung({ gesetzeTabsSchliessen: vi.fn() });
    await verwaltung.handleLoeschen({ kurztitel: 'bgb', normgeber: 'de-bund' });
    expect(leseBannerStand()).toHaveLength(1);
    expect(leseBannerStand().map((b) => bannerDauerMs(b))).toEqual([undefined]);
  });

  it('entfernt die lokale Zuweisung trotz Lesefehler und verspäteter Altantwort', async () => {
    const referenz = { kurztitel: 'bgb', normgeber: 'de-bund' };
    const alteZuweisung = { [gesetzesreferenzSchluessel(referenz)]: 'B' };
    ladeAlleGesetzeskurzbefehle.mockResolvedValueOnce(alteZuweisung);
    mocks.loesche.mockImplementation(
      async (gesetz: Gesetzesreferenz, bestaetigen: (gesetz: Gesetzesreferenz) => void) => {
        bestaetigen(gesetz);
        return { benachrichtigung: 'gesendet' };
      },
    );
    const verwaltung = await renderVerwaltung({ gesetzeTabsSchliessen: vi.fn() });
    expect(verwaltung.gesetzeskurzbefehle).toEqual(alteZuweisung);
    let antworteAlt: (stand: typeof alteZuweisung) => void = () => {};
    const alt = new Promise<typeof alteZuweisung>((fertig) => {
      antworteAlt = fertig;
    });
    ladeAlleGesetzeskurzbefehle.mockReturnValueOnce(alt);
    const laden = verwaltung.handleGesetzeskurzbefehleGeaendert();
    ladeAlleGesetzeskurzbefehle.mockRejectedValue(new Error('nicht lesbar'));
    await expect(verwaltung.handleLoeschen(referenz)).resolves.toBeUndefined();
    antworteAlt(alteZuweisung);
    await laden;
    expect(verwaltung.gesetzeskurzbefehle).toEqual({});
    expect(leseBannerStand()).toEqual([
      expect.objectContaining({
        text: 'Das Gesetz wurde gelöscht. Die Gesetzeskurzbefehle konnten danach nicht neu geladen werden.',
      }),
    ]);
  });
});

// Bestehende Szenarioattrappe des früheren Sammelwegs nur im Testzugang.
vi.mock('@/test/tabs/gesetzSpeicherTestzugang', async (original) => ({
  ...(await original<typeof import('@/test/tabs/gesetzSpeicherTestzugang')>()),
  ladeAlleGesetze: mocks.laden,
}));
