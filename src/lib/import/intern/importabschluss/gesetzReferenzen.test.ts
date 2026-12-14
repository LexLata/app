// gesetzReferenzen.test.ts
// Quellenmatrix, Priorität und Fortsetzen mit verfügbaren Referenzen.
import { bereiteGesetzesbezeichnungenVor } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { europaRessourceFixture } from '@/test/import/europaImportFixtures';
import { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { lesen } = vi.hoisted(() => ({ lesen: vi.fn() }));
vi.mock(
  '@/lib/import/intern/importindexbestand/importindexbestand.index',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('@/lib/import/intern/importindexbestand/importindexbestand.index')
    >()),
    leseReferenzVerzeichnis: lesen,
  }),
);
import { leseEuropaVerzeichnis } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: async () => [{ name: 'EMRK_europarat.xml', isFile: true }],
  readTextFile: (pfad: string) => Promise.resolve(europaRessourceFixture(pfad)),
}));
vi.mock('@tauri-apps/api/path', () => ({ resolveResource: async (pfad: string) => pfad }));
import { ermittleGesetzRefs } from './gesetzReferenzen';

const euGesetz = (text: string) =>
  `<gesetz version="1"><infos><kurztitel>EUV</kurztitel><normgeber>eu</normgeber></infos><inhalt><norm id="1"><bezeichnung>Art. 1</bezeichnung><text><absatz><satz>${text}</satz></absatz></text></norm></inhalt></gesetz>`;

beforeEach(() =>
  lesen.mockReset().mockImplementation(async (quelle: string) => ({
    eintraege: [{ kurztitel: ' X ', langtitel: quelle }],
    fehler: [],
  })),
);

describe('ermittleGesetzRefs', () => {
  it.each([
    ['de-bund', ['de-bund', 'eu']],
    ['de-bw', ['de-bw', 'de-bund', 'eu']],
    ['eu', ['eu']],
  ] as const)(
    'liest für %s ausschließlich erlaubte Quellen in Priorität',
    async (normgeber, quellen) => {
      const ergebnis = await ermittleGesetzRefs(normgeber);
      expect(lesen.mock.calls.map(([quelle]) => quelle)).toEqual(quellen);
      expect(ergebnis.referenzen).toEqual(
        quellen.map((quelle) => ({ kurztitel: ' X ', langtitel: quelle, normgeber: quelle })),
      );
    },
  );
  it('erhält gute Einträge trotz Teilfehler und bündelt Diagnosen', async () => {
    lesen.mockImplementation(async (quelle: string) => ({
      eintraege: quelle === 'de-bund' ? [] : [{ kurztitel: 'eu', langtitel: 'Europa' }],
      fehler: [{ quelle, meldung: 'Nicht lesbar' }],
    }));
    const ergebnis = await ermittleGesetzRefs('de-bund');
    expect(ergebnis.referenzen).toEqual([
      { kurztitel: 'eu', langtitel: 'Europa', normgeber: 'eu' },
    ]);
    expect(ergebnis.fehler).toHaveLength(2);
  });
});

it('erhält dieselben Kurztitel verschiedener Normgeber als vollständige Referenzen', async () => {
  lesen.mockImplementation(async (quelle: string) => ({
    eintraege: [{ kurztitel: quelle === 'de-bw' ? 'BGB' : ' bgb ', langtitel: quelle }],
    fehler: [],
  }));
  expect((await ermittleGesetzRefs('de-bw')).referenzen).toEqual([
    { kurztitel: 'BGB', langtitel: 'de-bw', normgeber: 'de-bw' },
    { kurztitel: ' bgb ', langtitel: 'de-bund', normgeber: 'de-bund' },
    { kurztitel: ' bgb ', langtitel: 'eu', normgeber: 'eu' },
  ]);
});
it('führt beide Indizes und Europa bei BW zusammen', async () => {
  lesen.mockImplementation(async (quelle: string) => ({
    eintraege: [{ kurztitel: quelle, langtitel: quelle }],
    fehler: [],
  }));
  expect((await ermittleGesetzRefs('de-bw')).referenzen.map((r) => r.kurztitel)).toEqual([
    'de-bw',
    'de-bund',
    'eu',
  ]);
});

