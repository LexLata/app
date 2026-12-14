// referenzNachbereitung.integration.test.ts
// Echte Referenzverzeichnisse, Tagger und Persistenzlesen; nur Tauri-I/O simuliert.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { readFileSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  importiereGesetze,
  ladeGesetzeskandidaten,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';
import {
  analysiereVerweistext,
  bereiteMitgelieferteGesetzesbezeichnungenVor,
} from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import { emrkFixture } from '@/test/import/europaImportFixtures';
import { assert, beforeEach, expect, it, vi } from 'vitest';
const io = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  speichern: vi.fn(),
  ereignis: vi.fn(),
  lesen: vi.fn(),
  fetch: vi.fn(),
  ordner: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: async (pfad: string) => pfad,
  join: async (...teile: string[]) => teile.join('/'),
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: (pfad: string) => io.lesen(pfad),
  readDir: () => io.ordner(),
  mkdir: async () => {},
  exists: async () => false,
}));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: mitDatenordner(
    async (befehl: string, args: { relativerPfad: string; inhalt: string }) => {
      if (befehl === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return true;
      if (befehl === 'gesetz_vorgangs_sperre_freigeben') return undefined;
      if (befehl === 'datei_sperre_erwerben') return 'token';
      if (befehl === 'datei_sperre_freigeben') return undefined;
      if (befehl === 'importindex_existiert')
        return io.dateien.has(`/daten/LexLata/${args.relativerPfad}`);
      if (befehl === 'gesetz_dateistempel_lesen')
        return [...io.dateien]
          .filter(([p]) => p.startsWith('/daten/LexLata/gesetze/') && p.endsWith('.xml'))
          .map(([p, t]) => ({
            name: p.slice('/daten/LexLata/gesetze/'.length),
            dateistempel: { groesse: String(t.length), aenderungszeit: '1' },
          }));
      if (befehl !== 'atomar_datei_schreiben') throw new Error(`Unerwarteter Befehl ${befehl}`);
      io.dateien.set(`/daten/LexLata/${args.relativerPfad}`, args.inhalt);
    },
  ),
}));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: (...args: unknown[]) => io.ereignis(...args) }));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/persistenz/gesetz/gesetz.index')>()),
  speichereGesetz: (...args: unknown[]) => io.speichern(...args),
}));
import { taggeUndSpeichereGesetzesXML } from './gesetzImportAbschluss';
import { taggeGesetzesXML } from './gesetzesXMLVerweise';
import { nachbereiteGesetzesXML } from './gesetzesXMLNachbereiten';
import { mitReferenzKontext } from './referenzKontext';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { verweisZuXmlId } from '@/lib/domain/norm/norm.index';
import { leseBannerStand, alleBannerSchliessen } from '@/lib/banner/banner.index';
import { importiereBundXML } from '@/lib/import/intern/bund/bund.index';
import { importiereGesetzHTMLBW } from '@/lib/import/intern/bw/bw.index';
import { importiereVomInternetEU } from '@/lib/import/intern/eu/eu.index';
import { zipSync, strToU8 } from 'fflate';
import { vergleicheGesetzesXMLMitBestand } from './gesetzImportAbschluss';
import { leseGesetzInfos } from '@/lib/persistenz/gesetz/gesetz.index';
import { gesetzesXMLOhneVeraenderlicheFelder } from '@/lib/domain/gesetz/gesetzesXMLReferenz';
function gesetz(normgeber = 'de-bund') {
  return `<gesetz version="1"><infos><langtitel>Testgesetz</langtitel><kurztitel>TestG</kurztitel><normgeber>${normgeber}</normgeber></infos><inhalt><norm><bezeichnung>§ 1</bezeichnung><text><absatz>Siehe § 5 BGB. Weiterer Satz.</absatz></text></norm></inhalt></gesetz>`;
}
function index(version = '1') {
  return `<importindex version="${version}"><infos><quellabrufzeit>2026-01-01T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-01-01T00:00:00Z</letzteNeuerung><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/></infos><inhalt><gesetz><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><abrufkennung>L</abrufkennung></gesetz></inhalt></importindex>`;
}
beforeEach(() => {
  vi.clearAllMocks();
  alleBannerSchliessen();
  io.dateien.clear();
  io.dateien.set(
    '/daten/LexLata/cache/suchverzeichnis.json',
    JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
  );
  io.dateien.set(
    'resources/europa/europaKuratiert.json',
    readFileSync('src-tauri/resources/europa/europaKuratiert.json', 'utf8'),
  );
  io.dateien.set('resources/europa/EMRK_europarat.xml', emrkFixture);
  io.ordner.mockResolvedValue([]);
  io.speichern.mockImplementation(async (gesetz) => referenzVon(gesetz));
  io.ereignis.mockResolvedValue(undefined);
  io.lesen.mockImplementation(async (pfad: string) => {
    if (!io.dateien.has(pfad)) throw new Error('Nicht lesbar');
    return io.dateien.get(pfad)!;
  });
});
it('taggt mit identischen Importindizes und Aliasen unabhängig vom installierten Bestand', async () => {
  io.dateien.set(
    'resources/importindizes/de-bund.xml',
    index().replace(
      '</inhalt>',
      '<gesetz><kurztitel>KWG</kurztitel><langtitel>Gesetz über das Kreditwesen</langtitel><abrufkennung>kwg</abrufkennung></gesetz></inhalt>',
    ),
  );
  const original = gesetz().replace(
    'Siehe § 5 BGB. Weiterer Satz.',
    'Siehe § 5 BGB, § 3 des Kreditwesengesetzes und § 4 PrivatG.',
  );
  const leer = await taggeGesetzesXML(original, 'TestG', 'de-bund');
  const xml = gesetz().replace('<kurztitel>TestG</kurztitel>', '<kurztitel>PrivatG</kurztitel>');
  io.dateien.set('/daten/LexLata/gesetze/PrivatG_de-bund.xml', xml);
  io.dateien.set(
    '/daten/LexLata/cache/suchverzeichnis.json',
    JSON.stringify({
      version: 1,
      abgeglichen: true,
      eintraege: [
        {
          status: 'in-ordnung',
          normgeber: 'de-bund',
          kurztitel: 'PrivatG',
          langtitel: 'Testgesetz',
          hatNormenOhneTitel: true,
          hatGliederungsartikel: false,
          praefixstruktur: 'paragraph',
          normen: [],
          dateistempel: { groesse: String(xml.length), aenderungszeit: '1' },
        },
      ],
    }),
  );
  io.lesen.mockClear();

  expect(await taggeGesetzesXML(original, 'TestG', 'de-bund')).toBe(leer);
  expect(leer).toContain('gesetz="BGB" normgeber="de-bund" norm="§ 5"');
  expect(leer).toContain('gesetz="KWG" normgeber="de-bund" norm="§ 3"');
  expect(leer).not.toContain('gesetz="PrivatG"');
  expect(io.lesen).not.toHaveBeenCalledWith('/daten/LexLata/cache/suchverzeichnis.json');
});

