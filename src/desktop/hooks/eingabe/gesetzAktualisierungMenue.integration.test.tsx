// @vitest-environment jsdom
// Gezielte Menüereignisse, Importindex und Aktualisierungsabläufe über native I/O-Attrappen.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { dateiAttrappen, gesetzDateistempelAttrappe } from '@/test/plattform/dateiAttrappen';
import { emrkFixture, importindexFixture } from '@/test/import/europaImportFixtures';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { importiereGesetze } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { istAktiv } from '@/desktop/lib/plattform/menu/menu.index';
import { alleBannerSchliessen, bannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { registrierePruefpflichtigeAenderung } from '@/lib/persistenz/kern/kern.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { AktualisierungMenueTestfenster } from '@/test/hauptfenster/aktualisierungMenueTestfenster';

const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
const io = vi.hoisted(() => ({
  label: 'main',
  dateien: new Map<string, string>(),
  lesen: vi.fn(),
  fetch: vi.fn(),
  invoke: vi.fn(),
  emit: vi.fn(),
  menue: new Map<string, () => void>(),
  global: new Map<string, (ereignis: { payload: unknown }) => void>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(io.invoke), isTauri: () => true }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-fs', () => dateiAttrappen(io.dateien, io.lesen));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({
    listen: async (name: string, handler: () => void) => {
      const ziel = `${io.label}:${name}`;
      io.menue.set(ziel, handler);
      return () => io.menue.delete(ziel);
    },
  }),
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (name: string, handler: (ereignis: { payload: unknown }) => void) => {
    io.global.set(name, handler);
    return () => io.global.delete(name);
  },
  emitTo: io.emit,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }));

const dom = domTestWurzel();
const info = vi.fn();
const menueId = 'geoeffnetes-gesetz-aktualisieren';
const startbefehl = 'import_aktualisierung_starten';
const gesetz = gesetzDarstellung({ kurztitel: 'TestG', langtitel: 'Testgesetz' });
const zweitesGesetz = gesetzDarstellung({ kurztitel: 'ZweitG', langtitel: 'Zweites Gesetz' });
const andererNormgeber = gesetzDarstellung({ ...gesetz, kurztitel: 'testg', normgeber: 'de-by' });
const grundbestand = alsSuchverzeichniseintraege([gesetz, zweitesGesetz, andererNormgeber]);
const datei = 'importindizes/de-bund.xml';
const index = importindexFixture(
  'de-bund',
  `<gesetz><kurztitel>TestG</kurztitel><langtitel>Testgesetz</langtitel><abrufkennung>testg</abrufkennung></gesetz>
  <gesetz><kurztitel>ZweitG</kurztitel><langtitel>Zweites Gesetz</langtitel><abrufkennung>zweitg</abrufkennung></gesetz>`,
);
function quellantwort(kurztitel = 'TestG', text = 'Ein Satz.') {
  const zip = zipSync({
    [`${kurztitel.toLowerCase()}.xml`]: strToU8(
      `<dokumente doknr="G001"><norm doknr="G001"><metadaten><jurabk>${kurztitel}</jurabk><langue>Testgesetz</langue></metadaten></norm><norm doknr="N001"><metadaten><enbez>§ 1</enbez><titel>Anwendung</titel></metadaten><textdaten><text><Content><P>${text}</P></Content></text></textdaten></norm></dokumente>`,
    ),
  });
  return { ok: true, arrayBuffer: async () => zip.buffer };
}

function mount(offen: Gesetzesreferenz | null, bestand = grundbestand, eingefuehrt = true) {
  return act(async () =>
    dom.root.render(<AktualisierungMenueTestfenster {...{ offen, bestand, eingefuehrt, info }} />),
  );
}
async function menue(ereignis = `${menueId}-anfrage`, ziel = 'main') {
  const handler = io.menue.get(`${ziel}:${ereignis}`);
  assert(handler, ereignis);
  await act(async () => handler());
}
async function klick(text: string) {
  const button = [...dom.host.querySelectorAll('button')].find((b) => b.textContent === text);
  assert(button, text);
  await act(async () => button.click());
}
function fortschritt() {
  return leseBannerStand().filter(({ art }) => art === 'vorgangsfortschritt');
}
function starts() {
  return io.invoke.mock.calls
    .filter(([name]) => name === startbefehl)
    .map(([, args]) => args.vorgang);
}

