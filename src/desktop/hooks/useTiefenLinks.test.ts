// useTiefenLinks.test.ts
// Desktop-Anbindung der gemeinsamen Linkannahme: Start-URL nur in main, Tabwahl des
// Startziels, Öffnen-Links an den nativen Empfänger, ungültige Links verwerfen Öffnungen.
import { beforeEach, expect, it, vi } from 'vitest';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { useTiefenLinks } from './useTiefenLinks';

const native = vi.hoisted(() => ({
  getCurrent: vi.fn(),
  listen: vi.fn(),
  label: 'main',
}));
vi.mock('react', () => ({
  useRef: (current: unknown) => ({ current }),
  useEffect: (fn: () => void) => fn(),
}));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ listen: native.listen }),
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ label: native.label, listen: native.listen }),
}));

const gesetzesreferenzOeffnen = vi.fn();
const entwerte = vi.fn();
const oeffnenLinkEmpfangen = vi.fn(async () => {});
const bgb433: Navigationsziel = {
  gesetzesreferenz: { kurztitel: 'bgb', normgeber: 'de-bund' },
  bezeichnung: '433',
  tiefenlink: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  alleBannerSchliessen();
  native.label = 'main';
  native.listen.mockResolvedValue(vi.fn());
  native.getCurrent.mockResolvedValue(null);
});

function useEinbinden() {
  return useTiefenLinks({ gesetzesreferenzOeffnen, entwerte, oeffnenLinkEmpfangen });
}
function zustellen(url: string) {
  const callback = native.listen.mock.calls[0]![1] as (event: { payload: string[] }) => void;
  callback({ payload: [url] });
}

it('öffnet das Startziel in main mit der Tabwahl des Fensterstarts', async () => {
  native.getCurrent.mockResolvedValue(['lexlata://de-bund/bgb/433']);
  const links = useEinbinden();
  const ziel = await links.leseAppStartZiel();
  expect(ziel).toEqual(bgb433);
  links.oeffneTiefenLinkZiel(ziel!, 'immer-neu');
  expect(gesetzesreferenzOeffnen).toHaveBeenCalledExactlyOnceWith(bgb433, 'immer-neu');
});

it.each(['gesetz-neu', 'gesetz-restore', 'einstellungen'])(
  'liest im Fenster %s keine Plugin-Start-URL',
  async (label) => {
    native.label = label;
    native.getCurrent.mockResolvedValue(['lexlata://de-bund/bgb/1']);
    expect(await useEinbinden().leseAppStartZiel()).toBeNull();
    expect(native.getCurrent).not.toHaveBeenCalled();
  },
);

it('öffnet Links bei laufender App über den Tabweg ohne Tabwahl', async () => {
  const links = useEinbinden();
  await links.leseAppStartZiel();
  links.appStartAbschliessen();
  zustellen('lexlata://unbekannt/a%2Fb');
  expect(gesetzesreferenzOeffnen).toHaveBeenCalledExactlyOnceWith({
    gesetzesreferenz: { kurztitel: 'a/b', normgeber: 'unbekannt' },
    bezeichnung: undefined,
    tiefenlink: true,
  });
});

it.each([
  ['beim App-Start', true],
  ['bei laufender App', false],
] as const)('gibt Öffnen-Links %s an den Desktop-Empfänger', async (_art, beimAppStart) => {
  native.getCurrent.mockResolvedValue(beimAppStart ? ['lexlata://oeffnen/433%20BGB'] : null);
  const links = useEinbinden();
  expect(await links.leseAppStartZiel()).toBeNull();
  if (!beimAppStart) zustellen('lexlata://oeffnen/433%20BGB');
  expect(oeffnenLinkEmpfangen).toHaveBeenCalledExactlyOnceWith(
    { type: 'oeffnen', suchtext: '433 BGB' },
    beimAppStart,
  );
  expect(gesetzesreferenzOeffnen).not.toHaveBeenCalled();
});

it.each(['beim App-Start', 'bei laufender App'] as const)(
  'meldet einen ungültigen Link %s mit Öffnen-Beispiel und verwirft ausstehende Öffnungen',
  async (art) => {
    const url = 'lexlata://de-bund/BGB/9?keinFallback';
    native.getCurrent.mockResolvedValue(art === 'beim App-Start' ? [url] : null);
    const links = useEinbinden();
    expect(await links.leseAppStartZiel()).toBeNull();
    links.appStartAbschliessen();
    if (art === 'bei laufender App') zustellen(url);
    await vi.waitFor(() =>
      expect(leseBannerStand()[0]?.text).toContain('Der Link konnte nicht geöffnet werden.'),
    );
    expect(leseBannerStand()[0]?.text).toContain('lexlata://oeffnen/433%20BGB');
    expect(entwerte).toHaveBeenCalledOnce();
    expect(gesetzesreferenzOeffnen).not.toHaveBeenCalled();
  },
);
