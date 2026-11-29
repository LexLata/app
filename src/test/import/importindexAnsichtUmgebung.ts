// Gemeinsame native Dateisystem-, Ereignis- und Netzgrenzen für echte Suchansichten und OeffnenLinkaufträge.
import { vi } from 'vitest';
import { europaRessourceFixture } from './europaImportFixtures';

const importindexAnsichtNativ = vi.hoisted(() => ({
  lokal: new Map<string, string>(),
  lesen: vi.fn(),
  ressourcen: vi.fn(),
  ordner: vi.fn(),
  netz: vi.fn(),
  fehler: false,
  listener: new Map<string, (e: { payload: { kategorie: string; absender: string } }) => void>(),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (name: string) =>
    name === 'gesetz_dateistempel_lesen'
      ? []
      : name === 'gesetz_import_sperre_versuchen_zu_erhalten'
        ? true
        : undefined,
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (
    name: string,
    handler: typeof importindexAnsichtNativ.listener extends Map<string, infer H> ? H : never,
  ) => {
    importindexAnsichtNativ.listener.set(name, handler);
    return () => importindexAnsichtNativ.listener.delete(name);
  },
  emitTo: async () => {},
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: importindexAnsichtNativ.netz }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ label: 'main', setFocus: async () => {} }),
}));
vi.mock('@/lib/plattform/dateipfade', () => ({ ressourcenPfad: async (p: string) => p }));
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  appDatenLesen: importindexAnsichtNativ.lesen,
  appDatenSchreiben: async (p: string, xml: string) => {
    importindexAnsichtNativ.lokal.set(p, xml);
  },
  sicherstelleOrdner: async () => {},
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: importindexAnsichtNativ.ressourcen,
  exists: async () => true,
  readDir: (p: string) => importindexAnsichtNativ.ordner(p),
}));
export function bereiteImportindexDateienVor() {
  importindexAnsichtNativ.fehler = false;
  importindexAnsichtNativ.lokal.clear();
  for (const name of ['de-bund.xml', 'de-bw.xml', 'eu.xml'])
    importindexAnsichtNativ.lokal.set(`importindizes/${name}`, europaRessourceFixture(name));
  importindexAnsichtNativ.lokal.set(
    'importindizes/de-bund.xml',
    europaRessourceFixture('de-bund.xml'),
  );
  importindexAnsichtNativ.lesen.mockReset().mockImplementation(async (p: string) => {
    const text = importindexAnsichtNativ.lokal.get(p);
    if (text === undefined) throw Error(p);
    return text;
  });
  importindexAnsichtNativ.ressourcen.mockReset().mockImplementation(async (p: string) => {
    return europaRessourceFixture(p);
  });
  // Teilfehler: Der Europa-Ordner ist unlesbar, übrige Quellen bleiben verfügbar.
  importindexAnsichtNativ.ordner.mockReset().mockImplementation(async () => {
    if (importindexAnsichtNativ.fehler) throw Error('Teilfehler');
    return [];
  });
  importindexAnsichtNativ.netz.mockReset().mockRejectedValue(Error('Kein Netz'));
}

export { importindexAnsichtNativ };
