// @vitest-environment jsdom
// gesetzImportEU.test.ts
// Fassungsrückfall und Metadaten mit echten portablen Formex-Archiven.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  ladeAlleGesetze: vi.fn(),
  abschluss: vi.fn(),
  banner: vi.fn(),
  suche: vi.fn(),
}));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', () => ({
  sucheImImportindex: mocks.suche,
}));
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeBanner: mocks.banner,
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: mocks.fetch }));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (original) => ({
  ...(await original<object>()),

  leseGesetz: async (referenz: { kurztitel: string; normgeber: string }) => {
    const liste = await mocks.ladeAlleGesetze();
    const gesetz = liste.find(
      (g: { kurztitel: string; normgeber: string }) =>
        g.kurztitel.toLowerCase() === referenz.kurztitel.toLowerCase() &&
        g.normgeber === referenz.normgeber,
    );
    return gesetz ? { status: 'geladen', gesetz, befunde: [] } : { status: 'fehlt', befunde: [] };
  },
  ladeAlleGesetze: mocks.ladeAlleGesetze,
  ladeGesetzesXML: async () => null,
}));
vi.mock('@/lib/import/intern/importabschluss/importabschluss.index', async (original) => ({
  ...(await original<object>()),
  taggeUndSpeichereGesetzesXML: mocks.abschluss,
}));
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import type {
  EuRueckfallErsatz,
  ImportEinzelErgebnis,
} from '@/lib/import/intern/importvertrag.types';
import { importiereVomInternetEU } from './gesetzImportEU';
import { aktualisierungVomInternetEU } from './euAktualisierung';
import { leseAusfertigung } from './euKonvertierung';
import { EUR_LEX_QUELLE } from './cellar';
import * as parser from './formexParser';
import * as erwaegungsgruende from './erwaegungsgruendeEU';
import { extrahiereFormexZip } from './formexZip';
const eintrag = { kurztitel: 'Rom I', langtitel: 'Verordnung', abrufkennung: '32008R0593' };
const zip = new Uint8Array(
  readFileSync('src/lib/import/intern/eu/testdaten/formex/32008R0593.fmx4'),
);
const archivAntwort = () => new Response(zip, { headers: { 'content-type': 'application/zip' } });
const kons = () =>
  Response.json({
    results: {
      bindings: [{ kons: { value: '02008R0593-20250101' }, datum: { value: '2025-01-01' } }],
    },
  });
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  mocks.ladeAlleGesetze.mockResolvedValue([]);
  mocks.abschluss.mockResolvedValue({
    art: 'erfolg',
    gesetz: { kurztitel: 'Rom I', normgeber: 'eu' },
  });
});
it.each([
  ['32008R0593', '32008R0593', '2008-06-17'],
  ['02016R0679-20160504', '32016R0679', '2016-04-27'],
  ['02004L0038-20110616', '32004L0038', '2004-04-29'],
  ['02016E%2FTXT-20250315', '12016E/TXT', ''],
  ['02016M%2FTXT-20250315', '12016M/TXT', ''],
  ['12016P%2FTXT', '12016P/TXT', ''],
])('liest Ausfertigung aus %s', (datei, basis, datum) => {
  const archiv = extrahiereFormexZip(
    new Uint8Array(readFileSync(`src/lib/import/intern/eu/testdaten/formex/${datei}.fmx4`)),
  );
  if ('fehler' in archiv) throw new Error(archiv.fehler);
  expect(leseAusfertigung(archiv.docXml, basis)).toBe(datum);
});
it('importiert Original nach Konsolidierungs-404 mit tatsächlich verwendeten Metadaten', async () => {
  mocks.fetch
    .mockResolvedValueOnce(kons())
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(archivAntwort());
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({ art: 'erfolg' });
  const xml = mocks.abschluss.mock.calls[0]![0];
  expect(xml).toContain('<ausfertigung>2008-06-17</ausfertigung>');
  expect(EUR_LEX_QUELLE).toBe('EUR-Lex');
  expect(xml).toContain(
    `<datenquelle name="${EUR_LEX_QUELLE}" url="https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:32008R0593"/>`,
  );
  expect(xml).toContain('<normgeber>eu</normgeber>');
  expect(xml).toContain('CELEX:32008R0593');
  expect(xml).toContain('<fassung art="original"/>');
  mocks.ladeAlleGesetze.mockResolvedValue([{ kurztitel: 'Rom I', normgeber: 'eu' }]);
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({
    fehler: { grund: 'bereitsVorhanden', meldung: 'Rom I ist bereits auf dem Gerät.' },
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(3);
});
it('fällt vom fehlenden Original einmal auf Konsolidierung zurück', async () => {
  mocks.fetch
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(kons())
    .mockResolvedValueOnce(archivAntwort());
  expect(
    await importiereVomInternetEU(eintrag, undefined, undefined, undefined, undefined, 'original'),
  ).toMatchObject({ art: 'erfolg' });
  const xml = mocks.abschluss.mock.calls[0]![0];
  expect(xml).toContain('CELEX:02008R0593-20250101');
  expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
});
it('ersetzt einen Fassungsrückfall vor dem Speichern, bei gewünschter Fassung nicht', async () => {
  const ersatzErgebnis = {
    art: 'erfolg',
    gesetz: { kurztitel: 'Rom I', normgeber: 'eu' },
  } as const;
  const ersatz = vi.fn().mockResolvedValue({ ergebnis: ersatzErgebnis, nichtBeschaffbar: [] });
  mocks.fetch
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(kons())
    .mockResolvedValueOnce(archivAntwort());
  expect(
    await importiereVomInternetEU(
      eintrag,
      undefined,
      undefined,
      undefined,
      undefined,
      'original',
      ersatz,
    ),
  ).toBe(ersatzErgebnis);
  // Der Ersatz erhält den tatsächlichen Fassungsstand der beschafften Direktfassung
  // (Konsolidierung mit eigenen Erwägungsgründen).
  expect(ersatz).toHaveBeenCalledWith(
    expect.objectContaining({
      fassung: 'konsolidiert-mit-erwaegungsgruenden',
      erwaegungsgruendeErgaenzt: false,
      stichtag: '2025-01-01',
    }),
    [],
  );
  expect(mocks.abschluss).not.toHaveBeenCalled();

  ersatz.mockReset().mockResolvedValue({ nichtBeschaffbar: [] });
  mocks.fetch
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(kons())
    .mockResolvedValueOnce(archivAntwort());
  expect(
    await importiereVomInternetEU(
      eintrag,
      undefined,
      undefined,
      undefined,
      undefined,
      'original',
      ersatz,
    ),
  ).toMatchObject({ art: 'erfolg' });
  expect(ersatz).toHaveBeenCalledTimes(1);
  expect(mocks.abschluss).toHaveBeenCalledTimes(1);

  ersatz.mockReset();
  mocks.fetch.mockResolvedValueOnce(archivAntwort());
  await importiereVomInternetEU(
    eintrag,
    undefined,
    undefined,
    undefined,
    undefined,
    'original',
    ersatz,
  );
  expect(ersatz).not.toHaveBeenCalled();
});
it('beendet zwei fehlende Fassungen ohne Schleife', async () => {
  mocks.fetch
    .mockResolvedValueOnce(kons())
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({
    fehler: { grund: 'nichtVerfuegbar' },
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(3);
});
it('lädt ohne Konsolidierung direkt das Original', async () => {
  mocks.fetch
    .mockResolvedValueOnce(Response.json({ results: { bindings: [] } }))
    .mockResolvedValueOnce(archivAntwort());
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({ art: 'erfolg' });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
});
it('wechselt bei Verbindungsfehler nicht die Fassung', async () => {
  mocks.fetch.mockResolvedValueOnce(kons()).mockRejectedValueOnce(new TypeError('Failed to fetch'));
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({
    fehler: {
      grund: 'keineVerbindung',
      meldung: 'Keine Verbindung zu publications.europa.eu möglich. Bitte später erneut versuchen.',
    },
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
});

it.each(['original', 'konsolidiert'])(
  'verwendet die gespeicherte Fassungswahl %s',
  async (fassung) => {
    localStorage.setItem('lexlata.euFassung', fassung);
    if (fassung === 'konsolidiert') mocks.fetch.mockResolvedValueOnce(kons());
    mocks.fetch.mockResolvedValueOnce(archivAntwort());
    expect(await importiereVomInternetEU(eintrag)).toMatchObject({ art: 'erfolg' });
    expect(mocks.fetch.mock.calls.at(-1)![0]).toContain(
      fassung === 'original' ? '32008R0593' : '02008R0593-20250101',
    );
  },
);

it.each([404, 406])(
  'meldet nach Konsolidierungs-%s genau einmal die nicht geladene konsolidierte Fassung',
  async (status) => {
    const meldung = vi.fn();
    mocks.fetch
      .mockResolvedValueOnce(kons())
      .mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValueOnce(archivAntwort());
    mocks.abschluss.mockImplementation(async () => {
      expect(meldung).not.toHaveBeenCalled();
      return { art: 'erfolg', gesetz: { kurztitel: 'Rom I', normgeber: 'eu' } };
    });
    expect(
      await importiereVomInternetEU(eintrag, undefined, undefined, undefined, meldung),
    ).toMatchObject({ art: 'erfolg' });
    expect(meldung).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        typ: 'warnung',
        grund: 'euKonsolidierteFassungNichtGeladen',
        betroffen: 'Rom I',
      }),
    );
    expect(mocks.abschluss.mock.calls[0]![0]).toContain('<fassung art="original"/>');
    expect(mocks.banner).not.toHaveBeenCalled();
  },
);
it.each([404, 406])(
  'übernimmt nach Original-%s die Konsolidierung ohne Fassungshinweis',
  async (status) => {
    mocks.fetch
      .mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValueOnce(kons())
      .mockResolvedValueOnce(archivAntwort());
    expect(
      await importiereVomInternetEU(
        eintrag,
        undefined,
        undefined,
        undefined,
        undefined,
        'original',
      ),
    ).toMatchObject({ art: 'erfolg' });
    // Ein nicht angebotener Originaltext ist reguläre Nichtverfügbarkeit.
    expect(mocks.abschluss.mock.calls[0]![0]).toContain(
      '<fassung art="konsolidiert" stichtag="2025-01-01"/>',
    );
    expect(mocks.banner).not.toHaveBeenCalled();
  },
);
it('meldet weder fehlende Konsolidierung noch einen erfolglosen Ersatzimport', async () => {
  mocks.fetch
    .mockResolvedValueOnce(Response.json({ results: { bindings: [] } }))
    .mockResolvedValueOnce(archivAntwort());
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({ art: 'erfolg' });
  expect(mocks.abschluss.mock.calls[0]![0]).toContain('<fassung art="original"/>');
  expect(mocks.banner).not.toHaveBeenCalled();
  mocks.fetch
    .mockResolvedValueOnce(kons())
    .mockResolvedValueOnce(new Response(null, { status: 406 }))
    .mockResolvedValueOnce(archivAntwort());
  mocks.abschluss.mockResolvedValueOnce({
    art: 'fehler',
    fehler: { grund: 'speichern', meldung: 'Speichern fehlgeschlagen' },
  });
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({ art: 'fehler' });
  expect(mocks.banner).not.toHaveBeenCalled();
});
it.each([404, 406])('beendet zwei nicht verfügbare Fassungen (%s) ohne Banner', async (status) => {
  mocks.fetch
    .mockResolvedValueOnce(kons())
    .mockResolvedValueOnce(new Response(null, { status }))
    .mockResolvedValueOnce(new Response(null, { status }));
  expect(await importiereVomInternetEU(eintrag)).toMatchObject({
    fehler: { grund: 'nichtVerfuegbar' },
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(3);
  expect(mocks.banner).not.toHaveBeenCalled();
});
it.each([500, 503])(
  'wechselt bei Serverfehler %s nicht die Fassung und meldet keinen Erfolg',
  async (status) => {
    mocks.fetch.mockResolvedValueOnce(kons()).mockResolvedValueOnce(new Response(null, { status }));
    expect(await importiereVomInternetEU(eintrag)).toMatchObject({ fehler: { grund: 'download' } });
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.banner).not.toHaveBeenCalled();
  },
);
it('meldet bei unveränderter Fassung keinen Fassungsbanner', async () => {
  mocks.fetch.mockResolvedValueOnce(kons()).mockResolvedValueOnce(archivAntwort());
  await importiereVomInternetEU(eintrag);
  expect(mocks.banner).not.toHaveBeenCalled();
});

it.each(['entpacken', 'format'] as const)(
  'wechselt bei %s-Fehler nicht und meldet keinen Fassungswechsel',
  async (grund) => {
    const parse =
      grund === 'format'
        ? vi.spyOn(parser, 'parseFormex').mockReturnValue({ fehler: 'Parserfehler' })
        : undefined;
    try {
      mocks.fetch
        .mockResolvedValueOnce(kons())
        .mockResolvedValueOnce(
          grund === 'format'
            ? archivAntwort()
            : new Response('kein ZIP', { headers: { 'content-type': 'application/zip' } }),
        );
      expect(await importiereVomInternetEU(eintrag)).toMatchObject({ fehler: { grund } });
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
      expect(mocks.abschluss).not.toHaveBeenCalled();
      expect(mocks.banner).not.toHaveBeenCalled();
    } finally {
      parse?.mockRestore();
    }
  },
);

it('aktualisiert über den EU-Index und reicht den Bestand an den gemeinsamen Abschluss', async () => {
  const gesetz = {
    kurztitel: 'Rom I',
    normgeber: 'eu',
    langtitel: 'Verordnung',
    elemente: [],
    hatGliederungsartikel: false,
  };
  mocks.suche.mockResolvedValue(eintrag);
  localStorage.setItem('lexlata.euFassung', 'original');
  mocks.fetch.mockResolvedValueOnce(archivAntwort());
  mocks.abschluss.mockResolvedValueOnce({ art: 'erfolg', gesetz, kategorie: 'unveraendert' });
  expect(await aktualisierungVomInternetEU(gesetz)).toMatchObject({ kategorie: 'unveraendert' });
  expect(mocks.suche).toHaveBeenCalledWith('eu', 'Rom I');
  expect(mocks.abschluss.mock.calls[0]!.slice(5, 7)).toEqual([true, gesetz]);
  expect(mocks.ladeAlleGesetze).not.toHaveBeenCalled();
});
it('meldet fehlenden Indexeintrag und Verbindungsfehler bei Aktualisierung', async () => {
  const gesetz = {
    kurztitel: 'Rom I',
    normgeber: 'eu',
    langtitel: 'Verordnung',
    elemente: [],
    hatGliederungsartikel: false,
  };
  mocks.suche.mockResolvedValueOnce(null);
  expect(await aktualisierungVomInternetEU(gesetz)).toMatchObject({
    fehler: { grund: 'nichtImIndex' },
  });
  mocks.suche.mockResolvedValueOnce(eintrag);
  mocks.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  expect(await aktualisierungVomInternetEU(gesetz)).toMatchObject({
    fehler: { grund: 'keineVerbindung' },
  });
});

// Bestehende Szenarioattrappe des früheren Sammelwegs nur im Testzugang.
vi.mock('@/test/tabs/gesetzSpeicherTestzugang', async (original) => ({
  ...(await original<typeof import('@/test/tabs/gesetzSpeicherTestzugang')>()),
  ladeAlleGesetze: mocks.ladeAlleGesetze,
}));

const bestandMit = (fassung?: {
  art: 'original' | 'konsolidiert';
  stichtag?: string;
  erwaegungsgruendeErgaenzt?: true;
}) => ({
  kurztitel: 'DSGVO',
  normgeber: 'eu',
  langtitel: 'Verordnung',
  elemente: [],
  hatGliederungsartikel: false,
  fassung,
});
const konsVom = (datum: string) =>
  Response.json({
    results: {
      bindings: [
        { kons: { value: `02016R0679-${datum.replaceAll('-', '')}` }, datum: { value: datum } },
      ],
    },
  });
const fehlt = () => new Response(null, { status: 404 });
const dsgvo = { kurztitel: 'DSGVO', langtitel: 'Verordnung', abrufkennung: '32016R0679' };
const formex = (datei: string) => () =>
  new Response(
    new Uint8Array(readFileSync(`src/lib/import/intern/eu/testdaten/formex/${datei}.fmx4`)),
    {
      headers: { 'content-type': 'application/zip' },
    },
  );
const konsArchiv = formex('02016R0679-20160504');
const originalArchiv = formex('32016R0679');
const konsStand = () => konsVom('2025-01-01');
async function aktualisiere(
  bestand: ReturnType<typeof bestandMit>,
  gewuenscht: string,
  ...antworten: (() => Response)[]
) {
  localStorage.setItem('lexlata.euFassung', gewuenscht);
  mocks.suche.mockResolvedValue(dsgvo);
  for (const antwort of antworten) mocks.fetch.mockResolvedValueOnce(antwort());
  mocks.abschluss.mockResolvedValue({ art: 'erfolg', gesetz: bestand, kategorie: 'aktualisiert' });
  return aktualisierungVomInternetEU(bestand);
}

const leer = () => Response.json({ results: { bindings: [] } });
const stoerung = () => new Response(null, { status: 503 });
async function aktualisiereMitMeldungen(
  bestand: ReturnType<typeof bestandMit>,
  gewuenscht: string,
  antworten: (() => Response)[],
  signal?: AbortSignal,
) {
  const meldungen = vi.fn();
  localStorage.setItem('lexlata.euFassung', gewuenscht);
  mocks.suche.mockResolvedValue(dsgvo);
  for (const antwort of antworten) mocks.fetch.mockResolvedValueOnce(antwort());
  mocks.abschluss.mockResolvedValue({ art: 'erfolg', gesetz: bestand, kategorie: 'aktualisiert' });
  const ergebnis = await aktualisierungVomInternetEU(
    bestand,
    undefined,
    undefined,
    meldungen,
    signal,
  );
  return { ergebnis, meldungen };
}
const hinweise = (meldungen: ReturnType<typeof vi.fn>): { typ: string; text: string }[] =>
  meldungen.mock.calls.map(([m]) => m).filter((m) => String(m?.text).includes('Erwägungsgründe'));
const einstellungssatz =
  'In den Einstellungen unter „Fassung bei Import und Aktualisierung“ kann die Fassung ohne Erwägungsgründe gewählt werden.';

describe('P2-A6: installierte KE und fachlich nicht übernehmbare Angebote', () => {
  it('behält KE bei nur neuerer reiner K mit genau einem Hinweis statt Fehler', async () => {
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'konsolidiert', stichtag: '2024-01-01', erwaegungsgruendeErgaenzt: true }),
      'konsolidiert-mit-erwaegungsgruenden',
      [konsStand, konsArchiv, fehlt],
    );
    expect(ergebnis).toEqual({ art: 'keineUebernahme' });
    expect(mocks.abschluss).not.toHaveBeenCalled();
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(hinweise(meldungen)).toEqual([
      expect.objectContaining({
        typ: 'info',
        text: `DSGVO: Die neuere konsolidierte Fassung vom 01.01.2025 konnte nicht um Erwägungsgründe ergänzt werden. Die installierte Fassung wurde beibehalten. ${einstellungssatz}`,
      }),
    ]);
  });

  it('P2-A8: gibt den Hinweis bei wiederholter Prüfung erneut aus', async () => {
    const bestand = bestandMit({
      art: 'konsolidiert',
      stichtag: '2024-01-01',
      erwaegungsgruendeErgaenzt: true,
    });
    const antworten = [konsStand, konsArchiv, fehlt];
    const wunsch = 'konsolidiert-mit-erwaegungsgruenden';
    const erste = await aktualisiereMitMeldungen(bestand, wunsch, antworten);
    const zweite = await aktualisiereMitMeldungen(bestand, wunsch, antworten);
    expect(hinweise(erste.meldungen)).toHaveLength(1);
    expect(hinweise(zweite.meldungen)).toHaveLength(1);
  });

  it.each([
    ['gleich alter', konsStand],
    ['älterer', () => konsVom('2024-06-01')],
  ])('schließt bei %s reiner K normal ohne Blockade ab', async (_, stand) => {
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'konsolidiert', stichtag: '2025-01-01', erwaegungsgruendeErgaenzt: true }),
      'konsolidiert-mit-erwaegungsgruenden',
      [stand, konsArchiv, fehlt],
    );
    expect(ergebnis).toEqual({ art: 'keineUebernahme' });
    expect(mocks.abschluss).not.toHaveBeenCalled();
    expect(meldungen).not.toHaveBeenCalled();
  });

  it('schließt ohne verfügbare Fassung normal ab', async () => {
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'konsolidiert', stichtag: '2025-01-01', erwaegungsgruendeErgaenzt: true }),
      'konsolidiert-mit-erwaegungsgruenden',
      [leer],
    );
    expect(ergebnis).toEqual({ art: 'keineUebernahme' });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(meldungen).not.toHaveBeenCalled();
  });

  it('fragt bei installiertem und gewünschtem Original keine Konsolidierung ab', async () => {
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'original' }),
      'original',
      [fehlt, konsStand, konsArchiv],
    );
    expect(ergebnis).toEqual({ art: 'keineUebernahme' });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.abschluss).not.toHaveBeenCalled();
    expect(meldungen).not.toHaveBeenCalled();
  });

  it('wechselt bei unbekannter installierter Art nur zur gewünschten Fassung', async () => {
    const mit = await aktualisiereMitMeldungen(bestandMit(), 'original', [originalArchiv]);
    expect(mit.ergebnis).toMatchObject({ art: 'erfolg' });
    expect(mocks.abschluss.mock.calls[0]?.[0]).toContain('<fassung art="original"/>');
    mocks.abschluss.mockClear();
    mocks.fetch.mockReset();
    const ohne = await aktualisiereMitMeldungen(bestandMit(), 'original', [
      fehlt,
      konsStand,
      konsArchiv,
    ]);
    expect(ohne.ergebnis).toEqual({ art: 'keineUebernahme' });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});

