// main.integration.test.tsx
// Startablauf mit echter React-Root, sichtbarer Fehleransicht und erst nach
// erfolgreichem Laden montierter Fachwurzel. Native Grenzen bleiben Attrappen.
import { act, useEffect } from 'react';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Root } from 'react-dom/client';

const start = vi.hoisted(() => ({
  label: '',
  plattform: 'linux',
  osFehler: false,
  center: vi.fn().mockResolvedValue(undefined),
  invoke: vi.fn(async (befehl: string): Promise<string | undefined> =>
    befehl === 'datenordner_pfad' ? '/daten/LexLata' : undefined,
  ),
  laden: vi.fn(),
  kontext: vi.fn(),
  initialisieren: vi.fn(),
  vorbereiten: vi.fn().mockResolvedValue(undefined),
  show: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),
  createRoot: vi.fn(),
  root: undefined as Root | undefined,
}));
vi.mock('react-dom/client', async (original) => {
  const echt = await original<typeof import('react-dom/client')>();
  return {
    default: {
      createRoot: (container: HTMLElement) => {
        start.createRoot(container);
        start.root = echt.createRoot(container);
        return start.root;
      },
    },
  };
});
vi.mock('@/desktop/components/hilfsfenster/hilfsfenster.index', async (original) => ({
  ...(await original<typeof import('@/desktop/components/hilfsfenster/hilfsfenster.index')>()),
  ladeHilfsfensterWurzel: start.laden,
}));
vi.mock('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index', () => ({
  initialisiereMarkierungen: start.initialisieren,
  bereiteMarkierungsStartPruefungVor: start.vorbereiten,
}));
vi.mock('@/desktop/App', () => ({ default: () => <div>Hauptfenster bereit</div> }));
vi.mock('@/mobile/MobileApp', () => ({ default: () => <div>Mobile Hauptansicht bereit</div> }));
vi.mock('@tauri-apps/plugin-os', () => ({
  platform: () => {
    if (start.osFehler) throw new Error('OS-Plugin ist nicht verfügbar');
    return start.plattform;
  },
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    label: start.label,
    center: start.center,
    show: start.show,
    close: start.close,
  }),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: start.invoke, isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }));
vi.mock('@/hooks/einstellungen/useAppAkzentfarbe', () => ({ useAppAkzentfarbe: () => {} }));
vi.mock('@/lib/plattform/fensterkommunikation/fensterkommunikation.index', () => ({
  hoereImEigenenFenster: () => ({ bereit: Promise.resolve(), abmelden: () => {} }),
}));
vi.mock('@/index.css', () => ({}));
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeSchemaversionBannerEinmal: () => {},
}));

beforeEach(() => {
  start.plattform = 'linux';
  start.osFehler = false;
  const { window } = parseHTML(readFileSync('index.html', 'utf8'));
  window.matchMedia = (media) => ({
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
});
afterEach(async () => {
  await act(async () => start.root?.unmount());
  start.root = undefined;
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.clearAllMocks();
  start.invoke.mockReset();
});

it.each(['kommentar-1', 'verweismarkierung-1', 'einstellungen', 'markierungskonflikte'])(
  'zeigt %s nach Ladefehlern und holt dessen Kontext erst nach Erfolg ab',
  async (label) => {
    start.label = label;
    start.laden
      .mockRejectedValueOnce(new Error('Erster Fehler'))
      .mockRejectedValueOnce(new Error('Zweiter Fehler'));
    await act(async () => {
      await import('./main');
    });
    await vi.waitFor(() => expect(start.show).toHaveBeenCalled());
    expect(start.invoke).toHaveBeenCalledWith('fenster_farbschema_anwenden', {
      farbschema: 'system',
      dunkel: true,
    });
    expect(start.invoke.mock.invocationCallOrder[0]!).toBeLessThan(
      start.show.mock.invocationCallOrder[0]!,
    );
    expect(document.documentElement.getAttribute('data-farbschema')).toBe('dunkel');
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(start.kontext).not.toHaveBeenCalled();
    await act(async () => document.querySelector('button')!.click());
    expect(start.laden).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(start.kontext).not.toHaveBeenCalled();
    const escape = new window.Event('keydown');
    Object.assign(escape, { key: 'Escape' });
    window.dispatchEvent(escape);
    await vi.waitFor(() => expect(start.close).toHaveBeenCalledTimes(1));
    function Fachwurzel() {
      useEffect(() => {
        start.kontext();
      }, []);
      return <div>Fachwurzel</div>;
    }
    let fertig!: (wurzel: typeof Fachwurzel) => void;
    start.laden.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          fertig = resolve;
        }),
    );
    await act(async () => {
      document.querySelector('button')!.click();
      document.querySelector('button')!.click();
    });
    expect(start.laden).toHaveBeenCalledTimes(3);
    expect(start.kontext).not.toHaveBeenCalled();
    await act(async () => fertig(Fachwurzel));
    expect(document.body.textContent).toContain('Fachwurzel');
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(start.kontext).toHaveBeenCalled();
    expect(start.laden.mock.calls.map(([ziel]) => ziel)).toEqual([label, label, label]);
    expect(start.createRoot).toHaveBeenCalledTimes(1);
    expect(start.initialisieren).toHaveBeenCalledTimes(1);
    expect(start.vorbereiten).toHaveBeenCalledTimes(1);
  },
);

