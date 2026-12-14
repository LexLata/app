import { importindexFixture } from '@/test/import/europaImportFixtures';
// importindexVorinstallation.test.ts
//
// Deckt den Bundle->AppData-Kopiermechanismus ab: Kopieren wenn keine/ältere
// AppData-Version vorhanden ist, Überspringen bei gleich-/neuerer Version,
// einheitliche Dateinamen in Ressourcen und AppData sowie
// synchronisiereStartupImportindizes (Fehler-Isolation zwischen Dateien) und
// stelleStandardWieder (bedingungslos). Tauri-fs/-path sowie appDatenZugriff
// werden über In-Memory-Maps gemockt.

import { readFileSync } from 'node:fs';
import { appDatenLesen, sicherstelleOrdner } from '@/lib/persistenz/kern/kern.index';
import { pruefeXmlWohlgeformtheit } from '@/test/plattform/xmlPruefung';
import { assert, describe, it, expect, vi, beforeEach } from 'vitest';

const bundleDateien = new Map<string, string>();
const appDatenSpeicher = new Map<string, string>();
const resolveResourceAufrufe: string[] = [];

vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: vi.fn((pfad: string) => {
    const inhalt = bundleDateien.get(pfad);
    if (inhalt === undefined) return Promise.reject(new Error(`Ressource nicht gefunden: ${pfad}`));
    return Promise.resolve(inhalt);
  }),
}));

vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: vi.fn((relativ: string) => {
    resolveResourceAufrufe.push(relativ);
    return Promise.resolve(relativ);
  }),
}));

vi.mock('@/lib/persistenz/kern/dateizugriff/dateizugriff.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  mitDateiSperre: (_pfad: string, aktion: (token: string) => Promise<unknown>) => aktion('sperre'),
  sicherstelleOrdner: vi.fn(() => Promise.resolve()),
  appDatenLesen: vi.fn((pfad: string) => {
    const inhalt = appDatenSpeicher.get(pfad);
    if (inhalt === undefined) return Promise.reject(new Error('Datei nicht gefunden'));
    return Promise.resolve(inhalt);
  }),
  appDatenSchreiben: vi.fn((pfad: string, inhalt: string) => {
    appDatenSpeicher.set(pfad, inhalt);
    return Promise.resolve();
  }),
  appDatenImportindexExistiert: vi.fn((pfad: string) =>
    Promise.resolve(appDatenSpeicher.has(pfad)),
  ),
}));

import {
  synchronisiereEineDatei,
  synchronisiereStartupImportindizes,
  stelleStandardWieder,
} from './importindexVorinstallation';
import { validiereImportindex } from './importindexValidierung';

const BUND_ZIEL = 'de-bund.xml';
const BUND_APPDATA_PFAD = 'importindizes/de-bund.xml';
const BUND_RESSOURCE_PFAD = 'resources/importindizes/de-bund.xml';

const BW_ZIEL = 'de-bw.xml';
const BW_APPDATA_PFAD = 'importindizes/de-bw.xml';
const BW_RESSOURCE_PFAD = 'resources/importindizes/de-bw.xml';

function bundleXml(datum: string, normgeber = 'de-bund'): string {
  return `<importindex version="1"><infos><normgeber>${normgeber}</normgeber><datenquelle/><quellabrufzeit>${datum}</quellabrufzeit><letzteNeuerung>${datum}</letzteNeuerung></infos><inhalt/></importindex>`;
}

beforeEach(() => {
  vi.clearAllMocks();
  bundleDateien.clear();
  appDatenSpeicher.clear();
  resolveResourceAufrufe.length = 0;
});

// ---------------------------------------------------------------------------
// Einheitliche Ressourcen- und AppData-Namen
// ---------------------------------------------------------------------------

describe('Ressourcen- und AppData-Pfade', () => {
  it('MUTATIONSTEST: installiert de-bund.xml aus der gleichnamigen Ressource', async () => {
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
    await synchronisiereEineDatei(BUND_ZIEL);
    expect(resolveResourceAufrufe).toContain(BUND_RESSOURCE_PFAD);
    expect(appDatenSpeicher.has(BUND_APPDATA_PFAD)).toBe(true);
  });

  it('MUTATIONSTEST: löst "de-bw.xml" über "de-bw.xml" auf', async () => {
    bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z', 'de-bw'));
    await synchronisiereEineDatei(BW_ZIEL);
    expect(resolveResourceAufrufe).toContain(BW_RESSOURCE_PFAD);
  });

  it.each(['Zukuenftiges Standardgesetz.xml', 'Index Bundesrecht.xml', 'Index Landesrecht BW.xml'])(
    'weist den unbekannten oder alten Zieldateinamen %s vor jedem Zugriff zurück',
    async (ziel) => {
      bundleDateien.set(`resources/importindizes/${ziel}`, bundleXml('2026-01-01T00:00:00.000Z'));
      await expect(synchronisiereEineDatei(ziel)).rejects.toThrow(
        'Unbekannter Importindexdateiname',
      );
      expect(resolveResourceAufrufe).toEqual([]);
    },
  );
});

