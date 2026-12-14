// @vitest-environment jsdom
// euUmgebung.integration.test.ts
// EU-Beschaffung und lokale Erzeugung mit echtem Index, Formex-Konvertierung und gefaktem
// externem Dateisystem und Netz. Physische Namen ordnet der native Teil zu (auftragsdatei.rs).
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importindexFixture } from '@/test/import/europaImportFixtures';
const io = vi.hoisted(() => ({ invoke: vi.fn(), fetch: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(io.invoke) }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
const typen = [
  'verordnung',
  'richtlinie',
  'durchfuehrungsverordnung',
  'delegierte-verordnung',
  'delegierte-richtlinie',
  'durchfuehrungsrichtlinie',
];
vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: async () => [],
  async readTextFile(pfad: string) {
    if (pfad.endsWith('europaKuratiert.json'))
      return JSON.stringify([
        { celex: '32016R0679', kurztitel: 'DSGVO', langtitel: 'Datenschutz' },
      ]);
    if (pfad.endsWith('eu.xml'))
      return importindexFixture(
        'eu',
        typen
          .map(
            (typ, i) =>
              `<gesetz typ="${typ}"><kurztitel>Gesetz ${i}</kurztitel><langtitel>Gesetz ${i}</langtitel><abrufkennung>${i === 0 ? '32016R0679' : `32000R000${i}`}</abrufkennung></gesetz>`,
          )
          .join(''),
      );
    return importindexFixture('de-bund', '');
  },
}));
import { erzeugeTauriEuQuelldateienUmgebung } from './euUmgebung';
import { erzeugeTauriGesetzesXMLUmgebung } from './gesetzesxmlUmgebung';
import { alleImportindexEintraege } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { fuehreQuelldateienLaufAus } from './quelldateienLauf';
import { fuehreGesetzesXMLLaufAus } from './gesetzesxmlLauf';
import { formatiereLaufBericht } from './laufBericht';
const konsolidiert = new Uint8Array(
  readFileSync('src/lib/import/intern/eu/testdaten/formex/02016R0679-20160504.fmx4'),
);
const original = new Uint8Array(
  readFileSync('src/lib/import/intern/eu/testdaten/formex/32016R0679.fmx4'),
);
const dateien = new Map<string, string | number[]>();
let originalStatus = 500;
let basisStatus = 200;
const umgebung = () => erzeugeTauriEuQuelldateienUmgebung();
/** Dateiauftrag wie aus `npm run gesetze -- quelldateien` geplant; ohne Angabe alle EU-Gesetze. */
async function lauf(kurztitel?: string[]) {
  vi.setSystemTime(new Date('2026-10-26T00:00:00Z'));
  const gesetze = (await alleImportindexEintraege('eu'))
    .filter((e) => !kurztitel || kurztitel.includes(e.kurztitel))
    .map(({ kurztitel, langtitel, abrufkennung }) => ({ kurztitel, langtitel, abrufkennung }));
  const arbeit = fuehreQuelldateienLaufAus(
    { modus: 'quelldateien', normgeber: 'eu', kennung: 'k', gesetze },
    umgebung(),
  );
  void arbeit.catch(() => {});
  await vi.runAllTimersAsync();
  return arbeit;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-26T00:00:00Z'));
  dateien.clear();
  originalStatus = 500;
  basisStatus = 200;
  localStorage.setItem('euFassung', 'original');
  io.invoke.mockImplementation(
    async (
      befehl: string,
      args?: { art?: string; kurztitel?: string; inhalt?: string | number[] },
    ) => {
      const key = `${args?.art}/${args?.kurztitel}`;
      if (befehl === 'entwicklerlauf_dateistand')
        return {
          quellen: [...dateien.keys()]
            .filter((k) => k.startsWith('herkunft/'))
            .map((k) => k.slice(9)),
          gesetzesxml: [...dateien.keys()]
            .filter((k) => k.startsWith('gesetzesxml/'))
            .map((k) => k.slice(12)),
          original: [...dateien.keys()]
            .filter((k) => k.startsWith('original/'))
            .map((k) => k.slice(9)),
          konsolidiert: [...dateien.keys()]
            .filter((k) => k.startsWith('konsolidiert/'))
            .map((k) => k.slice(13)),
        };
      if (befehl.endsWith('_lesen')) return dateien.get(key) ?? null;
      if (befehl.endsWith('_loeschen')) dateien.delete(key);
      if (befehl.endsWith('_schreiben') && args?.inhalt !== undefined)
        dateien.set(key, args.inhalt);
    },
  );
  io.fetch.mockImplementation(async (url: string) => {
    if (url === 'https://publications.europa.eu/')
      throw new Error('url not allowed on the configured scope: https://op.europa.eu/');
    if (new URL(url).searchParams.get('query') === 'ASK{}') return Response.json({ boolean: true });
    if (url.includes('sparql')) {
      const basisCelex =
        decodeURIComponent(url).match(/resource_legal_id_celex "([^"]+)"/)?.[1] ?? '32016R0679';
      return Response.json({
        results: {
          bindings: [
            { kons: { value: `0${basisCelex.slice(1)}-20160504` }, datum: { value: '2016-05-04' } },
          ],
        },
      });
    }
    const status = /0\d{4}R\d{4}-/.test(url) ? basisStatus : originalStatus;
    return status === 200
      ? new Response(/0\d{4}R\d{4}-/.test(url) ? konsolidiert : original, {
          headers: { 'content-type': 'application/zip' },
        })
      : new Response(null, { status });
  });
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});
it('prüft die Erreichbarkeit direkt bei Cellar ohne die weitergeleitete Portalseite', async () => {
  await expect(umgebung().pruefeErreichbarkeit()).resolves.toBeNull();
  expect(io.fetch).toHaveBeenCalledTimes(1);
  const abruf = io.fetch.mock.calls[0];
  if (!abruf) throw new Error('Cellar wurde nicht abgerufen.');
  const url = new URL(abruf[0]);
  expect(url.origin).toBe('https://publications.europa.eu');
  expect(url.pathname).toBe('/webapi/rdf/sparql');
  expect(url.searchParams.get('query')).toBe('ASK{}');
});

