// @vitest-environment jsdom
// Prüft Offline-Lesen, Indexabruf und Versionskonsistenz ohne echte Netzwerkzugriffe.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ladeDatenbankGesetz,
  istDatenbankFreigegeben,
  ladeDatenbankImportindex,
  liesGespeichertenDatenbankindex,
  rufeDatenbankindexAb,
} from './datenbankzugriff.index';

const io = vi.hoisted(() => {
  const appDaten: { datei?: string } = {};
  return { appDaten, invoke: vi.fn(), fetch: vi.fn(), emitTo: vi.fn() };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: io.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: io.emitTo }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
const n = '2026-01-01T10:00:00Z';
const neu = '2026-01-02T10:00:00Z';
const q = '2026-01-03T10:00:00Z';
const INDEX = 'https://raw.githubusercontent.com/lexlata/gesetze/main/datenbankindex.xml';
const GESETZ = 'https://raw.githubusercontent.com/lexlata/gesetze/main/de-bund/A%252FB.xml';
const IMPORTINDEX =
  'https://raw.githubusercontent.com/lexlata/gesetze/main/importindizes/de-bund.xml';
const referenz = { normgeber: 'de-bund', kurztitel: 'A/B' };

function index(letzteNeuerung = n) {
  return `<datenbankindex version="1"><infos><verarbeitungszeit>${q}</verarbeitungszeit></infos><inhalt>
    <gesetz><normgeber>de-bund</normgeber><kurztitel>A/B</kurztitel><quellabrufzeit>${q}</quellabrufzeit><letzteNeuerung>${letzteNeuerung}</letzteNeuerung></gesetz>
    <importindex><normgeber>de-bund</normgeber><quellabrufzeit>${q}</quellabrufzeit><letzteNeuerung>${letzteNeuerung}</letzteNeuerung></importindex>
  </inhalt></datenbankindex>`;
}

function gesetz(letzteNeuerung = n) {
  return `<gesetz version="1"><infos><kurztitel>A/B</kurztitel><normgeber>de-bund</normgeber><letzteNeuerung>${letzteNeuerung}</letzteNeuerung></infos><inhalt><norm id="1"><bezeichnung>§ 1</bezeichnung><text><absatz>Text.</absatz></text></norm></inhalt></gesetz>`;
}

function importindex(letzteNeuerung = n) {
  return `<importindex version="1"><infos><normgeber>de-bund</normgeber><datenquelle name="Quelle"/><letzteNeuerung>${letzteNeuerung}</letzteNeuerung></infos><inhalt><gesetz><kurztitel>A/B</kurztitel><langtitel>Langtitel</langtitel><abrufkennung>ab</abrufkennung></gesetz></inhalt></importindex>`;
}

async function offlineSnapshot() {
  const gespeichert = await liesGespeichertenDatenbankindex();
  if (gespeichert.art !== 'gueltig') throw new Error('Gültiger Offline-Snapshot erwartet.');
  return gespeichert.index;
}

beforeEach(() => {
  vi.resetAllMocks();
  io.appDaten.datei = index();
  io.invoke.mockImplementation(async (befehl, argumente) => {
    switch (befehl) {
      case 'datenbankindex_lesen':
        return io.appDaten.datei ?? null;
      case 'app_vorgang_beginnen':
        return { art: 'erworben', token: '1' };
      case 'app_vorgang_abschliessen':
        if (argumente.index?.Ok) io.appDaten.datei = argumente.index.Ok;
        return argumente.index ?? { Err: { art: 'abbruch' } };
      default:
        throw new Error(`Unerwarteter Befehl: ${befehl}`);
    }
  });
  io.fetch.mockImplementation(async (url: string) => {
    if (url === INDEX) return new Response(index());
    if (url === GESETZ) return new Response(gesetz());
    if (url === IMPORTINDEX) return new Response(importindex());
    throw new Error(`Unerwarteter Abruf: ${url}`);
  });
});

describe('Datenbankindex', () => {
  it('unterscheidet gültigen, fehlenden, ungültigen und inkompatiblen Offline-Stand', async () => {
    expect((await offlineSnapshot()).gesetze).toHaveLength(1);
    io.appDaten.datei = undefined;
    expect(await liesGespeichertenDatenbankindex()).toEqual({ art: 'fehlend' });
    io.appDaten.datei = '<datenbankindex>';
    expect(await liesGespeichertenDatenbankindex()).toMatchObject({ art: 'ungueltig' });
    io.appDaten.datei = index().replace('version="1"', 'version="2"');
    expect(await liesGespeichertenDatenbankindex()).toMatchObject({ art: 'version' });
    expect(io.emitTo).toHaveBeenCalledWith('main', 'schemaversion-abweichend');
    expect(io.fetch).not.toHaveBeenCalled();
  });

  it('P1-A5: nimmt eine Q bis 59 Minuten nach der lokalen Uhr an und speichert sie, 61 nicht', async () => {
    const minutenNach = (minuten: number) =>
      new Date(Date.now() + minuten * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const mitQ = (zeit: string) => index().replaceAll(q, zeit);
    const vorher = io.appDaten.datei;

    io.fetch.mockResolvedValueOnce(new Response(mitQ(minutenNach(61))));
    expect(await rufeDatenbankindexAb()).toMatchObject({
      art: 'fehler',
      fehler: { art: 'ungueltig' },
    });
    expect(io.appDaten.datei).toBe(vorher);

    const geduldet = mitQ(minutenNach(59));
    io.fetch.mockResolvedValueOnce(new Response(geduldet));
    expect(await rufeDatenbankindexAb()).toMatchObject({ art: 'gueltig' });
    expect(io.appDaten.datei).toBe(geduldet);
    expect(await liesGespeichertenDatenbankindex()).toMatchObject({ art: 'gueltig' });
  });

  it('unterscheidet einen Lesefehler vom bestätigten Fehlen', async () => {
    io.invoke.mockRejectedValueOnce('Zugriff verweigert');
    expect(await liesGespeichertenDatenbankindex()).toEqual({
      art: 'lesen',
      meldung: 'Zugriff verweigert',
    });
    expect(io.fetch).not.toHaveBeenCalled();
  });

  it('führt zwei gleichzeitige Indexabrufe mit genau einem Netzabruf aus', async () => {
    // Attrappe der nativen Koordination: Wartende erhalten das Ergebnis des Halters.
    let halter: string | undefined;
    const wartende: ((antwort: unknown) => void)[] = [];
    io.invoke.mockImplementation(async (befehl, argumente) => {
      if (befehl === 'app_vorgang_beginnen') {
        if (halter === undefined) {
          halter = 'halter';
          return { art: 'erworben', token: halter };
        }
        return new Promise((resolve) => wartende.push(resolve));
      }
      if (befehl === 'app_vorgang_abschliessen' && argumente.token === halter) {
        halter = undefined;
        if (argumente.index?.Ok) io.appDaten.datei = argumente.index.Ok;
        const ergebnis = argumente.index ?? { Err: { art: 'abbruch' } };
        for (const warte of wartende.splice(0)) warte({ art: 'index', ergebnis });
        return ergebnis;
      }
      throw new Error(`Unerwarteter Befehl: ${befehl}`);
    });

    const ergebnisse = await Promise.all([rufeDatenbankindexAb(), rufeDatenbankindexAb()]);

    expect(ergebnisse).toEqual([
      expect.objectContaining({ art: 'gueltig' }),
      expect.objectContaining({ art: 'gueltig' }),
    ]);
    expect(io.fetch).toHaveBeenCalledTimes(1);
    expect(io.fetch).toHaveBeenCalledWith(INDEX, expect.anything());
  });

  it('übernimmt einen unveränderten Erfolg aus der nativen Koordination ohne eigenen Abruf', async () => {
    io.invoke.mockResolvedValueOnce({ art: 'index', ergebnis: { Ok: index() } });
    expect(await rufeDatenbankindexAb()).toMatchObject({ art: 'gueltig' });
    expect(io.fetch).not.toHaveBeenCalled();
  });

  it('unterscheidet geteilten Fehlschlag und weiterhin lesbaren Altindex', async () => {
    io.invoke.mockResolvedValueOnce({
      art: 'index',
      ergebnis: { Err: { art: 'http', status: 503 } },
    });
    expect(await rufeDatenbankindexAb()).toEqual({
      art: 'fehler',
      fehler: { art: 'http', status: 503 },
    });
    expect(await liesGespeichertenDatenbankindex()).toMatchObject({ art: 'gueltig' });
    expect(io.fetch).not.toHaveBeenCalled();
  });

  it('schließt einen inkompatiblen Abruf ohne Änderung der lokalen Datei ab', async () => {
    io.fetch.mockResolvedValueOnce(new Response(index(neu).replace('version="1"', 'version="2"')));
    expect(await rufeDatenbankindexAb()).toMatchObject({
      art: 'fehler',
      fehler: { art: 'version' },
    });
    expect(io.appDaten.datei).toBe(index());
    expect(io.emitTo).toHaveBeenCalledWith('main', 'schemaversion-abweichend');
  });

  it('bricht als wartendes Fenster ab, ohne einen fremden Abruf freizugeben', async () => {
    const controller = new AbortController();
    io.invoke.mockImplementationOnce(async () => {
      controller.abort();
      return { art: 'index', ergebnis: { Ok: index() } };
    });
    expect(await rufeDatenbankindexAb(controller.signal)).toEqual({
      art: 'fehler',
      fehler: { art: 'abbruch' },
    });
    expect(io.invoke).toHaveBeenCalledTimes(1);
    expect(io.fetch).not.toHaveBeenCalled();
  });

  it('gibt einen erst nach dem Abbruch eintreffenden eigenen Token frei', async () => {
    const controller = new AbortController();
    let gibToken = () => {};
    io.invoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          gibToken = () => resolve({ art: 'erworben', token: '1' });
        }),
    );
    const abruf = rufeDatenbankindexAb(controller.signal);
    controller.abort();
    expect(await abruf).toEqual({ art: 'fehler', fehler: { art: 'abbruch' } });
    gibToken();
    await vi.waitFor(() =>
      expect(io.invoke).toHaveBeenLastCalledWith('app_vorgang_abschliessen', {
        bereich: 'datenbankindex',
        token: '1',
      }),
    );
    expect(io.invoke).toHaveBeenCalledTimes(2);
    expect(io.fetch).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'gibt nach einem abgewiesenen IPC-Abschluss frei und sendet XML pro Token nur einmal (schon gespeichert: %s)',
    async (schonGespeichert) => {
      let halter = '';
      let nummer = 0;
      const speicherungen: string[] = [];
      io.invoke.mockImplementation(async (befehl, argumente) => {
        if (befehl === 'app_vorgang_beginnen') {
          if (halter) throw new Error('Datenbankindex noch belegt');
          halter = String(++nummer);
          return { art: 'erworben', token: halter };
        }
        if (befehl !== 'app_vorgang_abschliessen' || argumente.token !== halter) {
          throw new Error('Ungültiger Token');
        }
        if (halter === '1' && argumente.index?.Ok && !schonGespeichert) {
          throw new Error('Erster IPC-Aufruf abgewiesen');
        }
        const token = halter;
        halter = '';
        if (argumente.index?.Ok) speicherungen.push(token);
        if (token === '1' && argumente.index?.Ok) throw new Error('IPC-Antwort verloren');
        return argumente.index ?? { Err: { art: 'abbruch' } };
      });
      expect(await rufeDatenbankindexAb()).toMatchObject({
        art: 'fehler',
        fehler: { art: 'koordination' },
      });
      expect(io.invoke).toHaveBeenLastCalledWith('app_vorgang_abschliessen', {
        bereich: 'datenbankindex',
        token: '1',
      });
      expect(await rufeDatenbankindexAb()).toMatchObject({ art: 'gueltig' });
      expect(speicherungen).toEqual(schonGespeichert ? ['1', '2'] : ['2']);
    },
  );

  it('bricht beim Verlassen der WebView ab und ermöglicht einen ausdrücklichen Folgeabruf', async () => {
    io.fetch.mockImplementationOnce(async (_url: string, optionen: RequestInit) => {
      window.dispatchEvent(new Event('pagehide'));
      expect(optionen.signal?.aborted).toBe(true);
      // Auch eine bereits eingetroffene Antwort darf nach Abbruch nicht gespeichert werden.
      return new Response(index(neu));
    });
    expect(await rufeDatenbankindexAb()).toEqual({ art: 'fehler', fehler: { art: 'abbruch' } });
    expect(io.appDaten.datei).toBe(index());
    io.fetch.mockResolvedValueOnce(new Response(index(neu)));
    expect(await rufeDatenbankindexAb()).toMatchObject({ art: 'gueltig' });
    expect(io.appDaten.datei).toBe(index(neu));
    expect(io.fetch).toHaveBeenCalledTimes(2);
  });

  it('gibt seine Sperre frei, wenn der Abruf abgebrochen wird', async () => {
    const controller = new AbortController();
    io.fetch.mockImplementationOnce(async () => {
      controller.abort();
      throw new Error('Request cancelled');
    });
    expect(await rufeDatenbankindexAb(controller.signal)).toEqual({
      art: 'fehler',
      fehler: { art: 'abbruch' },
    });
    expect(io.invoke).toHaveBeenLastCalledWith('app_vorgang_abschliessen', {
      bereich: 'datenbankindex',
      token: '1',
      index: { Err: { art: 'abbruch' } },
    });
    expect(io.appDaten.datei).toBe(index());
  });
});