// ---------------------------------------------------------------------------
// synchronisiereEineDatei
// ---------------------------------------------------------------------------

describe('synchronisiereEineDatei', () => {
  it('kopiert die Bundle-Version, wenn in AppData noch keine Datei existiert', async () => {
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
    await synchronisiereEineDatei(BUND_ZIEL);
    expect(appDatenSpeicher.has(BUND_APPDATA_PFAD)).toBe(true);
  });

  it('kopiert die Bundle-Version, wenn die AppData-Version ein älteres <quellabrufzeit>-Datum trägt', async () => {
    appDatenSpeicher.set(BUND_APPDATA_PFAD, bundleXml('2020-01-01T00:00:00.000Z'));
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
    await synchronisiereEineDatei(BUND_ZIEL);
    expect(
      validiereImportindex(
        appDatenSpeicher.get(BUND_APPDATA_PFAD) ?? '',
      ).quellabrufzeit.toISOString(),
    ).toBe('2026-01-01T00:00:00.000Z');
  });

  it('MUTATIONSTEST: überspringt das Kopieren, wenn die AppData-Version ein NEUERES <quellabrufzeit>-Datum trägt (bundleDatum <= appDataDatum, nicht "<")', async () => {
    appDatenSpeicher.set(BUND_APPDATA_PFAD, bundleXml('2026-02-01T00:00:00.000Z'));
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
    await synchronisiereEineDatei(BUND_ZIEL);
    expect(appDatenSpeicher.get(BUND_APPDATA_PFAD)).toBe(bundleXml('2026-02-01T00:00:00.000Z'));
  });

  it('MUTATIONSTEST: überspringt das Kopieren auch bei GLEICHEM <quellabrufzeit>-Datum (Grenzfall der "<="-Bedingung)', async () => {
    const gleichesDatum = '2026-01-01T00:00:00.000Z';
    appDatenSpeicher.set(BUND_APPDATA_PFAD, bundleXml(gleichesDatum));
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml(gleichesDatum));
    await synchronisiereEineDatei(BUND_ZIEL);
    // Unverändert (kein appDatenSchreiben-Aufruf) -> exakt der Ausgangswert.
    expect(appDatenSpeicher.get(BUND_APPDATA_PFAD)).toBe(bundleXml(gleichesDatum));
  });

  it('setzt beim Kopieren herkunft="standard"', async () => {
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
    await synchronisiereEineDatei(BUND_ZIEL);
    expect(validiereImportindex(appDatenSpeicher.get(BUND_APPDATA_PFAD) ?? '').herkunft).toBe(
      'standard',
    );
  });

  it('wirft einen Fehler, wenn die Bundle-XML kein <quellabrufzeit>-Element enthält UND bereits eine AppData-Version existiert (Datumsvergleich schlägt fehl)', async () => {
    appDatenSpeicher.set(BUND_APPDATA_PFAD, bundleXml('2020-01-01T00:00:00.000Z'));
    bundleDateien.set(BUND_RESSOURCE_PFAD, '<importindex></importindex>');
    await expect(synchronisiereEineDatei(BUND_ZIEL)).rejects.toThrow('Ungültiges Importindex-XML');
  });

  it('installiert ungültige Standards auch ohne vorhandenen Bestand nicht', async () => {
    bundleDateien.set(BUND_RESSOURCE_PFAD, '<importindex></importindex>');
    await expect(synchronisiereEineDatei(BUND_ZIEL)).rejects.toThrow();
    expect(appDatenSpeicher.has(BUND_APPDATA_PFAD)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// synchronisiereStartupImportindizes
// ---------------------------------------------------------------------------

describe('synchronisiereStartupImportindizes', () => {
  it('gleicht sowohl Bundesrecht- als auch Landesrecht-BW-Index ab', async () => {
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
    bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z', 'de-bw'));
    await synchronisiereStartupImportindizes();
    expect(appDatenSpeicher.has(BUND_APPDATA_PFAD)).toBe(true);
    expect(appDatenSpeicher.has(BW_APPDATA_PFAD)).toBe(true);
  });

  it('MUTATIONSTEST: ein Fehler bei EINER Datei (z.B. Ressource fehlt) verhindert nicht den Abgleich der ANDEREN', async () => {
    // BUND_RESSOURCE_PFAD wird absichtlich NICHT gesetzt -> readTextFile wirft.
    bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z', 'de-bw'));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ergebnis = await synchronisiereStartupImportindizes();
    expect(ergebnis.art).toBe('teilweise');
    assert(ergebnis.art !== 'vollstaendig');
    // Bund fehlt, EU-Ressource ist hier ebenfalls nicht hinterlegt; BW bleibt nutzbar.
    expect(ergebnis.fehler.map((f) => f.kategorie)).toEqual(['de-bund', 'eu']);
    expect(appDatenSpeicher.has(BUND_APPDATA_PFAD)).toBe(false);
    expect(appDatenSpeicher.has(BW_APPDATA_PFAD)).toBe(true);
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});

describe('Ergebnis des Startabgleichs', () => {
  function alleRessourcen() {
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z'));
    bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z', 'de-bw'));
    bundleDateien.set('resources/importindizes/eu.xml', importindexFixture());
  }

  it('meldet vollständigen Erfolg, wenn alle Quellen abgeglichen sind', async () => {
    alleRessourcen();
    expect(await synchronisiereStartupImportindizes()).toEqual({ art: 'vollstaendig' });
  });

  it('meldet Fehlschlag, wenn keine Quelle abgeglichen werden kann', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ergebnis = await synchronisiereStartupImportindizes();
    expect(ergebnis.art).toBe('fehlgeschlagen');
    assert(ergebnis.art !== 'vollstaendig');
    expect(ergebnis.fehler.map((f) => f.kategorie)).toEqual(['de-bund', 'de-bw', 'eu']);
    vi.mocked(console.error).mockRestore();
  });
});

describe('bereiteImportindizesVor', () => {
  async function frischesModul() {
    vi.resetModules();
    return import('./importindexVorinstallation');
  }
  const ressourcenLesungen = () =>
    resolveResourceAufrufe.filter((p) => p.startsWith('resources/importindizes/')).length;

  it('teilt einen laufenden Versuch und ein vollständiges Ergebnis', async () => {
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z'));
    bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z', 'de-bw'));
    bundleDateien.set('resources/importindizes/eu.xml', importindexFixture());
    const { bereiteImportindizesVor } = await frischesModul();
    const start = bereiteImportindizesVor();
    const bedarf = bereiteImportindizesVor();
    expect(bedarf).toBe(start);
    expect(await start).toEqual({ art: 'vollstaendig' });
    expect(await bereiteImportindizesVor()).toEqual({ art: 'vollstaendig' });
    expect(ressourcenLesungen()).toBe(3);
  });

  it('wiederholt nach Teilfehler mit einem neuen Versuch und bestätigt dann den Erfolg', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z', 'de-bw'));
    bundleDateien.set('resources/importindizes/eu.xml', importindexFixture());
    const { bereiteImportindizesVor } = await frischesModul();
    expect((await bereiteImportindizesVor()).art).toBe('teilweise');
    // Die übrigen Quellen bleiben nutzbar.
    expect(appDatenSpeicher.has(BW_APPDATA_PFAD)).toBe(true);
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z'));
    expect(await bereiteImportindizesVor()).toEqual({ art: 'vollstaendig' });
    expect(appDatenSpeicher.has(BUND_APPDATA_PFAD)).toBe(true);
    vi.mocked(console.error).mockRestore();
  });

  it('versucht nach Teilfehler nur die fehlgeschlagene Quelle erneut, bis sie gelingt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z', 'de-bw'));
    bundleDateien.set('resources/importindizes/eu.xml', importindexFixture());
    const { bereiteImportindizesVor } = await frischesModul();
    expect((await bereiteImportindizesVor()).art).toBe('teilweise');
    const gelesen = () => resolveResourceAufrufe.splice(0);
    gelesen();
    const erneut = await bereiteImportindizesVor();
    expect(erneut.art).toBe('teilweise');
    assert(erneut.art !== 'vollstaendig');
    expect(erneut.fehler.map((f) => f.kategorie)).toEqual(['de-bund']);
    expect(gelesen()).toEqual([BUND_RESSOURCE_PFAD]);
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z'));
    expect(await bereiteImportindizesVor()).toEqual({ art: 'vollstaendig' });
    expect(gelesen()).toEqual([BUND_RESSOURCE_PFAD]);
    // Vollständig: Weitere Bedarfe teilen das Ergebnis ohne erneuten Abgleich.
    expect(await bereiteImportindizesVor()).toEqual({ art: 'vollstaendig' });
    expect(gelesen()).toEqual([]);
    vi.mocked(console.error).mockRestore();
  });

  it('wiederholt nach Fehlschlag', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bereiteImportindizesVor } = await frischesModul();
    expect((await bereiteImportindizesVor()).art).toBe('fehlgeschlagen');
    const vorher = ressourcenLesungen();
    await bereiteImportindizesVor();
    expect(ressourcenLesungen()).toBe(vorher + 3);
    vi.mocked(console.error).mockRestore();
  });
});