const pruefEmpfaenger = {
  vormerken: async () => 'pruefung',
  abschliessen: async () => {},
};

beforeEach(() => {
  vi.clearAllMocks();
  io.label = 'main';
  registrierePruefpflichtigeAenderung(pruefEmpfaenger);
  alleBannerSchliessen();
  localStorage.clear();
  localStorage.setItem('lexlata.nachbereitungBeiImport', 'aus');
  io.dateien.clear();
  io.dateien.set(
    'cache/suchverzeichnis.json',
    JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
  );
  io.dateien.set(datei, index);
  io.lesen.mockImplementation(async (pfad: string) => {
    if (pfad.endsWith('europaKuratiert.json')) return '[]';
    if (pfad.endsWith('EMRK_europarat.xml')) return emrkFixture;
    const inhalt = io.dateien.get(pfad.replace('/daten/LexLata/', ''));
    if (inhalt === undefined) throw new Error(`Datei fehlt: ${pfad}`);
    return inhalt;
  });
  io.fetch.mockImplementation(async () => quellantwort());
  io.invoke.mockImplementation(async (name, args) => {
    if (name === startbefehl) return args.vorgangskennung;
    if (name === 'gesetz_dateistempel_lesen') return gesetzDateistempelAttrappe(io.dateien);
    if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return true;
    if (name === 'datei_sperre_erwerben') return 'token';
    if (name === 'atomar_datei_schreiben') {
      io.dateien.set(args.relativerPfad, args.inhalt);
      return;
    }
  });
});
async function installiere(kurztitel = 'TestG') {
  io.fetch.mockImplementation(async () => quellantwort(kurztitel));
  const ergebnis = await importiereGesetze([kurztitel], 'de-bund');
  expect(ergebnis.fehlgeschlagene).toEqual([]);
  io.invoke.mockClear();
  io.fetch.mockClear();
}

it('prüft den Kandidaten erneut und übernimmt keine überholte Antwort aus Tab oder Index', async () => {
  const lesen = io.lesen.getMockImplementation();
  assert(lesen);
  const alt = ausstehendesPromise<string>();
  io.lesen.mockImplementationOnce(() => alt.promise);
  await mount(gesetz);
  expect(istAktiv(menueId)).toBe(false);
  await mount(andererNormgeber);
  await act(async () => alt.resolve(index));
  expect(istAktiv(menueId)).toBe(false);
  await menue();
  await mount(null);
  await menue();
  await mount(gesetz, []);
  await menue();
  expect(starts()).toEqual([]);

  await mount(gesetz);
  expect(istAktiv(menueId)).toBe(true);
  io.dateien.delete(datei);
  await menue();
  expect(starts()).toEqual([]);
  io.dateien.set(datei, importindexFixture('de-bund', ''));
  const invalidiere = io.global.get('importindex-geaendert');
  assert(invalidiere);
  await act(async () =>
    invalidiere({
      payload: { kategorie: 'de-bund', inhaltGeaendert: true, absender: 'anderes-fenster' },
    }),
  );
  expect(istAktiv(menueId)).toBe(false);
  await menue();
  expect(starts()).toEqual([]);
  expect(leseBannerStand()).toEqual([]);
});