describe('Datenbankdateien', () => {
  it('lädt den Importindex mit Q/N aus seinem Indexangebot', async () => {
    expect(await ladeDatenbankImportindex(await offlineSnapshot(), 'de-bund')).toEqual({
      art: 'geladen',
      xml: importindex(),
      quellabrufzeit: new Date(q),
      letzteNeuerung: new Date(n),
    });
  });

  it.each([
    [gesetz().replace('<kurztitel>A/B', '<kurztitel>GG'), 'ungueltig'],
    [gesetz().replace('<norm id="1">', '<norm>'), 'ungueltig'],
    [gesetz().replace(/<inhalt>.*<\/inhalt>/, '<inhalt/>'), 'ungueltig'],
    [gesetz().replace('<bezeichnung>§ 1</bezeichnung>', ''), 'ungueltig'],
    [gesetz().replace('version="1"', 'version="2"'), 'ungueltig'],
    [gesetz('2025-01-01T10:00:00Z'), 'inkonsistent'],
  ])('weist eine abweichende Gesetzesdatei zurück', async (xml, art) => {
    io.fetch.mockResolvedValueOnce(new Response(xml));
    expect(await ladeDatenbankGesetz(await offlineSnapshot(), referenz)).toMatchObject({
      art: 'fehler',
      fehler: { art },
    });
    expect(io.fetch).toHaveBeenCalledTimes(1);
  });

  it('verwirft einen Importindex eines anderen Normgebers', async () => {
    io.fetch.mockResolvedValueOnce(new Response(importindex().replace('de-bund', 'eu')));
    expect(await ladeDatenbankImportindex(await offlineSnapshot(), 'de-bund')).toMatchObject({
      art: 'fehler',
      fehler: { art: 'ungueltig' },
    });
    expect(io.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'prüft einen geänderten EU-Stichtag gegen den neuen Index, sofern die Fassungsart passt (%s)',
    async (passt) => {
      const altesDatum = '2025-12-01';
      const neuesDatum = '2026-01-02';
      const euIndex = (datum: string, zeit: string) =>
        `<datenbankindex version="1"><infos><verarbeitungszeit>${q}</verarbeitungszeit></infos><inhalt>
          <gesetz><normgeber>eu</normgeber><kurztitel>A/B</kurztitel>
            <angebot fassung="konsolidiert" stichtag="${datum}"><quellabrufzeit>${q}</quellabrufzeit><letzteNeuerung>${zeit}</letzteNeuerung></angebot>
          </gesetz></inhalt></datenbankindex>`;
      io.appDaten.datei = euIndex(altesDatum, n);
      const fassung = passt
        ? `<fassung art="konsolidiert" stichtag="${neuesDatum}"/>`
        : '<fassung art="original"/>';
      const datei = gesetz(neu)
        .replace('de-bund', 'eu')
        .replace('</infos>', fassung + '</infos>');
      io.fetch.mockResolvedValueOnce(new Response(datei));
      io.fetch.mockResolvedValueOnce(new Response(euIndex(neuesDatum, neu)));
      expect(
        await ladeDatenbankGesetz(
          await offlineSnapshot(),
          { ...referenz, normgeber: 'eu' },
          'konsolidiert',
        ),
      ).toMatchObject(
        passt
          ? { art: 'geladen', letzteNeuerung: new Date(neu) }
          : {
              art: 'fehler',
              fehler: { art: 'ungueltig' },
            },
      );
      expect(io.fetch).toHaveBeenCalledTimes(passt ? 2 : 1);
    },
  );

  it.each([404, 206])('weist HTTP %s ohne erneuten Indexabruf zurück', async (status) => {
    io.fetch.mockResolvedValueOnce(new Response(gesetz(), { status }));
    expect(await ladeDatenbankGesetz(await offlineSnapshot(), referenz)).toEqual({
      art: 'fehler',
      fehler: { art: 'http', status },
    });
    expect(io.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'prüft eine neuere Datei genau einmal gegen den neu geladenen Index (%s)',
    async (passt) => {
      io.fetch.mockResolvedValueOnce(new Response(gesetz(neu)));
      io.fetch.mockResolvedValueOnce(new Response(index(passt ? neu : n)));
      const ergebnis = await ladeDatenbankGesetz(await offlineSnapshot(), referenz);
      expect(ergebnis).toEqual(
        passt
          ? {
              art: 'geladen',
              xml: gesetz(neu),
              letzteNeuerung: new Date(neu),
              quellabrufzeit: new Date(q),
            }
          : { art: 'fehler', fehler: { art: 'inkonsistent', meldung: expect.any(String) } },
      );
      expect(io.fetch.mock.calls.map(([url]) => url)).toEqual([GESETZ, INDEX]);
    },
  );
});

describe('P29-A2: Datenbankfreigabe', () => {
  const schalte = (an: boolean) => localStorage.setItem('lexlata.datenbankVerwenden', String(an));
  afterEach(() => localStorage.clear());

  it('ist ohne ausdrückliche Wahl freigegeben', () => {
    expect(istDatenbankFreigegeben()).toBe(true);
  });

  it('verwendet den gespeicherten Index ohne Freigabe nicht und nach Reaktivierung wieder', async () => {
    schalte(false);
    expect(await liesGespeichertenDatenbankindex()).toEqual({ art: 'abgeschaltet' });
    expect(io.invoke).not.toHaveBeenCalled();
    schalte(true);
    expect((await offlineSnapshot()).gesetze).toHaveLength(1);
  });

  it('ruft ohne Freigabe weder Index noch Dateien ab', async () => {
    const snapshot = await offlineSnapshot();
    schalte(false);
    io.invoke.mockClear();
    expect(await rufeDatenbankindexAb()).toEqual({ art: 'fehler', fehler: { art: 'abbruch' } });
    expect(await ladeDatenbankGesetz(snapshot, referenz)).toEqual({
      art: 'fehler',
      fehler: { art: 'abbruch' },
    });
    expect(await ladeDatenbankImportindex(snapshot, 'de-bund')).toEqual({
      art: 'fehler',
      fehler: { art: 'abbruch' },
    });
    expect(io.fetch).not.toHaveBeenCalled();
    expect(io.invoke).not.toHaveBeenCalled();
  });

  it('übernimmt kein geteiltes Indexergebnis nach Abschaltung während des Wartens', async () => {
    io.invoke.mockImplementation(async (befehl) => {
      if (befehl !== 'app_vorgang_beginnen') throw new Error(`Unerwarteter Befehl: ${befehl}`);
      schalte(false); // Abschaltung in einem anderen Fenster, während dieses wartet.
      return { art: 'index', ergebnis: { Ok: index() } };
    });
    expect(await rufeDatenbankindexAb()).toEqual({ art: 'fehler', fehler: { art: 'abbruch' } });
    expect(io.fetch).not.toHaveBeenCalled();
  });
});