it.each(['kommentar-1', 'verweismarkierung-1', 'einstellungen', 'markierungskonflikte'])(
  'startet %s mit echter gemeinsamer Markierungsinitialisierung ohne verdeckten Dateilese-/Bannerweg',
  async (label) => {
    start.label = label;
    const echt = await vi.importActual<
      typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index')
    >('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
    start.initialisieren.mockImplementationOnce(echt.initialisiereMarkierungen);
    start.vorbereiten.mockImplementationOnce(echt.bereiteMarkierungsStartPruefungVor);
    start.laden.mockResolvedValueOnce(() => <div>Hilfsfenster bereit</div>);
    await act(async () => {
      await import('./main');
    });
    await vi.waitFor(() => expect(document.body.textContent).toContain('Hilfsfenster bereit'));
    expect(start.invoke.mock.calls.map(([befehl]) => befehl)).toEqual([
      'datenordner_pfad',
      'fenster_farbschema_anwenden',
      'system_theme_melden',
    ]);
    const { leseBannerStand } = await import('@/lib/banner/banner.index');
    expect(leseBannerStand()).toEqual([]);
  },
);

it('beginnt fachliche Startarbeiten erst nach bereitgestelltem Datenordner', async () => {
  start.label = 'einstellungen';
  start.invoke.mockRejectedValueOnce('Datenordner nicht ermittelbar');
  start.laden.mockResolvedValueOnce(() => <div>Hilfsfenster bereit</div>);
  await act(async () => {
    await import('./main');
  });
  await vi.waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull());
  // Vor der Fehleransicht nur die Datenordneranfrage, keine fachlichen Befehle.
  expect(start.invoke.mock.calls[0]?.[0]).toBe('datenordner_pfad');
  expect(start.initialisieren).not.toHaveBeenCalled();
  expect(start.vorbereiten).not.toHaveBeenCalled();
  expect(start.laden).not.toHaveBeenCalled();
  expect(start.center).not.toHaveBeenCalled();

  await act(async () => document.querySelector('button')?.click());
  await vi.waitFor(() => expect(document.body.textContent).toContain('Hilfsfenster bereit'));
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(start.invoke.mock.calls.filter(([b]) => b === 'datenordner_pfad')).toHaveLength(2);
  expect(start.initialisieren).toHaveBeenCalledTimes(1);
  expect(start.vorbereiten).toHaveBeenCalledTimes(1);
  expect(start.createRoot).toHaveBeenCalledTimes(1);
});

it('zeigt den Pfadfehler auf iOS ohne Neupositionierung', async () => {
  start.label = 'main';
  start.plattform = 'ios';
  start.invoke.mockRejectedValueOnce('Datenordner nicht ermittelbar');
  await act(async () => {
    await import('./main');
  });
  await vi.waitFor(() => expect(start.show).toHaveBeenCalled());
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(start.center).not.toHaveBeenCalled();
  expect(start.initialisieren).not.toHaveBeenCalled();
  expect(fruehdarstellung()).toBeNull();
});

