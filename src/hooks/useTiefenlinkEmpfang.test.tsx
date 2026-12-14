// @vitest-environment jsdom
// Annahme öffentlicher Links beider Apps; nur Ereignisempfang und Start-URL des Plugins sind ersetzt.
import { act, createElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import { useTiefenlinkEmpfang, type TiefenlinkAnbindung } from './useTiefenlinkEmpfang';

const native = vi.hoisted(() => {
  const zustand: {
    getCurrent: ReturnType<typeof vi.fn<() => Promise<string[] | null>>>;
    empfaenger: Set<(event: { payload: string[] }) => void>;
    anmeldung?: Promise<void>;
  } = { getCurrent: vi.fn<() => Promise<string[] | null>>(), empfaenger: new Set() };
  return zustand;
});
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({
    listen: async (name: string, callback: (event: { payload: string[] }) => void) => {
      if (name === 'tiefenlink-oeffnen') native.empfaenger.add(callback);
      await native.anmeldung;
      return () => native.empfaenger.delete(callback);
    },
  }),
}));

const dom = domTestWurzel();
let empfang: ReturnType<typeof useTiefenlinkEmpfang>;
const oeffne = vi.fn<(ziel: Navigationsziel) => void>();
const entwerte = vi.fn();
const oeffnenLinkEmpfangen = vi.fn<TiefenlinkAnbindung['oeffnenLinkEmpfangen']>(async () => {});
const reihenfolge: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  native.empfaenger.clear();
  native.anmeldung = undefined;
  native.getCurrent.mockResolvedValue(null);
  alleBannerSchliessen();
  reihenfolge.length = 0;
  entwerte.mockImplementation(() => reihenfolge.push('entwerte'));
});

async function einbinden(anbindung: Partial<TiefenlinkAnbindung> = {}) {
  function Probe() {
    empfang = useTiefenlinkEmpfang({
      oeffne,
      entwerte,
      oeffnenLinkEmpfangen,
      startUrlLesen: () => true,
      ...anbindung,
    });
    return null;
  }
  await act(async () => dom.root.render(createElement(Probe)));
}
async function zustellen(url: string) {
  await act(async () => {
    for (const callback of native.empfaenger) callback({ payload: [url] });
  });
}
const bgb433: Navigationsziel = {
  gesetzesreferenz: { kurztitel: 'bgb', normgeber: 'de-bund' },
  bezeichnung: '433',
  tiefenlink: true,
};
const hinweise = () => leseBannerStand().map((banner) => banner.text);

it('öffnet die Start-URL als Startziel und danach zugestellte Links unmittelbar', async () => {
  native.getCurrent.mockResolvedValue(['LEXLATA://DE-Bund/bgb/433']);
  await einbinden();
  expect(await empfang.leseStartziel()).toEqual(bgb433);
  expect(oeffne).not.toHaveBeenCalled();
  await zustellen('lexlata://de-bund/hgb');
  expect(oeffne).toHaveBeenCalledExactlyOnceWith({
    gesetzesreferenz: { kurztitel: 'hgb', normgeber: 'de-bund' },
    bezeichnung: undefined,
    tiefenlink: true,
  });
});

it('hält Zustellungen bis zur Startzielermittlung zurück; die jüngste verdrängt die Start-URL', async () => {
  native.getCurrent.mockResolvedValue(['lexlata://de-bund/hgb/1']);
  await einbinden();
  await zustellen('lexlata://ungueltig');
  await zustellen('lexlata://de-bund/bgb/433');
  expect(oeffne).not.toHaveBeenCalled();
  expect(hinweise()).toEqual([]);
  expect(await empfang.leseStartziel()).toEqual(bgb433);
  expect(native.getCurrent).not.toHaveBeenCalled();
  expect(oeffne).not.toHaveBeenCalled();
});

it.each(['lexlata://de-bund/hgb/1', 'lexlata://ungültig'])(
  'eine Zustellung während der Startabfrage verdrängt deren Ergebnis %s',
  async (startUrl) => {
    const abfrage = ausstehendesPromise<string[] | null>();
    native.getCurrent.mockReturnValue(abfrage.promise);
    await einbinden();
    const startziel = empfang.leseStartziel();
    await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalled());
    await zustellen('lexlata://de-bund/bgb/433');
    abfrage.resolve([startUrl]);
    expect(await startziel).toEqual(bgb433);
    expect(hinweise()).toEqual([]);
    expect(oeffne).not.toHaveBeenCalled();
  },
);

