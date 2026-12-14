// Gemeinsame native Dateisystem-, Ereignis- und Netzgrenzen für echte Suchansichten und OeffnenLinkaufträge.
import { vi } from 'vitest';
import { europaRessourceFixture } from './europaImportFixtures';
import { verweigereRessourcenAuflistung } from '@/test/plattform/ressourcenAuflistung';

const importindexAnsichtNativ = vi.hoisted(() => ({
  lokal: new Map<string, string>(),
  lesen: vi.fn(),
  ressourcen: vi.fn(),
  ordner: vi.fn(),
  netz: vi.fn(),
  fehler: false,
  listener: new Map<
    string,
    (e: { payload: { kategorie: string; inhaltGeaendert: boolean; absender: string } }) => void
  >(),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (name: string, args?: { vorgangskennung: string }) =>
    name === 'import_aktualisierung_starten'
      ? args?.vorgangskennung
      : name === 'gesetz_dateistempel_lesen'
        ? []
        : name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten'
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
  // Teilfehler: Die mitgelieferte Europa-Datei ist unlesbar, übrige Quellen bleiben verfügbar.
  importindexAnsichtNativ.ressourcen.mockReset().mockImplementation(async (p: string) => {
    if (importindexAnsichtNativ.fehler && p.endsWith('EMRK_europarat.xml'))
      throw Error('Teilfehler');
    return europaRessourceFixture(p);
  });
  // Android: Ressourcenordner sind nicht auflistbar.
  importindexAnsichtNativ.ordner.mockReset().mockImplementation(async (p: string) => {
    verweigereRessourcenAuflistung(p);
    return [];
  });
  importindexAnsichtNativ.netz.mockReset().mockRejectedValue(Error('Kein Netz'));
}

export { importindexAnsichtNativ };