it('platziert das Desktop-Hauptfenster vor der Anzeige und bleibt nach einem erneuten Pfadfehler bedienbar', async () => {
  start.label = 'main';
  let pfadversuche = 0;
  start.invoke.mockImplementation(async (befehl) => {
    if (befehl !== 'datenordner_pfad') return undefined;
    if (++pfadversuche <= 2) throw new Error('Datenordner nicht ermittelbar');
    return '/daten/LexLata';
  });
  let positioniert!: () => void;
  start.center.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        positioniert = resolve;
      }),
  );
  start.laden.mockResolvedValueOnce(null);
  await act(async () => {
    await import('./main');
  });
  await vi.waitFor(() => expect(start.center).toHaveBeenCalledTimes(1));
  expect(start.show).not.toHaveBeenCalled();
  expect(start.invoke.mock.calls).toEqual([['datenordner_pfad']]);
  expect(start.initialisieren).not.toHaveBeenCalled();

  await act(async () => positioniert());
  await vi.waitFor(() => expect(start.show).toHaveBeenCalled());
  expect(document.querySelector('[role="alert"]')).not.toBeNull();

  const wiederholen = document.querySelector('button');
  if (!wiederholen) throw new Error('Wiederholung wird nicht angeboten');
  await act(async () => wiederholen.click());
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(wiederholen.disabled).toBe(false);
  expect(start.center).toHaveBeenCalledTimes(1);
  expect(start.initialisieren).not.toHaveBeenCalled();
  expect(start.vorbereiten).not.toHaveBeenCalled();
  expect(start.laden).not.toHaveBeenCalled();

  await act(async () => wiederholen.click());
  await vi.waitFor(() => expect(document.body.textContent).toContain('Hauptfenster bereit'));
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(start.invoke.mock.calls.filter(([b]) => b === 'datenordner_pfad')).toHaveLength(3);
  expect(start.initialisieren).toHaveBeenCalledTimes(1);
  expect(start.vorbereiten).toHaveBeenCalledTimes(1);
  expect(start.createRoot).toHaveBeenCalledTimes(1);
});

vi.mock('@/lib/plattform/entwicklerlaufAuftrag', () => ({
  holeEntwicklerlaufAuftrag: async () => null,
}));

const fruehdarstellung = () => document.querySelector<HTMLElement>('#mobiler-fruehstart');

it.each([
  { label: 'main', plattform: 'android', sichtbar: true, ansicht: 'Mobile Hauptansicht bereit' },
  { label: 'main', plattform: 'linux', sichtbar: false, ansicht: 'Hauptfenster bereit' },
  { label: 'main', plattform: 'os-fehler', sichtbar: false, ansicht: 'Hauptfenster bereit' },
  { label: 'einstellungen', plattform: 'ios', sichtbar: false, ansicht: 'Hilfsfenster bereit' },
])(
  'zeigt die Frühdarstellung nach sicherer Zuordnung ($plattform, $label)',
  async ({ label, plattform, sichtbar, ansicht }) => {
    start.label = label;
    start.plattform = plattform;
    if (label !== 'main') start.laden.mockResolvedValueOnce(() => <div>Hilfsfenster bereit</div>);
    expect(fruehdarstellung()?.hasAttribute('hidden')).toBe(true);
    let weiter!: (pfad: string) => void;
    start.invoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          weiter = resolve;
        }),
    );

    await act(async () => {
      await import('./main');
    });
    await vi.waitFor(() => expect(start.invoke).toHaveBeenCalledWith('datenordner_pfad'));
    expect(fruehdarstellung()?.hasAttribute('hidden')).toBe(!sichtbar);
    expect(start.initialisieren).not.toHaveBeenCalled();
    await act(async () => weiter('/daten/LexLata'));
    await vi.waitFor(() => expect(document.querySelector('#root')?.textContent).toContain(ansicht));
    expect(fruehdarstellung()).toBeNull();
  },
);

it('ersetzt die sichtbare Frühdarstellung bei einem sonstigen mobilen Startfehler', async () => {
  start.label = 'main';
  start.plattform = 'ios';
  start.invoke.mockResolvedValueOnce('/daten/LexLata');
  start.initialisieren.mockImplementationOnce(() => {
    throw new Error('Start abgebrochen');
  });
  await act(async () => {
    await import('./main');
  });
  await vi.waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull());
  expect(fruehdarstellung()).toBeNull();
  expect(start.vorbereiten).not.toHaveBeenCalled();
  expect(start.laden).not.toHaveBeenCalled();
});
