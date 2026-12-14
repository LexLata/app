// @vitest-environment jsdom
// Unsichtbarer Erstimport über den gespeicherten Datenbankindex (Phase 31).
// Ersetzt werden Netz (Datenbankdownload), nativer gespeicherter Index, Sperre, Dateibestand
// sowie ausnahmsweise die Originalquellenadapter, deren Verhalten eigene Tests prüfen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Datenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import type { EuNichtBeschaffbar } from '@/lib/domain/gesetz/euFassungswahl';
import type {
  EuRueckfallErsatz,
  ImportEinzelErgebnis,
} from '@/lib/import/intern/importvertrag.types';
import { formatDatumLang } from '@/lib/utils/datumFormat';

const umgebung = vi.hoisted(() => ({
  gespeichert: new Map<string, string>(),
  speichern: vi.fn(),
  gespeicherterIndex: vi.fn(),
  internet: vi.fn(),
  bund: vi.fn(),
  bw: vi.fn(),
  eu: vi.fn(),
}));

vi.mock('@tauri-apps/plugin-http', () => ({ fetch: umgebung.internet }));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  leseGesetz: async (referenz: Gesetzesreferenz) =>
    umgebung.gespeichert.has(referenz.kurztitel)
      ? { status: 'geladen', gesetz: { ...referenz, elemente: [] }, befunde: [] }
      : { status: 'fehlt', befunde: [] },
  speichereGesetz: async (gesetz: GesetzDarstellung, xml: string) => {
    umgebung.speichern(gesetz, xml);
    umgebung.gespeichert.set(gesetz.kurztitel, xml);
    return { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber };
  },
}));
vi.mock('@/lib/import/intern/datenbankzugriff/datenbankzugriff.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  liesGespeichertenDatenbankindex: umgebung.gespeicherterIndex,
}));
vi.mock('@/lib/import/intern/bund/bund.index', () => ({ importiereVomInternet: umgebung.bund }));
vi.mock('@/lib/import/intern/bw/bw.index', () => ({
  importiereGesetzVomInternetBW: umgebung.bw,
}));
vi.mock('@/lib/import/intern/eu/eu.index', () => ({ importiereVomInternetEU: umgebung.eu }));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  alleImportindexEintraege: async () => [{ kurztitel: 'DSGVO', abrufkennung: '32016R0679' }],
}));
vi.mock('@/lib/import/gesetzesimport/importvorgang/importvorgang.index', () => ({
  mitManuellemImportVorgang: (arbeit: () => Promise<unknown>) => arbeit(),
}));
vi.mock('@/lib/plattform/gesetz-vorgangssperre/gesetz-vorgangssperre.index', () => ({
  versucheGesetzSperreZuErhalten: async () => async () => {},
}));
vi.mock('@/lib/banner/banner.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  zeigeBanner: vi.fn(),
}));

import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { importiereGesetze } from '@/lib/import/gesetzesimport/gesetzesimport.index';

const JETZT = new Date('2026-12-13T12:00:00Z');
const TAG = 24 * 60 * 60 * 1000;
const N = new Date('2026-11-01T00:00:00Z');

function datenbankdatei(kurztitel: string, normgeber: string, fassung = '') {
  return `<gesetz version="1"><infos><langtitel>${kurztitel}-Gesetz</langtitel><kurztitel>${kurztitel}</kurztitel><normgeber>${normgeber}</normgeber>${fassung}<letzteNeuerung>2026-11-01T00:00:00Z</letzteNeuerung></infos><inhalt><norm id="1"><bezeichnung>§ 1</bezeichnung><text><absatz>Datenbanktext.</absatz></text></norm></inhalt></gesetz>`;
}

const DATEIEN: Record<string, string> = {
  BGB: datenbankdatei('BGB', 'de-bund'),
  HGB: datenbankdatei('HGB', 'de-bund'),
  LBO: datenbankdatei('LBO', 'de-bw'),
  DSGVO: datenbankdatei('DSGVO', 'eu', '<fassung art="original"/>'),
};

function index(alterInTagen: number, ohne: string[] = []): Datenbankindex {
  const zeiten = {
    quellabrufzeit: new Date(JETZT.getTime() - alterInTagen * TAG),
    letzteNeuerung: N,
  };
  return {
    verarbeitungszeit: zeiten.quellabrufzeit,
    gesetze: [
      { normgeber: 'de-bund' as const, kurztitel: 'BGB', ...zeiten },
      { normgeber: 'de-bund' as const, kurztitel: 'HGB', ...zeiten },
      { normgeber: 'de-bw' as const, kurztitel: 'LBO', ...zeiten },
      {
        normgeber: 'eu' as const,
        kurztitel: 'DSGVO',
        angebote: [{ fassung: 'original' as const, ...zeiten }],
      },
    ].filter(({ kurztitel }) => !ohne.includes(kurztitel)),
    importindizes: [],
  };
}