// ---------------------------------------------------------------------------
// stelleStandardWieder
// ---------------------------------------------------------------------------

describe('stelleStandardWieder', () => {
  it('ersetzt eine bestehende AppData-Version bedingungslos durch die Bundle-Version, auch wenn diese ÄLTER ist', async () => {
    appDatenSpeicher.set(BUND_APPDATA_PFAD, bundleXml('2026-02-01T00:00:00.000Z'));
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2020-01-01T00:00:00.000Z'));
    await stelleStandardWieder('de-bund');
    expect(
      validiereImportindex(
        appDatenSpeicher.get(BUND_APPDATA_PFAD) ?? '',
      ).quellabrufzeit.toISOString(),
    ).toBe('2020-01-01T00:00:00.000Z');
  });

  it('markiert das Ergebnis mit herkunft="standard"', async () => {
    bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
    await stelleStandardWieder('de-bund');
    expect(validiereImportindex(appDatenSpeicher.get(BUND_APPDATA_PFAD) ?? '').herkunft).toBe(
      'standard',
    );
  });
});

describe('tatsächlich gebündelte Indizes', () => {
  it.each(['de-bund', 'de-bw', 'eu'] as const)(
    '%s: Erstinstallation, Datumsabgleich und Standard wiederherstellen',
    async (kategorie) => {
      const dateiname = `${kategorie}.xml`;
      const ziel = `importindizes/${dateiname}`;
      const ressource = `resources/${ziel}`;
      const xml = readFileSync(ressource.replace(/^resources/, 'src-tauri/resources'), 'utf8');
      pruefeXmlWohlgeformtheit(xml);
      const dokument = new DOMParser().parseFromString(xml, 'text/xml');
      expect(dokument.documentElement.localName).toBe('importindex');
      const quellabrufzeit = dokument.querySelector('quellabrufzeit')?.textContent?.trim();
      expect(quellabrufzeit).toBeTruthy();
      const bundleZeitpunkt = new Date(quellabrufzeit!);
      expect(Number.isFinite(bundleZeitpunkt.getTime())).toBe(true);
      bundleDateien.set(ressource, xml);
      await synchronisiereEineDatei(dateiname);
      const standard = appDatenSpeicher.get(ziel)!;
      pruefeXmlWohlgeformtheit(standard);
      expect(validiereImportindex(standard, kategorie)).toMatchObject({
        quellabrufzeit: bundleZeitpunkt,
        letzteNeuerung: bundleZeitpunkt,
        herkunft: 'standard',
      });
      expect(standard.replace(' herkunft="standard"', '')).toBe(
        xml.replace(/ herkunft="(?:nutzer|standard)"/, ''),
      );
      const einTag = 24 * 60 * 60 * 1000;
      const aelter = new Date(bundleZeitpunkt.getTime() - einTag).toISOString();
      const alterBestand = xml.replaceAll(quellabrufzeit!, aelter);
      appDatenSpeicher.set(ziel, alterBestand);
      await synchronisiereEineDatei(dateiname);
      expect(appDatenSpeicher.get(ziel)).toBe(standard);
      const neuer = new Date(bundleZeitpunkt.getTime() + 1000).toISOString();
      const neuerBestand = xml.replace(/(<quellabrufzeit[^>]*>)[^<]+/, `$1${neuer}`);
      appDatenSpeicher.set(ziel, neuerBestand);
      await synchronisiereEineDatei(dateiname);
      expect(appDatenSpeicher.get(ziel)).toBe(neuerBestand);
      await stelleStandardWieder(kategorie);
      expect(appDatenSpeicher.get(ziel)).toBe(standard);
    },
    8_000,
  );
});