it('P4-A4: beschafft alle Dokumenttypen mit kuratiertem Vorrang als unveränderte Bytes ohne GesetzesXML', async () => {
  const bericht = await lauf();
  expect(bericht.teilerfolge).toHaveLength(6);
  expect(bericht.gespeichert).toBe(0);
  expect(formatiereLaufBericht(bericht)).toContain('Teilerfolge: 6');
  expect(dateien.get('konsolidiert/DSGVO')).toEqual(Array.from(konsolidiert));
  expect(dateien.has('herkunft/Gesetz 0')).toBe(false);
  expect([...dateien.keys()].some((k) => k.startsWith('gesetzesxml/'))).toBe(false);
  expect(
    io.invoke.mock.calls.some(([b, args]) => b.endsWith('_loeschen') && args?.art !== 'herkunft'),
  ).toBe(false);
}, 10000);
it.each([404, 406])('zählt fehlendes Original bei HTTP %s nicht als Teilerfolg', async (status) => {
  originalStatus = status;
  const bericht = await lauf(['DSGVO']);
  expect(bericht).toMatchObject({ gespeichert: 1, teilerfolge: [] });
  expect(JSON.parse(String(dateien.get('herkunft/DSGVO')))).toMatchObject({
    ergaenzung: 'nicht-verfuegbar',
  });
});
it('weist den Rückfall auf Originaltext getrennt als Erfolg aus', async () => {
  basisStatus = 404;
  originalStatus = 200;
  const bericht = await lauf(['DSGVO']);
  expect(bericht).toMatchObject({ gespeichert: 1, teilerfolge: [] });
  expect(bericht.zusatzzeilen).toContain('Rückfall auf Originaltext: 1');
  expect(dateien.has('konsolidiert/DSGVO')).toBe(false);
  expect(JSON.parse(String(dateien.get('herkunft/DSGVO')))).toMatchObject({
    fassung: 'original',
    celex: '32016R0679',
  });
});

const alteHerkunft = JSON.stringify({
  basisCelex: '32016R0679',
  fassung: 'konsolidiert',
  celex: '02016R0679-20100101',
  datum: '2010-01-01',
  ergaenzung: 'fehlgeschlagen',
});
it.each([404, 406, 500])(
  'ergänzt bei Original-HTTP %s aus einem nachgewiesenen Alt-Original ohne Teilerfolg',
  async (status) => {
    originalStatus = status;
    dateien.set('herkunft/DSGVO', alteHerkunft);
    dateien.set('original/DSGVO', Array.from(original));
    const bericht = await lauf(['DSGVO']);
    expect(bericht).toMatchObject({ gespeichert: 1, teilerfolge: [] });
    expect(bericht.zusatzzeilen?.join(' ')).toContain('wiederverwendet');
    expect(JSON.parse(String(dateien.get('herkunft/DSGVO')))).toMatchObject({
      ergaenzung: 'ergaenzt',
      originalBasisCelex: '32016R0679',
    });
    await offline();
    expect(dateien.get('gesetzesxml/DSGVO')).toContain('erwaegungsgruendeErgaenzt="true"');
  },
);

