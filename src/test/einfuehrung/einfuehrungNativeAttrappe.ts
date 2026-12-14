// Nur native Grenzen; React, Einführung, Banner und Dateispeicher laufen echt.
const { mitRegistriertemImportvorgang, mitFreierVollLaufSperre } = await vi.hoisted(
  () => import('@/test/plattform/datenordnerAttrappe'),
);
import { verweigereRessourcenAuflistung } from '@/test/plattform/ressourcenAuflistung';
import { startaufgabenEinzelfenster } from '@/test/start/startaufgabenEinzelfenster';
import { pruefvorgangGrenze } from '@/test/start/pruefvorgangGrenze';
import { vi } from 'vitest';
const io = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  vorLesen: (_pfad: string): Promise<void> | undefined => undefined,
  // Zähl- und Steuerpunkt für Verzeichnisauflistungen.
  vorAuflisten: (_pfad: string): void => undefined,
  vorListener: (_name: string): Promise<void> | undefined => undefined,
  beiWebviewAnmeldung: (_name: string, _callback: (event: { payload: unknown }) => void) => {},
  callbacks: new Map<number, (event: { payload: unknown }) => void>(),
  listener: new Map<string, Set<(event: { payload: unknown }) => void>>(),
  zurueckHandler: new Set<() => void>(),
  /** Zahl der abgeschlossenen nativen Startschritte (Einzelfenster-Koordination). */
  startschritte: (): number => 0,
  /** Startaufgaben beendet: alle Schritte abgeschlossen oder ein Schritt fehlgeschlagen. */
  startaufgabenBeendet: (): boolean => false,
  invoke: vi.fn(),
  confirm: vi.fn(async () => true),
  message: vi.fn(),
  emitTo: vi.fn(async (..._args: unknown[]) => {}),
  schreiben: vi.fn(async () => {}),
  writeFile: vi.fn(async (_pfad: string, _daten: Uint8Array) => {}),
  save: vi.fn(async () => '/daten/Export.xml'),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitRegistriertemImportvorgang(mitFreierVollLaufSperre(io.invoke)),
  isTauri: () => true,
}));
// Android-System-Zurück: angemeldete Handler (Tauri `onBackButtonPress`).
vi.mock('@tauri-apps/api/app', () => ({
  getVersion: async () => '0.0.0',
  onBackButtonPress: async (handler: () => void) => {
    io.zurueckHandler.add(handler);
    return { unregister: async () => void io.zurueckHandler.delete(handler) };
  },
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: io.emitTo,
  listen: async (name: string, callback: (event: { payload: unknown }) => void) => {
    await io.vorListener(name);
    const menge = io.listener.get(name) ?? new Set();
    menge.add(callback);
    io.listener.set(name, menge);
    return () => {
      menge.delete(callback);
    };
  },
}));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({
    label: 'main',
    onDragDropEvent: async (callback: (event: { payload: unknown }) => void) => {
      const menge = io.listener.get('tauri://drag-drop') ?? new Set();
      menge.add(callback);
      io.listener.set('tauri://drag-drop', menge);
      return () => {
        menge.delete(callback);
      };
    },
    listen: async (name: string, callback: (event: { payload: unknown }) => void) => {
      io.beiWebviewAnmeldung(name, callback);
      const menge = io.listener.get(name) ?? new Set();
      menge.add(callback);
      io.listener.set(name, menge);
      return () => {
        menge.delete(callback);
      };
    },
  }),
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ label: 'main', setCursorIcon: async () => {} }),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({
  confirm: io.confirm,
  message: io.message,
  save: io.save,
}));
vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: async (relativ: string) => relativ,
  join: async (...teile: string[]) => teile.join('/'),
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  writeFile: io.writeFile,
  writeTextFile: async (pfad: string, xml: string) => {
    io.dateien.set(pfad.replace('/daten/LexLata/', ''), xml);
  },
  readTextFile: async (pfad: string) => {
    await io.vorLesen(pfad);
    const xml = io.dateien.get(pfad.replace('/daten/LexLata/', ''));
    if (xml === undefined) throw new Error('Datei fehlt');
    return xml;
  },
  exists: async (pfad: string) => io.dateien.has(pfad.replace('/daten/LexLata/', '')),
  readDir: async (pfad: string) => {
    io.vorAuflisten(pfad);
    verweigereRessourcenAuflistung(pfad.replace('/daten/LexLata/', ''));
    const ordner = pfad.replace('/daten/LexLata/', '') + '/';
    return [...io.dateien.keys()]
      .filter((p) => p.startsWith(ordner))
      .map((p) => ({ name: p.slice(ordner.length), isDirectory: false }));
  },
  mkdir: async () => {},
}));
function meldeNativenListenerAb(eventId: number | undefined) {
  const callback = io.callbacks.get(eventId ?? -1);
  if (callback) for (const menge of io.listener.values()) menge.delete(callback);
}
export function nativeAttrappeZuruecksetzen() {
  vi.clearAllMocks();
  io.zurueckHandler.clear();
  Object.defineProperty(window, '__TAURI_EVENT_PLUGIN_INTERNALS__', {
    configurable: true,
    value: { unregisterListener: () => {} },
  });
  Object.defineProperty(window, '__TAURI_INTERNALS__', {
    configurable: true,
    value: {
      invoke: mitRegistriertemImportvorgang(mitFreierVollLaufSperre(io.invoke)),
      transformCallback: (callback: (event: { payload: unknown }) => void) => {
        const id = io.callbacks.size + 1;
        io.callbacks.set(id, callback);
        return id;
      },
      unregisterCallback: (id: number) => io.callbacks.delete(id),
    },
  });
  io.dateien.clear();
  io.vorAuflisten = () => undefined;
  io.vorLesen = () => undefined;
  io.vorListener = () => undefined;
  io.beiWebviewAnmeldung = () => {};
  io.listener.clear();
  io.callbacks.clear();
  io.emitTo.mockImplementation(async (...args: unknown[]) => {
    const name = args[1];
    if (typeof name === 'string')
      for (const callback of io.listener.get(name) ?? []) callback({ payload: args[2] });
  });
  io.schreiben.mockReset().mockResolvedValue(undefined);
  io.confirm.mockResolvedValue(true);
  const startaufgaben = startaufgabenEinzelfenster(() => {
    for (const callback of io.listener.get('startaufgaben-verfuegbar') ?? [])
      callback({ payload: undefined });
  });
  io.startschritte = () => startaufgaben.stand.schritt;
  io.startaufgabenBeendet = () => startaufgaben.stand.schritt === 5 || !!startaufgaben.stand.fehler;
  const pruefvorgang = pruefvorgangGrenze();
  /** Ereignisversand, Start- und Prüfvorgangskoordination; `undefined` für übrige Befehle. */
  const koordiniere = (name: string, args: Record<string, unknown>) => {
    if (['plugin:event|emit', 'plugin:event|emit_to'].includes(name)) return { antwort: undefined };
    if (name.startsWith('pruefvorgang_')) return { antwort: pruefvorgang(name, args) };
    // Markierungsprüfung beim Start (beide Plattformen) unterbricht Dateisperren kooperativ.
    if (name === 'datei_sperre_fortsetzen') return { antwort: true };
    if (name === 'app_update_zustaendigkeit')
      return { antwort: { zustaendigkeit: 'selbstupdate', storeProduktlink: null } };
    if (name === 'app_update_zustand') return { antwort: { art: 'ruhe', folge: 0 } };
    if (name === 'app_update_pruefen') return { antwort: { ergebnis: 'aktuell' } };
    return startaufgaben.befehl(name, args);
  };
  io.invoke.mockImplementation(
    async (
      name: string,
      args: {
        relativerPfad: string;
        inhalt: string;
        event?: string;
        handler?: number;
        eventId?: number;
      },
    ) => {
      if (name === 'plugin:event|listen') {
        await io.vorListener(args.event ?? '');
        if (typeof args.event !== 'string' || typeof args.handler !== 'number')
          throw new Error('Unvollständige native Listeneranmeldung');
        const callback = io.callbacks.get(args.handler);
        if (callback) {
          const menge = io.listener.get(args.event) ?? new Set();
          menge.add(callback);
          io.listener.set(args.event, menge);
        }
        return args.handler;
      }
      if (name === 'plugin:event|unlisten') {
        meldeNativenListenerAb(args.eventId);
        return;
      }
      const koordination = koordiniere(name, args);
      if (koordination) return koordination.antwort;
      if (name === 'fenster_alle_positionen') return [];
      if (name === 'gesetz_dateistempel_lesen')
        return [...io.dateien]
          .filter(([pfad]) => pfad.startsWith('gesetze/') && pfad.endsWith('.xml'))
          .map(([pfad, inhalt]) => ({
            name: pfad.slice(8),
            dateistempel: { groesse: String(inhalt.length), aenderungszeit: '1' },
          }));
      if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return true;
      if (name === 'gesetz_vorgangs_sperre_freigeben') return;
      if (name === 'datei_sperre_erwerben') return 'token';
      if (
        [
          'datei_sperre_freigeben',
          'datei_sperre_unterbrechen',
          'import_aktualisierung_beenden',
          'menu_item_aktivieren',
          'menueleiste_aktivieren',
        ].includes(name)
      )
        return;
      switch (name) {
        case 'importindex_existiert':
          return io.dateien.has(args.relativerPfad);
        case 'atomar_datei_schreiben':
        case 'aktualisiere_gesetzesmetadaten':
          await io.schreiben();
          io.dateien.set(args.relativerPfad, args.inhalt);
          return;
        case 'app_daten_loeschen':
          await io.schreiben();
          io.dateien.delete(args.relativerPfad);
          return;
        default:
          throw new Error(`Unerwarteter nativer Aufruf: ${name}`);
      }
    },
  );
}

export { io };