it('schreibt die vollständige Referenz fest und meldet unveränderten Inhalt ohne Öffnen des Overlays', async () => {
  await installiere();
  const antwort = ausstehendesPromise<ReturnType<typeof quellantwort>>();
  io.fetch.mockImplementation(() => antwort.promise);
  await mount(gesetz);
  await menue();
  expect(starts()).toEqual([
    {
      art: 'einzelaktualisierung',
      gesetzesreferenzSchluessel: gesetzesreferenzSchluessel(gesetz),
    },
  ]);
  expect(fortschritt()[0]?.text).toBe('TestG (de-bund) wird auf Aktualisierungen geprüft …');
  expect(dom.host.querySelector('output')?.getAttribute('data-overlay')).toBeNull();
  await mount(zweitesGesetz);
  await act(async () => antwort.resolve(quellantwort()));
  await vi.waitFor(() =>
    expect(leseBannerStand().map(({ text, art }) => [text, art])).toEqual([
      ['TestG (de-bund) ist bereits auf dem neuesten verfügbaren Stand.', 'erfolg'],
    ]),
  );
  expect(info).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ kurztitel: 'TestG', normgeber: 'de-bund' }),
  ]);
});

it('verschiebt laufenden Fortschritt in die Ansicht, wahrt manuelles Schließen und meldet einen Abbruch einmal', async () => {
  await installiere();
  const antwort = ausstehendesPromise<ReturnType<typeof quellantwort>>();
  io.fetch.mockImplementation(() => antwort.promise);
  await mount(gesetz);
  await menue();
  expect(fortschritt()).toHaveLength(1);
  await menue('gesetze-aktualisieren-oeffnen');
  expect(fortschritt()).toEqual([]);
  expect(dom.host.textContent).toContain('TestG abbrechen');
  await menue('datenschutz-oeffnen');
  expect(fortschritt()).toHaveLength(1);
  const [angezeigt] = fortschritt();
  assert(angezeigt);
  bannerSchliessen(angezeigt.id);
  await mount(gesetz);
  expect(fortschritt()).toEqual([]);
  await menue('gesetze-aktualisieren-oeffnen');
  await klick('Schließen');
  expect(fortschritt()).toEqual([]);
  await menue('gesetze-aktualisieren-oeffnen');
  await klick('TestG abbrechen');
  await act(async () => antwort.resolve(quellantwort()));
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Aktualisierung abgebrochen.'));
  expect(leseBannerStand()).toEqual([]);
  expect(starts()).toHaveLength(1);
});

it.each([
  ['beschaeftigt', null, 'bedienhinweis', 'An anderer Stelle läuft bereits eine Aktualisierung.'],
  [
    'unbestaetigt',
    '',
    'systemfehler',
    'Der Start der Aktualisierung konnte nicht bestätigt werden.',
  ],
] as const)(
  'räumt bei nativem Startbefund %s das Fortschrittsbanner auf',
  async (_fall, code, art, text) => {
    const beteiligt = io.invoke.getMockImplementation();
    assert(beteiligt);
    const start = ausstehendesPromise<string | null>();
    io.invoke.mockImplementation((name, args) =>
      name === startbefehl ? start.promise : beteiligt(name, args),
    );
    await mount(gesetz);
    await menue();
    expect(fortschritt()).toHaveLength(1);
    await act(async () => start.resolve(code));
    expect(leseBannerStand()).toEqual([expect.objectContaining({ art, text })]);
    await menue('gesetze-aktualisieren-oeffnen');
    expect(dom.host.textContent).not.toContain(text);
    expect(leseBannerStand()).toEqual([expect.objectContaining({ art, text })]);
    expect(io.fetch).not.toHaveBeenCalled();
  },
);