it('erhält den EU-Langtitel und die vollständige Zielreferenz für die Verweis-Erkennung', async () => {
  lesen.mockResolvedValue({
    eintraege: [
      {
        kurztitel: 'AEUV',
        langtitel: 'Vertrag über die Arbeitsweise der Europäischen Union',
        abrufkennung: 'AEUV_eu.xml',
      },
    ],
    fehler: [],
  });
  expect(await ermittleGesetzRefs('eu')).toEqual({
    referenzen: [
      {
        kurztitel: 'AEUV',
        langtitel: 'Vertrag über die Arbeitsweise der Europäischen Union',
        normgeber: 'eu',
      },
    ],
    fehler: [],
  });
});

it('übernimmt den EU-Langtitel über den Produktionsleser in die Referenzgrundlage und taggt das vollständige Ziel', async () => {
  lesen.mockImplementation(async () => ({ eintraege: await leseEuropaVerzeichnis(), fehler: [] }));
  const { referenzen, fehler } = await ermittleGesetzRefs('eu');
  expect(fehler).toEqual([]);
  expect(referenzen).toContainEqual({
    kurztitel: 'AEUV',
    normgeber: 'eu',
    langtitel: 'Vertrag über die Arbeitsweise der Europäischen Union',
  });
  expect(
    await taggeGesetzesXMLMitKontext(
      euGesetz('Siehe Artikel 5 des Vertrags über die Arbeitsweise der Europäischen Union.'),
      'EUV',
      'eu',
      { gesetzesbezeichnungenFuer: async () => bereiteGesetzesbezeichnungenVor(referenzen) },
    ),
  ).toContain(
    'Siehe Artikel <verweis gesetz="AEUV" normgeber="eu" norm="Art. 5">5</verweis> des Vertrags über die Arbeitsweise der Europäischen Union.',
  );
});

it.each(['de-sn', 'unbekannt'])(
  'liest für den weiteren oder fehlenden Normgeber %s keine Ersatzverzeichnisse',
  async (normgeber) => {
    expect(await ermittleGesetzRefs(normgeber)).toEqual({ referenzen: [], fehler: [] });
    expect(lesen).not.toHaveBeenCalled();
  },
);

it.each(['de-bund', 'de-bw', 'eu'])(
  'erkennt den unterstützten Normgeber %s über seine Importindexkategorie',
  async (normgeber) => {
    await ermittleGesetzRefs(normgeber);
    expect(lesen.mock.calls[0]?.[0]).toBe(
      { 'de-bund': 'de-bund', 'de-bw': 'de-bw', eu: 'eu' }[normgeber],
    );
  },
);

it('liest für EU-Gesetze die EMRK aus dem Europa-Verzeichnis und taggt sie mit Normgeber Europarat', async () => {
  const eintraege = await leseEuropaVerzeichnis();
  lesen.mockResolvedValue({ eintraege, fehler: [] });
  const ergebnis = await ermittleGesetzRefs('eu');
  expect(ergebnis.referenzen.find((r) => r.kurztitel === 'EMRK')?.normgeber).toBe('europarat');
  expect(ergebnis.referenzen.find((r) => r.kurztitel === 'AEUV')?.normgeber).toBe('eu');
  expect(
    await taggeGesetzesXMLMitKontext(euGesetz('Artikel 6 EMRK'), 'EUV', 'eu', {
      gesetzesbezeichnungenFuer: async () => bereiteGesetzesbezeichnungenVor(ergebnis.referenzen),
    }),
  ).toContain('normgeber="europarat"');
});

it('liest für Gesetze des Europarats keine EU-Referenzen', async () => {
  // Europarat und EU sind verschiedene Institutionen.
  expect(await ermittleGesetzRefs('europarat')).toEqual({ referenzen: [], fehler: [] });
  expect(lesen).not.toHaveBeenCalled();
});
