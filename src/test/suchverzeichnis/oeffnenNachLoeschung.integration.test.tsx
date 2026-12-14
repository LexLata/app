// @vitest-environment jsdom
// Erstimport aus dem Normmodus nach Löschung im selben Fenster: echter Fensterbestand, echte
// Öffnungssteuerung, echter Import und Speicher; nur native Grenzen und Ereigniszustellung
// werden kontrolliert.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { normmodusBedienung } from '@/test/suchverzeichnis/normmodusBedienung';
import { suchverzeichnisTestdatei } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { NormmodusSuchProbe } from '@/test/suchverzeichnis/NormmodusSuchProbe';
import { alleBannerSchliessen } from '@/lib/banner/banner.index';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { erzeugeGeladeneGesetze } from '@/lib/gesetz-laden/gesetz-laden.index';
import { loescheGesetz } from '@/lib/persistenz/gesetz/gesetz.index';
import { importiereGesetzesreferenz } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

const io = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  fetch: vi.fn(),
  callbacks: new Map<number, (ereignis: { event: string; payload: unknown }) => void>(),
  listener: new Map<string, Set<number>>(),
  /** Zurückgehaltene Änderungsereignisse; die Zustellung bestimmt der Test. */
  zurueckgehalten: new Array<{ name: string; payload: unknown }>(),
  geaendertZurueckhalten: false,
  /** Hält die Sperrfreigabe des Imports bis zur Zustellung eines Änderungsereignisses an. */
  freigabeNachAenderung: false,
  aenderungZugestellt: () => {},
}));
function stelleZu(name: string, payload: unknown) {
  if (name === 'gesetze-geaendert') io.aenderungZugestellt();
  for (const id of io.listener.get(name) ?? []) io.callbacks.get(id)?.({ event: name, payload });
}
interface Befehlsargumente {
  event?: string;
  handler?: number;
  eventId?: number;
  payload?: unknown;
  relativerPfad?: string;
  inhalt?: string;
  vorgangskennung?: string;
}
/** Native Ereignisgrenze von Tauri: Anmeldung, Abmeldung und kontrollierte Zustellung. */
function ereignisgrenze(
  name: string,
  { event = '', handler = 0, eventId, payload }: Befehlsargumente,
) {
  if (name === 'plugin:event|listen') {
    const menge = io.listener.get(event) ?? new Set();
    menge.add(handler);
    io.listener.set(event, menge);
    return { antwort: handler };
  }
  if (name === 'plugin:event|unlisten') {
    for (const menge of io.listener.values()) if (eventId !== undefined) menge.delete(eventId);
    return { antwort: undefined };
  }
  if (name === 'plugin:event|emit_to' || name === 'plugin:event|emit') {
    if (event === 'gesetze-geaendert' && io.geaendertZurueckhalten)
      io.zurueckgehalten.push({ name: event, payload });
    else stelleZu(event, payload);
    return { antwort: undefined };
  }
}
/** Feste Antworten nativer Befehle ohne Teststeuerung. */
const festeAntworten: Record<string, unknown> = {
  datei_sperre_fortsetzen: true,
  datei_sperre_erwerben: 'token',
  gesetz_vorgangs_sperre_versuchen_zu_erhalten: true,
  pruefvorgang_registrieren: 'pruefvorgang',
  pruefvorgang_wiederholung_uebernehmen: false,
  pruefvorgang_quellen_abwarten: undefined,
  datei_sperre_freigeben: undefined,
  datei_sperre_unterbrechen: undefined,
  import_aktualisierung_beenden: undefined,
  set_menu_item_enabled: undefined,
};
/** Dateibefehle und die steuerbare Sperrfreigabe des Imports. */
async function dateibefehl(name: string, { relativerPfad = '', inhalt = '' }: Befehlsargumente) {
  if (name === 'importindex_existiert') return { antwort: io.dateien.has(relativerPfad) };
  if (name === 'atomar_datei_schreiben' || name === 'aktualisiere_gesetzesmetadaten')
    return { antwort: void io.dateien.set(relativerPfad, inhalt) };
  if (name === 'app_daten_loeschen') return { antwort: void io.dateien.delete(relativerPfad) };
  if (name === 'gesetz_dateistempel_lesen')
    return {
      antwort: [...io.dateien.keys()]
        .filter((datei) => datei.startsWith('gesetze/') && datei.endsWith('.xml'))
        .map((datei) => ({
          name: datei.slice(8),
          dateistempel: { groesse: String(io.dateien.get(datei)?.length), aenderungszeit: '1' },
        })),
    };
  if (name === 'gesetz_vorgangs_sperre_freigeben' && io.freigabeNachAenderung) {
    io.freigabeNachAenderung = false;
    await new Promise<void>((fertig) => (io.aenderungZugestellt = fertig));
  }
  if (name === 'gesetz_vorgangs_sperre_freigeben') return { antwort: undefined };
}
async function nativerBefehl(name: string, args: Befehlsargumente = {}) {
  const ergebnis = ereignisgrenze(name, args) ?? (await dateibefehl(name, args));
  if (ergebnis) return ergebnis.antwort;
  if (name === 'import_aktualisierung_starten') return args.vorgangskennung;
  if (name.startsWith('pruefvorgang_') && !(name in festeAntworten))
    return { offeneQuellen: 0, offenePruefungen: 0, vollbedarf: false };
  if (name in festeAntworten) return festeAntworten[name];
  throw new Error('Unerwarteter nativer Befehl: ' + name);
}
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }));
vi.mock('@tauri-apps/api/path', () => ({
  appDataDir: async () => '/daten',
  resolveResource: async (pfad: string) => pfad,
  join: async (...teile: string[]) => teile.join('/'),
}));
vi.mock('@tauri-apps/plugin-fs', async () => {
  const { dateiAttrappen } = await import('@/test/plattform/dateiAttrappen');
  const { europaRessourceFixture } = await import('@/test/import/europaImportFixtures');
  // Ressourcen außer nichtamtlichen Titeln liefert die EU-Testressource; Daten liegen in io.dateien.
  const istRessource = (pfad: string) =>
    pfad.startsWith('resources/') && !pfad.includes('nichtamtliche-titel');
  const fs = dateiAttrappen(io.dateien, async (pfad) =>
    pfad.startsWith('/daten/')
      ? (io.dateien.get(pfad.replace('/daten/LexLata/', '')) ??
        Promise.reject(new Error('Datei fehlt: ' + pfad)))
      : europaRessourceFixture(pfad),
  );
  return { ...fs, exists: async (pfad: string) => istRessource(pfad) || fs.exists(pfad) };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(nativerBefehl) }));