it('lässt ausschließlich alte AppData-Dateien unverändert und installiert beide neuen Standards', async () => {
  const alteDateien = new Map([
    ['indizes/Index Bundesrecht.xml', bundleXml('2026-02-01T00:00:00.000Z')],
    ['indizes/Index Landesrecht BW.xml', 'defekter alter Bestand'],
    ['indizes/Index Landesrecht BW.xml.vorherige-version', 'alte Sicherung'],
  ]);
  for (const [pfad, inhalt] of alteDateien) appDatenSpeicher.set(pfad, inhalt);
  bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z'));
  bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00.000Z', 'de-bw'));
  await synchronisiereStartupImportindizes();
  expect(appDatenSpeicher.size).toBe(alteDateien.size + 2);
  expect(vi.mocked(appDatenLesen).mock.calls.map(([pfad]) => pfad)).toEqual([
    BUND_APPDATA_PFAD,
    BW_APPDATA_PFAD,
  ]);
  expect(vi.mocked(sicherstelleOrdner).mock.calls).toEqual([['importindizes'], ['importindizes']]);
  for (const [pfad, inhalt] of alteDateien) expect(appDatenSpeicher.get(pfad)).toBe(inhalt);
  expect(appDatenSpeicher.has(BUND_APPDATA_PFAD)).toBe(true);
  expect(appDatenSpeicher.has(BW_APPDATA_PFAD)).toBe(true);
});