function direktErfolg(kurztitel: string, normgeber: string): ImportEinzelErgebnis {
  return {
    art: 'erfolg',
    gesetz: {
      kurztitel,
      normgeber,
      langtitel: kurztitel,
      hatGliederungsartikel: false,
      elemente: [],
    },
  };
}
const offline: ImportEinzelErgebnis = {
  art: 'fehler',
  fehler: { grund: 'keineVerbindung', meldung: 'Keine Verbindung.' },
};

function datenbankabrufe() {
  return umgebung.internet.mock.calls.length;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(JETZT);
  localStorage.clear();
  einstellungen.euFassung.schreibe('original');
  umgebung.gespeichert.clear();
  umgebung.speichern.mockReset();
  umgebung.internet.mockReset();
  umgebung.internet.mockImplementation(async (url: string) => {
    const kurztitel = Object.keys(DATEIEN).find((titel) => url.includes(titel));
    return new Response(kurztitel ? DATEIEN[kurztitel] : '', { status: kurztitel ? 200 : 404 });
  });
  umgebung.gespeicherterIndex.mockReset();
  umgebung.gespeicherterIndex.mockResolvedValue({ art: 'gueltig', index: index(7) });
  umgebung.bund.mockReset().mockResolvedValue(direktErfolg('BGB', 'de-bund'));
  umgebung.bw.mockReset().mockResolvedValue(direktErfolg('LBO', 'de-bw'));
  umgebung.eu.mockReset().mockResolvedValue(direktErfolg('DSGVO', 'eu'));
});

afterEach(() => {
  vi.useRealTimers();
});

const FAELLE = [
  ['BGB-Fall', 'BGB', 'de-bund', undefined, () => umgebung.bund],
  ['LBO-Fall', 'LBO', 'de-bw', 'de-bw', () => umgebung.bw],
  ['DSGVO-Fall', 'DSGVO', 'eu', 'eu', () => umgebung.eu],
] as const;

function eingabe(kurztitel: string) {
  return kurztitel === 'DSGVO' ? { kurztitel, abrufkennung: '32016R0679' } : kurztitel;
}