it('prüft den gewünschten installierten Originaltext regulär', async () => {
  expect(
    await aktualisiere(bestandMit({ art: 'original' }), 'original', originalArchiv),
  ).toMatchObject({ art: 'erfolg' });
  expect(mocks.abschluss).toHaveBeenCalledOnce();
});

it('bevorzugt die gewünschte Fassung auch bei jüngerem Stichtag der installierten Fassung', async () => {
  const ergebnis = await aktualisiere(
    bestandMit({ art: 'konsolidiert', stichtag: '2026-01-01', erwaegungsgruendeErgaenzt: true }),
    'konsolidiert',
    konsStand,
    konsArchiv,
  );
  expect(ergebnis).toMatchObject({ art: 'erfolg' });
  expect(mocks.abschluss.mock.calls[0]?.[0]).toContain(
    '<fassung art="konsolidiert" stichtag="2025-01-01"/>',
  );
});

it('aktualisiert ohne verfügbare Wunschfassung nur die installierte Fassungsart', async () => {
  expect(
    await aktualisiere(
      bestandMit({ art: 'original' }),
      'konsolidiert',
      konsStand,
      fehlt,
      originalArchiv,
    ),
  ).toMatchObject({ art: 'erfolg' });
  expect(mocks.abschluss.mock.calls[0]?.[0]).toContain('<fassung art="original"/>');
  mocks.abschluss.mockClear();
  expect(
    await aktualisiere(
      bestandMit({ art: 'konsolidiert', stichtag: '2025-01-01', erwaegungsgruendeErgaenzt: true }),
      'original',
      fehlt,
      konsStand,
      konsArchiv,
    ),
  ).toEqual({ art: 'keineUebernahme' });
  // KE installiert, O gewünscht und fehlend: nur KE versucht; das fehlende O nicht erneut angefragt.
  expect(mocks.fetch).toHaveBeenCalledTimes(6);
  expect(mocks.abschluss).not.toHaveBeenCalled();
});

