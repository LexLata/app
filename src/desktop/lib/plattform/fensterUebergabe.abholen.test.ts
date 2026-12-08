// fensterUebergabe.abholen.test.ts
// Abholen der drei Fensterübergaben über Tauri: Erfolgspfad mit gemockten
// Tauri-Modulen und Null-Fallback bei IPC-, Parse- und Fensterfehlern.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  kommentarKontextAbholen,
  tabUebertragungAbholen,
  verweismarkierungKontextAbholen,
} from './fensterUebergabe';

const invoke = vi.fn();
const getCurrentWindow = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: (...args: unknown[]) => getCurrentWindow(...args),
}));

beforeEach(() => {
  invoke.mockReset();
  getCurrentWindow.mockReset();
});

// tabUebertragungAbholen / verweismarkierungKontextAbholen / kommentarKontextAbholen
// sind strukturell identisch (getCurrentWindow().label -> invoke -> JSON.parse
// bei Nicht-null) – ein Tabelle-Test deckt alle drei mit demselben Verhalten ab.
describe.each([
  ['tabUebertragungAbholen', tabUebertragungAbholen, 'tab_uebertragung_abholen'] as const,
  [
    'verweismarkierungKontextAbholen',
    verweismarkierungKontextAbholen,
    'verweismarkierung_kontext_abholen',
  ] as const,
  ['kommentarKontextAbholen', kommentarKontextAbholen, 'kommentar_kontext_abholen'] as const,
])('%s', (_name, fn, befehlsName) => {
  beforeEach(() => {
    getCurrentWindow.mockReturnValue({ label: 'fenster-1' });
  });

  it('parst und gibt das per invoke gelieferte JSON zurück', async () => {
    const daten =
      befehlsName === 'tab_uebertragung_abholen'
        ? {}
        : {
            openerLabel: 'main',
            gesetz: { normgeber: 'de-bund', kurztitel: 'BGB' },
            ausgangsstelle: { typ: 'erwaegungsgrund', bezeichnung: 'E1' },
          };
    invoke.mockResolvedValue(JSON.stringify(daten));
    await expect(fn()).resolves.toEqual(daten);
    expect(invoke).toHaveBeenCalledWith(befehlsName, { label: 'fenster-1' });
  });

  it('liefert null, wenn invoke null liefert (keine hinterlegte Übertragung)', async () => {
    invoke.mockResolvedValue(null);
    await expect(fn()).resolves.toBeNull();
  });

  it('liefert null bei ungültigem JSON (Parse-Fehler wird abgefangen)', async () => {
    invoke.mockResolvedValue('{ungültiges json');
    await expect(fn()).resolves.toBeNull();
  });

  it('liefert null, wenn invoke ablehnt', async () => {
    invoke.mockRejectedValue(new Error('nicht in Tauri'));
    await expect(fn()).resolves.toBeNull();
  });

  it('liefert null, wenn getCurrentWindow wirft', async () => {
    getCurrentWindow.mockImplementation(() => {
      throw new Error('kein Fenster-Kontext');
    });
    await expect(fn()).resolves.toBeNull();
  });
});
