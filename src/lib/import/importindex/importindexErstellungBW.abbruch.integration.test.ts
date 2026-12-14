// importindexErstellungBW.abbruch.integration.test.ts
// BW-Abbruch über echten Indexzugriff und Speicherabschluss; nur I/O ist ersetzt.
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
const mocks = vi.hoisted(() => ({
  lesen: vi.fn(),
  existiert: vi.fn(),
  schreiben: vi.fn(),
  ordner: vi.fn(),
  bundle: vi.fn(),
  invoke: vi.fn(),
  warten: vi.fn(),
}));
vi.mock('@/lib/persistenz/kern/kern.index', () => ({
  mitDateiSperre: (_pfad: string, aktion: (token: string) => Promise<unknown>) => aktion('sperre'),
  appDatenLesen: mocks.lesen,
  appDatenImportindexExistiert: mocks.existiert,
  appDatenSchreiben: mocks.schreiben,
  sicherstelleOrdner: mocks.ordner,
}));
vi.mock('@tauri-apps/api/path', () => ({ resolveResource: async (pfad: string) => pfad }));
vi.mock('@tauri-apps/plugin-fs', () => ({ readTextFile: mocks.bundle }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@/lib/import/intern/quellenabruf/quellenabruf.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pruefeErreichbarkeit: async () => ({}),
  berechneVerzoegerungMs: () => 1,
  warte: mocks.warten,
}));
import { aktualisiereImportindex } from './importindex.index';
import { istImportindexAktiv } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
const pfad = 'importindizes/de-bw.xml';
const sicherungspfad = 'importindizes/de-bw.xml.vorherige-version';

function uebersicht(...eintraege: Array<[string, string, string]>): string {
  return `<table>${eintraege
    .map(
      ([kurztitel, langtitel, docId]) =>
        `<tr><td><a title="${kurztitel}" data-juris-link='{"linkMeta":{"docId":"${docId}","part":"R"}}'></a></td><td align="left">${langtitel}</td></tr>`,
    )
    .join('')}</table>`;
}

function dokumentseite(abrufkennung: string): string {
  return `<span id="permaElgf_test"><span class="break-uri">https://www.landesrecht-bw.de/perma?j=${abrufkennung}_BW</span></span>`;
}

function richteSpeicherEin(speicher: Map<string, string>): void {
  mocks.existiert.mockImplementation(async (dateipfad: string) => speicher.has(dateipfad));
  mocks.lesen.mockImplementation(async (dateipfad: string) => {
    if (!speicher.has(dateipfad)) throw new Error('Datei fehlt');
    return speicher.get(dateipfad)!;
  });
  mocks.schreiben.mockImplementation(async (dateipfad: string, xml: string) => {
    speicher.set(dateipfad, xml);
  });
}
const standard =
  '<importindex version="1"><infos><normgeber>de-bw</normgeber><datenquelle name="Landesrecht BW"/><quellabrufzeit>2026-01-01T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-01-01T00:00:00Z</letzteNeuerung></infos><inhalt><gesetz><kurztitel>Alt</kurztitel><langtitel>Altes Gesetz</langtitel><abrufkennung>https://landesrecht-bw.de/perma?j=alt</abrufkennung></gesetz></inhalt></importindex>';
const alt = standard.replaceAll('2026-01-01', '2020-01-01');
beforeEach(() => {
  vi.resetAllMocks();
  alleBannerSchliessen();
  mocks.bundle.mockResolvedValue(standard);
  mocks.invoke.mockImplementation(async (kommando: string) =>
    kommando === 'lade_landesrecht_dokumentseite'
      ? dokumentseite('neu')
      : uebersicht(['Neu', 'Neues Gesetz', 'neu']),
  );
  mocks.warten.mockResolvedValue(undefined);
});