it('taggt in beiden Sammelreihenfolgen mit den gleichen Verweiszielen', async () => {
  io.dateien.set('resources/importindizes/de-bund.xml', index());
  const privat = gesetz().replace('<kurztitel>TestG</kurztitel>', '<kurztitel>PrivatG</kurztitel>');
  const test = gesetz().replace('Weiterer Satz.', 'Siehe auch § 4 PrivatG.');
  async function importiereInReihenfolge(gesetze: [string, string][]) {
    io.speichern.mockClear();
    await mitReferenzKontext(async (kontext) => {
      for (const [kurztitel, xml] of gesetze) {
        const ergebnis = await taggeUndSpeichereGesetzesXML(
          xml,
          kurztitel,
          new Date('2026-01-02T00:00:00Z'),
          undefined,
          undefined,
          false,
          undefined,
          undefined,
          kontext,
          undefined,
          undefined,
        );
        expect(ergebnis.art).toBe('erfolg');
      }
    });
    return new Map(io.speichern.mock.calls.map(([gesetz, xml]) => [gesetz.kurztitel, xml]));
  }
  const zuerstPrivat = await importiereInReihenfolge([
    ['PrivatG', privat],
    ['TestG', test],
  ]);
  const zuletztPrivat = await importiereInReihenfolge([
    ['TestG', test],
    ['PrivatG', privat],
  ]);
  expect(zuerstPrivat).toEqual(zuletztPrivat);
  expect(zuerstPrivat.get('TestG')).toContain('gesetz="BGB" normgeber="de-bund" norm="§ 5"');
  expect(zuerstPrivat.get('TestG')).not.toContain('gesetz="PrivatG"');
});

it('repariert über echtes Persistenzlesen und erhält den unabhängigen Schemaversionhinweis', async () => {
  io.dateien.set('/daten/LexLata/importindizes/de-bund.xml', index('9'));
  io.dateien.set('resources/importindizes/de-bund.xml', index());
  const result = await taggeGesetzesXML(gesetz(), 'TestG', 'de-bund');
  expect(result).toContain('<verweis gesetz="BGB" normgeber="de-bund" norm="§ 5">');
  expect(io.ereignis).toHaveBeenCalledWith('main', 'schemaversion-abweichend');
  expect(leseBannerStand()).toEqual([]);
  expect(io.dateien.get('/daten/LexLata/importindizes/de-bund.xml')).toContain('version="1"');
});
it('taggt bei endgültig leerer Referenzliste ausdrücklich mit akzeptierter falscher Eigenzuordnung und speichert', async () => {
  const ergebnis = await taggeUndSpeichereGesetzesXML(gesetz(), 'TestG', new Date());
  expect(ergebnis.art).toBe('erfolg');
  expect(io.speichern).toHaveBeenCalledTimes(1);
  const xml = io.speichern.mock.calls[0]![1];
  expect(xml).toContain('<verweis norm="§ 5">');
  expect(xml).not.toContain('gesetz="BGB"');
  expect(leseBannerStand()).toHaveLength(1);
});
it('tokenisiert und taggt auch bei Referenzfehlern; gemeinsamer Kontext meldet einmal', async () => {
  await mitReferenzKontext(async (kontext) => {
    const xml = await nachbereiteGesetzesXML(gesetz(), kontext);
    expect(xml).toContain('<satz zahl="1">');
    expect(xml).toContain('<verweis norm="§ 5">');
    await taggeUndSpeichereGesetzesXML(
      gesetz(),
      'TestG',
      new Date(),
      undefined,
      undefined,
      false,
      undefined,
      undefined,
      kontext,
    );
    expect(leseBannerStand()).toHaveLength(0);
  });
  expect(leseBannerStand()).toHaveLength(1);
});
it.each(['', 'A_B'])(
  'hält den ungültigen Normgeber %s als Formatfehler vor Quellenlesen fest',
  async (normgeber) => {
    const ergebnis = await taggeUndSpeichereGesetzesXML(gesetz(normgeber), 'TestG', new Date());
    expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { grund: 'format' } });
    expect(io.lesen).not.toHaveBeenCalled();
    expect(io.speichern).not.toHaveBeenCalled();
    expect(leseBannerStand()).toHaveLength(0);
  },
);
it('taggt mit Europaliste trotz endgültigem Bundesindexfehler', async () => {
  // Die mitgelieferte Europa-Datei liefert BGB.
  io.dateien.set(
    'resources/europa/EMRK_europarat.xml',
    '<gesetz><infos><normgeber>eu</normgeber><kurztitel>BGB</kurztitel><titel>Bürgerliches Gesetzbuch</titel></infos></gesetz>',
  );
  const ergebnis = await taggeUndSpeichereGesetzesXML(gesetz(), 'TestG', new Date());
  expect(ergebnis.art).toBe('erfolg');
  expect(io.speichern.mock.calls[0]![1]).toContain(
    '<verweis gesetz="BGB" normgeber="eu" norm="§ 5">',
  );
  expect(leseBannerStand()).toHaveLength(1);
  expect(leseBannerStand()[0]!.text).toContain('bund:');
});
it('standalone Nachbereitung mit Normgeber unbekannt taggt Sätze und interne Verweise ohne Quellenlesen', async () => {
  const xml = gesetz()
    .replace('<normgeber>de-bund</normgeber>', '<normgeber>unbekannt</normgeber>')
    .replace('<titel>Testgesetz</titel>', '')
    .replace('§ 5 BGB', '§ 1 und beachte die Regel');
  const result = await nachbereiteGesetzesXML(xml);
  expect(result).toContain('<satz zahl="1">');
  expect(result).toContain('<verweis norm="§ 1">');
  expect(result).toContain('<normgeber>unbekannt</normgeber>');
  expect(io.lesen).not.toHaveBeenCalled();
  expect(leseBannerStand()).toHaveLength(0);
});
it('verweigert einen zum XML unpassenden Normgeber vor Quellenlesen', async () => {
  await expect(taggeGesetzesXML(gesetz('de-bw'), 'TestG', 'unbekannt')).rejects.toThrow(
    'Normgeber',
  );
  expect(io.lesen).not.toHaveBeenCalled();
});

