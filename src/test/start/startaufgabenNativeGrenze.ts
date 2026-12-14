// Fenstergetrennte native Grenzen; Dateispeicher, Startaufgaben und Markierungsprüfung laufen echt.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { vi } from 'vitest';
import { richteNativeEreignisgrenzeEin } from './nativeEreignisgrenze';
import { verweigereRessourcenAuflistung } from '@/test/plattform/ressourcenAuflistung';
import { leseVorbehalt } from './startaufgabenEinzelfenster';
import { pruefvorgangGrenze } from './pruefvorgangGrenze';

type Auftrag = { kennung: number; schritt: number };
type Anmeldung = { label: string; anmeldung: string };
export function startaufgabenGrenze() {
  localStorage.clear();
  const dateien = new Map<string, string>();
  const pruefvorgang = pruefvorgangGrenze();
  let nummer = 0;
  let netz: ((url: string) => Promise<Response>) | undefined;
  let indexabruf: string | null = null;
  /** Datenbankindex nur bei ausdrücklich eingerichtetem Netz (`datenbanknetz`); eine Abrufsperre. */
  const datenbankbefehl = (
    name: string,
    args: Record<string, unknown>,
  ): { antwort: unknown } | undefined => {
    if (!netz) return undefined;
    if (name === 'datenbankindex_lesen')
      return { antwort: dateien.get('datenbankindex.xml') ?? null };
    if (name === 'app_vorgang_beginnen') {
      if (indexabruf) throw new Error('Paralleler Datenbankindexabruf');
      indexabruf = `index-${++nummer}`;
      return { antwort: { art: 'erworben', token: indexabruf } };
    }
    if (name !== 'app_vorgang_abschliessen') return undefined;
    if (args.token !== indexabruf) return { antwort: null };
    indexabruf = null;
    const abschluss = args.index ?? { Err: { art: 'abbruch' } };
    if (typeof abschluss === 'object' && abschluss !== null && 'Ok' in abschluss)
      dateien.set('datenbankindex.xml', String(abschluss.Ok));
    return { antwort: abschluss };
  };
  const native = async (name: string, args: Record<string, unknown>) => {
    if (name === 'interne_navigation_anzeigen') return false;
    if (name === 'fenster_menu_status_aktualisieren') return;
    if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return true;
    if (name === 'gesetz_vorgangs_sperre_freigeben') return;
    if (name === 'datei_sperre_erwerben') return `token-${++nummer}`;
    if (name === 'datei_sperre_freigeben' || name === 'datei_sperre_unterbrechen') return;
    if (name === 'datei_sperre_fortsetzen') return true;
    if (name === 'atomar_datei_schreiben') {
      dateien.set(String(args.relativerPfad), String(args.inhalt));
      return;
    }
    if (name === 'app_daten_loeschen') {
      dateien.delete(String(args.relativerPfad));
      return;
    }
    if (name === 'archiviere_beschaedigte_datei') {
      const pfad = String(args.relativerPfad);
      dateien.set(pfad + '.sicherung', String(args.erwarteterInhalt));
      dateien.delete(pfad);
      return { status: 'archiviert', sicherungspfad: pfad + '.sicherung' };
    }
    if (name.startsWith('pruefvorgang_')) return pruefvorgang(name, args);
    const datenbank = datenbankbefehl(name, args);
    if (datenbank) return datenbank.antwort;
    throw new Error(`Unerwarteter nativer Aufruf: ${name}`);
  };
  const anmeldungen: Anmeldung[] = [];
  const listener = new Map<string, Map<string, Set<(event: { payload: unknown }) => void>>>();
  const protokoll: Array<{ label: string; name: string; pfad?: string; schritt?: number }> = [];
  let besitzer: Anmeldung | undefined;
  let kennung = 0;
  let schritt = 0;
  let fehler: { schritt: number; meldung: string } | null = null;
  let vorbehalte: Array<{ schritt: number; nutzbar: boolean; meldung: string }> = [];
  const angemeldet = new Set<string>();
  let vorLesen: (label: string, pfad: string) => Promise<void> | undefined = () => undefined;
  let vorBefehl: (label: string, name: string, pfad: string) => Promise<void> | undefined = () =>
    undefined;
  let vorListener: (label: string, name: string) => Promise<void> | undefined = () => undefined;
  let anzeigen: (label: string) => Promise<void> = () => Promise.resolve();
  const relativ = (pfad: string) => pfad.replace('/daten/LexLata/', '');
  richteNativeEreignisgrenzeEin(
    async (name, args) => native(name, args ?? {}),
    async (name, callback) => {
      let gruppe = listener.get('*');
      if (!gruppe) {
        gruppe = new Map();
        listener.set('*', gruppe);
      }
      const menge = gruppe.get(name) ?? new Set();
      const empfangen = (event: { payload: unknown }) =>
        callback({ event: name, id: 1, payload: event.payload });
      menge.add(empfangen);
      gruppe.set(name, menge);
      return () => {
        menge.delete(empfangen);
      };
    },
    async (_name, args) => {
      for (const gruppe of listener.values())
        for (const empfangen of gruppe.get(String(args?.event)) ?? [])
          empfangen({ payload: args?.payload });
    },
  );
  function waehlen() {
    if (!besitzer && schritt < 5) {
      besitzer = anmeldungen[0];
      kennung++;
    }
  }
  function wecken() {
    for (const a of anmeldungen)
      for (const empfangen of listener.get(a.label)?.get('startaufgaben-verfuegbar') ?? [])
        empfangen({ payload: undefined });
  }
  function entfernen(label: string, anmeldung?: string) {
    const passt = (a: Anmeldung) => a.label === label && (!anmeldung || a.anmeldung === anmeldung);
    for (let i = anmeldungen.length - 1; i >= 0; i--) {
      const eintrag = anmeldungen[i];
      if (eintrag && passt(eintrag)) anmeldungen.splice(i, 1);
    }
    if (besitzer && passt(besitzer)) {
      fehler = null;
      besitzer = undefined;
      waehlen();
    }
    wecken();
  }
  function auftrag(label: string, anmeldung: unknown): Auftrag | null {
    return besitzer?.label === label && besitzer.anmeldung === anmeldung && schritt < 5 && !fehler
      ? { kennung, schritt }
      : null;
  }
  /** Emulation von commands/startaufgaben.rs; `undefined` für übrige Befehle. */
  function startbefehl(
    label: string,
    name: string,
    args: Record<string, unknown>,
  ): { antwort: unknown } | undefined {
    if (name === 'startaufgaben_anmelden') {
      anmeldungen.push({ label, anmeldung: String(args.anmeldung) });
      angemeldet.add(label);
      waehlen();
      return { antwort: auftrag(label, args.anmeldung) };
    }
    if (name === 'startaufgaben_lesen') {
      const antwort = auftrag(label, args.anmeldung);
      protokoll.push({ label, name: 'startaufgaben_lesen_abgeschlossen', schritt });
      return { antwort: antwort };
    }
    if (name === 'startaufgaben_fortschritt')
      return { antwort: { schritt, fehler, vorbehalte: vorbehalte.map((v) => ({ ...v })) } };
    const gueltig = () =>
      !!auftrag(label, args.anmeldung) && args.kennung === kennung && args.schritt === schritt;
    if (name === 'startaufgaben_fehlschlagen') {
      if (!gueltig()) return { antwort: false };
      fehler = { schritt, meldung: String(args.meldung) };
      wecken();
      return { antwort: true };
    }
    if (name === 'startaufgaben_wiederholen') {
      if (!fehler) return { antwort: false };
      fehler = null;
      kennung++;
      waehlen();
      wecken();
      return { antwort: true };
    }
    if (name === 'startaufgaben_vorbehalt_aufheben')
      vorbehalte = vorbehalte.filter((v) => v.schritt !== args.schritt);
    else if (name === 'startaufgaben_abmelden') entfernen(label, String(args.anmeldung));
    else return startaufgabenAbschluss(label, name, args, gueltig);
    return { antwort: undefined };
  }
  function startaufgabenAbschluss(
    label: string,
    name: string,
    args: Record<string, unknown>,
    gueltig: () => boolean,
  ): { antwort: unknown } | undefined {
    if (name === 'startaufgaben_abschliessen') {
      if (!gueltig()) return { antwort: null };
      const vorbehalt = leseVorbehalt(args.vorbehalt);
      if (vorbehalt) vorbehalte.push({ schritt, ...vorbehalt });
      schritt++;
      wecken();
      return { antwort: auftrag(label, args.anmeldung) };
    }
    return undefined;
  }
  async function kontext(label: string) {
    vi.resetModules();
    vi.doMock('@tauri-apps/api/path', () => ({
      join: async (...teile: string[]) => teile.join('/'),
      resolveResource: async (pfad: string) => pfad,
      downloadDir: async () => '/export',
      dirname: async () => '/export',
    }));
    vi.doMock('@tauri-apps/plugin-http', () => ({
      fetch: (url: string) =>
        netz ? netz(url) : Promise.reject(new Error(`Unerwarteter Abruf: ${url}`)),
    }));
    vi.doMock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }));
    vi.doMock('@tauri-apps/plugin-dialog', () => ({
      save: async () => null,
      confirm: async () => true,
    }));
    const registrieren = async (name: string, handler: (event: { payload: unknown }) => void) => {
      await vorListener(label, name);
      let fenster = listener.get(label);
      if (!fenster) {
        fenster = new Map();
        listener.set(label, fenster);
      }
      const menge = fenster.get(name) ?? new Set();
      menge.add(handler);
      fenster.set(name, menge);
      return () => {
        menge.delete(handler);
      };
    };
    vi.doMock('@tauri-apps/api/core', () => ({
      isTauri: () => true,
      invoke: mitDatenordner(async (name: string, args: Record<string, unknown> = {}) => {
        protokoll.push({ label, name, pfad: String(args.relativerPfad ?? ''), schritt });
        await vorBefehl(label, name, String(args.relativerPfad ?? ''));
        const start = startbefehl(label, name, args);
        if (start) return start.antwort;
        if (name === 'importindex_existiert') return dateien.has(String(args.relativerPfad));
        if (name === 'gesetz_dateistempel_lesen')
          return [...dateien]
            .filter(([p]) => p.startsWith('gesetze/') && p.endsWith('.xml'))
            .map(([p, xml]) => ({
              name: p.slice(8),
              dateistempel: { groesse: String(xml.length), aenderungszeit: '1' },
            }));
        if (name === 'tab_uebertragung_abholen') return null;
        if (name === 'letzter_tab_anfrage_lesen') return false;
        if (name === 'fenster_alle_positionen') return [];
        if (name === 'plugin:event|listen') return 1;
        if (name === 'plugin:event|unlisten') return;
        return native?.(name, args);
      }),
    }));
    vi.doMock('@tauri-apps/api/window', () => ({
      getCurrentWindow: () => ({
        label,
        show: () => anzeigen(label),
        hide: async () => {},
        listen: registrieren,
        onCloseRequested: async () => () => {},
        onResized: async () => () => {},
        onMoved: async () => () => {},
        isFullscreen: async () => true,
        setPosition: async () => {},
        setSize: async () => {},
        unmaximize: async () => {},
        center: async () => {},
      }),
    }));
    vi.doMock('@tauri-apps/api/webview', () => ({
      getCurrentWebview: () => ({ label, listen: registrieren }),
    }));
    vi.doMock('@tauri-apps/api/event', () => ({
      listen: registrieren,
      emitTo: async (_ziel: unknown, name: string, payload: unknown) => {
        for (const fenster of listener.values())
          for (const h of fenster.get(name) ?? []) h({ payload });
      },
    }));
    vi.doMock('@tauri-apps/plugin-fs', () => ({
      readTextFile: async (pfad: string) => {
        protokoll.push({ label, name: 'lesen', pfad: relativ(pfad), schritt });
        await vorLesen(label, relativ(pfad));
        const xml = dateien.get(relativ(pfad));
        if (xml === undefined) throw new Error('Datei fehlt');
        return xml;
      },
      writeTextFile: async (pfad: string, xml: string) => {
        dateien.set(relativ(pfad), xml);
      },
      exists: async (pfad: string) => dateien.has(relativ(pfad)),
      mkdir: async () => {},
      readDir: async (pfad: string) => {
        verweigereRessourcenAuflistung(relativ(pfad));
        return [...dateien.keys()]
          .filter(
            (p) =>
              p.startsWith(relativ(pfad) + '/') && !p.slice(relativ(pfad).length + 1).includes('/'),
          )
          .map((p) => ({
            name: p.slice(relativ(pfad).length + 1),
            isFile: true,
            isDirectory: false,
          }));
      },
    }));
    const persistenz = await import('@/lib/persistenz/gesetz/gesetz.index');
    const markierungen =
      await import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
    const start = await startanschluss(label);
    const laden = await import('@/lib/gesetz-laden/gesetz-laden.index');
    markierungen.initialisiereMarkierungen();
    const banner = await import('@/lib/banner/banner.index');
    return { persistenz, markierungen, start, laden, banner };
  }
  /** Rendert den echten Startanschluss eines Fensters; `bereit` nach nativer Anmeldung. */
  async function startanschluss(label: string) {
    const { useAppStartAufgaben, useOeffnenBereithaltung } =
      await import('@/hooks/app-start/app-start.index');
    const { createElement, useEffect } = await import('react');
    const { createRoot } = await import('react-dom/client');
    return {
      /** `sofort: false` rendert ohne Start; `starten()` holt ihn nach (Bedarf vor Anmeldung).
       * `bereithaltung`: verdrahtet die Öffnen-Bereithaltung wie die Plattformwurzeln (erste
       * Anzeige gilt mit dem Start als abgeschlossen). */
      anmelden(
        plattform: 'desktop' | 'mobile' = 'desktop',
        { sofort = true, bereithaltung = false } = {},
      ) {
        const root = createRoot(document.createElement('div'));
        let schnittstelle: ReturnType<typeof useAppStartAufgaben> | undefined;
        let indexcacheBereit = false;
        function Bereithaltung({
          anschluss,
        }: {
          anschluss: ReturnType<typeof useAppStartAufgaben>;
        }) {
          indexcacheBereit = useOeffnenBereithaltung({
            fensterstart: 'abgeschlossen',
            startaufgaben: anschluss,
            vorladen: undefined,
          });
          return null;
        }
        function Startanschluss() {
          const anschluss = useAppStartAufgaben(plattform);
          useEffect(() => {
            schnittstelle = anschluss;
            if (sofort) anschluss.starten();
          }, [anschluss]);
          return bereithaltung ? createElement(Bereithaltung, { anschluss }) : null;
        }
        // Ohne act(): mehrere Fenster rendern gleichzeitig; Effekte laufen über den Scheduler.
        const gerendert = Promise.resolve().then(() => {
          root.render(createElement(Startanschluss));
          return vi.waitFor(() => {
            if (!schnittstelle) throw new Error('Startanschluss nicht gerendert');
          });
        });
        return {
          /** Nach nativer Anmeldung (erst abfragen, wenn der Start angefordert ist). */
          get bereit() {
            return gerendert.then(() =>
              vi.waitFor(() => {
                if (!angemeldet.has(label)) throw new Error(`${label} nicht angemeldet`);
              }),
            );
          },
          starten: async () => {
            await gerendert;
            schnittstelle?.starten();
          },
          /** Indexcache der Öffnen-Bereithaltung bereit (nur mit `bereithaltung`). */
          get indexcacheBereit() {
            return indexcacheBereit;
          },
          importindizesVorbereiten: async () => {
            await gerendert;
            if (!schnittstelle) throw new Error('Startanschluss nicht gerendert');
            return schnittstelle.importindizesVorbereiten();
          },
          abmelden: async () => {
            await gerendert;
            root.unmount();
          },
        };
      },
    };
  }
  function ressourcen() {
    for (const k of ['de-bund', 'de-bw', 'eu'])
      dateien.set(
        `resources/importindizes/${k}.xml`,
        `<importindex version="1"><infos><quellabrufzeit>2026-01-01T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-01-01T00:00:00Z</letzteNeuerung><normgeber>${k}</normgeber><datenquelle name="Probe"/></infos><inhalt/></importindex>`,
      );
  }
  dateien.set(
    'markierungskonflikte.xml',
    '<markierungskonflikte version="1" pruefstatus="aktuell"><inhalt/></markierungskonflikte>',
  );
  ressourcen();
  return {
    dateien,
    protokoll,
    kontext,
    get schritt() {
      return schritt;
    },
    get stand() {
      return { schritt, fehler, vorbehalte };
    },
    zerstoeren: entfernen,
    vorLesen: (fn: typeof vorLesen) => {
      vorLesen = fn;
    },
    vorBefehl: (fn: typeof vorBefehl) => {
      vorBefehl = fn;
    },
    vorListener: (fn: typeof vorListener) => {
      vorListener = fn;
    },
    anzeigen: (fn: typeof anzeigen) => {
      anzeigen = fn;
    },
    /** Richtet Datenbankindexspeicher, native Abrufsperre und Netzantworten ein. */
    datenbanknetz: (fn: (url: string) => Promise<Response>) => {
      netz = fn;
    },
    get indexabrufGesperrt() {
      return indexabruf !== null;
    },
  };
}