// Dateiauftrag wie aus `npm run gesetze` geplant: Gesetze mit Herkunftsangabe ohne GesetzesXML;
// mit `alle` auch Gesetze mit vorhandenem XML (gezielte Neuerzeugung).
async function offline(alle = false) {
  vi.setSystemTime(new Date('2026-10-26T00:00:00Z'));
  const gesetze = (await alleImportindexEintraege('eu'))
    .filter(
      (e) =>
        dateien.has(`herkunft/${e.kurztitel}`) &&
        (alle || !dateien.has(`gesetzesxml/${e.kurztitel}`)),
    )
    .map(({ kurztitel, langtitel, abrufkennung }) => ({ kurztitel, langtitel, abrufkennung }));
  return fuehreGesetzesXMLLaufAus(
    { modus: 'gesetzesxml', normgeber: 'eu', kennung: 'k', gesetze },
    erzeugeTauriGesetzesXMLUmgebung(
      {
        mitMeldungsempfaenger: async () => {
          throw new Error('Kein Teilvorgang in dieser Quellenattrappe');
        },
        gesetzesbezeichnungenFuer: async () => ({ finde: () => undefined }),
        meldeEinschraenkung: () => {},
      },
      'eu',
    ),
  );
}
it('erzeugt alle sechs Dokumenttypen offline reproduzierbar ohne Netz', async () => {
  await lauf();
  const abrufe = io.fetch.mock.calls.length;
  const bericht = await offline();
  expect(bericht.teilerfolge).toHaveLength(6);
  expect(formatiereLaufBericht(bericht)).toContain('Teilerfolge: 6');
  const xml = new Map([...dateien].filter(([k]) => k.startsWith('gesetzesxml/')));
  expect(xml.size).toBe(6);
  for (const key of xml.keys()) dateien.delete(key);
  await offline();
  for (const [key, inhalt] of xml) expect(dateien.get(key)).toEqual(inhalt);
  expect(io.fetch).toHaveBeenCalledTimes(abrufe);
  expect(
    io.invoke.mock.calls.some(([b]) =>
      ['entwicklerlauf_datei_lesen', 'entwicklerlauf_datei_schreiben'].includes(b),
    ),
  ).toBe(false);
}, 10_000);
it.each(['Archiv', 'Herkunft'])(
  'bestätigt nach Abbruch vor der Schreibung von %s keinen gemischten Stand und nimmt wieder auf',
  async (schritt) => {
    const normal = io.invoke.getMockImplementation();
    if (!normal) throw new Error('Dateibefehle fehlen');
    const befehl =
      schritt === 'Archiv'
        ? 'entwicklerlauf_archiv_schreiben'
        : 'entwicklerlauf_arbeitsdatei_schreiben';
    const art = schritt === 'Archiv' ? 'konsolidiert' : 'herkunft';
    io.invoke.mockImplementation(async (b, args) => {
      if (b === befehl && args?.art === art) throw new Error('Abbruch');
      return normal(b, args);
    });
    dateien.set('herkunft/DSGVO', alteHerkunft);
    dateien.set('gesetzesxml/DSGVO', 'Altes GesetzesXML 2010');
    dateien.set('konsolidiert/DSGVO', Array.from(konsolidiert));
    const arbeit = lauf(['DSGVO']);
    const abbruch = expect(arbeit).rejects.toThrow('Abbruch');
    await vi.runAllTimersAsync();
    await abbruch;
    io.invoke.mockImplementation(normal);
    // Ohne Herkunft gilt die Gruppe als unvollständig; GesetzesXML bleibt unberührt.
    expect(dateien.has('herkunft/DSGVO')).toBe(false);
    expect(dateien.get('gesetzesxml/DSGVO')).toBe('Altes GesetzesXML 2010');
    await lauf(['DSGVO']);
    expect(JSON.parse(String(dateien.get('herkunft/DSGVO')))).toMatchObject({
      celex: '02016R0679-20160504',
    });
  },
);
it('ergänzt nach fehlgeschlagenem Neuabruf in a) und b) dieselben Erwägungsgründe', async () => {
  originalStatus = 200;
  await lauf(['DSGVO']);
  await offline();
  originalStatus = 500;
  expect((await lauf(['DSGVO'])).teilerfolge).toHaveLength(0);
  const xml = dateien.get('gesetzesxml/DSGVO');
  const abrufe = io.fetch.mock.calls.length;
  expect((await offline(true)).teilerfolge).toHaveLength(0);
  expect(dateien.get('gesetzesxml/DSGVO')).toEqual(xml);
  expect(xml).toContain('erwaegungsgruendeErgaenzt="true"');
  expect(io.fetch).toHaveBeenCalledTimes(abrufe);
});

it.each([
  { datum: undefined },
  { fassung: 'original' },
  { celex: '02000R0001-20160504' },
  { datum: '2016-02-30', celex: '02016R0679-20160230' },
])(
  'setzt offline nach ungültiger Herkunft %j fort und erhält XML und Quellen',
  async (abweichung) => {
    await lauf(['DSGVO']);
    await offline();
    const text = String(dateien.get('herkunft/DSGVO'));
    const kaputt = JSON.stringify({ ...JSON.parse(text), ...abweichung });
    dateien.set('herkunft/DSGVO', kaputt);
    const archiv = dateien.get('konsolidiert/DSGVO');
    const xml = dateien.get('gesetzesxml/DSGVO');
    const abrufe = io.fetch.mock.calls.length;
    const bericht = await offline(true);
    expect(bericht.fehlgeschlagen).toHaveLength(1);
    expect(bericht.teilerfolge).toHaveLength(0);
    expect(dateien.get('gesetzesxml/DSGVO')).toBe(xml);
    expect(dateien.get('herkunft/DSGVO')).toBe(kaputt);
    expect(dateien.get('konsolidiert/DSGVO')).toEqual(archiv);
    expect(io.fetch).toHaveBeenCalledTimes(abrufe);
  },
);