it.each(['de-bund', 'de-sn'])(
  'vergleicht den Normgeber %s ohne Beachtung der Schreibweise',
  async (normgeber) => {
    await expect(
      taggeGesetzesXML(gesetz(normgeber), 'TestG', normgeber.toLowerCase()),
    ).resolves.toContain('<kurztitel>TestG</kurztitel>');
  },
);

function canonGesetz(mitProfil = true) {
  return `<gesetz version="1"><infos><normgeber>unbekannt</normgeber><langtitel>Codex Iuris Canonici</langtitel><kurztitel>CIC</kurztitel>${mitProfil ? '<normpraefix>Can.</normpraefix>' : ''}</infos><inhalt><norm id="canon-9"><bezeichnung>Can. 9</bezeichnung><text><absatz>Siehe can. 9 § 2 und § 3 BGB.</absatz></text></norm></inhalt></gesetz>`;
}
it('importiert Canon-Eigenverweise mit echtem Profil und ohne zusätzliche Referenzquellen', async () => {
  const ergebnis = await taggeUndSpeichereGesetzesXML(canonGesetz(), 'CIC', new Date());
  expect(ergebnis.art).toBe('erfolg');
  expect(io.speichern.mock.calls[0]![1]).toContain('can. <verweis norm="Can. 9">9</verweis> § 2');
  expect(io.speichern.mock.calls[0]![1]).not.toContain('norm="§ 3"');
  expect(io.lesen).not.toHaveBeenCalled();
});
it('nachvertaggt frühere falsche Paragraphenverweise im Canon-Profil idempotent', async () => {
  const original = canonGesetz().replace(
    'can. 9 § 2',
    'can. 9 <verweis gesetz="CIC" normgeber="unbekannt" norm="§ 2">§ 2</verweis>',
  );
  const xml = await nachbereiteGesetzesXML(original);
  expect(xml).toContain('can. <verweis norm="Can. 9">9</verweis> § 2');
  expect(xml).not.toContain('norm="§ 2"');
  expect(xml).not.toContain('norm="§ 3"');
  const gesetz = parseGesetzesXML(xml);
  expect(gesetz).not.toBeNull();
  expect(verweisZuXmlId(gesetz!, 'Can. 9')).toBe('canon-9');
  expect(await nachbereiteGesetzesXML(xml)).toBe(xml);
  expect(io.lesen).not.toHaveBeenCalled();
});
it('erhält bei Nachbereitung ohne Profil den bisherigen Paragraphenverweis', async () => {
  const xml = await nachbereiteGesetzesXML(canonGesetz(false));
  expect(xml).toContain('norm="§ 2"');
  expect(xml).not.toContain('norm="Can. 9"');
});

it.each(['aus', 'verweise', 'saetze', 'saetze-und-verweise'] as const)(
  'verarbeitet den unabhängigen Modus %s',
  async (modus) => {
    const original = gesetz()
      .replace('<normgeber>de-bund</normgeber>', '<normgeber>unbekannt</normgeber>')
      .replace(
        'Siehe § 5 BGB. Weiterer Satz.',
        'Siehe <verweis gesetz="EigenesZiel" normgeber="unbekannt" norm="§ 9" absatz="3">§ 5</verweis> und beachte die Regel. Weiterer Satz.',
      );
    const xml = await nachbereiteGesetzesXML(original, undefined, modus);
    if (modus === 'aus') expect(xml).toBe(original);
    expect(xml.includes('<satz zahl="1">')).toBe(
      modus === 'saetze' || modus === 'saetze-und-verweise',
    );
    expect(xml.includes('gesetz="EigenesZiel" normgeber="unbekannt" norm="§ 9" absatz="3"')).toBe(
      modus === 'aus' || modus === 'saetze',
    );
    expect(xml.includes('<verweis norm="§ 5">')).toBe(
      modus === 'verweise' || modus === 'saetze-und-verweise',
    );
    expect(await nachbereiteGesetzesXML(xml, undefined, modus)).toBe(xml);
    expect(io.lesen).not.toHaveBeenCalled();
  },
);

it('Nur Verweise erhält vorhandene Satzzahlen und innere Satzstruktur', async () => {
  const original = gesetz()
    .replace('<normgeber>de-bund</normgeber>', '<normgeber>unbekannt</normgeber>')
    .replace(
      '<absatz>Siehe § 5 BGB. Weiterer Satz.</absatz>',
      '<absatz><satz zahl="7">Siehe § 5.</satz><satz zahl="9">Weiterer Satz.</satz></absatz>',
    );
  const result = await nachbereiteGesetzesXML(original, undefined, 'verweise');
  expect(result).toContain('<satz zahl="7">');
  expect(result).toContain('<satz zahl="9">');
  expect(result).not.toContain('<satz zahl="1">');
});

it('kombinierter Modus baut trotz altem Verweis über einer Satzgrenze sofort und idempotent Sätze auf', async () => {
  const original = gesetz()
    .replace('<normgeber>de-bund</normgeber>', '<normgeber>unbekannt</normgeber>')
    .replace(
      'Siehe § 5 BGB. Weiterer Satz.',
      'Siehe <verweis gesetz="AltesZiel" normgeber="unbekannt" norm="§ 9">diese Regel. Eine weitere Regel</verweis> gilt nach § 5.',
    );
  const xml = await nachbereiteGesetzesXML(original, undefined, 'saetze-und-verweise');
  expect(xml).toContain('<satz zahl="1">Siehe diese Regel.</satz>');
  expect(xml).toContain('<satz zahl="2">Eine weitere Regel gilt nach § <verweis norm="§ 5">');
  expect(xml).not.toContain('gesetz="AltesZiel"');
  expect(await nachbereiteGesetzesXML(xml, undefined, 'saetze-und-verweise')).toBe(xml);
});

