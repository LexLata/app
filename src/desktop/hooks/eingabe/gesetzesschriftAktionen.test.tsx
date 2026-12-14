// @vitest-environment jsdom
// Prüft Menü und Tastatur zusammen mit der persistenten Einstellung im Hauptfenster.
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { menueUndTastenAktionenFuerTest } from '@/test/plattform/menueUndTastenAktionenFuerTest';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { istAktiv } from '@/desktop/lib/plattform/menu/menu.index';
import { speichereGesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { holePlattform, plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';
import { useAppEingabe } from './useAppEingabe';
import { useGesetzesschriftAktionen } from './useGesetzesschriftAktionen';

const listener = vi.hoisted(() => new Map<string, () => void>());
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({
    listen: async (name: string, handler: () => void) => {
      listener.set(name, handler);
      return () => listener.delete(name);
    },
  }),
}));
vi.mock('@/lib/plattform/tauriHelpers', async (original) => ({
  ...(await original<typeof import('@/lib/plattform/tauriHelpers')>()),
  plattformFallsBekannt: vi.fn(),
  holePlattform: vi.fn(),
}));

const dom = domTestWurzel();
const { schriftgroesse } = einstellungen;
const vergroessern = 'gesetzesschrift-vergroessern';
const verkleinern = 'gesetzesschrift-verkleinern';
const zuruecksetzen = 'gesetzesschrift-zuruecksetzen';

const gesetzeskurzbefehl = vi.fn();
const bgb = gesetzDarstellung();
const konkurrierendeBelegung = { taste: '+', meta: false, ctrl: true, shift: true, alt: false };
const basis = {
  tabsRef: { current: [] },
  aktiverTabIdRef: { current: null },
  gesetzeskurzbefehle: {
    [gesetzesreferenzSchluessel(bgb)]: konkurrierendeBelegung,
  },
  gesetze: alsSuchverzeichniseintraege([bgb]),
  lesezeichenEintraege: [],
  gesetzesreferenzOeffnen: gesetzeskurzbefehl,
  einfuehrungTeilaktion: 0,
};

function Hauptfenster({ einfuehrungAktiv = false }: { einfuehrungAktiv?: boolean }) {
  const aktionen = useGesetzesschriftAktionen();
  useAppEingabe({
    ...menueUndTastenAktionenFuerTest(),
    ...basis,
    elementOeffnen: vi.fn(),
    setAktiverTabId: vi.fn(),
    handleLesezeichenOeffnen: vi.fn(),
    verlaufSchrittUndOeffnen: vi.fn(),
    handleZuklappen: vi.fn(),
    handleAufklappen: vi.fn(),
    einfuehrungNeuStarten: vi.fn(),
    ...aktionen,
    einfuehrungAktiv,
  });
  return null;
}

function menue(id: string) {
  const aktion = listener.get(`${id}-anfrage`);
  assert(aktion);
  aktion();
}

function taste(key: string, code: string, modifier: KeyboardEventInit) {
  const e = new KeyboardEvent('keydown', { key, code, cancelable: true, ...modifier });
  window.dispatchEvent(e);
  return e.defaultPrevented;
}

beforeEach(() => {
  localStorage.clear();
  gesetzeskurzbefehl.mockClear();
  vi.mocked(plattformFallsBekannt).mockReturnValue('linux');
  vi.mocked(holePlattform).mockResolvedValue('linux');
});
afterEach(() => vi.restoreAllMocks());

it('ändert auch ohne Gesetz ausschließlich die persistente Gesetzesschrift und überspringt No-ops', async () => {
  einstellungen.uiGroesse.schreibe('gross');
  einstellungen.leistenSchriftgroesse.schreibe(16);
  await act(async () => dom.root.render(<Hauptfenster />));
  const gespeichert = vi.spyOn(Storage.prototype, 'setItem');

  expect(schriftgroesse.lese()).toBe(15);
  expect(istAktiv(vergroessern)).toBe(true);
  expect(istAktiv(verkleinern)).toBe(true);
  menue(zuruecksetzen);
  expect(gespeichert).not.toHaveBeenCalled();

  menue(vergroessern);
  expect(schriftgroesse.lese()).toBe(16);
  menue(verkleinern);
  expect(schriftgroesse.lese()).toBe(15);
  for (let i = 0; i < 12; i++) menue(vergroessern);
  expect(schriftgroesse.lese()).toBe(24);
  expect(istAktiv(vergroessern)).toBe(false);
  expect(istAktiv(verkleinern)).toBe(true);
  for (let i = 0; i < 15; i++) menue(verkleinern);
  expect(schriftgroesse.lese()).toBe(11);
  expect(istAktiv(vergroessern)).toBe(true);
  expect(istAktiv(verkleinern)).toBe(false);
  expect(gespeichert).toHaveBeenCalledTimes(2 + 9 + 13);

  menue(zuruecksetzen);
  expect(schriftgroesse.lese()).toBe(15);
  expect(einstellungen.uiGroesse.lese()).toBe('gross');
  expect(einstellungen.leistenSchriftgroesse.lese()).toBe(16);
});

