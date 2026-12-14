// Charakterisiert die Reservierung über den echten Hook und den öffentlichen Speicherzugang.
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  parseTastenkuerzel,
  tastenkuerzelKatalog,
} from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { holePlattform, plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';
import { useTastenkuerzel } from './useTastenkuerzel';
import { speichereGesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
vi.mock('react', () => ({
  useEffectEvent: (handler: unknown) => handler,
  useEffect: (effekt: () => unknown) => effekt(),
  useRef: (current: unknown) => ({ current }),
}));
vi.mock('@/lib/plattform/tauriHelpers', () => ({
  holePlattform: vi.fn<() => Promise<'macos' | 'linux'>>(async () => 'macos'),
  plattformFallsBekannt: vi.fn(() => 'linux'),
  einstellungenFensterOeffnen: vi.fn(),
}));
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  mitDateiSperre: async (_pfad: string, aktion: (token: string) => unknown) => aktion('test'),
  appDatenLesenGeschuetzt: async () => null,
  sicherstelleOrdner: async () => undefined,
  nutzerdatenSchreiben: async () => undefined,
  EINSTELLUNGEN_ORDNER: 'einstellungen',
}));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: async () => undefined }));

beforeEach(() => vi.mocked(plattformFallsBekannt).mockReturnValue('linux'));

it.each(['macos', 'linux'] as const)(
  'schützt App- und Systemtastenkürzel ohne geöffnetes Hauptfenster auf %s',
  async (plattform) => {
    vi.mocked(holePlattform).mockResolvedValue(plattform);
    const mac = plattform === 'macos';
    const modifier = { meta: mac, ctrl: !mac, shift: false, alt: false };
    const gesetz = gesetzesreferenz({ kurztitel: 'BGB' });
    expect(await speichereGesetzeskurzbefehl(gesetz, { ...modifier, taste: 'i' })).toBe(
      'app-belegt',
    );
    expect(await speichereGesetzeskurzbefehl(gesetz, { ...modifier, taste: 'h' })).toBe(
      mac ? 'system-belegt' : 'ok',
    );
    expect(await speichereGesetzeskurzbefehl(gesetz, { ...modifier, taste: 'b' })).toBe('ok');
  },
);

const SUCHZIELE = {
  oeffnen: { modus: 'normmodus' },
  'volltext-suche': { modus: 'volltextmodus', bereich: 'aktivesGesetz' },
  'volltext-alle': { modus: 'volltextmodus', bereich: 'alleGesetze' },
};
const aktionsFaelle = [
  ['f', false, 'volltext-suche'],
  ['f', true, 'volltext-alle'],
  ['o', true, 'uebersicht'],
  [',', false, 'einstellungen'],
  ['i', true, 'handleDateiImportAnfrage'],
  ['r', false, 'aktualisieren'],
  ['i', false, 'gesetzInfo'],
  ['y', false, 'verlauf'],
  ['t', false, 'erstelleLeerenTab'],
  ['t', true, 'tabWiederherstellen'],
  ['w', false, 'tabOderFensterSchliessen'],
  ['w', true, 'fensterSchliessen'],
  ['e', false, 'handleExportOeffnen'],
  ['d', false, 'handleLesezeichenSpeichern'],
  ['d', true, 'handleFavoritSpeichern'],
  ['u', false, 'handleUnterstreichen'],
  ['u', true, 'handleHervorheben'],
  ['k', false, 'handleVerweismarkierungAnfrage'],
  ['k', true, 'handleKommentarAnfrage'],
  ['z', false, 'handleMarkierungRueckgaengig'],
  ['z', true, 'handleMarkierungWiederholen'],
  ['d', true, 'handleAlleLesezeichenEntfernen'],
  ['o', false, 'oeffnen'],
] as const;