it('installiert beim Start auch den EU-Standard aus eu.xml', async () => {
  const inhalt = importindexFixture();
  bundleDateien.set('resources/importindizes/eu.xml', inhalt);
  bundleDateien.set(BUND_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z'));
  bundleDateien.set(BW_RESSOURCE_PFAD, bundleXml('2026-01-01T00:00:00Z', 'de-bw'));
  await synchronisiereStartupImportindizes();
  expect(resolveResourceAufrufe).toContain('resources/importindizes/eu.xml');
  expect(appDatenSpeicher.get('importindizes/eu.xml')).toContain('<normgeber>eu</normgeber>');
});

it('ersetzt einen installierten Importindex im alten Quellenformat durch den mitgelieferten Stand', async () => {
  const standard = bundleXml('2026-01-01T00:00:00Z');
  bundleDateien.set(BUND_RESSOURCE_PFAD, standard);
  const alt = bundleXml('2026-02-01T00:00:00Z').replace(
    '<normgeber>de-bund</normgeber><datenquelle/>',
    '<' + 'quelle>gesetze-im-internet.de</' + 'quelle>',
  );
  appDatenSpeicher.set(BUND_APPDATA_PFAD, alt);
  await synchronisiereEineDatei(BUND_ZIEL);
  expect(appDatenSpeicher.get(BUND_APPDATA_PFAD)).toContain('<normgeber>de-bund</normgeber>');
  expect(
    validiereImportindex(appDatenSpeicher.get(BUND_APPDATA_PFAD) ?? '').quellabrufzeit,
  ).toEqual(validiereImportindex(standard).quellabrufzeit);
});

it.each([
  (xml: string) => xml.replace(/<quellabrufzeit>.*?<\/quellabrufzeit>/, ''),
  (xml: string) => xml.replace(/<letzteNeuerung>.*?<\/letzteNeuerung>/, ''),
  (xml: string) => xml.replace('2026-02-01', '2025-02-01'),
  (xml: string) => xml.replaceAll('quellabrufzeit', 'verarbeitungszeit'),
])(
  'installiert bei ungültigem lokalem Zeitstempelvertrag den geprüften Standard',
  async (aendere) => {
    const standard = bundleXml('2026-01-01T00:00:00Z');
    bundleDateien.set(BUND_RESSOURCE_PFAD, standard);
    appDatenSpeicher.set(BUND_APPDATA_PFAD, aendere(bundleXml('2026-02-01T00:00:00Z')));
    await synchronisiereEineDatei(BUND_ZIEL);
    expect(validiereImportindex(appDatenSpeicher.get(BUND_APPDATA_PFAD) ?? '')).toMatchObject({
      quellabrufzeit: new Date('2026-01-01T00:00:00Z'),
      letzteNeuerung: new Date('2026-01-01T00:00:00Z'),
      herkunft: 'standard',
    });
  },
);
