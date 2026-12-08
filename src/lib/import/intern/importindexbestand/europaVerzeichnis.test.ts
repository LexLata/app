// europaVerzeichnis.test.ts
import { kuratierteEuropaFixture, emrkFixture } from '@/test/import/europaImportFixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { readDir, readTextFile, kuratiert } = vi.hoisted(() => ({
  readDir: vi.fn(),
  readTextFile: vi.fn(),
  kuratiert: vi.fn(),
}));
vi.mock('./europaKuratiert', () => ({ leseKuratierteListe: kuratiert }));
vi.mock('@tauri-apps/plugin-fs', () => ({ readDir, readTextFile }));
vi.mock('@tauri-apps/api/path', () => ({ resolveResource: async (pfad: string) => pfad }));
import { leseEuropaVerzeichnisMitDiagnosen } from './europaVerzeichnis';
const xml =
  '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>A &amp; B &#xA7;</kurztitel><langtitel>Titel &#228;</langtitel></infos><inhalt/></gesetz>';
beforeEach(() => {
  vi.resetAllMocks();
  kuratiert.mockResolvedValue({ eintraege: [], fehler: [] });
});
beforeEach(() => {
  // Android: Ressourcenordner sind nicht auflistbar, Einzeldateien schon.
  readDir.mockRejectedValue(new Error('forbidden path: resources/europa'));
});

describe('Europa-Verzeichnis', () => {
  it('lädt die mitgelieferten Dateien vollständig ohne Ordnerauflistung', async () => {
    readTextFile.mockImplementation(async (pfad: string) => {
      if (pfad === 'resources/europa/EMRK_europarat.xml') return emrkFixture;
      throw new Error(`unbekannt: ${pfad}`);
    });
    expect(await leseEuropaVerzeichnisMitDiagnosen()).toEqual({
      eintraege: [
        {
          kurztitel: 'EMRK',
          langtitel: 'Konvention',
          normgeber: 'europarat',
          abrufkennung: 'EMRK_europarat.xml',
        },
      ],
      fehler: [],
    });
    expect(readDir).not.toHaveBeenCalled();
  });

  it('meldet eine unlesbare Datei als Diagnose und erhält kuratierte Angebote', async () => {
    readTextFile.mockRejectedValue(new Error('Datei fehlt'));
    kuratiert.mockResolvedValue({
      eintraege: [{ kurztitel: 'K', langtitel: '', abrufkennung: 'c', normgeber: 'eu' }],
      fehler: [],
    });
    const ergebnis = await leseEuropaVerzeichnisMitDiagnosen();
    expect(ergebnis.eintraege.map((e) => e.kurztitel)).toEqual(['K']);
    expect(ergebnis.fehler).toHaveLength(1);
    expect(ergebnis.fehler[0]?.meldung).toContain('EMRK_europarat.xml');
    expect(ergebnis.fehler[0]?.meldung).toContain('Datei fehlt');
  });

  it('dekodiert Entities und lässt den optionalen Langtitel weg', async () => {
    readTextFile.mockResolvedValueOnce(xml);
    expect((await leseEuropaVerzeichnisMitDiagnosen()).eintraege).toEqual([
      {
        kurztitel: 'A & B §',
        langtitel: 'Titel ä',
        abrufkennung: 'EMRK_europarat.xml',
        normgeber: 'de-bund',
      },
    ]);
    readTextFile.mockResolvedValueOnce(
      '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>Test</kurztitel></infos></gesetz>',
    );
    expect(await leseEuropaVerzeichnisMitDiagnosen()).toEqual({
      eintraege: [
        {
          kurztitel: 'Test',
          langtitel: '',
          abrufkennung: 'EMRK_europarat.xml',
          normgeber: 'de-bund',
        },
      ],
      fehler: [],
    });
  });

  it.each([xml.slice(0, -9), '<fremd/>'])(
    'meldet unverwendbares XML als Diagnose',
    async (inhalt) => {
      readTextFile.mockResolvedValue(inhalt);
      const ergebnis = await leseEuropaVerzeichnisMitDiagnosen();
      expect(ergebnis.eintraege).toEqual([]);
      expect(ergebnis.fehler).toHaveLength(1);
    },
  );
});

it('liefert je kuratiertem Eintrag einen Kandidaten und erhält EMRK', async () => {
  readTextFile.mockResolvedValue(emrkFixture);
  const eintraege = kuratierteEuropaFixture.map(({ celex, ...titel }) => ({
    ...titel,
    abrufkennung: celex,
    normgeber: 'eu',
  }));
  kuratiert.mockResolvedValue({ eintraege, fehler: [] });
  const ergebnis = await leseEuropaVerzeichnisMitDiagnosen();
  expect(ergebnis.fehler).toEqual([]);
  expect(ergebnis.eintraege.filter((e) => e.normgeber === 'eu')).toEqual(eintraege);
  expect(ergebnis.eintraege.filter((e) => e.kurztitel === 'EMRK')).toHaveLength(1);
});

it.each([' europarat', 'europarat ', '\neuroparat', 'europarat\n'])(
  'meldet ungültigen Ressourcen-Normgeber %j als Dateidiagnose',
  async (code) => {
    readTextFile.mockResolvedValue(emrkFixture.replace('>europarat<', `>${code}<`));
    const ergebnis = await leseEuropaVerzeichnisMitDiagnosen();
    expect(ergebnis.eintraege).toEqual([]);
    expect(ergebnis.fehler).toHaveLength(1);
    expect(ergebnis.fehler[0]?.meldung).toContain('EMRK_europarat.xml');
    expect(ergebnis.fehler[0]?.meldung).toContain('de-bund');
  },
);
