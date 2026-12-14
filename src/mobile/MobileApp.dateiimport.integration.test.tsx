// @vitest-environment jsdom
import { act } from 'react';

import { strToU8, zipSync } from 'fflate';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import {
  drueckeMobileTaste as taste,
  gibImportsperrenFrei,
  mobileAppTestumgebung,
  offeneOverlayArten,
  tippe,
} from '@/test/mobile/mobileAppTestumgebung';

import { mobileIosStartAttrappe } from '@/test/mobile/mobileIosStartAttrappe';

vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
const { dom, starten } = mobileAppTestumgebung(mobileIosStartAttrappe);

beforeEach(() => {
  vi.stubEnv('DEV', false);
  document.body.append(dom.host);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const arten = () => offeneOverlayArten(dom.host);
const text = () => dom.host.textContent;
const importTaste = () => taste('I', { metaKey: true, shiftKey: true });
const aktiv = (art: string) =>
  dom.host.querySelector<HTMLElement>(
    `[data-overlay-art="${art}"]:not([data-overlay-schliessend]):not([inert])`,
  );
function mitText(selektor: string, gesucht: string, wurzel: ParentNode = dom.host) {
  return [...wurzel.querySelectorAll<HTMLElement>(selektor)].find(
    (element) => element.textContent === gesucht && !element.closest('[inert]'),
  );
}
async function klicke(element: HTMLElement | null | undefined) {
  assert(element);
  await act(async () => element.click());
}
async function oeffneDateiaustausch() {
  await klicke(dom.host.querySelector<HTMLElement>('[aria-label="Menü"]'));
  await klicke(mitText('[role="button"]', 'Import / Export'));
}

type Auswahlantwort =
  | { status: 'abgebrochen' }
  | { status: 'fehlgeschlagen'; fehler: string }
  | { status: 'ausgewaehlt'; kennung: string; dateien: { name: string; groesse: number }[] };

function simuliereAuswahl(dateien: readonly [name: string, inhalt: Uint8Array][]) {
  const bisher = io.invoke.getMockImplementation();
  const auswahl = vi.fn<() => Promise<Auswahlantwort>>().mockResolvedValue({
    status: 'ausgewaehlt',
    kennung: 'import',
    dateien: dateien.map(([name, bytes]) => ({ name, groesse: bytes.length })),
  });
  const lesen = vi.fn(
    async ({
      nummer,
      offset,
      laenge,
    }: {
      kennung: string;
      nummer: number;
      offset: number;
      laenge: number;
    }) => {
      const datei = dateien[nummer];
      assert(datei);
      return Array.from(datei[1].slice(offset, offset + laenge));
    },
  );
  const freigeben = vi.fn();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'mobile_importdateien_auswaehlen') return auswahl();
    if (name === 'mobile_importdatei_lesen') return lesen(args);
    if (name === 'mobile_importdateien_freigeben') return freigeben(args);
    return bisher?.(name, args);
  });
  return { auswahl, lesen, freigeben };
}

function aufschub<T>() {
  let aufloesen!: (wert: T) => void;
  const warten = new Promise<T>((resolve) => (aufloesen = resolve));
  return { warten, aufloesen };
}

function einstellungen(herkunft: string) {
  return `<einstellungen version="1"${herkunft}><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit><farbschema>hell</farbschema><schriftgroesse>18</schriftgroesse></einstellungen>`;
}

it('teilt Systemdialog, Abbruch und Anbieterfehler zwischen Button und Kürzel', async () => {
  await starten();
  await oeffneDateiaustausch();
  const { auswahl, lesen, freigeben } = simuliereAuswahl([]);
  const antwort = aufschub<Auswahlantwort>();
  auswahl.mockReturnValueOnce(antwort.warten);
  await klicke(mitText('button', 'Dateien auswählen'));
  expect(await importTaste()).toBe(true);
  expect(auswahl).toHaveBeenCalledOnce();
  await act(async () => antwort.aufloesen({ status: 'abgebrochen' }));
  expect(arten()).toEqual(['menue', 'dateiaustausch']);
  expect(lesen).not.toHaveBeenCalled();
  expect(freigeben).not.toHaveBeenCalled();

  auswahl.mockResolvedValueOnce({ status: 'fehlgeschlagen', fehler: 'Zugriff verweigert' });
  await importTaste();
  expect(auswahl).toHaveBeenCalledTimes(2);
  expect(text()).toContain('Zugriff verweigert');
  expect(arten()).toEqual(['menue', 'dateiaustausch']);
  expect(lesen).not.toHaveBeenCalled();
  expect(freigeben).not.toHaveBeenCalled();
});