it('wehrt denselben Auftrag ab und räumt bei parallelen Gesetzen nur den beendeten Fortschritt auf', async () => {
  await installiere();
  await installiere('ZweitG');
  const ersteAntwort = ausstehendesPromise<ReturnType<typeof quellantwort>>();
  const zweiteAntwort = ausstehendesPromise<ReturnType<typeof quellantwort>>();
  io.fetch.mockImplementation((url: string) =>
    url.includes('/zweitg/') ? zweiteAntwort.promise : ersteAntwort.promise,
  );
  await mount(gesetz);
  await menue();
  await menue();
  expect(starts()).toHaveLength(1);
  expect(fortschritt()).toHaveLength(1);
  expect(leseBannerStand()).toContainEqual(
    expect.objectContaining({
      art: 'bedienhinweis',
      text: 'Für TestG (de-bund) läuft bereits eine Aktualisierung.',
    }),
  );
  await mount(zweitesGesetz);
  await menue();
  expect(starts()).toHaveLength(2);
  expect(fortschritt().map(({ text }) => text)).toEqual([
    'TestG (de-bund) wird auf Aktualisierungen geprüft …',
    'ZweitG wird auf Aktualisierungen geprüft …',
  ]);
  await act(async () => ersteAntwort.resolve(quellantwort()));
  await vi.waitFor(() =>
    expect(fortschritt().map(({ text }) => text)).toEqual([
      'ZweitG wird auf Aktualisierungen geprüft …',
    ]),
  );
  await act(async () => zweiteAntwort.resolve(quellantwort('ZweitG', 'Ein neuer Satz.')));
  await vi.waitFor(() =>
    expect(leseBannerStand()).toContainEqual(
      expect.objectContaining({
        art: 'erfolg',
        text: 'ZweitG wurde aktualisiert.',
      }),
    ),
  );
  expect(fortschritt()).toEqual([]);
  expect(info).toHaveBeenCalledTimes(1);
  expect([...io.dateien.values()].some((inhalt) => inhalt.includes('Ein neuer Satz.'))).toBe(true);
});

it.each(['Einzeln', 'Sammeln'] as const)(
  'wehrt vorhandenen Overlayauftrag %s ab und lässt diesen nach Schließen weiterlaufen',
  async (aktion) => {
    await installiere();
    const antwort = ausstehendesPromise<ReturnType<typeof quellantwort>>();
    io.fetch.mockImplementation(() => antwort.promise);
    await mount(gesetz);
    await menue('gesetze-aktualisieren-oeffnen');
    await klick(aktion);
    await klick('Schließen');
    if (aktion === 'Sammeln') await mount(zweitesGesetz);
    await menue();
    expect(starts()).toHaveLength(1);
    expect(fortschritt()).toEqual([]);
    expect(leseBannerStand()).toContainEqual(
      expect.objectContaining({
        art: 'bedienhinweis',
        text:
          aktion === 'Sammeln'
            ? 'Es läuft bereits eine Aktualisierung.'
            : 'Für TestG (de-bund) läuft bereits eine Aktualisierung.',
      }),
    );
    await act(async () => antwort.resolve(quellantwort()));
    await vi.waitFor(() => expect(info).toHaveBeenCalledTimes(1));
  },
);

it.each([
  {
    name: 'fehlt',
    gesetzSperre: true,
    art: 'bedienhinweis',
    ursache: 'nicht mehr auf dem Gerät',
  },
  {
    name: 'bereits bearbeitet',
    gesetzSperre: false,
    art: 'bedienhinweis',
    ursache: 'bereits bearbeitet',
  },
])('räumt bei $name den Fortschritt ohne Erfolg auf', async ({ gesetzSperre, art, ursache }) => {
  const basis = io.invoke.getMockImplementation();
  assert(basis);
  io.invoke.mockImplementation((name, args) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? gesetzSperre : basis(name, args),
  );
  await mount(gesetz);
  await menue();
  const banner = leseBannerStand();
  expect(banner).toEqual([expect.objectContaining({ art })]);
  expect(banner[0]?.text).toContain('TestG (de-bund)');
  expect(banner[0]?.text).toContain(ursache);
  expect(io.fetch).not.toHaveBeenCalled();
});

async function erwarteFehlerbanner() {
  await vi.waitFor(() =>
    expect(leseBannerStand()).toEqual([
      expect.objectContaining({
        art: 'vorgangsergebnis',
        text: expect.stringContaining(
          'TestG (de-bund) konnte nicht auf Aktualisierungen geprüft werden.',
        ),
        typ: 'fehler',
      }),
    ]),
  );
}

it('meldet einen Quellenfehler mit konkretem Befund und entfernt den Fortschritt', async () => {
  await installiere();
  io.fetch.mockRejectedValue(new Error('Netz nicht erreichbar'));
  await mount(gesetz);
  await menue();
  await erwarteFehlerbanner();
  expect(leseBannerStand()[0]?.text).toMatch(/Verbindung|Netz|Download/i);
  expect(info).not.toHaveBeenCalled();
});

