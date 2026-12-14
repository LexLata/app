// @vitest-environment jsdom
// erwaegungsgruendeEU.test.ts
// Ergänzung amtlicher Erwägungsgründe mit echten, unveränderten Formex-Archiven.
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { beforeEach, expect, it, vi } from 'vitest';
const io = vi.hoisted(() => ({ fetch: vi.fn(), abschluss: vi.fn(), suche: vi.fn() }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', () => ({
  sucheImImportindex: io.suche,
}));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (original) => ({
  ...(await original<object>()),
  leseGesetz: async () => ({ status: 'fehlt', befunde: [] }),
  ladeGesetzesXML: async () => null,
}));
vi.mock('@/lib/import/intern/importabschluss/importabschluss.index', async (original) => ({
  ...(await original<object>()),
  taggeUndSpeichereGesetzesXML: io.abschluss,
}));
import { importiereVomInternetEU } from './gesetzImportEU';
import { aktualisierungVomInternetEU } from './euAktualisierung';
import { extrahiereFormexZip } from './formexZip';
const daten = [
  ['DSGVO', '32016R0679', '02016R0679-20160504', 173],
  ['DSA', '32022R2065', '02022R2065-20221027', 156],
  ['AI Act', '32024R1689', '02024R1689-20260727', 180],
] as const;
function antwort(celex: string) {
  return new Response(
    new Uint8Array(readFileSync(`src/lib/import/intern/eu/testdaten/formex/${celex}.fmx4`)),
    { headers: { 'content-type': 'application/zip' } },
  );
}
function vorbereiten(basis = '32016R0679', kons = '02016R0679-20160504') {
  const eintrag = { kurztitel: 'DSGVO', langtitel: 'Verordnung', abrufkennung: basis };
  io.suche.mockResolvedValue(eintrag);
  io.fetch
    .mockResolvedValueOnce(
      Response.json({
        results: { bindings: [{ kons: { value: kons }, datum: { value: '2016-05-04' } }] },
      }),
    )
    .mockResolvedValueOnce(antwort(kons));
  return eintrag;
}
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('lexlata.euFassung', 'konsolidiert-mit-erwaegungsgruenden');
  io.abschluss.mockResolvedValue({ art: 'erfolg', gesetz: {} });
});
it.each(daten)(
  'ergänzt %s vor allen Artikeln aus dem amtlichen Original (%s)',
  async (_, basis, kons, anzahl) => {
    const archiv = extrahiereFormexZip(
      new Uint8Array(readFileSync(`src/lib/import/intern/eu/testdaten/formex/${basis}.fmx4`)),
    );
    if ('fehler' in archiv) throw new Error(archiv.fehler);
    expect(
      new DOMParser()
        .parseFromString(archiv.hauptdatei, 'application/xml')
        .getElementsByTagName('CONSID'),
    ).toHaveLength(anzahl);
    const eintrag = vorbereiten(basis, kons);
    io.fetch.mockResolvedValueOnce(antwort(basis));
    expect(await importiereVomInternetEU(eintrag)).toMatchObject({ art: 'erfolg' });
    const xml = io.abschluss.mock.calls[0]![0] as string;
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.querySelectorAll('norm[typ="erwaegungsgrund"]')).toHaveLength(anzahl);
    const elemente = doc.querySelectorAll('gliederung, norm');
    expect(elemente[0]?.textContent).toContain('Erwägungsgründe');
    expect(
      Array.from(
        doc.querySelectorAll('norm[typ="erwaegungsgrund"] > bezeichnung'),
        (e) => e.textContent,
      ),
    ).toEqual(Array.from({ length: anzahl }, (_, i) => `E${i + 1}`));
    expect(xml).toContain('erwaegungsgruendeErgaenzt="true"');
  },
);
it('verwendet die eigenen 31 Erwägungsgründe der Richtlinie ohne Originalabruf', async () => {
  const eintrag = vorbereiten('32004L0038', '02004L0038-20110616');
  await importiereVomInternetEU(eintrag);
  expect(io.fetch).toHaveBeenCalledTimes(2);
  const doc = new DOMParser().parseFromString(io.abschluss.mock.calls[0]![0], 'application/xml');
  expect(doc.querySelectorAll('norm[typ="erwaegungsgrund"]')).toHaveLength(31);
  expect(io.abschluss.mock.calls[0]![0]).not.toContain('erwaegungsgruendeErgaenzt="true"');
});
it.each([404, 406])('übergeht Original-%s beim Erstimport ohne Meldung', async (status) => {
  const eintrag = vorbereiten();
  io.fetch.mockResolvedValueOnce(new Response(null, { status }));
  const melden = vi.fn();
  expect(
    await importiereVomInternetEU(eintrag, undefined, undefined, undefined, melden),
  ).toMatchObject({ art: 'erfolg' });
  expect(melden).not.toHaveBeenCalled();
  expect(io.abschluss.mock.calls[0]![0]).not.toContain('erwaegungsgruendeErgaenzt="true"');
});
it('warnt erst nach erfolgreichem Erstimport bei vorübergehendem Ergänzungsfehler', async () => {
  const eintrag = vorbereiten();
  io.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  const melden = vi.fn();
  io.abschluss.mockImplementation(async () => {
    expect(melden).not.toHaveBeenCalled();
    return { art: 'erfolg', gesetz: {} };
  });
  expect(
    await importiereVomInternetEU(eintrag, undefined, undefined, undefined, melden),
  ).toMatchObject({ art: 'erfolg' });
  expect(melden).toHaveBeenCalledWith(
    expect.objectContaining({
      typ: 'warnung',
      text: expect.stringContaining('Erwägungsgründe konnten nicht geladen werden'),
    }),
  );
});
it.each([404, 406, 500, 'verbindung', 'zip'] as const)(
  'speichert bei Ergänzungsfehler %s keine Aktualisierung einer ergänzten Fassung',
  async (status) => {
    vorbereiten();
    if (status === 'verbindung') io.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    else
      io.fetch.mockResolvedValueOnce(
        status === 'zip'
          ? new Response('kein ZIP', { headers: { 'content-type': 'application/zip' } })
          : new Response(null, { status }),
      );
    const gesetz = {
      kurztitel: 'DSGVO',
      normgeber: 'eu',
      langtitel: '',
      elemente: [],
      hatGliederungsartikel: false,
      fassung: { art: 'konsolidiert' as const, erwaegungsgruendeErgaenzt: true },
    };
    // Fehlendes Original ist fachliche Nichtverfügbarkeit (normaler Abschluss), sonst technischer Fehler.
    expect(await aktualisierungVomInternetEU(gesetz)).toMatchObject(
      status === 404 || status === 406
        ? { art: 'keineUebernahme' }
        : {
            art: 'fehler',
            fehler: { meldung: expect.stringContaining('Bestehende Fassung wurde beibehalten') },
          },
    );
    expect(io.abschluss).not.toHaveBeenCalled();
  },
);