it('bewahrt Teilfortschritt bei ZIP-, Lese- und Herkunftsfehlern und übernimmt fremde Einstellungen im vorgesehenen Umfang', async () => {
  localStorage.setItem('lexlata.farbschema', 'dunkel');
  localStorage.setItem('lexlata.schriftgroesse', '14');
  localStorage.setItem('lexlata.mobile.seitenleistenGroesse', '56');
  await starten();
  await oeffneDateiaustausch();
  const kommentar = `<!-- ${' '.repeat(256 * 1024 - 6)}ä -->`;
  const xml = strToU8(kommentar + einstellungen(' plattform="desktop"'));
  const mobil = simuliereAuswahl([
    ['Einstellungen.xml', xml],
    ['Einstellungen.xml', strToU8('nicht lesbar')],
    ['Einstellungen.xml', strToU8('zu kurz')],
    ['Defekt.zip', strToU8('kein ZIP')],
    [
      'Sammlung.zip',
      zipSync({
        'Optionen/OhneHerkunft.xml': strToU8(einstellungen('')),
        'Optionen/FalscheHerkunft.xml': strToU8(einstellungen(' plattform="ios"')),
        'Optionen/Gesetzeskurzbefehle.xml': strToU8(
          '<gesetzeskurzbefehle version="1"><inhalt/></gesetzeskurzbefehle>',
        ),
      }),
    ],
  ]);
  const lesen = mobil.lesen.getMockImplementation();
  assert(lesen);
  mobil.lesen.mockImplementation(async (argumente) => {
    if (argumente.nummer === 1) throw new Error('Arbeitsdatei nicht lesbar');
    if (argumente.nummer === 2) return [];
    return lesen(argumente);
  });
  await klicke(mitText('button', 'Dateien auswählen'));
  await vi.waitFor(() => expect(text()).toContain('Importbericht'), { timeout: 5000 });
  expect(arten()).toEqual(['menue', 'dateiaustausch', 'dateiImport']);
  expect(text()).toContain('Einstellungen');
  expect(text()).toContain('Einstellungen.xml (Datei 2)');
  expect(text()).toContain('Einstellungen.xml (Datei 3)');
  expect(text()).toContain('Defekt.zip');
  expect(text()).toContain('OhneHerkunft.xml');
  expect(text()).toContain('FalscheHerkunft.xml');
  expect(text()).toContain('Sammlung.zip → Optionen/Gesetzeskurzbefehle.xml');
  expect(localStorage.getItem('lexlata.farbschema')).toBe('dunkel');
  await klicke(mitText('button', 'Alle ersetzen'));
  await vi.waitFor(() => expect(text()).not.toContain('Importkonflikte'), { timeout: 3000 });
  expect(localStorage.getItem('lexlata.farbschema')).toBe('hell');
  expect(localStorage.getItem('lexlata.schriftgroesse')).toBe('14');
  expect(localStorage.getItem('lexlata.mobile.seitenleistenGroesse')).toBe('56');
  expect(mobil.lesen.mock.calls.slice(0, 2)).toEqual([
    [{ kennung: 'import', nummer: 0, offset: 0, laenge: 256 * 1024 }],
    [{ kennung: 'import', nummer: 0, offset: 256 * 1024, laenge: xml.length - 256 * 1024 }],
  ]);
  expect(mobil.freigeben.mock.calls).toEqual([[{ kennung: 'import' }]]);
  await taste('Escape');
});