it('übernimmt ohne Fassungswechsel keine ältere Konsolidierung', async () => {
  const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
    bestandMit({ art: 'konsolidiert', stichtag: '2025-06-01' }),
    'original',
    [fehlt, konsStand, konsArchiv],
  );
  expect(ergebnis).toEqual({ art: 'keineUebernahme' });
  expect(mocks.abschluss).not.toHaveBeenCalled();
  expect(meldungen).not.toHaveBeenCalled();
});

describe('P2-A4: installiertes Original, Wunsch mit Erwägungsgründen', () => {
  it('prüft bei gescheiterter Ergänzung das bereits geladene Original mit genau einem Hinweis', async () => {
    vi.spyOn(erwaegungsgruende, 'extrahiereEuErwaegungsgruende').mockReturnValue({
      fehler: { grund: 'format', meldung: 'Unlesbar.' },
    });
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'original' }),
      'konsolidiert-mit-erwaegungsgruenden',
      [konsStand, konsArchiv, originalArchiv],
    );
    expect(ergebnis).toMatchObject({ art: 'erfolg' });
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.abschluss).toHaveBeenCalledOnce();
    expect(mocks.abschluss.mock.calls[0]?.[0]).toContain('<fassung art="original"/>');
    expect(hinweise(meldungen)).toEqual([
      expect.objectContaining({
        typ: 'info',
        text: `DSGVO: Eine konsolidierte Fassung vom 01.01.2025 ist verfügbar, konnte jedoch nicht um Erwägungsgründe ergänzt werden. Der Originaltext wurde aktualisiert. ${einstellungssatz}`,
      }),
    ]);
  });

  it('behält das nicht verfügbare Original ohne bestätigte Prüfung; Hinweis bei verfügbarer K', async () => {
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'original' }),
      'konsolidiert-mit-erwaegungsgruenden',
      [konsStand, konsArchiv, fehlt],
    );
    expect(ergebnis).toEqual({ art: 'keineUebernahme' });
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.abschluss).not.toHaveBeenCalled();
    expect(hinweise(meldungen)).toEqual([
      expect.objectContaining({
        text: expect.stringContaining('Der Originaltext wurde beibehalten.'),
      }),
    ]);
  });

  it('meldet einen technischen Originalfehler als Fehler ohne Hinweis und ohne erneuten Abruf', async () => {
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'original' }),
      'konsolidiert-mit-erwaegungsgruenden',
      [konsStand, konsArchiv, stoerung, originalArchiv],
    );
    expect(ergebnis).toMatchObject({ art: 'fehler' });
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.abschluss).not.toHaveBeenCalled();
    expect(meldungen).not.toHaveBeenCalled();
  });

  it('prüft ohne Konsolidierung das Original ohne Fassungsblockadehinweis', async () => {
    const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'original' }),
      'konsolidiert-mit-erwaegungsgruenden',
      [leer, originalArchiv],
    );
    expect(ergebnis).toMatchObject({ art: 'erfolg' });
    expect(mocks.abschluss.mock.calls[0]?.[0]).toContain('<fassung art="original"/>');
    expect(hinweise(meldungen)).toEqual([]);
  });
});