it('wartet vor der Startabfrage auf den Empfänger', async () => {
  const angemeldet = ausstehendesPromise<void>();
  native.anmeldung = angemeldet.promise;
  native.getCurrent.mockResolvedValue(['lexlata://de-bund/hgb/1']);
  await einbinden();
  const startziel = empfang.leseStartziel();
  await act(async () => {});
  expect(native.getCurrent).not.toHaveBeenCalled();
  await zustellen('lexlata://de-bund/bgb/433');
  angemeldet.resolve();
  expect(await startziel).toEqual(bgb433);
  expect(native.getCurrent).not.toHaveBeenCalled();
});

it('übergeht dieselbe URL bis zum Startabschluss und öffnet sie danach erneut', async () => {
  native.getCurrent.mockResolvedValue(['lexlata://de-bund/bgb/433']);
  await einbinden();
  await empfang.leseStartziel();
  await zustellen('lexlata://de-bund/bgb/433');
  expect(oeffne).not.toHaveBeenCalled();
  await zustellen('lexlata://de-bund/hgb');
  await zustellen('lexlata://de-bund/hgb');
  expect(oeffne).toHaveBeenCalledTimes(1);
  empfang.startAbschliessen();
  await zustellen('lexlata://de-bund/hgb');
  await zustellen('lexlata://de-bund/bgb/433');
  expect(oeffne).toHaveBeenCalledTimes(3);
  expect(oeffne).toHaveBeenLastCalledWith(bgb433);
});

it('verarbeitet eine zurückgehaltene Zustellung, wenn der Start ohne Startzielermittlung endet', async () => {
  await einbinden();
  await zustellen('lexlata://de-bund/bgb/433');
  empfang.startAbschliessen();
  expect(oeffne).toHaveBeenCalledExactlyOnceWith(bgb433);
});

it.each([
  ['beim Start', false],
  ['bei laufender App', true],
] as const)('meldet einen ungültigen Link %s nach dem Entwerten', async (_art, laufend) => {
  native.getCurrent.mockResolvedValue(laufend ? null : ['lexlata://de-bund/BGB/9?keinFallback']);
  await einbinden();
  entwerte.mockImplementation(() => reihenfolge.push(`entwerte bei ${hinweise().length}`));
  expect(await empfang.leseStartziel()).toBeNull();
  if (laufend) await zustellen('lexlata://de_bund/bgb/433');
  await vi.waitFor(() => expect(hinweise()).toHaveLength(1));
  expect(reihenfolge).toEqual(['entwerte bei 0']);
  expect(hinweise()[0]).toBe(
    'Der Link konnte nicht geöffnet werden. Das gültige Format ist: lexlata://[normgeber]/[gesetz]/[norm], z. B. lexlata://de-bund/bgb/433, oder lexlata://oeffnen/433%20BGB.',
  );
  expect(leseBannerStand()[0]).toMatchObject({ art: 'bedienhinweis', typ: 'fehler' });
  expect(oeffne).not.toHaveBeenCalled();
});

it('gibt Öffnen-Links an den Empfänger, beim Start gekennzeichnet und ohne Startziel', async () => {
  native.getCurrent.mockResolvedValue(['lexlata://oeffnen/433%20BGB']);
  await einbinden();
  await zustellen('lexlata://oeffnen/ZPO');
  expect(oeffnenLinkEmpfangen).toHaveBeenCalledExactlyOnceWith(
    { type: 'oeffnen', suchtext: 'ZPO' },
    false,
    expect.any(Function),
  );
  expect(await empfang.leseStartziel()).toBeNull();
  expect(oeffnenLinkEmpfangen).toHaveBeenLastCalledWith(
    { type: 'oeffnen', suchtext: '433 BGB' },
    true,
    expect.any(Function),
  );
  expect(oeffne).not.toHaveBeenCalled();
  expect(entwerte).not.toHaveBeenCalled();
});