describe('Erstimport über die LexLata-Datenbank', () => {
  it.each(FAELLE)(
    '%s: genau sieben Tage alte Q -> Datenbankdatei ohne Quellenabruf mit DB-Q/N und Importweg',
    async (_fall, kurztitel, normgeber, quellenwahl, quelle) => {
      const ergebnis = await importiereGesetze([eingabe(kurztitel)], quellenwahl);

      expect(quelle()).not.toHaveBeenCalled();
      expect(datenbankabrufe()).toBe(1);
      expect(umgebung.speichern).toHaveBeenCalledTimes(1);
      const xml = String(umgebung.speichern.mock.calls[0]?.[1]);
      expect(xml).toContain('<quellabrufzeit>2026-12-06T12:00:00Z</quellabrufzeit>');
      expect(xml).toContain('<letzteNeuerung>2026-11-01T00:00:00Z</letzteNeuerung>');
      expect(xml).toContain('<importweg>datenbank</importweg>');
      // Inhalt unverändert übernommen, keine erneute Nachbereitung.
      expect(xml).toContain('<absatz>Datenbanktext.</absatz>');
      expect(ergebnis.fehlgeschlagene).toEqual([]);
      expect(ergebnis.erfolgreiche[0]).toMatchObject({
        kurztitel,
        normgeber,
        importweg: 'datenbank',
        quellabrufzeit: new Date('2026-12-06T12:00:00Z'),
        letzteNeuerung: N,
      });
    },
  );

  it.each(FAELLE)(
    '%s: ältere Q -> Originalquelle zuerst, bei Erfolg kein Datenbankabruf',
    async (_fall, kurztitel, _normgeber, quellenwahl, quelle) => {
      umgebung.gespeicherterIndex.mockResolvedValue({
        art: 'gueltig',
        index: index(7 + 1 / (24 * 3600)),
      });
      const ergebnis = await importiereGesetze([eingabe(kurztitel)], quellenwahl);

      expect(quelle()).toHaveBeenCalledTimes(1);
      expect(datenbankabrufe()).toBe(0);
      expect(ergebnis.erfolgreiche).toHaveLength(1);
    },
  );

  it.each(FAELLE)(
    '%s: ältere Q und fehlgeschlagene Originalquelle -> Datenbank mit Hinweis auf echte Q',
    async (_fall, kurztitel, _normgeber, quellenwahl, quelle) => {
      umgebung.gespeicherterIndex.mockResolvedValue({ art: 'gueltig', index: index(30) });
      quelle().mockResolvedValue(offline);
      const meldungen: { text: string }[] = [];

      const ergebnis = await importiereGesetze([eingabe(kurztitel)], quellenwahl, undefined, (m) =>
        meldungen.push(m),
      );

      expect(quelle()).toHaveBeenCalledTimes(1);
      expect(datenbankabrufe()).toBe(1);
      expect(ergebnis.erfolgreiche[0]).toMatchObject({ importweg: 'datenbank' });
      const q = new Date(JETZT.getTime() - 30 * TAG);
      expect(meldungen.map(({ text }) => text)).toContain(
        `${kurztitel}: Der Abruf aus der Originalquelle ist fehlgeschlagen. Stattdessen wurde die Fassung der LexLata-Datenbank importiert (zuletzt geprüft: ${formatDatumLang(q)}).`,
      );
    },
  );

  it('Q in der Zukunft gilt nicht als aktuell -> Originalquelle zuerst', async () => {
    umgebung.gespeicherterIndex.mockResolvedValue({ art: 'gueltig', index: index(-1) });
    const ergebnis = await importiereGesetze(['BGB']);

    expect(umgebung.bund).toHaveBeenCalledTimes(1);
    expect(datenbankabrufe()).toBe(0);
    expect(ergebnis.erfolgreiche).toHaveLength(1);
  });

  it('aktuelle Q, aber Datenbankdatei fehlerhaft -> Originalquelle', async () => {
    umgebung.internet.mockResolvedValue(new Response('kaputt'));
    const ergebnis = await importiereGesetze(['BGB']);

    expect(datenbankabrufe()).toBe(1);
    expect(umgebung.bund).toHaveBeenCalledTimes(1);
    expect(ergebnis.erfolgreiche).toHaveLength(1);
    expect(umgebung.speichern).not.toHaveBeenCalled();
  });

  it('alte Q, Original- und Datenbankabruf scheitern -> Fehler der Originalquelle', async () => {
    umgebung.gespeicherterIndex.mockResolvedValue({ art: 'gueltig', index: index(30) });
    umgebung.bund.mockResolvedValue(offline);
    umgebung.internet.mockRejectedValue(new TypeError('offline'));

    const ergebnis = await importiereGesetze(['BGB']);

    expect(ergebnis.fehlgeschlagene).toEqual([{ kurztitel: 'BGB', fehler: offline.fehler }]);
    expect(umgebung.speichern).not.toHaveBeenCalled();
  });

  it.each([
    ['fehlender', { art: 'fehlend' }],
    ['defekter', { art: 'ungueltig', meldung: 'kaputt' }],
    ['nicht lesbarer', { art: 'lesen', meldung: 'Zugriff' }],
    ['gültiger Index ohne Angebot', { art: 'gueltig', index: index(0, ['BGB']) }],
  ])('%s Index -> nur Originalquelle', async (_fall, stand) => {
    umgebung.gespeicherterIndex.mockResolvedValue(stand);
    umgebung.bund.mockResolvedValue(offline);

    const ergebnis = await importiereGesetze(['BGB']);

    expect(umgebung.bund).toHaveBeenCalledTimes(1);
    expect(datenbankabrufe()).toBe(0);
    expect(ergebnis.fehlgeschlagene).toHaveLength(1);
  });

  it('ausgeschaltete Datenbank -> kein Index, kein Datenbanknetz', async () => {
    einstellungen.datenbankVerwenden.schreibe(false);
    await importiereGesetze(['BGB']);
    await importiereGesetze([eingabe('DSGVO')], 'eu');

    expect(umgebung.gespeicherterIndex).not.toHaveBeenCalled();
    expect(datenbankabrufe()).toBe(0);
    expect(umgebung.bund).toHaveBeenCalledTimes(1);
    expect(umgebung.eu).toHaveBeenCalledTimes(1);
  });

  it('DB-Intervall Nie: gespeicherter Index genutzt, ohne Indexnachladen; ein Snapshot je Vorgang', async () => {
    einstellungen.datenbankAktualisierungsintervall.schreibe('nie');
    await importiereGesetze(['BGB', 'HGB']);

    expect(umgebung.gespeicherterIndex).toHaveBeenCalledTimes(1);
    expect(umgebung.internet.mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringContaining('datenbankindex'),
    );
    expect(umgebung.speichern).toHaveBeenCalledTimes(2);
  });

  it('vorhandenes Gesetz -> keine Datenbankübernahme', async () => {
    umgebung.gespeichert.set('BGB', '<gesetz/>');
    umgebung.bund.mockResolvedValue({
      art: 'fehler',
      fehler: { grund: 'bereitsVorhanden', meldung: 'vorhanden' },
    });
    const ergebnis = await importiereGesetze(['BGB']);

    expect(umgebung.speichern).not.toHaveBeenCalled();
    expect(ergebnis.fehlgeschlagene[0]?.fehler.grund).toBe('bereitsVorhanden');
  });
});

