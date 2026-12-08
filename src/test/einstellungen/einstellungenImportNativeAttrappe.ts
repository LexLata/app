// Native Dateigrenzen für durchgängige Einstellungenimportproben. Fachliche Module bleiben echt.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { vi } from 'vitest';
const einstellungenImportNativ = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  archive: new Map<string, Uint8Array>(),
  invoke: vi.fn(),
  banner: vi.fn(),
  dialog: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitDatenordner(einstellungenImportNativ.invoke),
  isTauri: () => true,
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: vi.fn(async () => {}),
  listen: async () => () => {},
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: einstellungenImportNativ.dialog }));
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeBanner: einstellungenImportNativ.banner,
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: async (pfad: string) => {
    const xml = einstellungenImportNativ.dateien.get(pfad.replace('/daten/LexLata/', ''));
    if (xml === undefined) throw new Error('Datei fehlt');
    return xml;
  },
  readFile: async (pfad: string) => {
    const daten = einstellungenImportNativ.archive.get(pfad);
    if (!daten) throw new Error('Archiv fehlt');
    return daten;
  },
  exists: async (pfad: string) =>
    einstellungenImportNativ.dateien.has(pfad.replace('/daten/LexLata/', '')),
  readDir: async () => [],
  mkdir: async () => {},
}));

export { einstellungenImportNativ };

export const fehlerEntfernen = new Set<string>();
export const fehlerSetzen = new Set<string>();
/** Jeder Test beginnt mit einem gesunden Backupabschluss, damit die vorhandene
 * Fehlerdrosselung unabhängig von der Reihenfolge der Proben geprüft wird. */
export async function richteEinstellungenImportProbeEin() {
  const { importierePfade } = await import('@/test/import/dateiImportTesthilfe');
  const { einstellungen } = await import('@/lib/einstellungen/einstellungen.index');
  const FARBE = 'lexlata.farbschema';
  vi.useFakeTimers();
  vi.clearAllMocks();
  einstellungenImportNativ.dateien.clear();
  einstellungenImportNativ.archive.clear();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  fehlerEntfernen.clear();
  fehlerSetzen.clear();
  const werte = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => werte.get(key) ?? null,
    setItem: (key: string, wert: string) => {
      if (fehlerSetzen.has(key)) throw new Error('Setzen verweigert');
      werte.set(key, wert);
    },
    removeItem: (key: string) => {
      if (fehlerEntfernen.has(key)) throw new Error('Entfernen verweigert');
      werte.delete(key);
    },
  });
  einstellungenImportNativ.invoke.mockImplementation(
    async (
      name: string,
      args: { relativerPfad: string; inhalt: string; vorgangskennung?: string },
    ) => {
      if (name === 'import_aktualisierung_starten') return args?.vorgangskennung;
      if (name === 'datei_sperre_erwerben') return 'token';
      if (name === 'datei_sperre_freigeben') return;
      if (name === 'atomar_datei_schreiben') {
        einstellungenImportNativ.dateien.set(args.relativerPfad, args.inhalt);
        return;
      }
      if (name === 'app_daten_loeschen') {
        einstellungenImportNativ.dateien.delete(args.relativerPfad);
        return;
      }
      throw new Error(`Unerwarteter nativer Aufruf: ${name}`);
    },
  );
  await importierePfade([]);
  einstellungen.farbschema.schreibe('hell');
  await vi.advanceTimersByTimeAsync(1000);
  localStorage.removeItem(FARBE);
  einstellungenImportNativ.dateien.clear();
  vi.clearAllMocks();
}
