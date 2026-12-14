// @vitest-environment jsdom
// Startabruf des Datenbankindex mit kontrolliertem Dateisystem, Netz und nativer Abrufkoordination.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stelleFehlendenDatenbankindexBereit } from './datenbankzugriff.index';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';

/** Gespeicherter Inhalt eines nativen Indexabschlusses `{ Ok: xml }`. */
function okInhalt(abschluss: unknown): string | undefined {
  if (typeof abschluss !== 'object' || abschluss === null || !('Ok' in abschluss)) return;
  return typeof abschluss.Ok === 'string' ? abschluss.Ok : undefined;
}

const io = vi.hoisted(() => {
  const zustand: { gespeichert?: string; befehle: string[] } = { befehle: [] };
  return Object.assign(zustand, { invoke: vi.fn(), fetch: vi.fn(), emitTo: vi.fn() });
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: io.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: io.emitTo }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));

const INDEX = 'https://raw.githubusercontent.com/lexlata/gesetze/main/datenbankindex.xml';
const ALT = '2020-01-01T10:00:00Z';
const NEU = '2026-01-03T10:00:00Z';

function index(zeit = NEU, version = '1') {
  return `<datenbankindex version="${version}"><infos><verarbeitungszeit>${zeit}</verarbeitungszeit></infos><inhalt>
    <gesetz><normgeber>de-bund</normgeber><kurztitel>BGB</kurztitel><quellabrufzeit>${zeit}</quellabrufzeit><letzteNeuerung>${zeit}</letzteNeuerung></gesetz>
  </inhalt></datenbankindex>`;
}

/** Nachbildung der nativen Koordination: ein Besitzer, Wartende teilen dessen Abschluss. */
function nativeKoordination() {
  let besitzer: string | null = null;
  let token = 0;
  const wartende: Array<(abschluss: unknown) => void> = [];
  io.invoke.mockImplementation(async (befehl: string, argumente: Record<string, unknown>) => {
    io.befehle.push(befehl);
    switch (befehl) {
      case 'datenbankindex_lesen':
        if (io.gespeichert === 'LESEFEHLER') throw new Error('Zugriff verweigert');
        return io.gespeichert ?? null;
      case 'app_vorgang_beginnen':
        if (besitzer === null) {
          besitzer = String(++token);
          return { art: 'erworben', token: besitzer };
        }
        return new Promise((resolve) =>
          wartende.push((ergebnis) => resolve({ art: 'index', ergebnis })),
        );
      case 'app_vorgang_abschliessen': {
        if (argumente.token !== besitzer) return null;
        besitzer = null;
        const abschluss = argumente.index ?? { Err: { art: 'abbruch' } };
        const ok = okInhalt(abschluss);
        if (ok !== undefined) io.gespeichert = ok; // atomare Speicherung
        for (const wecke of wartende.splice(0)) wecke(abschluss);
        return abschluss;
      }
      default:
        throw new Error(`Unerwarteter Befehl: ${befehl}`);
    }
  });
}

const indexabrufe = () => io.fetch.mock.calls.filter(([url]) => url === INDEX).length;

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  alleBannerSchliessen();
  io.befehle = [];
  io.gespeichert = undefined;
  nativeKoordination();
  io.fetch.mockImplementation(async (url: string) => {
    if (url === INDEX) return new Response(index());
    throw new Error(`Unerwarteter Abruf: ${url}`);
  });
});

describe('Datenbankindex beim Start bereitstellen', () => {
  it('beschafft einen fehlenden Index und speichert ihn gültig, auch bei Intervall „Nie“', async () => {
    einstellungen.datenbankAktualisierungsintervall.schreibe('nie');
    await stelleFehlendenDatenbankindexBereit();
    expect(indexabrufe()).toBe(1);
    expect(io.gespeichert).toBe(index());
  });

  it('ersetzt einen ungültigen Index', async () => {
    io.gespeichert = '<datenbankindex>';
    await stelleFehlendenDatenbankindexBereit();
    expect(io.gespeichert).toBe(index());
  });

  it('ersetzt einen Index mit nicht nutzbarer Schemaversion und erhält den Versionshinweis', async () => {
    io.gespeichert = index(NEU, '2');
    await stelleFehlendenDatenbankindexBereit();
    expect(io.emitTo).toHaveBeenCalled();
    expect(io.gespeichert).toBe(index());
  });

  it('ruft bei gültigem Index unabhängig vom Alter, bei Lesefehler oder ohne Freigabe nicht ab', async () => {
    io.gespeichert = index(ALT);
    await stelleFehlendenDatenbankindexBereit();
    expect(io.gespeichert).toBe(index(ALT));
    io.gespeichert = 'LESEFEHLER';
    await stelleFehlendenDatenbankindexBereit();
    io.gespeichert = undefined;
    einstellungen.datenbankVerwenden.schreibe(false);
    await stelleFehlendenDatenbankindexBereit();
    expect(io.fetch).not.toHaveBeenCalled();
    expect(io.befehle).not.toContain('app_vorgang_beginnen');
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('Netzwerk nicht erreichbar'))],
    ['HTTP-Fehler', async () => new Response('', { status: 503 })],
    ['ungültige Antwort', async () => new Response('<kein-index/>')],
  ])(
    'bleibt bei %s still, erhält den Bestand und gibt die Abrufsperre frei',
    async (_, antwort) => {
      const fehlerprotokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
      io.gespeichert = '<datenbankindex>';
      io.fetch.mockImplementation(antwort);
      await expect(stelleFehlendenDatenbankindexBereit()).resolves.toBeUndefined();
      expect(io.gespeichert).toBe('<datenbankindex>');
      // Still: weder Banner noch Dateibefund (beide landen im Bannerspeicher), kein Fehlerprotokoll.
      expect(leseBannerStand()).toEqual([]);
      expect(fehlerprotokoll).not.toHaveBeenCalled();
      expect(io.befehle.filter((b) => b === 'app_vorgang_abschliessen')).toHaveLength(1);
      // Die Sperre ist frei: ein späterer Abruf erwirbt sie erneut.
      io.fetch.mockImplementation(async () => new Response(index()));
      await stelleFehlendenDatenbankindexBereit();
      expect(io.gespeichert).toBe(index());
    },
  );

  it('teilt gleichzeitige Abrufe mehrerer Fenster ohne doppelten Download', async () => {
    let antworten = (_: Response) => {};
    io.fetch.mockImplementation(() => new Promise<Response>((resolve) => (antworten = resolve)));
    const erstes = stelleFehlendenDatenbankindexBereit();
    const zweites = stelleFehlendenDatenbankindexBereit();
    await vi.waitFor(() => expect(indexabrufe()).toBe(1));
    antworten(new Response(index()));
    await Promise.all([erstes, zweites]);
    expect(indexabrufe()).toBe(1);
    expect(io.gespeichert).toBe(index());
  });
});