// EU-Erstimport mit mehreren Datenbankangeboten: Datenbankvorrang und gemeinsamer
// Fassungsrückfall nach der Erstimport-Rangfolge (Originalquelle als Adapter ersetzt).
type Fassung = 'original' | 'konsolidiert' | 'konsolidiert-mit-erwaegungsgruenden';
const FASSUNGEN = ['konsolidiert-mit-erwaegungsgruenden', 'konsolidiert', 'original'] as const;
const STICHTAG = '2026-10-01';

function euDatei(fassung: Fassung) {
  const kopf =
    fassung === 'original'
      ? '<fassung art="original"/>'
      : `<fassung art="konsolidiert" stichtag="${STICHTAG}"${fassung === 'konsolidiert' ? '' : ' erwaegungsgruendeErgaenzt="true"'}/>`;
  const erwaegungsgrund =
    fassung === 'konsolidiert-mit-erwaegungsgruenden'
      ? '<norm id="e1" typ="erwaegungsgrund"><bezeichnung>(1)</bezeichnung><text><absatz>Grund.</absatz></text></norm>'
      : '';
  return `<gesetz version="1"><infos><langtitel>DSGVO-Gesetz</langtitel><kurztitel>DSGVO</kurztitel><normgeber>eu</normgeber>${kopf}<letzteNeuerung>2026-11-01T00:00:00Z</letzteNeuerung></infos><inhalt>${erwaegungsgrund}<norm id="1"><bezeichnung>Art. 1</bezeichnung><text><absatz>DB-${fassung}.</absatz></text></norm></inhalt></gesetz>`;
}

type DatenbankangebotEU = Extract<
  Datenbankindex['gesetze'][number],
  { angebote: unknown }
>['angebote'][number];

/** Alter der Q je angebotener Fassungsart in Tagen; fehlende Art = kein Angebot. */
function euIndex(alter: Partial<Record<Fassung, number>>): Datenbankindex {
  const zeiten = (tage: number) => ({
    quellabrufzeit: new Date(JETZT.getTime() - tage * TAG),
    letzteNeuerung: N,
  });
  const angebote = FASSUNGEN.flatMap((fassung): DatenbankangebotEU[] => {
    const tage = alter[fassung];
    if (tage === undefined) return [];
    return fassung === 'original'
      ? [{ fassung, ...zeiten(tage) }]
      : [{ fassung, stichtag: STICHTAG, ...zeiten(tage) }];
  });
  return {
    verarbeitungszeit: JETZT,
    gesetze: angebote.length ? [{ normgeber: 'eu', kurztitel: 'DSGVO', angebote }] : [],
    importindizes: [],
  };
}

function fassungAusUrl(url: string): Fassung | undefined {
  return FASSUNGEN.find((fassung) => url.includes(`/${fassung}/`));
}

/** Abgerufene Datenbankfassungen in Reihenfolge. */
function euDatenbankabrufe(): (Fassung | undefined)[] {
  return umgebung.internet.mock.calls.map(([url]) => fassungAusUrl(String(url)));
}

function gespeicherteFassung(): Fassung | undefined {
  const xml = String(umgebung.speichern.mock.calls[0]?.[1] ?? '');
  return FASSUNGEN.find((fassung) => xml.includes(`DB-${fassung}.`));
}

type Direktverhalten = Fassung | 'quellenfehler' | ImportEinzelErgebnis;
const eu: {
  direkt: Direktverhalten;
  defekt: Set<Fassung>;
  ersatzergebnisse: (ImportEinzelErgebnis | undefined)[];
  /** Vom Direktweg belegt nicht beschaffbare Fassungen. */
  belege: EuNichtBeschaffbar[];
  /** Vom Ersatz zurückgemeldete nicht beschaffbare Fassungen. */
  nichtBeschaffbar: (readonly EuNichtBeschaffbar[])[];
} = {
  direkt: 'quellenfehler',
  defekt: new Set(),
  ersatzergebnisse: [],
  belege: [],
  nichtBeschaffbar: [],
};

async function importiereDsgvo(wunsch: Fassung, alter: Partial<Record<Fassung, number>>) {
  einstellungen.euFassung.schreibe(wunsch);
  umgebung.gespeicherterIndex.mockResolvedValue({ art: 'gueltig', index: euIndex(alter) });
  return importiereGesetze([eingabe('DSGVO')], 'eu');
}

