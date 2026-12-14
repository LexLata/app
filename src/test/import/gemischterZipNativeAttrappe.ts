// Native Datei- und Prüfvorgangsgrenzen der gemischten ZIP-Gesamtabnahme.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { gesetzDateistempelAttrappe } from '@/test/plattform/dateiAttrappen';
import { verweigereRessourcenAuflistung } from '@/test/plattform/ressourcenAuflistung';
import { vi } from 'vitest';
const gemischterZipNativ = vi.hoisted(() => ({
  plattform: 'macos',
  listener: new Map<string, (event: { payload: unknown }) => void>(),
  dateien: new Map<string, string>(),
  archive: new Map<string, Uint8Array>(),
  invoke: vi.fn(),
  emit: vi.fn(),
  quellen: new Set<string>(),
  pruefungen: new Set<string>(),
  vollbedarf: false,
  schreibfehler: '',
  ereignisfehler: '',
  nummer: 0,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitDatenordner(gemischterZipNativ.invoke),
  isTauri: () => false,
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: gemischterZipNativ.emit,
  listen: async (name: string, callback: (event: { payload: unknown }) => void) => {
    gemischterZipNativ.listener.set(name, callback);
    return () => gemischterZipNativ.listener.delete(name);
  },
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => gemischterZipNativ.plattform }));
vi.mock('@tauri-apps/plugin-dialog', () => ({
  save: async ({ defaultPath }: { defaultPath: string }) => defaultPath,
}));
vi.mock('@tauri-apps/api/path', () => ({
  downloadDir: async () => '/export',
  dirname: async (pfad: string) => pfad.slice(0, pfad.lastIndexOf('/')),
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({
    listen: async (name: string, callback: (event: { payload: unknown }) => void) => {
      gemischterZipNativ.listener.set(name, callback);
      return () => gemischterZipNativ.listener.delete(name);
    },
  }),
}));
const relativ = (pfad: string) => pfad.replace('/daten/LexLata/', '');
vi.mock('@tauri-apps/plugin-fs', () => ({
  writeFile: async (pfad: string, inhalt: Uint8Array) =>
    gemischterZipNativ.archive.set(pfad, inhalt),
  writeTextFile: async (pfad: string, inhalt: string) =>
    gemischterZipNativ.dateien.set(relativ(pfad), inhalt),
  readTextFile: async (pfad: string) => {
    const xml = gemischterZipNativ.dateien.get(relativ(pfad));
    if (xml === undefined) throw Error(`Datei fehlt: ${pfad}`);
    return xml;
  },
  readFile: async (pfad: string) => {
    const zip = gemischterZipNativ.archive.get(pfad);
    if (!zip) throw Error('Archiv fehlt');
    return zip;
  },
  exists: async (pfad: string) => gemischterZipNativ.dateien.has(relativ(pfad)),
  mkdir: async () => {},
  readDir: async (pfad: string) => {
    verweigereRessourcenAuflistung(relativ(pfad));
    return [...gemischterZipNativ.dateien.keys()]
      .filter(
        (p) =>
          p.startsWith(relativ(pfad) + '/') && !p.slice(relativ(pfad).length + 1).includes('/'),
      )
      .map((p) => ({ name: p.slice(relativ(pfad).length + 1), isFile: true }));
  },
}));
function aktualisiereVorgang(name: string, id: string) {
  if (name === 'pruefvorgang_quelle_abschliessen' && gemischterZipNativ.quellen.delete(id))
    gemischterZipNativ.pruefungen.add(id);
  if (name === 'pruefvorgang_teilpruefung_abschliessen') gemischterZipNativ.pruefungen.delete(id);
  if (name === 'pruefvorgang_abbrechen') gemischterZipNativ.quellen.delete(id);
  if (name === 'pruefvorgang_fehler') {
    gemischterZipNativ.quellen.delete(id);
    gemischterZipNativ.pruefungen.delete(id);
    gemischterZipNativ.vollbedarf = true;
  }
}
function pruefvorgang(name: string, vorgaenge: string[]) {
  if (name === 'pruefvorgang_registrieren') {
    const id = `v-${++gemischterZipNativ.nummer}`;
    gemischterZipNativ.quellen.add(id);
    return id;
  }
  for (const id of vorgaenge) aktualisiereVorgang(name, id);
  if (name === 'pruefvorgang_vollbedarf') gemischterZipNativ.vollbedarf = true;
  if (name === 'pruefvorgang_vollpruefung_abschliessen') {
    gemischterZipNativ.pruefungen.clear();
    gemischterZipNativ.vollbedarf = false;
  }
  if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
  return {
    offeneQuellen: gemischterZipNativ.quellen.size,
    offenePruefungen: gemischterZipNativ.pruefungen.size,
    vollbedarf: gemischterZipNativ.vollbedarf,
  };
}
export function vorbereiten() {
  vi.clearAllMocks();
  gemischterZipNativ.listener.clear();
  gemischterZipNativ.dateien.clear();
  gemischterZipNativ.archive.clear();
  gemischterZipNativ.quellen.clear();
  gemischterZipNativ.pruefungen.clear();
  gemischterZipNativ.vollbedarf = false;
  gemischterZipNativ.nummer = 0;
  gemischterZipNativ.schreibfehler = '';
  gemischterZipNativ.ereignisfehler = '';
  localStorage.clear();
  gemischterZipNativ.emit.mockImplementation(async (_ziel, name, payload) => {
    gemischterZipNativ.listener.get(name)?.({ payload });
    if (name === gemischterZipNativ.ereignisfehler) throw Error('Broadcast verweigert');
  });
  gemischterZipNativ.invoke.mockImplementation(
    async (
      name: string,
      args: {
        vorgangskennung?: string;
        relativerPfad?: string;
        inhalt?: string;
        erwarteterInhalt?: string;
        vorgaenge?: string[];
      },
    ) => {
      const pfad = args?.relativerPfad ?? '';
      if (name === 'gesetz_dateistempel_lesen')
        return gesetzDateistempelAttrappe(gemischterZipNativ.dateien);
      if (name === 'importindex_existiert') return gemischterZipNativ.dateien.has(pfad);
      if (name === 'atomar_datei_schreiben') {
        if (pfad === gemischterZipNativ.schreibfehler) throw Error('Schreiben verweigert');
        gemischterZipNativ.dateien.set(pfad, args.inhalt ?? '');
        return;
      }
      if (name === 'archiviere_beschaedigte_datei') {
        if (gemischterZipNativ.dateien.get(pfad) !== args.erwarteterInhalt)
          return { status: 'veraendert', sicherungspfad: null };
        gemischterZipNativ.dateien.set(pfad + '.sicherung', args.erwarteterInhalt ?? '');
        gemischterZipNativ.dateien.delete(pfad);
        return { status: 'archiviert', sicherungspfad: pfad + '.sicherung' };
      }
      if (name === 'import_aktualisierung_starten') return args?.vorgangskennung;
      if (name === 'datei_sperre_erwerben') return `token-${++gemischterZipNativ.nummer}`;
      if (
        name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ||
        name === 'datei_sperre_fortsetzen'
      )
        return true;
      if (name.startsWith('pruefvorgang_')) return pruefvorgang(name, args?.vorgaenge ?? []);
      if (
        [
          'datei_sperre_freigeben',
          'datei_sperre_unterbrechen',
          'import_aktualisierung_beenden',
          'gesetz_vorgangs_sperre_freigeben',
          'hauptfenster_hinweis_senden',
        ].includes(name)
      )
        return;
      throw Error(`Unerwarteter nativer Aufruf: ${name}`);
    },
  );
}

export { gemischterZipNativ };