describe('P2-A5: installierte K, Wunsch mit Erwägungsgründen', () => {
  it.each([
    ['technisch gescheitert', stoerung],
    ['nicht vorhanden', fehlt],
  ])(
    'übernimmt bei Ergänzung %s die neuere K regulär ohne Hinweis und Fehler',
    async (_, original) => {
      const { ergebnis, meldungen } = await aktualisiereMitMeldungen(
        bestandMit({ art: 'konsolidiert', stichtag: '2024-01-01' }),
        'konsolidiert-mit-erwaegungsgruenden',
        [konsStand, konsArchiv, original],
      );
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      // Die bereits geladene K wird wiederverwendet.
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
      expect(mocks.abschluss.mock.calls[0]?.[0]).toContain(
        '<fassung art="konsolidiert" stichtag="2025-01-01"/>',
      );
      expect(meldungen).not.toHaveBeenCalled();
    },
  );
});

describe('P2-A7: technische Fehler, Abbruch und Speicherfehler', () => {
  it('prüft nach technisch gescheiterter Wunschbeschaffung die installierte Art ohne Wunschfehler', async () => {
    const { ergebnis } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'original' }),
      'konsolidiert-mit-erwaegungsgruenden',
      [stoerung, originalArchiv],
    );
    expect(ergebnis).toMatchObject({ art: 'erfolg' });
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it('meldet einen Fehler, wenn auch die erforderliche Prüfung technisch scheitert', async () => {
    const { ergebnis } = await aktualisiereMitMeldungen(
      bestandMit({ art: 'original' }),
      'konsolidiert-mit-erwaegungsgruenden',
      [stoerung, stoerung],
    );
    expect(ergebnis).toMatchObject({ art: 'fehler' });
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.abschluss).not.toHaveBeenCalled();
  });

  it('schreibt nach Abbruch nicht', async () => {
    const abbruch = new AbortController();
    mocks.fetch.mockImplementationOnce(async () => {
      abbruch.abort();
      return originalArchiv();
    });
    await expect(
      aktualisiereMitMeldungen(bestandMit({ art: 'original' }), 'original', [], abbruch.signal),
    ).rejects.toThrow();
    expect(mocks.abschluss).not.toHaveBeenCalled();
  });

  it('wählt nach Speicherfehler keinen Ersatz', async () => {
    localStorage.setItem('lexlata.euFassung', 'konsolidiert');
    mocks.suche.mockResolvedValue(dsgvo);
    for (const antwort of [konsStand, konsArchiv, originalArchiv])
      mocks.fetch.mockResolvedValueOnce(antwort());
    const fehler = { art: 'fehler', fehler: { grund: 'speichern', meldung: 'Speicherfehler.' } };
    mocks.abschluss.mockResolvedValue(fehler);
    expect(await aktualisierungVomInternetEU(bestandMit({ art: 'original' }))).toBe(fehler);
    expect(mocks.abschluss).toHaveBeenCalledOnce();
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });
});

