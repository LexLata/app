// @vitest-environment jsdom
// EinstellungenFenster.dialog.test.tsx
// Prüft die Anbindung des gemeinsamen Bearbeitungszustands: native Bestätigung,
// Zurücksetzen ausschließlich nach Zustimmung, Sperren und Fehlerort Seitenleiste.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import EinstellungenFenster from './EinstellungenFenster';
import { leseBannerStand, alleBannerSchliessen } from '@/lib/banner/banner.index';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  native: vi.fn(),
  meldung: vi.fn(),
  zuruecksetzen: vi.fn(),
  schreiben: vi.fn(),
  fensterLabel: 'einstellungen',
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (name: string) => {
    if (name === 'app_update_zustaendigkeit')
      return { zustaendigkeit: 'selbstupdate', storeProduktlink: null };
    throw new Error(`Unerwarteter nativer Aufruf: ${name}`);
  },
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ label: mocks.fensterLabel }),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ confirm: mocks.confirm }));
vi.mock('@/lib/plattform/tauriHelpers', async (original) => {
  const modul = await original<typeof import('@/lib/plattform/tauriHelpers')>();
  return {
    ...modul,
    nativeMeldung: mocks.meldung,
    nativeBestaetigung: mocks.native.mockImplementation(modul.nativeBestaetigung),
  };
});
vi.mock('@/desktop/hooks/fenster/useFensterSichtbarMachen', () => ({
  useFensterSichtbarMachen: () => {},
}));
vi.mock('@/desktop/hooks/fenster/useSchliessenAnfrageSchliesstFenster', () => ({
  useSchliessenAnfrageSchliesstFenster: () => {},
}));
vi.mock('@/desktop/hooks/beenden-anfrage/useBeendenAnfrage', () => ({
  useBeendenAnfrage: () => {},
}));
vi.mock('@/hooks/utils/usePlattform', () => ({ usePlattform: () => ({ istLinux: false }) }));
vi.mock('@/desktop/hooks/einstellungen/useAktiverEinstellungenAbschnitt', () => ({
  useAktiverEinstellungenAbschnitt: () => 'allgemein',
}));
vi.mock('@/lib/einstellungen/einstellungen.index', async (original) => ({
  ...(await original<typeof import('@/lib/einstellungen/einstellungen.index')>()),
  setzeEinstellungenZurueck: mocks.zuruecksetzen,
}));
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  appDatenSchreiben: mocks.schreiben,
  mitDateiSperre: async (_pfad: string, aktion: (token: string) => Promise<unknown>) =>
    aktion('test'),
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  mocks.confirm.mockReset();
  mocks.native.mockClear();
  mocks.zuruecksetzen.mockReset().mockResolvedValue({ erfolgreich: true });
  mocks.meldung.mockReset();
  mocks.schreiben.mockReset().mockResolvedValue(undefined);
  mocks.fensterLabel = 'einstellungen';
  alleBannerSchliessen();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('übergibt den Zurücksetzungsdialog an den geschützten Weg und erhält Abbruch und Zustimmung', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<EinstellungenFenster />));
    const button = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('zurücksetzen'),
    )!;
    expect(button).toBeDefined();
    mocks.confirm.mockResolvedValueOnce(false);
    await act(async () => button.click());
    expect(mocks.native).toHaveBeenCalledWith(
      'Wirklich alle Einstellungen auf die Standardwerte zurücksetzen?',
      {
        title: 'Einstellungen zurücksetzen',
        kind: 'warning',
        okLabel: 'Zurücksetzen',
        cancelLabel: 'Abbrechen',
      },
    );
    expect(mocks.confirm).toHaveBeenCalledWith(...mocks.native.mock.calls[0]!);
    expect(mocks.zuruecksetzen).not.toHaveBeenCalled();
    mocks.confirm.mockResolvedValueOnce(true);
    await act(async () => button.click());
    expect(mocks.zuruecksetzen).toHaveBeenCalledExactlyOnceWith();
    expect(button.disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  [
    'backup',
    'Die Einstellungen konnten nicht zurückgesetzt werden, weil das Backup nicht gelöscht werden konnte. Bitte erneut versuchen.',
  ],
  [
    'speicher',
    'Das Backup wurde gelöscht, aber die gespeicherten Einstellungen konnten nicht vollständig entfernt werden. Bitte erneut versuchen.',
  ],
])(
  'meldet den Fehler beim Zurücksetzen und gibt die Bedienung wieder frei (%s)',
  async (grund, text) => {
    const host = document.createElement('div');
    const root = createRoot(host);
    mocks.confirm.mockResolvedValue(true);
    mocks.zuruecksetzen.mockResolvedValue({ erfolgreich: false, grund });
    try {
      await act(async () => root.render(<EinstellungenFenster />));
      const button = [...host.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('zurücksetzen'),
      )!;
      await act(async () => button.click());
      expect(mocks.meldung).not.toHaveBeenCalled();
      expect(host.querySelector('nav [role="alert"]')?.textContent).toBe(text);
      expect(button.disabled).toBe(false);
    } finally {
      await act(async () => root.unmount());
    }
  },
);