it('früh zugestellte Öffnen-Links verdrängen die Start-URL nicht und erhalten keinen Hinweis', async () => {
  native.getCurrent.mockResolvedValue(['lexlata://de-bund/bgb/433']);
  await einbinden();
  await zustellen('lexlata://oeffnen/ZPO');
  expect(await empfang.leseStartziel()).toEqual(bgb433);
  await zustellen('lexlata://oeffnen/433%20BGB');
  expect(native.getCurrent).toHaveBeenCalledTimes(1);
  expect(oeffnenLinkEmpfangen.mock.calls).toEqual([
    [{ type: 'oeffnen', suchtext: 'ZPO' }, false, expect.any(Function)],
    [{ type: 'oeffnen', suchtext: '433 BGB' }, false, expect.any(Function)],
  ]);
  expect(oeffne).not.toHaveBeenCalled();
  expect(entwerte).not.toHaveBeenCalled();
  expect(hinweise()).toEqual([]);
});

it('liest ohne Freigabe keine Start-URL, liefert aber eine frühe Zustellung als Startziel', async () => {
  native.getCurrent.mockResolvedValue(['lexlata://de-bund/hgb/1']);
  await einbinden({ startUrlLesen: () => false });
  expect(await empfang.leseStartziel()).toBeNull();
  await act(async () => dom.root.render(null));
  await einbinden({ startUrlLesen: () => false });
  await zustellen('lexlata://de-bund/bgb/433');
  expect(await empfang.leseStartziel()).toEqual(bgb433);
  expect(native.getCurrent).not.toHaveBeenCalled();
});

it('ermittelt das Startziel nur einmal und gilt bei Fehlern der Startabfrage als ohne Startziel', async () => {
  native.getCurrent.mockRejectedValue(new Error('ohne Tauri'));
  await einbinden();
  expect(await empfang.leseStartziel()).toBeNull();
  native.getCurrent.mockResolvedValue(['lexlata://de-bund/bgb/433']);
  expect(await empfang.leseStartziel()).toBeNull();
  expect(native.getCurrent).toHaveBeenCalledTimes(1);
});

it('ist nach dem Abbau wirkungslos, auch für eine verspätete Startabfrage', async () => {
  const abfrage = ausstehendesPromise<string[] | null>();
  native.getCurrent.mockReturnValue(abfrage.promise);
  await einbinden();
  const startziel = empfang.leseStartziel();
  await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalled());
  const empfaenger = [...native.empfaenger];
  await act(async () => dom.root.render(null));
  abfrage.resolve(['lexlata://ungültig']);
  expect(await startziel).toBeNull();
  for (const callback of empfaenger) callback({ payload: ['lexlata://de-bund/bgb/433'] });
  expect(oeffne).not.toHaveBeenCalled();
  expect(hinweise()).toEqual([]);
});

it('ein Öffnen-Link gilt nur bis zur nächsten Zustellung', async () => {
  await einbinden();
  await zustellen('lexlata://oeffnen/ZPO');
  const giltNoch = oeffnenLinkEmpfangen.mock.lastCall?.[2] ?? (() => false);
  expect(giltNoch()).toBe(true);
  await zustellen('lexlata://de-bund/bgb/433');
  expect(giltNoch()).toBe(false);
});

it.each(['lexlata://oeffnen/433%20BGB', 'lexlata://de-bund/hgb/1'])(
  'ein während der Startabfrage zugestellter Öffnen-Link gewinnt gegen die spätere Antwort %s',
  async (startUrl) => {
    const abfrage = ausstehendesPromise<string[] | null>();
    native.getCurrent.mockReturnValue(abfrage.promise);
    await einbinden();
    const startziel = empfang.leseStartziel();
    await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalled());
    await zustellen('lexlata://oeffnen/ZPO');
    abfrage.resolve([startUrl]);
    expect(await startziel).toBeNull();
    expect(oeffnenLinkEmpfangen).toHaveBeenCalledExactlyOnceWith(
      { type: 'oeffnen', suchtext: 'ZPO' },
      false,
      expect.any(Function),
    );
    expect(oeffnenLinkEmpfangen.mock.lastCall?.[2]()).toBe(true);
    expect(oeffne).not.toHaveBeenCalled();
  },
);