it('öffnet denselben laufenden Import erneut und lässt eine inzwischen geöffnete Ansicht stehen', async () => {
  await starten();
  await oeffneDateiaustausch();
  const mobil = simuliereAuswahl([['Unbekannt.xml', strToU8('<unbekannt/>')]]);
  const abschnitt = aufschub<number[]>();
  mobil.lesen.mockReturnValueOnce(abschnitt.warten);
  await klicke(mitText('button', 'Dateien auswählen'));
  await vi.waitFor(() => expect(text()).toContain('Dateien werden gelesen'));
  await taste('Escape');
  await importTaste();
  expect(arten()).toEqual(['menue', 'dateiaustausch', 'dateiImport']);
  expect(mobil.auswahl).toHaveBeenCalledOnce();
  await taste('Escape');
  await taste('Escape');
  await klicke(mitText('[role="button"]', 'Einstellungen'));
  await act(async () => abschnitt.aufloesen(Array.from(strToU8('<unbekannt/>'))));
  expect(arten()).toEqual(['menue', 'einstellungen']);
  await klicke(mitText('button', 'Bericht anzeigen'));
  expect(arten()).toEqual(['menue', 'einstellungen', 'dateiImport']);
  expect(text()).toContain('Unbekannt.xml');
  await taste('Escape');
});

it('startet eine verspätete Auswahl im Hintergrund und aktualisiert dort alle drei Importindizes und sichtbare Suchangebote', async () => {
  const index = (normgeber: string, titel: string, datum = '2026-11-01') =>
    `<importindex version="1"><infos><quellabrufzeit>${datum}T00:00:00Z</quellabrufzeit><letzteNeuerung>${datum}T00:00:00Z</letzteNeuerung><normgeber>${normgeber}</normgeber><datenquelle name="Behörde"/></infos><inhalt><gesetz><kurztitel>${titel}</kurztitel><langtitel>${titel} Testgesetz</langtitel><abrufkennung>Test</abrufkennung></gesetz></inhalt></importindex>`;
  for (const normgeber of ['de-bund', 'de-bw', 'eu'])
    io.dateien.set(
      `resources/importindizes/${normgeber}.xml`,
      index(normgeber, 'Bundle', '2026-01-01'),
    );
  await starten();
  await oeffneDateiaustausch();
  const bund = index('de-bund', 'Testindex Bund');
  const bw = index('de-bw', 'Testindex BW');
  const eu = index('eu', 'Testindex EU');
  const archiv = zipSync({
    'Importindizes/BW.xml': strToU8(bw),
    'Importindizes/EU.xml': strToU8(eu),
    'Importindizes/Alt.xml': strToU8(index('de-bw', 'Alt', '2020-01-01')),
    'Importindizes/Gleich.xml': strToU8(index('eu', 'Gleich')),
    'Importindizes/Schreibfehler.xml': strToU8(index('de-bund', 'Nicht gespeichert', '2026-11-02')),
    'Importindizes/Defekt.xml': strToU8('<importindex version="1"><inhalt/></importindex>'),
  });
  const bundBytes = strToU8(bund);
  const mobil = simuliereAuswahl([
    ['Bund.xml', bundBytes],
    ['Sammlung.zip', archiv],
  ]);
  mobil.freigeben.mockRejectedValueOnce(new Error('Arbeitsordner ist schreibgeschützt'));
  const bisher = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben' && args?.inhalt.includes('Nicht gespeichert'))
      throw new Error('Datenordner ist schreibgeschützt');
    return bisher?.(name, args);
  });
  const antwort = aufschub<Auswahlantwort>();
  mobil.auswahl.mockReturnValueOnce(antwort.warten);
  await klicke(mitText('button', 'Dateien auswählen'));
  await taste('Escape');
  await taste('Escape');
  const suche = dom.host.querySelector<HTMLInputElement>('[data-mobile-hauptansicht] input');
  assert(suche);
  await tippe(suche, 'Testindex');
  await klicke(dom.host.querySelector<HTMLElement>('[aria-label="Menü"]'));
  await act(async () =>
    antwort.aufloesen({
      status: 'ausgewaehlt',
      kennung: 'import',
      dateien: [
        { name: 'Bund.xml', groesse: bundBytes.length },
        { name: 'Sammlung.zip', groesse: archiv.length },
      ],
    }),
  );
  await vi.waitFor(() => expect(mobil.freigeben).toHaveBeenCalledOnce());
  expect(arten()).toEqual(['menue']);
  expect(io.dateien.get('importindizes/de-bund.xml')).toBe(bund);
  expect(io.dateien.get('importindizes/de-bw.xml')).toBe(bw);
  expect(io.dateien.get('importindizes/eu.xml')).toBe(eu);

  await klicke(mitText('button', 'Bericht anzeigen'));
  for (const titel of [
    'Bundesrecht',
    'Landesrecht BW',
    'Europarecht',
    'Defekt.xml',
    'Schreibfehler.xml',
    'Die Arbeitsdateien konnten nicht freigegeben werden',
  ])
    expect(text()).toContain(titel);
  await taste('Escape');
  await taste('Escape');
  await vi.waitFor(() => {
    expect(text()).toContain('Testindex Bund');
    expect(text()).toContain('Testindex BW');
    expect(text()).toContain('Testindex EU');
    expect(text()).not.toContain('Nicht gespeichert');
  });
  await act(async () => dom.root.render(null));
  await starten();
  expect(io.dateien.get('importindizes/de-bund.xml')).toBe(bund);
  expect(io.dateien.get('importindizes/de-bw.xml')).toBe(bw);
  expect(io.dateien.get('importindizes/eu.xml')).toBe(eu);
});