// Der echte Änderungs-/Timer-/Backup-Meldepfad bleibt aktiv; nur die Dateigrenze ist ersetzt.
it('zeigt Backupfehler unten neben dem Scrollinhalt und entfernt sie nach erfolgreichem Backup', async () => {
  vi.useFakeTimers();
  const host = document.createElement('div');
  const root = createRoot(host);
  const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await act(async () => root.render(<EinstellungenFenster />));
    mocks.schreiben.mockRejectedValue(new Error('Platte voll'));
    // Änderung über den Bearbeitungszustand erreicht Timer und Backup.
    await act(async () => {
      const auswahl = host.querySelector<HTMLSelectElement>('#ui-groesse-select')!;
      auswahl.value = 'gross';
      auswahl.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(1000);
    });
    const meldung = host.querySelector('nav [role="alert"]');
    expect(meldung?.textContent).toContain('Backup konnte nicht geschrieben werden');
    expect(meldung?.parentElement?.style.marginTop).toBe('auto');
    expect(meldung?.parentElement?.style.overflowY).toBe('auto');
    expect(meldung?.parentElement?.style.minHeight).toBe('0px');
    expect(meldung?.parentElement?.style.flexShrink).toBe('1');
    expect((meldung as HTMLElement).style.fontSize).toBe('15px');
    expect(mocks.schreiben).toHaveBeenCalledTimes(1);
    expect(host.querySelector('nav')?.style.overflowY).toBe('hidden');
    expect(leseBannerStand()).toEqual([]);
    expect(protokoll).not.toHaveBeenCalled();
    await act(async () => {
      einstellungen.farbschema.schreibe('hell');
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(host.querySelectorAll('nav [role="alert"]')).toHaveLength(1);
    expect(mocks.schreiben).toHaveBeenCalledTimes(2);
    mocks.confirm.mockResolvedValue(true);
    mocks.zuruecksetzen.mockResolvedValue({ erfolgreich: false, grund: 'backup' });
    await act(async () =>
      [...host.querySelectorAll('button')]
        .find((b) => b.textContent?.includes('zurücksetzen'))!
        .click(),
    );
    expect(host.querySelectorAll('nav [role="alert"]')).toHaveLength(2);
    mocks.schreiben.mockResolvedValue(undefined);
    await act(async () => {
      einstellungen.farbschema.schreibe('dunkel');
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(host.querySelector('nav')?.textContent).not.toContain(
      'Backup konnte nicht geschrieben werden',
    );
    expect(host.querySelector('nav [role="alert"]')?.textContent).toContain('nicht zurückgesetzt');
    await act(async () => root.unmount());
    // Nach dem Abmelden erhält das Hauptfenster wieder seinen bisherigen Banner.
    mocks.fensterLabel = 'main';
    mocks.schreiben.mockRejectedValue(new Error('voll'));
    einstellungen.farbschema.schreibe('dunkel');
    await vi.advanceTimersByTimeAsync(1000);
    expect(leseBannerStand()).toHaveLength(1);
    expect(leseBannerStand()[0]?.text).toContain('Backup konnte nicht geschrieben werden');
    mocks.schreiben.mockResolvedValue(undefined);
    einstellungen.farbschema.schreibe('dunkel');
    await vi.advanceTimersByTimeAsync(1000);
  } finally {
    await act(async () => root.unmount());
    protokoll.mockRestore();
  }
});

function zuruecksetzKnopf(host: HTMLElement): HTMLButtonElement {
  const knopf = [...host.querySelectorAll('button')].find((b) =>
    /zurücksetzen|zurückgesetzt/.test(b.textContent ?? ''),
  );
  if (!knopf) throw new Error('Zurücksetzknopf fehlt');
  return knopf;
}

it('meldet einen Speicherfehler in der Seitenleiste und zeigt den gespeicherten Wert', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    schluessel: string,
    wert: string,
  ) {
    if (schluessel === 'lexlata.randbreite') throw new Error('Speicher voll');
    setItem.call(this, schluessel, wert);
  });
  try {
    await act(async () => root.render(<EinstellungenFenster />));
    const auswahl = host.querySelector<HTMLSelectElement>('#randbreite-select');
    if (!auswahl) throw new Error('Randbreitenauswahl fehlt');
    await act(async () => {
      auswahl.value = 'breit';
      auswahl.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.querySelector('nav [role="alert"]')?.textContent).toBe(
      'Die Änderung konnte nicht gespeichert werden. Bitte erneut versuchen.',
    );
    expect(auswahl.value).toBe('normal');
    expect(localStorage.getItem('lexlata.randbreite')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    vi.restoreAllMocks();
  }
});

it('sperrt den Knopf während der Rückfrage und den Inhalt während des Zurücksetzens', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  let antworten: ((ja: boolean) => void) | undefined;
  mocks.confirm.mockImplementationOnce(() => new Promise((r) => void (antworten = r)));
  let fertig: (() => void) | undefined;
  mocks.zuruecksetzen.mockImplementationOnce(
    () => new Promise((r) => void (fertig = () => r({ erfolgreich: true }))),
  );
  try {
    await act(async () => root.render(<EinstellungenFenster />));
    await act(async () => zuruecksetzKnopf(host).click());
    expect(zuruecksetzKnopf(host).disabled).toBe(true);
    expect(zuruecksetzKnopf(host).textContent).toBe('Wird zurückgesetzt …');
    // Eine zweite Auslösung öffnet keine weitere Rückfrage.
    await act(async () => zuruecksetzKnopf(host).click());
    expect(mocks.confirm).toHaveBeenCalledOnce();
    expect(host.querySelector('[inert]')).toBeNull();

    await act(async () => antworten?.(true));
    expect(mocks.zuruecksetzen).toHaveBeenCalledOnce();
    expect(host.querySelector('#randbreite-select')?.closest('[inert]')).not.toBeNull();
    await act(async () => fertig?.());
    expect(host.querySelector('[inert]')).toBeNull();
    expect(zuruecksetzKnopf(host).disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
  }
});

it('behandelt eine scheiternde Rückfrage wie einen Abbruch', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  mocks.confirm.mockRejectedValueOnce(new Error('Dialog nicht verfügbar'));
  try {
    await act(async () => root.render(<EinstellungenFenster />));
    await act(async () => zuruecksetzKnopf(host).click());
    expect(mocks.zuruecksetzen).not.toHaveBeenCalled();
    expect(host.querySelector('nav [role="alert"]')).toBeNull();
    expect(zuruecksetzKnopf(host).disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
  }
});