it.each(['Bestandslesen', 'Pause', 'Permalink'])(
  'Abbruch während %s schreibt bei fehlendem, defektem oder älterem Bestand nichts',
  async (grenze) => {
    for (const bestand of [null, 'defekter Bestand', alt]) {
      vi.clearAllMocks();
      const speicher = new Map<string, string>();
      if (bestand !== null) speicher.set(pfad, bestand);
      let erreicht!: () => void;
      let fortsetzen!: () => void;
      const angehalten = new Promise<void>((resolve) => {
        erreicht = resolve;
      });
      const weiter = new Promise<void>((resolve) => {
        fortsetzen = resolve;
      });
      const anhalten = async () => {
        erreicht();
        await weiter;
      };
      richteSpeicherEin(speicher);
      if (grenze === 'Bestandslesen') {
        mocks.lesen.mockImplementationOnce(async () => {
          await anhalten();
          if (bestand === null) throw new Error('Datei fehlt');
          return bestand;
        });
      }
      mocks.warten.mockImplementation(async () => {
        if (grenze === 'Pause') await anhalten();
      });
      mocks.invoke.mockImplementation(async (kommando: string) => {
        if (grenze === 'Permalink' && kommando === 'lade_landesrecht_dokumentseite')
          await anhalten();
        return kommando === 'lade_landesrecht_dokumentseite'
          ? dokumentseite('neu')
          : uebersicht(['Neu', 'Neues Gesetz', 'neu']);
      });
      const vorher = new Map(speicher);
      const lauf = aktualisiereImportindex('de-bw');
      await angehalten;
      try {
        expect(mocks.schreiben).not.toHaveBeenCalled();
        const aktion = leseBannerStand().find(
          (banner) => banner.aktion?.label === 'Abbrechen',
        )?.aktion;
        expect(aktion).toBeDefined();
        aktion!.onClick();
      } finally {
        fortsetzen();
      }
      expect(await lauf).toEqual({ erfolg: false, fehler: 'Abgebrochen.' });
      expect(mocks.lesen).toHaveBeenCalledWith(pfad);
      expect(mocks.bundle).toHaveBeenCalledTimes(bestand === alt ? 0 : 1);
      expect(mocks.schreiben).not.toHaveBeenCalled();
      expect(mocks.ordner).not.toHaveBeenCalled();
      expect(speicher).toEqual(vorher);
      expect(leseBannerStand()).toHaveLength(0);
      expect(istImportindexAktiv('de-bw')).toBe(false);
    }
  },
);

it.each([null, 'defekt'])(
  'aktualisiert BW ohne nutzbaren Bestand (%s) aus dem neuen Bundle',
  async (bestand) => {
    const speicher = new Map<string, string>([['indizes/Index Landesrecht BW.xml', alt]]);
    if (bestand !== null) speicher.set(pfad, bestand);
    richteSpeicherEin(speicher);
    const bundleXml = readFileSync('src-tauri/resources/importindizes/de-bw.xml', 'utf8');
    mocks.bundle.mockImplementation(async (ressource: string) => {
      if (ressource !== 'resources/importindizes/de-bw.xml')
        throw new Error('Falscher Ressourcenpfad');
      return bundleXml;
    });
    expect((await aktualisiereImportindex('de-bw')).erfolg).toBe(true);
    expect(speicher.get(pfad)).toContain('<kurztitel>Neu</kurztitel>');
    expect(speicher.get('indizes/Index Landesrecht BW.xml')).toBe(alt);
    expect(mocks.bundle).toHaveBeenCalledWith('resources/importindizes/de-bw.xml');
    expect(mocks.ordner).toHaveBeenCalledWith('importindizes');
  },
);

const bestandsXml = `<importindex version="1">
    <infos><normgeber>de-bw</normgeber><datenquelle name="Landesrecht BW"/><quellabrufzeit>2020-01-01T00:00:00Z</quellabrufzeit><letzteNeuerung herkunft="nutzer">2020-01-01T00:00:00Z</letzteNeuerung></infos>
    <inhalt>
        <gesetz extra="erhaltung">
            <langtitel>Altes Gesetz</langtitel>
            <kurztitel bwZusatz="BW 2020">AltG</kurztitel>
            <abrufkennung>a</abrufkennung>
        </gesetz>
        <!-- Redaktioneller Hinweis -->
        <gesetz>
            <langtitel>Gleiches Gesetz</langtitel>
            <kurztitel>GleichG</kurztitel>
            <abrufkennung>b</abrufkennung>
        </gesetz>
        <gesetz>
            <langtitel>Verschwundenes Gesetz</langtitel>
            <kurztitel>WegG</kurztitel>
            <abrufkennung>c</abrufkennung>
        </gesetz>
    </inhalt>
</importindex>`;