it('erkennt bei der Nachbereitung eines Gesetzes aus dem Bundesrecht weiterhin kein Landesrecht', async () => {
  io.dateien.set('resources/importindizes/de-bund.xml', index());
  io.dateien.set(
    'resources/importindizes/de-bw.xml',
    index().replaceAll('BGB', 'LV').replace('Bürgerliches Gesetzbuch', 'Landesverfassung'),
  );
  const xml = await nachbereiteGesetzesXML(gesetz().replace('§ 5 BGB', '§ 5 LV'));
  expect(xml).toContain('<verweis norm="§ 5">');
  expect(xml).not.toContain('gesetz="LV"');
  expect(io.lesen.mock.calls.map(([pfad]) => pfad)).not.toContain(
    'resources/importindizes/de-bw.xml',
  );
});

const importBeispiele = [
  {
    format: 'bja-xml',
    normgeber: 'de-bund',
    importieren: importiereBundXML,
    inhalt:
      '<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>TestG</jurabk><langue>Testgesetz</langue><ausfertigung-datum>2000-01-01</ausfertigung-datum></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein erster Satz. Siehe § 1. Weiterer Satz.</P></Content></text></textdaten></norm></dokumente>',
  },
  {
    format: 'html-bw',
    normgeber: 'de-bw',
    importieren: importiereGesetzHTMLBW,
    inhalt:
      '<html><head><title>Landesrecht BW - TestG | Landesnorm Baden-Württemberg | Gesamtausgabe | Testgesetz (TestG) vom 1. Januar 2000</title><meta charset="utf-8"></head><body><div class="docLayoutText"><h4 style="font-family: Arial">§ 1 Titel</h4><p>Ein erster Satz. Siehe § 1. Weiterer Satz.</p></div></body></html>',
  },
  {
    format: 'formex',
    normgeber: 'eu',
    importieren: async (inhalt: string) => {
      const archiv = zipSync({
        'test.doc.xml': strToU8(
          '<DOC><DOC.MAIN.PUB><DATE ISO="20000101"/></DOC.MAIN.PUB><REF.PHYS TYPE="DOC.XML" FILE="test.xml"/></DOC>',
        ),
        'test.xml': strToU8(inhalt),
      });
      io.fetch.mockResolvedValue(
        new Response(new Uint8Array(archiv), { headers: { 'content-type': 'application/zip' } }),
      );
      const ergebnis = await importiereVomInternetEU(
        { kurztitel: 'TestG', langtitel: 'Testgesetz', abrufkennung: '32000R0001' },
        undefined,
        undefined,
        undefined,
        undefined,
        'original',
      );
      if (ergebnis.art !== 'erfolg') throw new Error(JSON.stringify(ergebnis));
      expect(io.speichern).toHaveBeenCalledTimes(1);
      return { xmlString: io.speichern.mock.calls[0]![1] as string };
    },
    inhalt:
      '<ACT><ENACTING.TERMS><ARTICLE><TI.ART>Artikel 1</TI.ART><ALINEA>Ein erster Satz. Siehe Artikel 1. Weiterer Satz.</ALINEA></ARTICLE></ENACTING.TERMS></ACT>',
  },
] as const;

it.each(importBeispiele)(
  'erhält $format durch echten Import, Nachbereitung, Infoslesen und Dateivergleich',
  async ({ format, normgeber, inhalt, importieren }) => {
    const ergebnis = await importieren(inhalt);
    if (!ergebnis.xmlString) throw new Error('Import lieferte kein GesetzesXML.');
    const xml = await nachbereiteGesetzesXML(ergebnis.xmlString);
    const gelesen = leseGesetzInfos(xml);
    if (!gelesen) throw new Error('GesetzInfos nicht lesbar');
    const infos = gelesen;
    expect(infos).toMatchObject({
      kurztitel: 'TestG',
      normgeber,
      ausfertigung: '2000-01-01',
    });
    expect(leseGesetzInfos(xml)).toMatchObject({
      kurztitel: 'TestG',
      normgeber,
      ausfertigung: '2000-01-01',
    });
    if (format === 'formex') {
      expect(infos.datenquelle?.name).toBe('EUR-Lex');
      expect(xml).toContain('CELEX:32000R0001');
    }
    expect(xml).toContain('<langtitel>Testgesetz</langtitel>');
    expect(xml).toContain('<satz zahl="1">');
    expect(xml).toContain(`<verweis norm="${format === 'formex' ? 'Art. 1' : '§ 1'}">`);
    expect(parseGesetzesXML(xml)?.normgeber).toBe(normgeber);
    await expect(vergleicheGesetzesXMLMitBestand(infos, xml)).resolves.toBe('neu');
    const pfad = `/daten/LexLata/gesetze/TestG_${normgeber}.xml`;
    io.dateien.set(pfad, xml);
    await expect(vergleicheGesetzesXMLMitBestand(infos, xml)).resolves.toBe('unveraendert');
    const neueZeiten = xml.replace(
      /<(quellabrufzeit|letzteNeuerung)>[^<]*<\/\1>/g,
      '<$1>2099-01-01T00:00:00Z</$1>',
    );
    await expect(vergleicheGesetzesXMLMitBestand(infos, neueZeiten)).resolves.toBe('unveraendert');
    const geaenderterText = xml.replace('Weiterer Satz.', 'Geänderter Satz.');
    await expect(vergleicheGesetzesXMLMitBestand(infos, geaenderterText)).resolves.toBe(
      'geaendert',
    );
    expect(io.speichern).toHaveBeenCalledTimes(format === 'formex' ? 1 : 0);
  },
);

it('liefert echte Referenzdiagnosen beim Import nur an den Vorgang', async () => {
  const meldungen: AktionsMeldung[] = [];
  const ergebnis = await taggeUndSpeichereGesetzesXML(
    gesetz(),
    'TestG',
    new Date(),
    undefined,
    undefined,
    false,
    undefined,
    undefined,
    undefined,
    (meldung) => meldungen.push(meldung),
  );
  expect(ergebnis.art).toBe('erfolg');
  expect(meldungen).toHaveLength(1);
  expect(meldungen[0]).toMatchObject({ art: 'fehler', anlass: 'lesen', aenderungsstand: 'keine' });
  expect(meldungen[0]!.text).toContain('eingeschränkt');
  expect(meldungen[0]!.text).not.toContain('durchgeführt');
  expect(leseBannerStand()).toEqual([]);
});

