// @vitest-environment jsdom
// Öffentliche Entwicklerwege mit echten Quellen-/Nachbereitungsmodulen und ausschließlich nativen Grenzen.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { readFileSync } from 'node:fs';
import { emrkFixture, importindexFixture } from '@/test/import/europaImportFixtures';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const io = vi.hoisted(() => ({ invoke: vi.fn(), dateien: vi.fn(), cache: 'fehlt' }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(io.invoke) }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (p: string) => p,
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: (p: string) => io.dateien('lesen', p),
  readDir: (p: string) => io.dateien('ordner', p),
  exists: (p: string) => io.dateien('existiert', p),
  mkdir: (p: string) => io.dateien('anlegen', p),
}));
import { starteEntwicklerlauf } from './entwicklerlauf.index';
const bund =
  '<dokumente doknr="G"><norm doknr="G"><metadaten><jurabk>GG</jurabk><langue>Grundgesetz</langue></metadaten></norm><norm doknr="N"><metadaten><enbez>Art 1</enbez><titel>Titel</titel></metadaten><textdaten><text><Content><P>Siehe § 1 BGB und Artikel 5 der Verordnung (EU) 2016/679.</P></Content></text></textdaten></norm></dokumente>';
const bw =
  '<!DOCTYPE html><html><head><title>Landesrecht BW - TestG | Landesnorm Baden-Württemberg | Gesamtausgabe | Testgesetz (TestG) vom 1. Januar 2000 | gültig ab: 2000-01-01</title></head><body><div class="docLayoutText"><h4 style="font-family: Arial">§ 1 Titel</h4><p>Text.</p></div></body></html>';