const BGB = { kurztitel: 'BGB', normgeber: 'de-bund' };
const AEUV = { kurztitel: 'AEUV', normgeber: 'eu' };
const bgbXML =
  '<dokumente doknr="bgb"><norm doknr="bgb"><metadaten><jurabk>BGB</jurabk><langue>Bürgerliches Gesetzbuch</langue></metadaten></norm><norm doknr="paragraph"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Hauptnorm.</P></Content></text></textdaten></norm></dokumente>';
const formexOrdner = 'src/lib/import/intern/eu/testdaten/formex/';
const AEUV_KONS = '02016E/TXT-20250315';

/** Quellen beider Normgeber: Bund als ZIP, EU über SPARQL und Formex-Archiv. */
async function quelle(url: string) {
  if (url.includes('/sparql?'))
    return Response.json({
      results: { bindings: [{ kons: { value: AEUV_KONS }, datum: { value: '2025-03-15' } }] },
    });
  if (url.includes('/celex/')) {
    const celex = decodeURIComponent(url.slice(url.indexOf('/celex/') + 7));
    if (celex !== AEUV_KONS) return new Response(null, { status: 404 });
    return new Response(
      new Uint8Array(readFileSync(`${formexOrdner}${encodeURIComponent(AEUV_KONS)}.fmx4`)),
      { headers: { 'content-type': 'application/zip' } },
    );
  }
  return {
    ok: true,
    arrayBuffer: async () => zipSync({ 'bgb.xml': strToU8(bgbXML) }).buffer,
  };
}

const dom = domTestWurzel();
let bestand: ReturnType<typeof erzeugeGeladeneGesetze>;
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  HTMLElement.prototype.scrollIntoView = vi.fn();
  io.callbacks.clear();
  Object.defineProperty(window, '__TAURI_EVENT_PLUGIN_INTERNALS__', {
    configurable: true,
    value: { unregisterListener: () => {} },
  });
  vi.stubGlobal('__TAURI_INTERNALS__', {
    invoke: async (name: string, args: Befehlsargumente) => {
      const ergebnis = ereignisgrenze(name, args);
      if (ergebnis) return ergebnis.antwort;
      throw new Error('Unerwarteter Tauri-Ereignisbefehl: ' + name);
    },
    transformCallback: (callback: (ereignis: { event: string; payload: unknown }) => void) => {
      const id = io.callbacks.size + 1;
      io.callbacks.set(id, callback);
      return id;
    },
    unregisterCallback: (id: number) => io.callbacks.delete(id),
  });
  localStorage.clear();
  initialisiereMarkierungen();
  io.dateien.clear();
  io.listener.clear();
  io.zurueckgehalten.length = 0;
  io.geaendertZurueckhalten = false;
  io.freigabeNachAenderung = false;
  io.aenderungZugestellt = () => {};
  alleBannerSchliessen();
  io.dateien.set('cache/suchverzeichnis.json', suchverzeichnisTestdatei([]));
  io.fetch.mockReset();
  io.fetch.mockImplementation(quelle);
  document.body.append(dom.host);
});
afterEach(async () => {
  await act(async () => dom.root.render(<></>));
  bestand?.beenden();
  await vi.dynamicImportSettled();
  dom.host.remove();
});

const { taste, tippen } = normmodusBedienung(dom);
const pfad = (referenz: Gesetzesreferenz) =>
  `gesetze/${referenz.kurztitel}_${referenz.normgeber}.xml`;
const FEHLERTEXT = 'Das angeforderte Gesetz konnte nicht geladen werden.';