it('erhält echte Referenzbefunde neben einem Schreibfehler ohne Speicherung zu behaupten', async () => {
  io.speichern.mockRejectedValueOnce(new Error('Schreibfehler'));
  const meldungen: AktionsMeldung[] = [];
  const ergebnis = await taggeUndSpeichereGesetzesXML(
    gesetz(),
    'TestG',
    new Date(),
    undefined,
    undefined,
    false,
    undefined,
    undefined,
    undefined,
    (meldung) => meldungen.push(meldung),
  );
  expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { grund: 'speichern' } });
  expect(meldungen).toHaveLength(1);
  expect(meldungen[0]!.text).toContain('bund:');
  expect(meldungen[0]!.text).not.toContain('gespeichert');
  expect(leseBannerStand()).toEqual([]);
});

it('trennt parallele echte Nachbereitungen mit eigenen Empfängern', async () => {
  const bund: AktionsMeldung[] = [];
  const bw: AktionsMeldung[] = [];
  const ergebnisse = await Promise.all([
    nachbereiteGesetzesXML(gesetz(), undefined, 'saetze-und-verweise', undefined, (m) =>
      bund.push(m),
    ),
    nachbereiteGesetzesXML(gesetz('de-bw'), undefined, 'saetze-und-verweise', undefined, (m) =>
      bw.push(m),
    ),
  ]);
  expect(ergebnisse.every((xml) => xml.includes('<satz zahl="1">'))).toBe(true);
  expect(bund).toHaveLength(1);
  expect(bw).toHaveLength(1);
  expect(bund[0]!.text).not.toContain('bw:');
  expect(bw[0]!.text).toContain('bw:');
  expect(leseBannerStand()).toEqual([]);
});

it('erhält Satzaufbaubefunde und den bisherigen Importbericht ohne zusätzliche Banner', async () => {
  const meldungen: AktionsMeldung[] = [];
  const bericht = vi.fn();
  const original = gesetz().replace(
    '<absatz>Siehe § 5 BGB. Weiterer Satz.</absatz>',
    '<fremd>Unbekannte Struktur.</fremd>',
  );
  const xml = await nachbereiteGesetzesXML(original, undefined, 'saetze', bericht, (m) =>
    meldungen.push(m),
  );
  expect(xml).toContain('<fremd>Unbekannte Struktur.</fremd>');
  expect(bericht).toHaveBeenCalledTimes(1);
  expect(meldungen).toHaveLength(1);
  expect(meldungen[0]).toMatchObject({
    text: bericht.mock.calls[0]![0],
    art: 'fehler',
    aenderungsstand: 'keine',
  });
  expect(leseBannerStand()).toEqual([]);
});

it('bündelt echte Referenzbefunde des gemeinsamen Kontexts auch bei einem Arbeitsabbruch', async () => {
  const meldungen: AktionsMeldung[] = [];
  const fehler = new Error('Nachbereitung abgebrochen');
  await expect(
    mitReferenzKontext(
      async (kontext) => {
        await Promise.all([
          nachbereiteGesetzesXML(gesetz(), kontext),
          taggeGesetzesXML(gesetz(), 'TestG', 'de-bund', kontext),
        ]);
        expect(meldungen).toEqual([]);
        throw fehler;
      },
      (m) => meldungen.push(m),
    ),
  ).rejects.toBe(fehler);
  expect(meldungen).toHaveLength(1);
  expect(meldungen[0]!.text.match(/bund:/g)).toHaveLength(1);
  expect(leseBannerStand()).toEqual([]);
});

it('liefert standalone Taggerdiagnosen an den ausdrücklichen Empfänger', async () => {
  const empfangen = vi.fn();
  await taggeGesetzesXML(gesetz(), 'TestG', 'de-bund', undefined, empfangen);
  expect(empfangen).toHaveBeenCalledTimes(1);
  expect(leseBannerStand()).toEqual([]);
});

it('trennt parallele Importdiagnosen beim Erfolg und beim Zielfehler', async () => {
  const bund: AktionsMeldung[] = [];
  const bw: AktionsMeldung[] = [];
  const ergebnisse = await Promise.all([
    taggeUndSpeichereGesetzesXML(
      gesetz(),
      'TestG',
      new Date(),
      undefined,
      undefined,
      false,
      undefined,
      undefined,
      undefined,
      (m) => bund.push(m),
    ),
    taggeUndSpeichereGesetzesXML(
      gesetz('de-bw'),
      'TestG',
      new Date(),
      undefined,
      undefined,
      false,
      undefined,
      {
        ziel: { dateiBasis: 'Falsch_de-bw', quelle: 'de-bw', kurztitel: 'Falsch' },
        vorSchreiben: async () => {},
      },
      undefined,
      (m) => bw.push(m),
    ),
  ]);
  expect(ergebnisse[0]!.art).toBe('erfolg');
  expect(ergebnisse[1]!.art).toBe('fehler');
  expect(io.speichern).toHaveBeenCalledTimes(1);
  expect(bund).toHaveLength(1);
  expect(bw).toHaveLength(1);
  expect(bund[0]!.text).not.toContain('bw:');
  expect(bw[0]!.text).toContain('bw:');
  expect(leseBannerStand()).toEqual([]);
});

it('schreibt Eigen- und Fremdverweis gemeinsam und liest beide Ziele aus der nachbereiteten Datei', async () => {
  io.dateien.set('resources/importindizes/de-bund.xml', index());
  const original = gesetz().replace('Siehe § 5 BGB. Weiterer Satz.', 'Siehe § 2 und § 5 BGB.');
  const xml = await nachbereiteGesetzesXML(original);
  expect(xml).toContain('§ <verweis norm="§ 2">2</verweis>');
  expect(xml).toContain('§ <verweis gesetz="BGB" normgeber="de-bund" norm="§ 5">5</verweis>');
  const gelesen = parseGesetzesXML(xml);
  assert(gelesen);
  const norm = gelesen.elemente[0];
  assert(norm);
  assert(norm.typ === 'norm');
  const verweise = norm.data.getaggteVerweise;
  assert(verweise);
  expect(verweise).toHaveLength(2);
  const [eigenverweis, fremdverweis] = verweise;
  assert(eigenverweis);
  expect(eigenverweis).toMatchObject({ zielBezeichnung: '§ 2' });
  expect(eigenverweis.zielgesetz).toBeUndefined();
  expect(fremdverweis).toMatchObject({
    zielBezeichnung: '§ 5',
    zielgesetz: { kurztitel: 'BGB', normgeber: 'de-bund' },
  });
});