describe('Phase 1 P1-A2/P1-A3: Direktimport nach der Erstimport-Rangfolge', () => {
  const KE = 'konsolidiert-mit-erwaegungsgruenden' as const;
  const server = () => new Response(null, { status: 500 });
  async function importiere(
    gewuenscht: EuFassung,
    antworten: (() => Response)[],
    eintragWahl: typeof dsgvo = dsgvo,
  ) {
    const meldungen = vi.fn();
    for (const antwort of antworten) mocks.fetch.mockResolvedValueOnce(antwort());
    const ergebnis = await importiereVomInternetEU(
      eintragWahl,
      undefined,
      undefined,
      undefined,
      meldungen,
      gewuenscht,
    );
    const xml: string | undefined = mocks.abschluss.mock.calls[0]?.[0];
    return { ergebnis, meldungen, xml };
  }
  const originalAbrufe = () =>
    mocks.fetch.mock.calls.filter(([url]) => String(url).endsWith('/celex/32016R0679'));
  const warnungen = (meldungen: ReturnType<typeof vi.fn>) =>
    meldungen.mock.calls.map(([m]) => m).filter((m) => m?.typ === 'warnung');

  describe('Wunsch Original: Original → kombinierte → reine Konsolidierung', () => {
    it('übernimmt das verfügbare Original ohne Konsolidierungsabfrage', async () => {
      const { ergebnis, xml } = await importiere('original', [originalArchiv]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="original"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('übernimmt nach fehlendem Original eine Konsolidierung mit eigenen Erwägungsgründen', async () => {
      const { ergebnis, xml } = await importiere('original', [fehlt, kons, archivAntwort], eintrag);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
      expect(xml).toContain('Erwägungsgründe');
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
    });

    it('übernimmt ohne mögliche Ergänzung die reine Konsolidierung ohne erneute Originalanfrage', async () => {
      const { ergebnis, xml, meldungen } = await importiere('original', [
        fehlt,
        konsStand,
        konsArchiv,
      ]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
      expect(originalAbrufe()).toHaveLength(1);
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
      expect(warnungen(meldungen)).toEqual([]);
    });

    it('wechselt bei technischem Originalfehler nicht auf eine Konsolidierung', async () => {
      const { ergebnis } = await importiere('original', [server]);
      expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { grund: 'download' } });
      expect(mocks.fetch).toHaveBeenCalledTimes(1);
      expect(mocks.abschluss).not.toHaveBeenCalled();
    });

    it('legt die Quellabrufzeit der tatsächlich verwendeten Konsolidierung zugrunde', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
        mocks.fetch.mockImplementationOnce(async () => {
          vi.setSystemTime(new Date('2026-12-16T10:05:00Z'));
          return fehlt();
        });
        const { ergebnis } = await importiere('original', [konsStand, konsArchiv]);
        expect(ergebnis).toMatchObject({ art: 'erfolg' });
        expect(mocks.abschluss.mock.calls[0]?.[2]).toEqual(new Date('2026-12-16T10:05:00Z'));
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('Wunsch mit Erwägungsgründen: kombinierte → reine Konsolidierung → Original', () => {
    it('ergänzt die Konsolidierung aus dem Original (Wunsch erfüllt)', async () => {
      const { ergebnis, xml, meldungen } = await importiere(KE, [
        konsStand,
        konsArchiv,
        originalArchiv,
      ]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain(
        '<fassung art="konsolidiert" stichtag="2025-01-01" erwaegungsgruendeErgaenzt="true"/>',
      );
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
      expect(meldungen).not.toHaveBeenCalled();
    });

    it('fragt bei eigenen Erwägungsgründen der Konsolidierung kein Original an', async () => {
      const { ergebnis, xml } = await importiere(KE, [kons, archivAntwort], eintrag);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });

    it('behält bei nicht verfügbarem Original die reine Konsolidierung ohne Warnung', async () => {
      const { ergebnis, xml, meldungen } = await importiere(KE, [konsStand, konsArchiv, fehlt]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
      expect(warnungen(meldungen)).toEqual([]);
    });

    it('behält bei Ergänzungsfehler die reine Konsolidierung und warnt einmal', async () => {
      const { ergebnis, xml, meldungen } = await importiere(KE, [konsStand, konsArchiv, server]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
      expect(warnungen(meldungen)).toEqual([
        expect.objectContaining({ grund: 'euOhneErwaegungsgruende' }),
      ]);
    });

    it('übernimmt ohne Konsolidierung das Original', async () => {
      const { ergebnis, xml } = await importiere(KE, [leer, originalArchiv]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="original"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });

    it('meldet einen technischen Konsolidierungsfehler ohne Fassungswechsel', async () => {
      const { ergebnis } = await importiere(KE, [stoerung]);
      expect(ergebnis).toMatchObject({ art: 'fehler' });
      expect(mocks.fetch).toHaveBeenCalledTimes(1);
      expect(mocks.abschluss).not.toHaveBeenCalled();
    });
  });

  describe('Wunsch konsolidiert: reine → kombinierte Konsolidierung → Original', () => {
    it('übernimmt die reine Konsolidierung ohne Ergänzung oder Gegenfassungsanfrage', async () => {
      const { ergebnis, xml } = await importiere('konsolidiert', [konsStand, konsArchiv]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });

    it('fällt bei nicht verfügbarer Konsolidierung einmal auf das Original zurück', async () => {
      const { ergebnis, xml } = await importiere('konsolidiert', [
        konsStand,
        fehlt,
        originalArchiv,
      ]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="original"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
    });

    it('beendet ohne jede verfügbare Fassung mit Nichtverfügbarkeit', async () => {
      const { ergebnis } = await importiere('konsolidiert', [leer, fehlt]);
      expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { grund: 'nichtVerfuegbar' } });
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });
  });

  it('hält den zu Beginn bestimmten Fassungswunsch trotz Einstellungsänderung fest', async () => {
    localStorage.setItem('lexlata.euFassung', 'original');
    mocks.fetch.mockImplementationOnce(async () => {
      localStorage.setItem('lexlata.euFassung', 'konsolidiert');
      return fehlt();
    });
    for (const antwort of [konsStand, konsArchiv]) mocks.fetch.mockResolvedValueOnce(antwort());
    expect(await importiereVomInternetEU(dsgvo)).toMatchObject({ art: 'erfolg' });
    // Rangfolge „original“ bleibt maßgeblich: kein weiterer Abruf; der nicht angebotene
    // Originaltext ist kein Hinweisanlass.
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.abschluss.mock.calls[0]![0]).toContain('<fassung art="konsolidiert"');
    expect(mocks.banner).not.toHaveBeenCalled();
  });
});

describe('Phase 3: fassungsbezogene Importhinweise im Direktweg', () => {
  const KE = 'konsolidiert-mit-erwaegungsgruenden' as const;
  async function importiere(
    gewuenscht: EuFassung,
    antworten: (() => Response)[],
    ersatz?: EuRueckfallErsatz,
    eintragWahl: typeof dsgvo = dsgvo,
  ) {
    const meldungen: AktionsMeldung[] = [];
    for (const antwort of antworten) mocks.fetch.mockResolvedValueOnce(antwort());
    const ergebnis = await importiereVomInternetEU(
      eintragWahl,
      undefined,
      undefined,
      undefined,
      (m) => meldungen.push(m),
      gewuenscht,
      ersatz,
    );
    return { ergebnis, meldungen, xml: String(mocks.abschluss.mock.calls[0]?.[0] ?? '') };
  }

  it('P3-A1: ohne bekannte Konsolidierung Originaltext ohne Hinweis', async () => {
    const { ergebnis, meldungen, xml } = await importiere(KE, [leer, originalArchiv]);
    expect(ergebnis).toMatchObject({ art: 'erfolg' });
    expect(xml).toContain('<fassung art="original"/>');
    expect(meldungen).toEqual([]);
  });

  it('P3-A2: Original ohne lesbare Erwägungsgründe -> reine Konsolidierung ohne Hinweis und ohne Zusatzabruf', async () => {
    const leerExtrahiert = vi
      .spyOn(erwaegungsgruende, 'extrahiereEuErwaegungsgruende')
      .mockReturnValue({ normen: [] });
    try {
      const { ergebnis, meldungen, xml } = await importiere(KE, [
        konsStand,
        konsArchiv,
        originalArchiv,
      ]);
      expect(ergebnis).toMatchObject({ art: 'erfolg' });
      expect(xml).toContain('<fassung art="konsolidiert" stichtag="2025-01-01"/>');
      expect(mocks.fetch).toHaveBeenCalledTimes(3);
      expect(meldungen).toEqual([]);
    } finally {
      leerExtrahiert.mockRestore();
    }
  });

  it('P3-A3: bekannte, nicht ladbare Konsolidierung -> genau ein Hinweis mit Folgen', async () => {
    const { meldungen, xml } = await importiere('konsolidiert', [konsStand, fehlt, originalArchiv]);
    expect(xml).toContain('<fassung art="original"/>');
    expect(meldungen).toEqual([
      {
        typ: 'warnung',
        art: 'hinweis',
        anlass: 'import',
        aenderungsstand: 'vollstaendig',
        grund: 'euKonsolidierteFassungNichtGeladen',
        betroffen: 'DSGVO',
        detail: 'Die konsolidierte Fassung konnte nicht geladen werden.',
        text: 'DSGVO: Die konsolidierte Fassung konnte nicht geladen werden. Importiert wurde der Originaltext; spätere Änderungen können fehlen.',
      },
    ]);
  });

  it('P3-A3: Ergänzungsfehler und erfolgloser Datenbankersatz -> ein Hinweis, Ersatz erhält den Beleg', async () => {
    const ersatz = vi.fn<EuRueckfallErsatz>(async (_stand, belege) => ({
      nichtBeschaffbar: [...belege, { fassung: KE }],
    }));
    const { meldungen } = await importiere(
      KE,
      [konsStand, konsArchiv, () => new Response(null, { status: 500 })],
      ersatz,
    );
    expect(ersatz).toHaveBeenCalledWith(expect.objectContaining({ fassung: 'konsolidiert' }), [
      expect.objectContaining({ fassung: KE, ursache: expect.any(String) }),
    ]);
    expect(meldungen).toHaveLength(1);
    expect(meldungen[0]).toMatchObject({
      typ: 'warnung',
      grund: 'euOhneErwaegungsgruende',
      detail: expect.stringMatching(/^Erwägungsgründe konnten nicht geladen werden: /),
    });
  });

  it('P3-A3: erfolgreicher Ersatz beseitigt den Mangel -> kein Hinweis aus dem Direktweg', async () => {
    // Ergebnis des Ersatzes wird unverändert durchgereicht.
    const ersatzErgebnis: ImportEinzelErgebnis = {
      art: 'fehler',
      fehler: { grund: 'sonstiger', meldung: 'Ersatzergebnis' },
    };
    const ersatz = vi
      .fn<EuRueckfallErsatz>()
      .mockResolvedValue({ ergebnis: ersatzErgebnis, nichtBeschaffbar: [] });
    const { ergebnis, meldungen } = await importiere(
      'konsolidiert',
      [konsStand, fehlt, originalArchiv],
      ersatz,
    );
    expect(ergebnis).toBe(ersatzErgebnis);
    expect(ersatz).toHaveBeenCalledWith(expect.objectContaining({ fassung: 'original' }), [
      { fassung: 'konsolidiert' },
    ]);
    expect(mocks.abschluss).not.toHaveBeenCalled();
    expect(meldungen).toEqual([]);
  });

  it('P3-A3: Konsolidierung mit eigenen Erwägungsgründen erfüllt den Wunsch „konsolidiert“ ohne Ersatz und Hinweis', async () => {
    const ersatz = vi.fn<EuRueckfallErsatz>();
    const { meldungen, xml } = await importiere(
      'konsolidiert',
      [kons, archivAntwort],
      ersatz,
      eintrag,
    );
    expect(xml).toContain('Erwägungsgründe');
    expect(ersatz).not.toHaveBeenCalled();
    expect(meldungen).toEqual([]);
  });

  it('P3-A4: Speicherfehler bleibt Fehler ohne Fassungshinweis', async () => {
    mocks.abschluss.mockResolvedValueOnce({
      art: 'fehler',
      fehler: { grund: 'speichern', meldung: 'Speichern fehlgeschlagen' },
    });
    const { ergebnis, meldungen } = await importiere('konsolidiert', [
      konsStand,
      fehlt,
      originalArchiv,
    ]);
    expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { grund: 'speichern' } });
    expect(meldungen).toEqual([]);
  });
});