describe('EU-Erstimport: Datenbankvorrang und gemeinsamer Fassungsrückfall', () => {
  beforeEach(() => {
    eu.defekt.clear();
    eu.ersatzergebnisse = [];
    eu.belege = [];
    eu.nichtBeschaffbar = [];
    eu.direkt = 'quellenfehler';
    umgebung.internet.mockImplementation(async (url: string) => {
      const fassung = fassungAusUrl(String(url));
      if (!fassung) return new Response('', { status: 404 });
      if (eu.defekt.has(fassung)) return new Response('kaputt');
      return new Response(euDatei(fassung));
    });
    // Direktweg: liefert eine brauchbare Fassung (bietet sie dem Ersatz an) oder einen
    // vollständigen Quellenfehler.
    umgebung.eu.mockImplementation(
      async (
        _eintrag: unknown,
        _fortschritt: unknown,
        _ziel: unknown,
        _kontext: unknown,
        _meldung: unknown,
        _fassung: unknown,
        ersatz?: EuRueckfallErsatz,
      ) => {
        const verhalten = eu.direkt;
        if (verhalten === 'quellenfehler') return offline;
        if (typeof verhalten === 'object') return verhalten;
        const ersetzt = ersatz ? await ersatz({ fassung: verhalten }, eu.belege) : undefined;
        eu.ersatzergebnisse.push(ersetzt?.ergebnis);
        if (ersetzt) eu.nichtBeschaffbar.push(ersetzt.nichtBeschaffbar);
        return ersetzt?.ergebnis ?? direktErfolg('DSGVO', 'eu');
      },
    );
  });

  describe('Matrix für den Wunsch „original“ (P2-A1)', () => {
    it('alle Angebote 1 Tag -> Originaltext DB, kein Direktabruf', async () => {
      const ergebnis = await importiereDsgvo('original', {
        original: 1,
        'konsolidiert-mit-erwaegungsgruenden': 1,
        konsolidiert: 1,
      });
      expect(umgebung.eu).not.toHaveBeenCalled();
      expect(euDatenbankabrufe()).toEqual(['original']);
      expect(gespeicherteFassung()).toBe('original');
      expect(umgebung.speichern).toHaveBeenCalledTimes(1);
      expect(ergebnis.erfolgreiche[0]).toMatchObject({
        importweg: 'datenbank',
        quellabrufzeit: new Date(JETZT.getTime() - TAG),
        letzteNeuerung: N,
        fassung: { art: 'original' },
      });
    });

    it('Originaltext 8 Tage -> Direktweg; schlechtere Direktfassung -> Originaltext DB', async () => {
      eu.direkt = 'konsolidiert';
      const ergebnis = await importiereDsgvo('original', {
        original: 8,
        'konsolidiert-mit-erwaegungsgruenden': 1,
        konsolidiert: 1,
      });
      expect(umgebung.eu).toHaveBeenCalledTimes(1);
      expect(euDatenbankabrufe()).toEqual(['original']);
      expect(gespeicherteFassung()).toBe('original');
      expect(ergebnis.erfolgreiche[0]).toMatchObject({ importweg: 'datenbank' });
    });

    it('Originaltext 8 Tage, Direktweg liefert Originaltext -> kein DB-Abruf', async () => {
      eu.direkt = 'original';
      const ergebnis = await importiereDsgvo('original', {
        original: 8,
        'konsolidiert-mit-erwaegungsgruenden': 1,
        konsolidiert: 1,
      });
      expect(euDatenbankabrufe()).toEqual([]);
      expect(ergebnis.erfolgreiche[0]?.importweg).toBeUndefined();
    });

    it('Originaltext fehlt, Rest 1 Tag -> kombiniert DB, kein Direktabruf', async () => {
      await importiereDsgvo('original', {
        'konsolidiert-mit-erwaegungsgruenden': 1,
        konsolidiert: 1,
      });
      expect(umgebung.eu).not.toHaveBeenCalled();
      expect(euDatenbankabrufe()).toEqual(['konsolidiert-mit-erwaegungsgruenden']);
      expect(gespeicherteFassung()).toBe('konsolidiert-mit-erwaegungsgruenden');
    });

    it.each([['konsolidiert' as const], ['quellenfehler' as const]])(
      'kombiniert 8 Tage, rein 1 Tag -> Direktweg (%s) -> kombiniert DB',
      async (direkt) => {
        eu.direkt = direkt;
        await importiereDsgvo('original', {
          'konsolidiert-mit-erwaegungsgruenden': 8,
          konsolidiert: 1,
        });
        expect(umgebung.eu).toHaveBeenCalledTimes(1);
        expect(euDatenbankabrufe()).toEqual(['konsolidiert-mit-erwaegungsgruenden']);
        expect(gespeicherteFassung()).toBe('konsolidiert-mit-erwaegungsgruenden');
      },
    );

    it('nur rein konsolidiert 8 Tage, vollständiger Quellenfehler -> reine Konsolidierung DB', async () => {
      const meldungen: string[] = [];
      einstellungen.euFassung.schreibe('original');
      umgebung.gespeicherterIndex.mockResolvedValue({
        art: 'gueltig',
        index: euIndex({ konsolidiert: 8 }),
      });
      const ergebnis = await importiereGesetze([eingabe('DSGVO')], 'eu', undefined, (m) =>
        meldungen.push(m.text),
      );
      expect(euDatenbankabrufe()).toEqual(['konsolidiert']);
      expect(gespeicherteFassung()).toBe('konsolidiert');
      expect(ergebnis.erfolgreiche[0]).toMatchObject({
        importweg: 'datenbank',
        quellabrufzeit: new Date(JETZT.getTime() - 8 * TAG),
        letzteNeuerung: N,
        fassung: { art: 'konsolidiert', stichtag: STICHTAG },
      });
      expect(meldungen.some((text) => text.includes('Originalquelle ist fehlgeschlagen'))).toBe(
        true,
      );
    });

    it('nur rein konsolidiert 8 Tage, Direktweg liefert reine Konsolidierung -> kein DB-Abruf', async () => {
      eu.direkt = 'konsolidiert';
      await importiereDsgvo('original', { konsolidiert: 8 });
      expect(euDatenbankabrufe()).toEqual([]);
      expect(eu.ersatzergebnisse).toEqual([undefined]);
    });

    it('kein Angebot -> nur Direktweg', async () => {
      const ergebnis = await importiereDsgvo('original', {});
      expect(umgebung.eu).toHaveBeenCalledTimes(1);
      expect(euDatenbankabrufe()).toEqual([]);
      expect(ergebnis.fehlgeschlagene[0]?.fehler).toEqual(offline.fehler);
    });
  });

  describe('Rangfolge der übrigen Wünsche', () => {
    it('AEUV-Fall: Wunsch mit Erwägungsgründen, frische reine Konsolidierung -> ohne Direktabruf', async () => {
      await importiereDsgvo('konsolidiert-mit-erwaegungsgruenden', { konsolidiert: 1 });
      expect(umgebung.eu).not.toHaveBeenCalled();
      expect(gespeicherteFassung()).toBe('konsolidiert');
    });

    it('Wunsch mit Erwägungsgründen: reine Konsolidierung vor Originaltext', async () => {
      await importiereDsgvo('konsolidiert-mit-erwaegungsgruenden', {
        original: 1,
        konsolidiert: 1,
      });
      expect(euDatenbankabrufe()).toEqual(['konsolidiert']);
    });

    it('Wunsch konsolidiert: kombiniert vor Originaltext', async () => {
      await importiereDsgvo('konsolidiert', {
        original: 1,
        'konsolidiert-mit-erwaegungsgruenden': 1,
      });
      expect(umgebung.eu).not.toHaveBeenCalled();
      expect(euDatenbankabrufe()).toEqual(['konsolidiert-mit-erwaegungsgruenden']);
    });

    it('Wunsch konsolidiert: alte Wunschfassung vor frischer Ersatzfassung; Direkt-Original ersetzt', async () => {
      eu.direkt = 'original';
      await importiereDsgvo('konsolidiert', {
        konsolidiert: 8,
        'konsolidiert-mit-erwaegungsgruenden': 1,
      });
      expect(umgebung.eu).toHaveBeenCalledTimes(1);
      expect(euDatenbankabrufe()).toEqual(['konsolidiert']);
      expect(gespeicherteFassung()).toBe('konsolidiert');
    });
  });

  describe('Altersgrenze (P2-A2)', () => {
    it.each([
      ['genau sieben Tage', 7, false],
      ['knapp älter', 7 + 1 / (24 * 3600), true],
      ['in der Zukunft', -1, true],
    ])('Ersatzfassung als bestes Angebot, Q %s', async (_fall, tage, direkt) => {
      eu.direkt = 'konsolidiert';
      await importiereDsgvo('original', { konsolidiert: tage });
      expect(umgebung.eu).toHaveBeenCalledTimes(direkt ? 1 : 0);
      expect(euDatenbankabrufe()).toEqual(direkt ? [] : ['konsolidiert']);
    });
  });

  describe('Fehlerfolgen (P2-A3, P2-A4)', () => {
    it('fehlgeschlagener DB-Erstversuch -> Direktweg -> weitere Angebote ohne Wiederholung', async () => {
      eu.defekt.add('original');
      eu.defekt.add('konsolidiert-mit-erwaegungsgruenden');
      const ergebnis = await importiereDsgvo('original', {
        original: 1,
        'konsolidiert-mit-erwaegungsgruenden': 1,
        konsolidiert: 30,
      });
      expect(umgebung.eu).toHaveBeenCalledTimes(1);
      expect(euDatenbankabrufe()).toEqual([
        'original',
        'konsolidiert-mit-erwaegungsgruenden',
        'konsolidiert',
      ]);
      expect(gespeicherteFassung()).toBe('konsolidiert');
      expect(umgebung.speichern).toHaveBeenCalledTimes(1);
      expect(ergebnis.erfolgreiche).toHaveLength(1);
    });

    it('schlechtere Direktfassung, bessere DB-Angebote ungültig -> Direktfassung bleibt', async () => {
      eu.direkt = 'konsolidiert';
      eu.defekt.add('original');
      eu.defekt.add('konsolidiert-mit-erwaegungsgruenden');
      const ergebnis = await importiereDsgvo('original', {
        original: 8,
        'konsolidiert-mit-erwaegungsgruenden': 30,
        konsolidiert: 1,
      });
      expect(euDatenbankabrufe()).toEqual(['original', 'konsolidiert-mit-erwaegungsgruenden']);
      expect(umgebung.speichern).not.toHaveBeenCalled();
      expect(ergebnis.erfolgreiche[0]?.importweg).toBeUndefined();
    });

    it('alle Angebote scheitern (Netzfehler, ungültige Dateien) -> Importfehler ohne Installation', async () => {
      for (const fassung of FASSUNGEN) eu.defekt.add(fassung);
      umgebung.internet.mockImplementationOnce(async () => {
        throw new TypeError('offline');
      });
      const ergebnis = await importiereDsgvo('original', {
        original: 30,
        'konsolidiert-mit-erwaegungsgruenden': 30,
        konsolidiert: 30,
      });
      expect(euDatenbankabrufe()).toEqual([
        'original',
        'konsolidiert-mit-erwaegungsgruenden',
        'konsolidiert',
      ]);
      expect(umgebung.speichern).not.toHaveBeenCalled();
      expect(ergebnis.fehlgeschlagene[0]?.fehler).toEqual(offline.fehler);
    });

    it('vorhandenes Gesetz -> keine weiteren Quellenversuche', async () => {
      umgebung.gespeichert.set('DSGVO', '<gesetz/>');
      const ergebnis = await importiereDsgvo('original', { original: 1, konsolidiert: 1 });
      expect(umgebung.eu).not.toHaveBeenCalled();
      expect(euDatenbankabrufe()).toEqual([]);
      expect(ergebnis.fehlgeschlagene[0]?.fehler.grund).toBe('bereitsVorhanden');
    });

    it.each([['speichern'], ['beschaeftigt'], ['bereitsVorhanden']] as const)(
      'Direktfehler %s -> kein Datenbankrückfall',
      async (grund) => {
        eu.direkt = { art: 'fehler', fehler: { grund, meldung: 'x' } };
        const ergebnis = await importiereDsgvo('original', { original: 30, konsolidiert: 30 });
        expect(euDatenbankabrufe()).toEqual([]);
        expect(ergebnis.fehlgeschlagene[0]?.fehler.grund).toBe(grund);
      },
    );

    it('Abschalten während des Datenbankabrufs verhindert die Übernahme', async () => {
      umgebung.internet.mockImplementation(async (url: string) => {
        einstellungen.datenbankVerwenden.schreibe(false);
        return new Response(euDatei(fassungAusUrl(String(url)) ?? 'original'));
      });
      await importiereDsgvo('original', { original: 1 });
      expect(umgebung.speichern).not.toHaveBeenCalled();
      expect(umgebung.eu).toHaveBeenCalledTimes(1);
    });
  });

  it('Einstellungsänderung während des Erstimports gilt erst für den nächsten Vorgang (P2-A5)', async () => {
    umgebung.eu.mockImplementationOnce(async () => {
      einstellungen.euFassung.schreibe('konsolidiert');
      return offline;
    });
    await importiereDsgvo('original', { original: 30, konsolidiert: 30 });
    expect(umgebung.eu.mock.calls[0]?.[5]).toBe('original');
    expect(euDatenbankabrufe()).toEqual(['original']);
    expect(gespeicherteFassung()).toBe('original');

    umgebung.gespeichert.clear();
    umgebung.internet.mockClear();
    await importiereGesetze([eingabe('DSGVO')], 'eu');
    expect(umgebung.eu.mock.calls[1]?.[5]).toBe('konsolidiert');
    expect(euDatenbankabrufe()).toEqual(['konsolidiert']);
  });

  describe('Fassungsbezogene Importhinweise (Phase 3)', () => {
    const RUECKFALL = 'Originalquelle ist fehlgeschlagen';

    async function importiereMitMeldungen(
      wunsch: Fassung,
      alter: Partial<Record<Fassung, number>>,
    ) {
      const meldungen: AktionsMeldung[] = [];
      einstellungen.euFassung.schreibe(wunsch);
      umgebung.gespeicherterIndex.mockResolvedValue({ art: 'gueltig', index: euIndex(alter) });
      const ergebnis = await importiereGesetze([eingabe('DSGVO')], 'eu', undefined, (m) =>
        meldungen.push(m),
      );
      return { ergebnis, meldungen, gruende: meldungen.map((m) => m.grund).filter(Boolean) };
    }

    it('P3-A1: allein angebotener Originaltext beim Wunsch mit Erwägungsgründen -> ohne Hinweis', async () => {
      const { ergebnis, meldungen } = await importiereMitMeldungen(
        'konsolidiert-mit-erwaegungsgruenden',
        { original: 1 },
      );
      expect(umgebung.eu).not.toHaveBeenCalled();
      expect(gespeicherteFassung()).toBe('original');
      expect(ergebnis.erfolgreiche[0]).toMatchObject({ fassung: { art: 'original' } });
      expect(meldungen).toEqual([]);
    });

    it('P3-A2: frisches Ersatzangebot ohne technische Probleme -> ohne Hinweis und ohne Zusatzabruf', async () => {
      const { meldungen } = await importiereMitMeldungen('original', { konsolidiert: 1 });
      expect(umgebung.eu).not.toHaveBeenCalled();
      expect(euDatenbankabrufe()).toEqual(['konsolidiert']);
      expect(meldungen).toEqual([]);
    });

    it('P3-A3: nicht ladbarer Originaltext, Quellenfehler, Konsolidierung übernommen -> ein Hinweis', async () => {
      eu.defekt.add('original');
      const { meldungen, gruende } = await importiereMitMeldungen('original', {
        original: 30,
        konsolidiert: 30,
      });
      expect(euDatenbankabrufe()).toEqual(['original', 'konsolidiert']);
      expect(gespeicherteFassung()).toBe('konsolidiert');
      expect(gruende).toEqual(['euOriginaltextNichtGeladen']);
      // Allgemeiner Quellenrückfallhinweis bleibt (P3-A4).
      expect(meldungen.filter((m) => m.text.includes(RUECKFALL))).toHaveLength(1);
    });

    it('P3-A3: nicht ladbare Kombination, reine Konsolidierung übernommen -> Hinweis auf Erwägungsgründe', async () => {
      eu.defekt.add('konsolidiert-mit-erwaegungsgruenden');
      const { gruende } = await importiereMitMeldungen('konsolidiert-mit-erwaegungsgruenden', {
        'konsolidiert-mit-erwaegungsgruenden': 1,
        konsolidiert: 30,
      });
      expect(euDatenbankabrufe()).toEqual(['konsolidiert-mit-erwaegungsgruenden', 'konsolidiert']);
      expect(gruende).toEqual(['euOhneErwaegungsgruende']);
    });

    it('P3-A3: Kombination statt nicht ladbarer reiner Konsolidierung -> ohne Hinweis', async () => {
      eu.defekt.add('konsolidiert');
      const { gruende } = await importiereMitMeldungen('konsolidiert', {
        konsolidiert: 1,
        'konsolidiert-mit-erwaegungsgruenden': 30,
      });
      expect(gespeicherteFassung()).toBe('konsolidiert-mit-erwaegungsgruenden');
      expect(gruende).toEqual([]);
    });

    it('P3-A3/P3-A4: erfolgreicher Ersatz beseitigt den Mangel -> weder Fassungs- noch Rückfallhinweis', async () => {
      eu.direkt = 'konsolidiert';
      eu.belege = [{ fassung: 'original' }];
      const { ergebnis, meldungen } = await importiereMitMeldungen('original', {
        original: 8,
        konsolidiert: 1,
      });
      expect(ergebnis.erfolgreiche[0]).toMatchObject({ importweg: 'datenbank' });
      expect(gespeicherteFassung()).toBe('original');
      expect(meldungen).toEqual([]);
    });

    it('P3-A3: Ersatz nur teilweise besser -> Hinweis auf den verbleibenden Mangel aus dem Direktweg', async () => {
      eu.direkt = 'original';
      eu.belege = [{ fassung: 'konsolidiert-mit-erwaegungsgruenden', ursache: 'Archiv defekt' }];
      const { meldungen } = await importiereMitMeldungen('konsolidiert-mit-erwaegungsgruenden', {
        konsolidiert: 8,
      });
      expect(gespeicherteFassung()).toBe('konsolidiert');
      expect(meldungen).toEqual([
        expect.objectContaining({
          grund: 'euOhneErwaegungsgruende',
          detail: 'Erwägungsgründe konnten nicht geladen werden: Archiv defekt',
        }),
      ]);
    });

    it('P3-A3: erfolgloser Ersatz meldet selbst nichts und reicht die Belege an den Direktweg zurück', async () => {
      eu.direkt = 'konsolidiert';
      eu.defekt.add('original');
      const { meldungen } = await importiereMitMeldungen('original', { original: 1 });
      // Frisches bestes Angebot scheitert, Direktweg, kein erneuter Versuch desselben Angebots.
      expect(euDatenbankabrufe()).toEqual(['original']);
      expect(eu.nichtBeschaffbar).toEqual([[{ fassung: 'original' }]]);
      expect(meldungen).toEqual([]);
    });
  });
});