it('erkennt die vereinbarten Bezeichnungen über die tatsächlichen Bundes- und Europareferenzen', async () => {
  for (const datei of ['importindizes/de-bund.xml', 'importindizes/de-bw.xml']) {
    io.dateien.set(`resources/${datei}`, readFileSync(`src-tauri/resources/${datei}`, 'utf8'));
  }
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund' };
  const meldungen = vi.fn();
  const kandidaten = await ladeGesetzeskandidaten(meldungen, bgb);
  expect(kandidaten).toContainEqual(
    expect.objectContaining({ kurztitel: 'GModG', normgeber: 'de-bund', abrufkennung: 'geg' }),
  );
  const bezeichnungen = bereiteMitgelieferteGesetzesbezeichnungenVor(kandidaten, meldungen);
  const faelle = [
    ['§ 1 des Kreditwesengesetzes', 'KWG', 'de-bund', '§ 1'],
    ['§ 1 des Achten Buches Sozialgesetzbuch', 'SGB 8', 'de-bund', '§ 1'],
    ['§ 1 SGB VIII', 'SGB 8', 'de-bund', '§ 1'],
    ['Artikel 1 des Grundgesetzes', 'GG', 'de-bund', 'Art. 1'],
    ['Artikel 5 der Verordnung (EU) 2016/679', 'DSGVO', 'eu', 'Art. 5'],
    ['Artikel 5 VO 2016/679', 'DSGVO', 'eu', 'Art. 5'],
    ['Artikel 5 der Datenschutz-Grundverordnung', 'DSGVO', 'eu', 'Art. 5'],
    ['§ 1 der Strafprozessordnung', 'StPO', 'de-bund', '§ 1'],
    ['Artikel 1 des Einführungsgesetzes zum Bürgerlichen Gesetzbuch', 'EGBGB', 'de-bund', 'Art. 1'],
  ] as const;
  const text = faelle
    .map(([angabe]) => `Siehe ${angabe} in der jeweils geltenden Fassung.`)
    .join(' ');
  const original = gesetz().replace('TestG', 'BGB').replace('Siehe § 5 BGB. Weiterer Satz.', text);
  const aktualisiert = await taggeGesetzesXML(original, 'BGB', 'de-bund', undefined, meldungen);
  for (const [angabe, kurztitel, normgeber, norm] of faelle) {
    expect(
      analysiereVerweistext(angabe, undefined, bezeichnungen, bgb.normgeber).abschnitte,
    ).toMatchObject([{ gesetzesauswahl: { referenz: { kurztitel, normgeber } } }]);
    expect(aktualisiert).toContain(`gesetz="${kurztitel}" normgeber="${normgeber}" norm="${norm}"`);
  }
  expect(aktualisiert.replace(/<\/?verweis\b[^>]*>/g, '')).toBe(original);
  expect(meldungen).not.toHaveBeenCalled();
});

it.each([
  ['de-bw', ['BGB:de-bund', 'PolG:de-bw', 'AEUV:eu', 'EMRK:europarat']],
  ['de-bund', ['BGB:de-bund', 'AEUV:eu', 'EMRK:europarat']],
  ['eu', ['AEUV:eu', 'EMRK:europarat']],
  ['europarat', []],
  ['de-by', []],
])(
  'erkennt in Gesetzen des Normgebers %s genau die Fremdgesetze seiner Referenzquellen',
  async (normgeber, erwartet) => {
    for (const datei of ['importindizes/de-bund.xml', 'importindizes/de-bw.xml']) {
      io.dateien.set(`resources/${datei}`, readFileSync(`src-tauri/resources/${datei}`, 'utf8'));
    }
    const text = 'Siehe § 5 BGB. Siehe § 6 PolG. Siehe Artikel 7 AEUV. Siehe Artikel 8 EMRK.';
    const original = gesetz(normgeber).replace('Siehe § 5 BGB. Weiterer Satz.', text);
    const empfangen = vi.fn();
    const getaggt = await taggeGesetzesXML(original, 'TestG', normgeber, undefined, empfangen);
    const fremdgesetze = [
      ...getaggt.matchAll(/<verweis gesetz="([^"]+)" normgeber="([^"]+)"/g),
    ].map(([, kurztitel, ziel]) => `${kurztitel}:${ziel}`);
    expect(fremdgesetze).toEqual(erwartet);
    expect(empfangen).not.toHaveBeenCalled();
  },
);

it.each([
  ['de-bund', 1],
  ['eu', 0],
  ['europarat', 0],
])(
  'meldet ein fehlendes Bundesaliasziel im Gesetz des Normgebers %s nur bei maßgeblicher Quelle',
  async (normgeber, anzahl) => {
    io.dateien.set('resources/importindizes/de-bund.xml', index());
    const original = gesetz(normgeber).replace('§ 5 BGB', '§ 5 des Kreditwesengesetzes');
    const empfangen = vi.fn();
    await taggeGesetzesXML(original, 'TestG', normgeber, undefined, empfangen);
    expect(empfangen).toHaveBeenCalledTimes(anzahl);
    if (anzahl) {
      expect(empfangen).toHaveBeenCalledWith(
        expect.objectContaining({ detail: expect.stringContaining('verweisaliase.xml: Alias') }),
      );
    }
  },
);

it('meldet das fehlende Aliasziel eines verwendeten Alias im Nachbereitungsvorgang', async () => {
  io.dateien.set('resources/importindizes/de-bund.xml', index());
  const original = gesetz().replace('§ 5 BGB', '§ 5 des Kreditwesengesetzes');
  const empfangen = vi.fn();
  const aktualisiert = await taggeGesetzesXML(original, 'TestG', 'de-bund', undefined, empfangen);
  expect(aktualisiert).toContain('§ <verweis norm="§ 5">5</verweis>');
  expect(empfangen).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      grund: 'verweiserkennungEingeschraenkt',
      detail: expect.stringContaining('KWG (de-bund)'),
    }),
  );
});

it('taggt im GesetzesXML den Wortlaut aus § 437 Nr. 2 BGB nur an den Normzahlen', async () => {
  const xml = gesetz()
    .replace('<kurztitel>TestG</kurztitel>', '<kurztitel>BGB</kurztitel>')
    .replace('<bezeichnung>§ 1</bezeichnung>', '<bezeichnung>§ 437</bezeichnung>')
    .replace('Siehe § 5 BGB. Weiterer Satz.', 'den §§ 440, 323 und 326 Abs. 5');
  const getaggt = await nachbereiteGesetzesXML(xml, undefined, 'verweise');
  expect(getaggt).toContain(
    'den §§ <verweis norm="§ 440">440</verweis>, <verweis norm="§ 323">323</verweis> und <verweis norm="§ 326">326</verweis> Abs. 5',
  );
});