/** Installiert das Gesetz, lädt es in den Fensterbestand und löscht es dort wieder. */
async function installiereUndLoesche(referenz: Gesetzesreferenz) {
  expect(await importiereGesetzesreferenz(referenz)).toMatchObject({ art: 'erfolg' });
  await vi.waitFor(() => expect(io.listener.get('gesetze-geaendert')?.size).toBeGreaterThan(0));
  expect(await bestand.ladeGesetz(referenz)).toMatchObject({ status: 'geladen' });
  // Ausstehende Änderungsereignisse der Installation zustellen, bevor gelöscht wird.
  await new Promise((fertig) => setTimeout(fertig, 300));
  expect(await loescheGesetz(referenz)).toMatchObject({ benachrichtigung: 'gesendet' });
  expect(io.dateien.has(pfad(referenz))).toBe(false);
  expect(await bestand.ladeGesetz(referenz)).toMatchObject({ status: 'fehlt' });
  io.fetch.mockClear();
}

/** Wählt im Normmodus das Importangebot allein durch Kurztitel und Enter. */
async function oeffneImportangebot(referenz: Gesetzesreferenz) {
  const geoeffnet = vi.fn();
  const installiertGeoeffnet = vi.fn();
  await act(async () =>
    dom.root.render(
      <NormmodusSuchProbe
        ladeGesetz={bestand.ladeGesetz}
        gesetze={[]}
        aktivesGesetz={null}
        onSchliessen={() => {}}
        onGesetzOeffnen={geoeffnet}
        onNeuenTabOeffnen={() => {}}
        onInstalliertOeffnen={installiertGeoeffnet}
      />,
    ),
  );
  await tippen(referenz.kurztitel);
  await act(async () =>
    vi.waitFor(() =>
      expect(dom.host.querySelector('[data-idx="0"]')?.textContent).toContain(referenz.kurztitel),
    ),
  );
  await taste('Enter');
  return { geoeffnet, installiertGeoeffnet };
}

async function erwarteOeffnung(
  referenz: Gesetzesreferenz,
  { geoeffnet, installiertGeoeffnet }: Awaited<ReturnType<typeof oeffneImportangebot>>,
) {
  await act(async () =>
    vi.waitFor(
      () => {
        expect(dom.host.textContent).not.toContain(FEHLERTEXT);
        expect(geoeffnet).toHaveBeenCalled();
      },
      { timeout: 4000 },
    ),
  );
  expect(geoeffnet).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(referenz), undefined);
  expect(installiertGeoeffnet).not.toHaveBeenCalled();
  expect(dom.host.textContent).not.toContain(FEHLERTEXT);
  expect(io.dateien.has(pfad(referenz))).toBe(true);
  expect(bestand.holeGeladenes(referenz)).toMatchObject(referenz);
}

// Formex-Import des AEUV braucht mehr als das Standardlimit; das Limit ist nur Abbruchgrenze.
vi.setConfig({ testTimeout: 20_000 });

describe.each([
  ['BGB', BGB],
  ['AEUV', AEUV],
] as const)('Erstimport von %s aus dem Normmodus', (_name, referenz) => {
  it.each([
    ['erst nach dem Importabschluss', 'verspaetet'],
    ['mit üblicher Verzögerung', 'ungesteuert'],
    ['vor dem Importabschluss', 'frueh'],
  ] as const)(
    'öffnet nach Löschung im selben Fenster bereits bei erster Auswahl (Änderungsereignis %s)',
    async (_fall, zustellung) => {
      bestand = erzeugeGeladeneGesetze();
      await installiereUndLoesche(referenz);
      io.geaendertZurueckhalten = zustellung === 'verspaetet';
      io.freigabeNachAenderung = zustellung === 'frueh';
      const auswahl = await oeffneImportangebot(referenz);
      await erwarteOeffnung(referenz, auswahl);
      expect(io.fetch).toHaveBeenCalled();
      // Im frühen Fall hat der Import tatsächlich auf das Änderungsereignis gewartet.
      expect(io.freigabeNachAenderung).toBe(false);
      // Das spätere Änderungsereignis lässt den geöffneten Bestand intakt.
      io.geaendertZurueckhalten = false;
      for (const { name, payload } of io.zurueckgehalten.splice(0)) stelleZu(name, payload);
      await vi.waitFor(() => expect(bestand.holeGeladenes(referenz)).toMatchObject(referenz));
    },
  );

  it('öffnet nach Löschung und Neustart mit frischem Fensterbestand (Negativkontrolle)', async () => {
    bestand = erzeugeGeladeneGesetze();
    await installiereUndLoesche(referenz);
    bestand.beenden();
    bestand = erzeugeGeladeneGesetze();
    io.geaendertZurueckhalten = true;
    await erwarteOeffnung(referenz, await oeffneImportangebot(referenz));
  });

  it('öffnet ein von Anfang an fehlendes Gesetz (Negativkontrolle)', async () => {
    bestand = erzeugeGeladeneGesetze();
    io.geaendertZurueckhalten = true;
    await erwarteOeffnung(referenz, await oeffneImportangebot(referenz));
  });
});