const original = Array.from(
  readFileSync('src/lib/import/intern/eu/testdaten/formex/32016R0679.fmx4'),
);
const geschrieben: string[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  geschrieben.length = 0;
  ggXml = '';
  vi.stubGlobal('window', { __TAURI_INTERNALS__: { invoke: io.invoke } });
  io.dateien.mockImplementation(async (art: string, p: string) => {
    if (art === 'ordner') return [];
    if (art === 'existiert') return false;
    if (p.endsWith('cache/suchverzeichnis.json')) {
      if (io.cache === 'beschaedigt') return '{';
      if (io.cache === 'vorhanden')
        return JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] });
      throw Error('Datei fehlt');
    }
    if (p.endsWith('EMRK_europarat.xml')) return emrkFixture;
    if (p.endsWith('europaKuratiert.json'))
      return JSON.stringify([
        { celex: '32016R0679', kurztitel: 'DSGVO', langtitel: 'Datenschutz' },
      ]);
    if (p.endsWith('eu.xml'))
      return importindexFixture(
        'eu',
        '<gesetz typ="verordnung"><kurztitel>DSGVO</kurztitel><langtitel>Datenschutz</langtitel><abrufkennung>32016R0679</abrufkennung></gesetz>',
      );
    const normgeber = p.endsWith('de-bw.xml') ? 'de-bw' : 'de-bund';
    const titel = normgeber === 'de-bw' ? 'TestG' : 'GG';
    return `<importindex version="1"><infos><normgeber>${normgeber}</normgeber><datenquelle name="${normgeber === 'de-bw' ? 'Landesrecht BW' : 'Gesetze im Internet'}"/><quellabrufzeit>2026-10-25T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-25T00:00:00Z</letzteNeuerung></infos><inhalt><gesetz><kurztitel>${titel}</kurztitel><langtitel>Testgesetz</langtitel><abrufkennung>gg</abrufkennung></gesetz><gesetz><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><abrufkennung>bgb</abrufkennung></gesetz></inhalt></importindex>`;
  });
  io.invoke.mockImplementation(async (name: string, args?: { art?: string; inhalt?: string }) => {
    if (name === 'datei_sperre_erwerben') return 'token';
    if (name === 'entwicklerlauf_dateistand')
      return {
        quellen: ['GG', 'TestG', 'DSGVO'],
        gesetzesxml: [],
        original: ['DSGVO'],
        konsolidiert: [],
      };
    if (name === 'entwicklerlauf_arbeitsdatei_lesen') {
      if (args?.art === 'gesetzesxml') return ggXml;
      return args?.art === 'herkunft'
        ? JSON.stringify({
            basisCelex: '32016R0679',
            celex: '32016R0679',
            fassung: 'original',
            ergaenzung: 'nicht-noetig',
          })
        : quelle;
    }
    if (name === 'entwicklerlauf_archiv_lesen') return original;
    if (name === 'entwicklerlauf_arbeitsdatei_schreiben') merkeGesetzesxml(args);
    if (name === 'entwicklerlauf_datei_lesen') return null;
    if (name === 'entwicklerlauf_datei_schreiben') return null;
    if (name === 'gesetz_dateistempel_lesen') return [];
    if (name === 'entwicklerlauf_bericht_schreiben') return 'bericht.txt';
    return null;
  });
});
let quelle = bund;
let ggXml = '';
function merkeGesetzesxml(args?: { art?: string; inhalt?: string }) {
  if (args?.art !== 'gesetzesxml' || !args.inhalt) return;
  geschrieben.push(args.inhalt);
  if (args.inhalt.includes('gesetz="GG"') || args.inhalt.includes('<kurztitel>GG</kurztitel>'))
    ggXml = args.inhalt;
}
afterEach(() => vi.unstubAllGlobals());
it.each(['vorhanden', 'fehlt', 'beschaedigt'])(
  'hält alle Entwicklerkontexte bei Appcache %s vom App-Gesetzesspeicher fern',
  async (cache) => {
    io.cache = cache;
    for (const normgeber of ['de-bund', 'de-bw', 'eu'] as const) {
      quelle = normgeber === 'de-bw' ? bw : bund;
      await starteEntwicklerlauf({
        modus: 'gesetzesxml',
        normgeber,
        kennung: 'test',
        gesetze: [
          normgeber === 'eu'
            ? { kurztitel: 'DSGVO', langtitel: 'Datenschutz', abrufkennung: '32016R0679' }
            : {
                kurztitel: normgeber === 'de-bw' ? 'TestG' : 'GG',
                langtitel: '',
                abrufkennung: 'gg',
              },
        ],
      });
      expect(io.invoke.mock.calls.at(-1), JSON.stringify(io.invoke.mock.calls)).toEqual([
        'entwicklerlauf_beenden',
        { code: 0 },
      ]);
    }
    await starteEntwicklerlauf({
      modus: 'praefixstrukturen',
      normgeber: 'de-bund',
      kennung: 'test',
      gesetze: [{ kurztitel: 'GG', langtitel: 'Grundgesetz', abrufkennung: 'gg' }],
    });
    expect(io.invoke.mock.calls.at(-1), JSON.stringify(io.invoke.mock.calls)).toEqual([
      'entwicklerlauf_beenden',
      { code: 0 },
    ]);
    expect(geschrieben).toHaveLength(3);
    expect(geschrieben.filter((xml) => xml.includes('gesetz="BGB"'))).toHaveLength(1);
    expect(
      geschrieben.filter((xml) => xml.includes('gesetz="DSGVO" normgeber="eu" norm="Art. 5"')),
    ).toHaveLength(1);
    expect(io.dateien.mock.calls.filter(([, p]) => /\/gesetze(?:\/|$)|\/cache\//.test(p))).toEqual(
      [],
    );
    // Der Standardabgleich der Importindizes darf nur deren appweite Schreibsperre berühren.
    expect(
      io.invoke.mock.calls.filter(
        ([name, args]) =>
          !name.startsWith('entwicklerlauf_') &&
          !(
            name === 'datei_sperre_erwerben' && args?.relativerPfad?.startsWith('importindizes/')
          ) &&
          name !== 'datei_sperre_freigeben',
      ),
    ).toEqual([]);
  },
);
