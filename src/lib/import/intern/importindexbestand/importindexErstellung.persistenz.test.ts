// importindexErstellung.persistenz.test.ts
// Prüft die Bestätigung der Importindex-Metadaten gegen einen lokalen Dateibestand.
import { beforeEach, expect, it, vi } from 'vitest';

const appDatenSpeicher = new Map<string, string>();

vi.mock('@/lib/persistenz/kern/kern.index', () => ({
  mitDateiSperre: (_pfad: string, aktion: (token: string) => Promise<unknown>) => aktion('sperre'),
  appDatenImportindexExistiert: async (pfad: string) => appDatenSpeicher.has(pfad),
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
}));

import {
  importindexAppDataPfad,
  setzeHerkunft,
  speichereImportindexAktualisierung,
} from './importindexErstellung.persistenz';
import { validiereImportindex } from './importindexValidierung';
import { appDatenLesen, appDatenSchreiben } from '@/lib/persistenz/kern/kern.index';

const alt = '2026-01-01T00:00:00Z';
const abrufbeginn = new Date('2026-02-01T00:00:00Z');
const pfad = 'importindizes/de-bw.xml';
const sicherung = `${pfad}.vorherige-version`;
const index = (inhalt: string, q = alt, n = alt) =>
  `<importindex version="1"><infos><normgeber>de-bw</normgeber><datenquelle name="Landesrecht BW"/><quellabrufzeit>${q}</quellabrufzeit><letzteNeuerung herkunft="standard">${n}</letzteNeuerung></infos><inhalt>${inhalt}</inhalt></importindex>`;
const eintrag =
  '<gesetz typ="echt"><langtitel>Beispielgesetz</langtitel><kurztitel>BG</kurztitel><abrufkennung>L1</abrufkennung></gesetz>';

beforeEach(() => {
  vi.clearAllMocks();
  appDatenSpeicher.clear();
});

it('legt die Indizes im vorgesehenen AppData-Ordner ab', () => {
  expect(importindexAppDataPfad('de-bw.xml')).toBe(pfad);
});

it.each(['nutzer', 'standard', 'datenbank'] as const)(
  'ändert nur die direkte Herkunft auf %s',
  (herkunft) => {
    const fachinhalt =
      '<metadaten><letzteNeuerung herkunft="standard">fachlich</letzteNeuerung></metadaten>';
    const xml = index(fachinhalt);
    const ergebnis = setzeHerkunft(xml, herkunft);
    expect(ergebnis).toBe(xml.replace('herkunft="standard"', `herkunft="${herkunft}"`));
    expect(validiereImportindex(ergebnis).herkunft).toBe(herkunft);
  },
);

it.each([
  null,
  '<importindex><inhalt>beschädigt',
  index(eintrag.replace('typ="echt"', 'typ="neu"')),
])(
  'bestätigt beide Zeiten bei fehlendem, defektem oder fachlich abweichendem Bestand',
  async (vorher) => {
    if (vorher !== null) appDatenSpeicher.set(pfad, vorher);
    const ergebnis = await speichereImportindexAktualisierung(
      'de-bw',
      index(eintrag),
      abrufbeginn,
      {
        sichereVorherigeVersion: true,
      },
    );
    expect(ergebnis).toEqual({ unveraendert: false });
    const gespeichert = appDatenSpeicher.get(pfad)!;
    expect(gespeichert).toContain(eintrag);
    expect(validiereImportindex(gespeichert)).toMatchObject({
      quellabrufzeit: abrufbeginn,
      letzteNeuerung: abrufbeginn,
      herkunft: 'nutzer',
    });
    expect(appDatenSpeicher.get(sicherung)).toBe(vorher ?? undefined);
    expect(appDatenLesen).toHaveBeenCalledExactlyOnceWith(pfad);
  },
);

it('erhält bei unverändertem Inhalt den Bestand und N einschließlich ihrer bisherigen Genauigkeit', async () => {
  const neuerung = '2025-12-01T00:00:00.123Z';
  const andereFeldreihenfolge = eintrag.replace(
    '<langtitel>Beispielgesetz</langtitel><kurztitel>BG</kurztitel>',
    '<kurztitel>BG</kurztitel><langtitel>Beispielgesetz</langtitel>',
  );
  const vorher = index(`\n    ${andereFeldreihenfolge}\n  `, alt, neuerung);
  appDatenSpeicher.set(pfad, vorher);
  const ergebnis = await speichereImportindexAktualisierung('de-bw', index(eintrag), abrufbeginn, {
    sichereVorherigeVersion: true,
  });
  expect(ergebnis).toEqual({ unveraendert: true });
  expect(appDatenSpeicher.get(pfad)).toBe(
    vorher.replace(alt, '2026-02-01T00:00:00Z').replace('herkunft="standard"', 'herkunft="nutzer"'),
  );
  expect(appDatenSpeicher.has(sicherung)).toBe(false);
  expect(appDatenLesen).toHaveBeenCalledExactlyOnceWith(pfad);
});

it('erhält bei Abbruch den bestätigten Bestand', async () => {
  const vorher = index(eintrag);
  appDatenSpeicher.set(pfad, vorher);
  await expect(
    speichereImportindexAktualisierung('de-bw', index(''), abrufbeginn, {
      sichereVorherigeVersion: true,
      pruefeAbbruch: () => true,
    }),
  ).rejects.toThrow('abgebrochen');
  expect(appDatenSchreiben).not.toHaveBeenCalled();
  expect(appDatenSpeicher.get(pfad)).toBe(vorher);
});

it('erhält einen seit Abrufbeginn bestätigten neueren Stand', async () => {
  const vorher = index(eintrag, '2026-03-01T00:00:00Z');
  appDatenSpeicher.set(pfad, vorher);
  await expect(speichereImportindexAktualisierung('de-bw', index(''), abrufbeginn)).rejects.toThrow(
    'neuerer Importindex',
  );
  expect(appDatenSchreiben).not.toHaveBeenCalled();
});