it.each(
  aktionsFaelle.flatMap((fall) =>
    ['metaKey', 'ctrlKey'].map((primaer) => [...fall, primaer] as const),
  ),
)('charakterisiert %s (Umschalt %s): %s mit %s', async (key, shiftKey, ziel, primaer) => {
  const { einstellungenFensterOeffnen } = await import('@/lib/plattform/tauriHelpers');
  vi.clearAllMocks();
  vi.mocked(plattformFallsBekannt).mockReturnValue(primaer === 'metaKey' ? 'macos' : 'windows');
  let listener: (e: KeyboardEvent) => void = () => undefined;
  vi.stubGlobal('window', {
    addEventListener: (_name: string, h: typeof listener) => {
      listener = h;
    },
    removeEventListener: vi.fn(),
  });
  const aktion = vi.fn();
  let overlay: unknown = null;
  const sucheAufrufen = vi.fn();
  useTastenkuerzel({
    tabsRef: { current: [] },
    aktiverTabIdRef: { current: 'tab' },
    gesetzeskurzbefehle: {},
    gesetze: [],
    lesezeichenEintraege: [],
    sucheAufrufen,
    setAktivesOverlay: (wert: unknown) => {
      overlay = typeof wert === 'function' ? wert(overlay) : wert;
    },
    [ziel]: aktion,
  } as unknown as Parameters<typeof useTastenkuerzel>[0]);
  const event = {
    key: ziel === 'handleAlleLesezeichenEntfernen' ? 'ß' : key,
    code: `Key${key.toUpperCase()}`,
    metaKey: false,
    ctrlKey: false,
    shiftKey,
    altKey: ziel === 'handleAlleLesezeichenEntfernen',
    [primaer]: true,
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent;
  listener({ ...event, ctrlKey: !event.ctrlKey, metaKey: !event.metaKey });
  expect(event.preventDefault).not.toHaveBeenCalled();
  listener(event);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  if (ziel === 'einstellungen') expect(einstellungenFensterOeffnen).toHaveBeenCalledOnce();
  else if (
    ziel.startsWith('handle') ||
    [
      'erstelleLeerenTab',
      'tabWiederherstellen',
      'tabOderFensterSchliessen',
      'fensterSchliessen',
    ].includes(ziel)
  ) {
    expect(aktion).toHaveBeenCalledOnce();
  } else if (ziel === 'oeffnen' || ziel === 'volltext-suche' || ziel === 'volltext-alle') {
    expect(sucheAufrufen).toHaveBeenCalledExactlyOnceWith(SUCHZIELE[ziel], true);
  } else {
    expect(overlay).toBe(ziel);
    listener(event);
    expect(overlay).toBeNull();
  }
});

it.each(['i', 'y'])('behält für %s die Bedingung eines aktiven Tabs bei', (key) => {
  let listener: (e: KeyboardEvent) => void = () => undefined;
  vi.stubGlobal('window', {
    addEventListener: (_name: string, h: typeof listener) => {
      listener = h;
    },
    removeEventListener: vi.fn(),
  });
  const setAktivesOverlay = vi.fn();
  useTastenkuerzel({
    tabsRef: { current: [] },
    aktiverTabIdRef: { current: null },
    setAktivesOverlay,
  } as unknown as Parameters<typeof useTastenkuerzel>[0]);
  const event = {
    key,
    metaKey: false,
    ctrlKey: true,
    shiftKey: false,
    altKey: false,
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent;
  listener(event);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  expect(setAktivesOverlay).not.toHaveBeenCalled();
});

it.each(tastenkuerzelKatalog.filter((e) => e.behandlung === 'J'))(
  '$id akzeptiert keine zusätzlichen Modifikatoren',
  (eintrag) => {
    let listener: (e: KeyboardEvent) => void = () => undefined;
    vi.stubGlobal('window', {
      addEventListener: (_name: string, h: typeof listener) => {
        listener = h;
      },
      removeEventListener: vi.fn(),
    });
    useTastenkuerzel({
      tabsRef: { current: [] },
      aktiverTabIdRef: { current: 'tab' },
      gesetzeskurzbefehle: {},
      gesetze: [],
      lesezeichenEintraege: [],
    } as unknown as Parameters<typeof useTastenkuerzel>[0]);
    const taste = parseTastenkuerzel(eintrag.accelerator);
    const event = {
      key: taste.taste,
      code: `Key${taste.taste.toUpperCase()}`,
      metaKey: true,
      ctrlKey: true,
      shiftKey: taste.shift,
      altKey: taste.alt,
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent;
    listener(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    // Favorit + Alt ist selbst das reguläre Kürzel zum Entfernen aller Lesezeichen.
    if (!taste.alt && eintrag.id !== 'favorit-speichern') {
      listener({ ...event, ctrlKey: false, altKey: true });
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
  },
);

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
it.each(['windows', 'linux', 'macos', null])(
  'öffnet neue Fenster nur bei bekannter Nicht-Mac-Plattform %s',
  async (plattform) => {
    const { invoke } = await import('@tauri-apps/api/core');
    vi.clearAllMocks();
    vi.mocked(plattformFallsBekannt).mockReturnValue(
      plattform as ReturnType<typeof plattformFallsBekannt>,
    );
    let listener: (e: KeyboardEvent) => void = () => undefined;
    vi.stubGlobal('window', {
      addEventListener: (_: string, h: typeof listener) => {
        listener = h;
      },
      removeEventListener: vi.fn(),
    });
    useTastenkuerzel({
      tabsRef: { current: [] },
      aktiverTabIdRef: { current: null },
      gesetzeskurzbefehle: {},
      gesetze: [],
      lesezeichenEintraege: [],
    } as unknown as Parameters<typeof useTastenkuerzel>[0]);
    const e = {
      key: 'n',
      ctrlKey: plattform !== 'macos',
      metaKey: plattform === 'macos',
      shiftKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent;
    listener(e);
    const erwartet = plattform === 'windows' || plattform === 'linux';
    expect(e.preventDefault).toHaveBeenCalledTimes(erwartet ? 1 : 0);
    if (erwartet) expect(invoke).toHaveBeenCalledWith('neues_fenster_anfordern');
    else expect(invoke).not.toHaveBeenCalled();
  },
);

it.each(['b', 'Shift+b', 's', 'Shift+s', 'Shift+Alt+s', 'g', '.', 'Shift+n', 'Shift+h'])(
  'fängt das freigewordene Kürzel %s auf macOS nicht mehr ab',
  (kombination) => {
    vi.mocked(plattformFallsBekannt).mockReturnValue('macos');
    let listener: (e: KeyboardEvent) => void = () => undefined;
    vi.stubGlobal('window', {
      addEventListener: (_: string, h: typeof listener) => {
        listener = h;
      },
      removeEventListener: vi.fn(),
    });
    useTastenkuerzel({
      tabsRef: { current: [] },
      aktiverTabIdRef: { current: null },
      gesetzeskurzbefehle: {},
      gesetze: [],
      lesezeichenEintraege: [],
    } as unknown as Parameters<typeof useTastenkuerzel>[0]);
    const key = kombination.split('+').at(-1)!;
    const e = {
      key,
      code: `Key${key.toUpperCase()}`,
      metaKey: true,
      ctrlKey: false,
      shiftKey: kombination.includes('Shift'),
      altKey: kombination.includes('Alt'),
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent;
    listener(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  },
);