it('sperrt Schließen ab der Konfliktaktion, lädt das aktive Gesetz und verwirft die übrigen offenen Konflikte', async () => {
  const { initialisiereMarkierungen } =
    await import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
  initialisiereMarkierungen();
  gibImportsperrenFrei();
  await starten('lexlata://de-bund/bgb/433');
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
  const neu = (normgeber: string) =>
    `<gesetz version="1"><infos><normgeber>${normgeber}</normgeber><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz>Anfang</absatz></text></norm><norm id="p433"><bezeichnung>§ 433</bezeichnung><text><absatz>Ersetzter Lesetext</absatz></text></norm></inhalt></gesetz>`;
  simuliereAuswahl([
    ['BGB-neu.xml', strToU8(neu('de-bund'))],
    ['BGB-anderer-Bestand.xml', strToU8(neu('bund'))],
  ]);
  await importTaste();
  await vi.waitFor(() => expect(text()).toContain('Importkonflikte'));
  expect(text()).toContain('Alle ersetzen');
  const schreiben = aufschub<void>();
  const bisher = io.invoke.getMockImplementation();
  const warteAufGesetz = vi.fn(() => schreiben.warten);
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben' && args?.relativerPfad === 'gesetze/BGB_de-bund.xml')
      await warteAufGesetz();
    return bisher?.(name, args);
  });
  const bericht = aktiv('dateiImport');
  assert(bericht);
  const button = [...bericht.querySelectorAll('button')].find(
    (element) =>
      element.textContent === 'Ersetzen' &&
      element.parentElement?.parentElement?.textContent?.includes('BGB-neu.xml'),
  );
  assert(button);
  await act(async () => {
    button.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(arten()).toEqual(['dateiImport']);
  await vi.waitFor(() => expect(warteAufGesetz, text()).toHaveBeenCalledOnce());
  expect(aktiv('dateiImport')?.querySelector('[aria-label="Zurück"]')).toHaveProperty(
    'disabled',
    true,
  );
  await taste('Escape');
  expect(arten()).toEqual(['dateiImport']);
  await act(async () => schreiben.aufloesen());
  await vi.waitFor(() => expect(text()).toContain('Ersetzter Lesetext'));
  expect(text()).toContain('Importkonflikte');
  await taste('Escape');
  expect(arten()).toEqual([]);
  expect(io.dateien.get('gesetze/BGB_de-bund.xml')).toContain('Ersetzter Lesetext');
  expect(io.dateien.get('gesetze/BGB_bund.xml')).not.toContain('Ersetzter Lesetext');
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433');
  expect(dom.host.querySelector('.mobile-seitenleiste [aria-label="Zurück"]')).toHaveProperty(
    'disabled',
    true,
  );
});