function normMitAbsaetzen(zahl: number, ...absaetze: number[]): string {
  const text = absaetze.map((absatz) => `<absatz zahl="(${absatz})">Normtext.</absatz>`).join('');
  return `<norm id="n${zahl}"><bezeichnung>§ ${zahl}</bezeichnung><text>${text}</text></norm>`;
}

function normMitNummern(zahl: number, ...nummern: number[]): string {
  const eintraege = nummern.map((nummer) => `<nummer zahl="${nummer}.">Eintrag.</nummer>`).join('');
  return `<norm id="n${zahl}"><bezeichnung>§ ${zahl}</bezeichnung><text><absatz zahl="(1)"><satz zahl="1">Einleitung:${eintraege}</satz></absatz></text></norm>`;
}

function normMitBuchstaben(zahl: number, ...buchstaben: string[]): string {
  const eintraege = buchstaben
    .map((buchstabe) => `<litera buchstabe="${buchstabe})">Eintrag.</litera>`)
    .join('');
  return `<norm id="n${zahl}"><bezeichnung>§ ${zahl}</bezeichnung><text><absatz zahl="(1)"><satz zahl="1">Einleitung:${eintraege}</satz></absatz></text></norm>`;
}

function normMitUnterabsaetzen(zahl: number, ...unterabsaetze: number[]): string {
  const text = unterabsaetze
    .map((unterabsatz) => `<unterabsatz zahl="[${unterabsatz}]">Normtext.</unterabsatz>`)
    .join('');
  return `<norm id="n${zahl}"><bezeichnung>§ ${zahl}</bezeichnung><text><absatz zahl="(1)">${text}</absatz></text></norm>`;
}

function normMitFliesstext(zahl: number, text: string): string {
  return `<norm id="n${zahl}"><bezeichnung>§ ${zahl}</bezeichnung><text><absatz zahl="(1)">${text}</absatz></text></norm>`;
}

const paragraph2 = normMitAbsaetzen(2, 1);

it.each([
  [
    'vorhandene Zusatzangabe und § 2',
    '§ 5 Abs. 1, 2',
    normMitAbsaetzen(5, 1, 2) + paragraph2,
    false,
  ],
  [
    'nachweislich fehlende Zusatzangabe und vorhandener § 2',
    '§ 5 Abs. 1, 2',
    normMitAbsaetzen(5, 1) + paragraph2,
    true,
  ],
  ['beide Varianten unbelegt', '§ 5 Abs. 1, 2', normMitAbsaetzen(5, 1), false],
  ['fehlender § 5 bei vorhandenem § 2', '§ 5 Abs. 1, 2', paragraph2, false],
  ['nicht prüfbarer Satz', '§ 5 Abs. 1 Satz 1, 2', normMitAbsaetzen(5, 1) + paragraph2, false],
  ['nicht prüfbare Zusatzart', '§ 5 Alternative 1, 2', normMitAbsaetzen(5, 1) + paragraph2, false],
  ['vorhandene Nummer', '§ 5 Nr. 1, 2', normMitNummern(5, 1, 2) + paragraph2, false],
  ['nachweislich fehlende Nummer', '§ 5 Nr. 1, 2', normMitNummern(5, 1) + paragraph2, true],
  [
    'nur im Fließtext stehende Nummern',
    '§ 5 Nr. 1, 2',
    normMitFliesstext(5, '1. erstens, 2. zweitens') + paragraph2,
    false,
  ],
  [
    'Nummern nur außerhalb des genannten Absatzes',
    '§ 5 Abs. 2 Nr. 1, 2',
    normMitNummern(5, 1).replace('</text>', '<absatz zahl="(2)">Normtext.</absatz></text>') +
      paragraph2,
    false,
  ],
  [
    'nachweislich fehlender Buchstabe',
    '§ 5 Buchst. a, 2',
    normMitBuchstaben(5, 'a') + paragraph2,
    true,
  ],
  [
    'nur im Fließtext stehende Buchstaben',
    '§ 5 Buchst. a, 2',
    normMitFliesstext(5, 'a) erstens, b) zweitens') + paragraph2,
    false,
  ],
  [
    'nachweislich fehlender Unterabsatz',
    '§ 5 Abs. 1 UAbs. 1, 2',
    normMitUnterabsaetzen(5, 1, 3) + paragraph2,
    true,
  ],
  [
    'nicht gegliederte Unterabsätze',
    '§ 5 Abs. 1 UAbs. 1, 2',
    normMitAbsaetzen(5, 1) + paragraph2,
    false,
  ],
  [
    '§§ mit vorhandener Zusatzangabe',
    '§§ 5 Abs. 1, 2',
    normMitAbsaetzen(5, 1, 2) + paragraph2,
    true,
  ],
  ['§§ ohne Struktur', '§§ 5 Abs. 1, 2', '', true],
  [
    '§§ mit nur im Fließtext stehenden Nummern',
    '§§ 5 Nr. 1, 2',
    normMitFliesstext(5, '1. erstens, 2. zweitens') + paragraph2,
    true,
  ],
  ['eindeutige Kette mit neuer Zusatzangabe', '§ 5 Abs. 1, 2 Abs. 1', '', true],
])(
  'entscheidet bei %s im echten Nachbereitungsablauf',
  async (_fall, angabe, zielnormen, taggtZwei) => {
    const xml = gesetz('unbekannt')
      .replace('Siehe § 5 BGB. Weiterer Satz.', angabe)
      .replace('</inhalt>', zielnormen + '</inhalt>');
    const getaggt = await nachbereiteGesetzesXML(xml, undefined, 'verweise');
    expect(getaggt).toContain('<verweis norm="§ 5">5</verweis>');
    expect(getaggt.includes('<verweis norm="§ 2">2</verweis>')).toBe(taggtZwei);
    expect(io.lesen).not.toHaveBeenCalled();
    expect(leseBannerStand()).toEqual([]);
  },
);