it('übernimmt bestätigte Einstellungsänderungen und liest den gespeicherten Stand nach erneutem Mount', async () => {
  await act(async () => dom.root.render(<Hauptfenster />));
  schriftgroesse.schreibe(24);
  expect(istAktiv(vergroessern)).toBe(false);

  // Simuliert eine fremde WebView, die vor ihrem StorageEvent gespeichert hat.
  localStorage.setItem('lexlata.schriftgroesse', '11');
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: 'lexlata.schriftgroesse',
      oldValue: '24',
      newValue: '11',
      storageArea: localStorage,
    }),
  );
  expect(istAktiv(vergroessern)).toBe(true);
  expect(istAktiv(verkleinern)).toBe(false);

  await act(async () => dom.root.render(null));
  schriftgroesse.schreibe(24);
  await act(async () => dom.root.render(<Hauptfenster />));
  expect(istAktiv(vergroessern)).toBe(false);
  menue(verkleinern);
  expect(schriftgroesse.lese()).toBe(23);
});

it('meldet bei Schreibfehler keine Änderung und lässt den Grenzstatus unverändert', async () => {
  schriftgroesse.schreibe(23);
  await act(async () => dom.root.render(<Hauptfenster />));
  const empfangen = vi.fn();
  const abmelden = schriftgroesse.beobachte(empfangen);
  const speichern = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new Error('Speicherfehler');
  });
  try {
    menue(vergroessern);
    expect(schriftgroesse.lese()).toBe(23);
    expect(empfangen).not.toHaveBeenCalled();
    expect(istAktiv(vergroessern)).toBe(true);
    menue(vergroessern);
    expect(schriftgroesse.lese()).toBe(24);
    expect(empfangen).toHaveBeenCalledExactlyOnceWith(24);
    expect(istAktiv(vergroessern)).toBe(false);
  } finally {
    abmelden();
    speichern.mockRestore();
  }
});

it.each(['linux', 'windows', 'macos'] as const)(
  'verarbeitet bis zur WebView gelangte Kürzel unmittelbar pro Auslösung einmal (%s)',
  async (plattform) => {
    vi.mocked(plattformFallsBekannt).mockReturnValue(plattform);
    vi.mocked(holePlattform).mockResolvedValue(plattform);
    await act(async () => dom.root.render(<Hauptfenster />));
    const mac = plattform === 'macos';
    const modifier = mac ? { metaKey: true } : { ctrlKey: true };
    expect(taste('+', 'BracketRight', modifier)).toBe(true);
    expect(schriftgroesse.lese()).toBe(16);
    expect(taste('+', 'Equal', { ...modifier, shiftKey: true })).toBe(true);
    expect(schriftgroesse.lese()).toBe(17);
    expect(taste('=', 'Equal', modifier)).toBe(false);
    expect(schriftgroesse.lese()).toBe(17);

    expect(taste('-', 'Minus', modifier)).toBe(true);
    expect(schriftgroesse.lese()).toBe(16);
    expect(taste('0', 'Digit0', modifier)).toBe(true);
    expect(schriftgroesse.lese()).toBe(15);
    expect(gesetzeskurzbefehl).not.toHaveBeenCalled();
    for (const [tastenzeichen, shift] of [
      ['+', false],
      ['+', true],
      ['-', false],
      ['0', false],
    ] as const) {
      await expect(
        speichereGesetzeskurzbefehl(bgb, {
          taste: tastenzeichen,
          meta: mac,
          ctrl: !mac,
          alt: false,
          shift,
        }),
      ).resolves.toBe('app-belegt');
    }
  },
);

it('verarbeitet native Menüereignisse unter macOS einmal pro Auslösung', async () => {
  vi.mocked(plattformFallsBekannt).mockReturnValue('macos');
  await act(async () => dom.root.render(<Hauptfenster />));

  menue(vergroessern);
  expect(schriftgroesse.lese()).toBe(16);
  menue(verkleinern);
  expect(schriftgroesse.lese()).toBe(15);
  menue(vergroessern);
  expect(schriftgroesse.lese()).toBe(16);
  menue(zuruecksetzen);
  expect(schriftgroesse.lese()).toBe(15);
});

it('sperrt die Wirkung aller drei Aktionen während der Einführung und verbraucht die Kürzel', async () => {
  schriftgroesse.schreibe(16);
  await act(async () => dom.root.render(<Hauptfenster einfuehrungAktiv />));
  for (const id of [vergroessern, verkleinern, zuruecksetzen]) menue(id);
  for (const [key, code] of [
    ['+', 'BracketRight'],
    ['-', 'Minus'],
    ['0', 'Digit0'],
  ] as const) {
    expect(taste(key, code, { ctrlKey: true })).toBe(true);
  }
  expect(schriftgroesse.lese()).toBe(16);
});