function dsGvoOriginalOhne(muster: RegExp) {
  const dateien = unzipSync(
    new Uint8Array(readFileSync('src/lib/import/intern/eu/testdaten/formex/32016R0679.fmx4')),
  );
  for (const [name, inhalt] of Object.entries(dateien))
    dateien[name] = strToU8(strFromU8(inhalt).replace(muster, ''));
  return new Response(new Uint8Array(zipSync(dateien)), {
    headers: { 'content-type': 'application/zip' },
  });
}
it('übernimmt bei Original nachweislich ohne Erwägungsgründe die reine Konsolidierung ohne Hinweis', async () => {
  const eintrag = vorbereiten();
  io.fetch.mockResolvedValueOnce(dsGvoOriginalOhne(/<GR\.CONSID>[\s\S]*?<\/GR\.CONSID>/g));
  const melden = vi.fn();
  expect(
    await importiereVomInternetEU(eintrag, undefined, undefined, undefined, melden),
  ).toMatchObject({ art: 'erfolg' });
  expect(melden).not.toHaveBeenCalled();
  expect(io.abschluss).toHaveBeenCalledOnce();
  const xml = String(io.abschluss.mock.calls[0]?.[0]);
  expect(xml).not.toContain('erwaegungsgruendeErgaenzt="true"');
  expect(xml).not.toContain('typ="erwaegungsgrund"');
});
it('meldet bei Original ohne Artikel im Haupttext einen Ergänzungsfehler', async () => {
  const eintrag = vorbereiten();
  io.fetch.mockResolvedValueOnce(dsGvoOriginalOhne(/<ARTICLE[\s\S]*?<\/ARTICLE>/g));
  const melden = vi.fn();
  expect(
    await importiereVomInternetEU(eintrag, undefined, undefined, undefined, melden),
  ).toMatchObject({ art: 'erfolg' });
  expect(melden).toHaveBeenCalledWith(
    expect.objectContaining({
      text: expect.stringContaining('Erwägungsgründe konnten nicht geladen werden'),
    }),
  );
});