it('teilt die Schriftgröße und hält Gesetz, Menüereignis und Banner am fokussierten Hauptfenster', async () => {
  await installiere();
  await installiere('ZweitG');
  await mount(gesetz);
  expect(istAktiv(menueId)).toBe(true);

  // Jede WebView lädt ihre eigenen Modulinstanzen. Das Test-Storage stellt den
  // gemeinsamen Nutzerdatenstand und die Storage-Ereignisse für beide dar.
  vi.resetModules();
  const [aktion, eingabe, schrift, menu, daten, banner, persistenz] = await Promise.all([
    import('./useGesetzAktualisierungMenue'),
    import('./useMenueEvents'),
    import('./useGesetzesschriftAktionen'),
    import('@/desktop/lib/plattform/menu/menu.index'),
    import('@/lib/einstellungen/einstellungen.index'),
    import('@/lib/banner/banner.index'),
    import('@/lib/persistenz/kern/kern.index'),
  ]);
  persistenz.registrierePruefpflichtigeAenderung(pruefEmpfaenger);
  expect(banner.leseBannerStand).not.toBe(leseBannerStand);
  expect(menu.istAktiv).not.toBe(istAktiv);
  const module = {
    ...aktion,
    ...eingabe,
    ...schrift,
    ...menu,
    schriftgroesse: daten.einstellungen.schriftgroesse,
  };

  io.label = 'fenster-2';
  const nebenfenster = document.createElement('div');
  const root = createRoot(nebenfenster);
  try {
    await act(async () =>
      root.render(
        <AktualisierungMenueTestfenster
          offen={zweitesGesetz}
          module={module}
          bestand={grundbestand}
          info={info}
        />,
      ),
    );
    expect(menu.istAktiv(menueId)).toBe(true);
    await menue('menu-zustand-anfordern', 'main');
    await menue('gesetz-info-oeffnen', 'main');
    expect(dom.host.querySelector('output')?.dataset.overlay).toBe('gesetzInfo');
    expect(nebenfenster.querySelector('output')?.dataset.overlay).toBeUndefined();
    await menue('menu-zustand-anfordern', 'fenster-2');
    await menue('gesetzesschrift-vergroessern-anfrage', 'fenster-2');
    expect(dom.host.querySelector('output')?.dataset.schriftgroesse).toBe('16');
    expect(nebenfenster.querySelector('output')?.dataset.schriftgroesse).toBe('16');
    await menue(undefined, 'fenster-2');
    await vi.waitFor(() =>
      expect(banner.leseBannerStand()).toEqual([
        expect.objectContaining({
          text: 'ZweitG ist bereits auf dem neuesten verfügbaren Stand.',
          art: 'erfolg',
        }),
      ]),
    );
    expect(leseBannerStand()).toEqual([]);
    expect(starts()).toEqual([
      {
        art: 'einzelaktualisierung',
        gesetzesreferenzSchluessel: gesetzesreferenzSchluessel(zweitesGesetz),
      },
    ]);
  } finally {
    await act(async () => root.unmount());
  }
});

it('zeigt eine unerwartete Ausnahme bei der Prüfzeitübernahme als Fehler an', async () => {
  await installiere();
  info.mockImplementationOnce(() => {
    throw new Error('Prüfzeitübernahme fehlgeschlagen');
  });
  await mount(gesetz);
  await menue();
  await erwarteFehlerbanner();
  expect(leseBannerStand()[0]?.text).toContain(
    'Die Aktualisierung konnte nicht abgeschlossen werden.',
  );
});

it('schützt den Menüeinstieg während der Einführung auch gegen direkte Ereignisse', async () => {
  await mount(gesetz, grundbestand, false);
  expect(istAktiv(menueId)).toBe(false);
  await menue();
  expect(starts()).toEqual([]);
  expect(leseBannerStand()).toEqual([]);
});