it.each([false, true])(
  'bevorzugt die Zusatzfortsetzung im Fremdverweis bei gespeichertem Zielgesetz %s',
  async (installiert) => {
    io.dateien.set('resources/importindizes/de-bund.xml', index());
    const zielpfad = '/daten/LexLata/gesetze/BGB_de-bund.xml';
    if (installiert) {
      io.dateien.set(
        zielpfad,
        gesetz()
          .replace('<kurztitel>TestG</kurztitel>', '<kurztitel>BGB</kurztitel>')
          .replace('</inhalt>', normMitAbsaetzen(5, 1) + normMitAbsaetzen(2, 1) + '</inhalt>'),
      );
    }
    const xml = gesetz()
      .replace('Siehe § 5 BGB. Weiterer Satz.', '§ 5 Abs. 1, 2 BGB')
      .replace('</inhalt>', normMitAbsaetzen(5, 1) + normMitAbsaetzen(2, 1) + '</inhalt>');
    const getaggt = await nachbereiteGesetzesXML(xml, undefined, 'verweise');
    expect(getaggt).toContain(
      '§ <verweis gesetz="BGB" normgeber="de-bund" norm="§ 5">5</verweis> Abs. 1, 2 BGB',
    );
    expect(io.lesen).not.toHaveBeenCalledWith(zielpfad);
  },
);

it.each(['EMRK_europarat.xml', 'TestG_europarat.xml'])(
  'speichert das bereits aufbereitete Ressourcen-XML %s im Import unverändert',
  async (datei) => {
    const original = readFileSync('src-tauri/resources/europa/EMRK_europarat.xml', 'utf8');
    const kurztitel = datei.startsWith('EMRK') ? 'EMRK' : 'TestG';
    const xml = original.replace(
      '<kurztitel>EMRK</kurztitel>',
      `<kurztitel>${kurztitel}</kurztitel>`,
    );
    io.dateien.set(`resources/europa/${datei}`, xml);
    expect(xml).toContain('<verweis ');
    const ergebnis = await importiereGesetze([{ kurztitel, abrufkennung: datei }], 'europarat');
    expect(ergebnis.erfolgreiche).toMatchObject([{ kurztitel, normgeber: 'europarat' }]);
    expect(io.speichern.mock.calls[0]?.[1]).toBe(xml);
  },
);

const cloudQuellenXML =
  '<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>TestG</jurabk><langue>Testgesetz</langue></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein erster Satz. Siehe § 5 BGB und § 8 SGB VIII.</P></Content></text></textdaten></norm></dokumente>';

it('führt die Cloud-CLI in Node aus und bestätigt nur erfolgreich verarbeitete Staging-Ergebnisse', async () => {
  for (const pfad of [
    'importindizes/de-bund.xml',
    'importindizes/eu.xml',
    'europa/EMRK_europarat.xml',
  ]) {
    io.dateien.set(`resources/${pfad}`, readFileSync(`src-tauri/resources/${pfad}`, 'utf8'));
  }
  const konvertiert = importiereBundXML(cloudQuellenXML, 'Gesetze im Internet', 'TestG');
  assert(konvertiert.xmlString);
  const app = await taggeUndSpeichereGesetzesXML(konvertiert.xmlString, 'TestG', new Date());
  expect(app.art).toBe('erfolg');
  const appXML = io.speichern.mock.calls[0]?.[1];
  expect(typeof appXML).toBe('string');

  const ordner = await mkdtemp(join(tmpdir(), 'lexlata-cloud-fixture-'));
  const quellpfad = join(ordner, 'quelle.xml');
  const grundbestand = join(ordner, 'grundbestand.xml');
  const ersterAbruf = '2026-03-01T10:00:00Z';
  const zweiterAbruf = '2026-03-02T10:00:00Z';
  const starte = (bestand: string, abrufbeginn: string, ausgabe: string) =>
    promisify(execFile)(process.execPath, [
      '--import',
      'data:text/javascript,globalThis.fetch=()=>{throw Error("Netzzugriff");};',
      'scripts/werkzeuge/cloud/cloudLauf.mjs',
      '--bestand',
      bestand,
      '--quelle',
      quellpfad,
      '--kurztitel',
      'TestG',
      '--abrufbeginn',
      abrufbeginn,
      '--ausgabe',
      ausgabe,
    ]);

  try {
    await writeFile(
      grundbestand,
      '<grundbestand version="1"><infos><geaendert>2026-01-01T00:00:00Z</geaendert></infos><inhalt><de-bund><gesetz>TestG</gesetz></de-bund></inhalt></grundbestand>',
    );
    await writeFile(quellpfad, cloudQuellenXML);
    const ersterStand = join(ordner, 'erster-stand');
    expect((await starte(ordner, ersterAbruf, ersterStand)).stdout.trim()).toBe('neu');
    const gesetzPfad = join(ersterStand, 'de-bund', 'TestG.xml');
    const indexPfad = join(ersterStand, 'datenbankindex.xml');
    const [cloudXML, indexXML] = await Promise.all([
      readFile(gesetzPfad, 'utf8'),
      readFile(indexPfad, 'utf8'),
    ]);
    expect(gesetzesXMLOhneVeraenderlicheFelder(cloudXML)).toBe(
      gesetzesXMLOhneVeraenderlicheFelder(appXML),
    );
    expect(cloudXML).toContain('gesetz="SGB 8" normgeber="de-bund" norm="§ 8"');
    expect(cloudXML).toContain(`<letzteNeuerung>${ersterAbruf}</letzteNeuerung>`);
    expect(cloudXML).not.toMatch(/<(?:quellabrufzeit|importweg)>/);
    expect(indexXML).toContain(`<quellabrufzeit>${ersterAbruf}</quellabrufzeit>`);

    await copyFile(grundbestand, join(ersterStand, 'grundbestand.xml'));
    const folgelauf = join(ordner, 'folgelauf');
    expect((await starte(ersterStand, zweiterAbruf, folgelauf)).stdout.trim()).toBe('unveraendert');
    expect(await readdir(folgelauf)).toEqual(['datenbankindex.xml']);
    const folgeIndex = await readFile(join(folgelauf, 'datenbankindex.xml'), 'utf8');
    expect(folgeIndex).toContain(`<quellabrufzeit>${zweiterAbruf}</quellabrufzeit>`);
    expect(folgeIndex).toContain(`<letzteNeuerung>${ersterAbruf}</letzteNeuerung>`);

    const fehllauf = join(ordner, 'fehllauf');
    await writeFile(quellpfad, '<ungueltig>');
    await expect(starte(ersterStand, zweiterAbruf, fehllauf)).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('XML-Fehler'),
    });
    await expect(readdir(fehllauf)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await readFile(gesetzPfad, 'utf8')).toBe(cloudXML);
    expect(await readFile(indexPfad, 'utf8')).toBe(indexXML);
  } finally {
    await rm(ordner, { recursive: true, force: true });
  }
}, 10_000);