it('ersetzt, ergänzt und markiert mit Sicherung und erhält andere Inhalte', async () => {
  const speicher = new Map([[pfad, bestandsXml]]);
  richteSpeicherEin(speicher);
  mocks.invoke.mockImplementation(async (kommando: string, eingabe: { url?: string }) => {
    if (kommando === 'lade_landesrecht_dokumentseite') {
      return dokumentseite(eingabe.url?.endsWith('=ersatz') ? 'a' : 'd');
    }
    return uebersicht(
      ['ErsatzG', 'Ersetzendes Gesetz', 'ersatz'],
      ['GleichG', 'Gleiches Gesetz', 'gleich'],
      ['NeuG', 'Neues Gesetz', 'neu'],
    );
  });

  expect(await aktualisiereImportindex('de-bw')).toEqual({ erfolg: true, anzahl: 2 });
  expect(speicher.get(sicherungspfad)).toBe(bestandsXml);
  const xml = speicher.get(pfad) ?? '';
  expect(xml).toContain(`<gesetz extra="erhaltung">
            <langtitel aktualisierung="beide">Ersetzendes Gesetz</langtitel>
            <kurztitel bwZusatz="BW 2020" aktualisierung="beide">ErsatzG</kurztitel>
            <abrufkennung>a</abrufkennung>
        </gesetz>`);
  expect(xml).toContain(`<!-- Redaktioneller Hinweis -->
        <gesetz>
            <langtitel>Gleiches Gesetz</langtitel>
            <kurztitel>GleichG</kurztitel>
            <abrufkennung>b</abrufkennung>
        </gesetz>`);
  expect(xml).toMatch(
    /<gesetz moeglicherweiseEntfernt="\d{4}-\d{2}-\d{2}">\n +<langtitel>Verschwundenes Gesetz<\/langtitel>/,
  );
  expect(xml).toContain(`<gesetz aktualisierung="neu">
            <langtitel>Neues Gesetz</langtitel>
            <kurztitel>NeuG</kurztitel>
            <abrufkennung>d</abrufkennung>
        </gesetz>`);
});

it('bestätigt bei unverändertem Inhalt den Beginn des Abrufs und erhält N', async () => {
  const speicher = new Map([[pfad, bestandsXml]]);
  richteSpeicherEin(speicher);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
  mocks.invoke.mockImplementation(async () => {
    vi.setSystemTime(new Date('2026-01-01T12:01:00Z'));
    return uebersicht(
      ['AltG', 'Altes Gesetz', 'alt'],
      ['GleichG', 'Gleiches Gesetz', 'gleich'],
      ['WegG', 'Verschwundenes Gesetz', 'weg'],
    );
  });

  try {
    expect(await aktualisiereImportindex('de-bw')).toEqual({ erfolg: true, anzahl: 0 });
  } finally {
    vi.useRealTimers();
  }
  expect(speicher.get(pfad)).toBe(
    bestandsXml.replace(
      '<quellabrufzeit>2020-01-01T00:00:00Z',
      '<quellabrufzeit>2026-01-01T12:00:00Z',
    ),
  );
  expect(mocks.schreiben).toHaveBeenCalledTimes(1);
});

it('erhält eine konkurrierende Änderung ohne Sicherung oder Überschreiben', async () => {
  const speicher = new Map([[pfad, bestandsXml]]);
  richteSpeicherEin(speicher);
  const neuerBestand = bestandsXml.replace('Redaktioneller Hinweis', 'Ergänzter Hinweis');
  mocks.invoke.mockImplementation(async (kommando: string) => {
    if (kommando === 'lade_landesrecht_dokumentseite') {
      speicher.set(pfad, neuerBestand);
      return dokumentseite('neu');
    }
    return uebersicht(['NeuG', 'Neues Gesetz', 'neu']);
  });

  expect(await aktualisiereImportindex('de-bw')).toMatchObject({
    erfolg: false,
    fehler: expect.stringContaining('während der Vorbereitung verändert'),
  });
  expect(speicher.get(pfad)).toBe(neuerBestand);
  expect(mocks.schreiben).not.toHaveBeenCalled();
});
