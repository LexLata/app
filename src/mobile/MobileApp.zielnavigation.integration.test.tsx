// @vitest-environment jsdom
// MobileApp.zielnavigation.integration.test.tsx
// Echte Mobile-Wurzel mit Testbestand: gemeinsame Zielnavigation für Suche,
// Tiefenlinks und getaggte Verweise (Plan Mobile 1, Phase 1b). Ladevorgänge
// werden über kontrollierte Promises an der nativen Dateigrenze gehalten.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { assert, expect, it, vi } from 'vitest';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  tippe,
  kontrollierteUhr,
  warteAufRuhendeTextansicht,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten, warm } = mobileAppTestumgebung(native);

// A: Gliederung, eigener Verweis (§ 2), fremder Verweis (BGB § 433), fehlende Normen.
const XML_A =
  '<gesetz><infos><kurztitel>A</kurztitel><normgeber>de-bund</normgeber></infos><inhalt>' +
  '<gliederung gliederungskennzahl="001"><bezeichnung>Teil 1</bezeichnung><titel>Allgemeines</titel></gliederung>' +
  '<norm id="a1"><bezeichnung>§ 1</bezeichnung><text>Siehe <verweis gesetz="A" normgeber="de-bund" norm="§ 2">Eigenziel</verweis>, ' +
  '<verweis gesetz="BGB" normgeber="de-bund" norm="§ 433">Kaufrecht</verweis>, ' +
  '<verweis gesetz="BGB" normgeber="de-bund" norm="§ 999">Fehlnorm</verweis>, ' +
  '<verweis gesetz="A" normgeber="de-bund" norm="§ 77">Eigenfehl</verweis>, ' +
  '<verweis gesetz="Fehlt" normgeber="de-bund" norm="§ 1">Fremdfehl</verweis></text></norm>' +
  '<norm id="a2"><bezeichnung>§ 2</bezeichnung><text>Text A2</text></norm></inhalt></gesetz>';

const finde = <T extends HTMLElement = HTMLElement>(selektor: string) =>
  dom.host.querySelector<T>(selektor);
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
const text = () => dom.host.textContent?.replaceAll('\u00a0', ' ') ?? '';
const aktiv = (xmlId: string) =>
  finde(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`) !== null;
const overlayArten = () => offeneOverlayArten(dom.host);
const bannerTexte = () => leseBannerStand().map((b) => ('text' in b ? b.text : ''));
function verweis(beschriftung: string) {
  return [...dom.host.querySelectorAll<HTMLElement>('span')].find(
    (e) => e.textContent === beschriftung && e.onclick,
  );
}
/** Aktiviert eine Norm durch Tippen auf ihren Text. */
async function tippeNorm(xmlId: string) {
  await klicke(finde(`[data-xml-id="${xmlId}"] [data-scroll-koerper]`));
}
/** Hält das Lesen der Datei, bis `freigeben` aufgerufen wird. */
function halteLesen(dateiname: string) {
  let freigeben = () => {};
  const halten = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  io.vorLesen = (pfad) => (pfad.endsWith(dateiname) ? halten : undefined);
  return async () => {
    await act(async () => {
      freigeben();
      await halten;
    });
    await act(async () => {});
  };
}
async function oeffneA() {
  io.dateien.set('gesetze/A_de-bund.xml', XML_A);
  await warm('lexlata://de-bund/a');
  await vi.waitFor(() => expect(text()).toContain('Text A2'));
}

it('springt bei wiederholter identischer XML-ID im selben Gesetz erneut (Tiefenlink und Verweis)', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const textstelle = finde('[aria-label="Gesetzestext"]');
  expect(aktiv('p433')).toBe(true);
  await tippeNorm('p1');
  expect(aktiv('p1')).toBe(true);
  await warm('lexlata://de-bund/bgb/433');
  expect(aktiv('p433')).toBe(true);
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);

  await oeffneA();
  const textA = finde('[aria-label="Gesetzestext"]');
  for (let i = 0; i < 2; i++) {
    await tippeNorm('a1');
    expect(aktiv('a1')).toBe(true);
    await klicke(verweis('Eigenziel'));
    await vi.waitFor(() => expect(aktiv('a2')).toBe(true));
    expect(finde('[aria-label="Gesetzestext"]')).toBe(textA);
  }
  expect(bannerTexte()).toEqual([]);
});

it('übernimmt ein fremdes Gesetz erst nach dem Laden; ein abgelöster Auftrag verändert nichts', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const ausgang = finde('[aria-label="Gesetzestext"]');
  io.dateien.set('gesetze/A_de-bund.xml', XML_A);
  const freigebenA = halteLesen('A_de-bund.xml');
  await warm('lexlata://de-bund/a/2');
  await vi.waitFor(() => expect(text()).toContain('wird geladen'));
  expect(finde('[aria-label="Gesetzestext"]')).toBe(ausgang);
  expect(text()).toContain('Ziel de-bund');
  const pfeiltaste = new KeyboardEvent('keydown', {
    key: 'ArrowUp',
    altKey: true,
    cancelable: true,
  });
  await act(async () => window.dispatchEvent(pfeiltaste));
  expect(pfeiltaste.defaultPrevented).toBe(true);
  expect(aktiv('p1')).toBe(true);
  // Neue Absicht während des alten Auftrags gewinnt; das verspätete Ergebnis
  // verändert die neue Ansicht nicht (verspäteter Fehler: Importtest).
  await warm('lexlata://de-bund/bgb/1');
  expect(aktiv('p1')).toBe(true);
  await freigebenA();
  expect(text()).not.toContain('Text A2');
  expect(text()).not.toContain('wird geladen');
  expect(aktiv('p1')).toBe(true);
  expect(bannerTexte()).toEqual([]);
});

it('getaggte Verweise: fremdes Gesetz, fehlende Norm mit Startelement und Banner, nicht importiertes Gesetz', async () => {
  await starten();
  await oeffneA();
  await klicke(verweis('Kaufrecht'));
  await vi.waitFor(() => expect(aktiv('p433')).toBe(true));
  expect(text()).toContain('Ziel de-bund');

  // Fehlende Norm in einem ladbaren Gesetz: Gesetz öffnet nach Startelementregeln.
  await oeffneA();
  await klicke(verweis('Fehlnorm'));
  await vi.waitFor(() => expect(text()).toContain('Ziel de-bund'));
  expect(aktiv('p433')).toBe(true); // zuletzt gespeichertes aktives Element
  expect(bannerTexte()).toEqual(['Norm nicht gefunden.']);

  // Fehlende Norm im eigenen Gesetz: gleicher Vertrag, Textansicht bleibt eingehängt.
  await oeffneA();
  const textA = finde('[aria-label="Gesetzestext"]');
  await tippeNorm('a2');
  alleBannerSchliessen();
  await klicke(verweis('Eigenfehl'));
  expect(bannerTexte()).toEqual(['Norm nicht gefunden.']);
  expect(aktiv('a2')).toBe(true);
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textA);

  // Nicht importiertes Gesetz: Ansicht bleibt.
  await klicke(verweis('Fremdfehl'));
  await vi.waitFor(() =>
    expect(bannerTexte()).toContain('„Fehlt“ ist für den Import nicht verfügbar.'),
  );
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textA);
});

it('fehlende Norm per Tiefenlink über einem Overlay: Startelement, Banner und Stapel schließen', async () => {
  await starten('lexlata://de-bund/bgb/1');
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  await klicke(
    [...dom.host.querySelectorAll<HTMLElement>('[data-overlay-art="menue"] [role="button"]')].find(
      (zeile) => zeile.textContent === 'Einstellungen',
    ),
  );
  expect(overlayArten()).toEqual(['menue', 'einstellungen']);
  await warm('lexlata://de-bund/bgb/999');
  await vi.waitFor(() => expect(overlayArten()).toEqual([]));
  expect(aktiv('p1')).toBe(true);
  expect(text()).toContain('Das Linkziel konnte nicht geöffnet werden');
});

it('nicht ladbares Gesetz über dem Suchoverlay: Stapel, Eingabe und Lesekontext bleiben', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const ausgang = finde('[aria-label="Gesetzestext"]');
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  const eingabe = finde<HTMLInputElement>('[data-overlay-art="suche"] input');
  assert(eingabe);
  await tippe(eingabe, 'Suchtext');
  await warm('lexlata://de-bund/fehlt/1');
  await vi.waitFor(() => expect(text()).toContain('Das Linkziel konnte nicht geöffnet werden'));
  expect(overlayArten()).toEqual(['suche']);
  expect(finde<HTMLInputElement>('[data-overlay-art="suche"] input')?.value).toBe('Suchtext');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(ausgang);
  expect(aktiv('p433')).toBe(true);
});

it('speichert die aktive Stelle über den Klapp-Callback ohne Klappsets und erhält die speicherbare Norm bei Überdeckung', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const schreiben = vi.spyOn(Storage.prototype, 'setItem');
  await tippeNorm('p1');
  const aktivierung = JSON.parse(localStorage.getItem('lexlata.aktivierung') ?? '{}');
  expect(Object.values(aktivierung)).toEqual([{ typ: 'norm', bezeichnung: '§ 1' }]);
  expect(liesSpeicherbareNorm()).toMatchObject({ bezeichnung: '§ 1' });
  // Zuklappen schreibt keinen Klappzustand.
  schreiben.mockClear();
  await klicke(finde('[data-xml-id="p1"] .gt-klapp-zeile'));
  expect(text()).not.toContain('Anfang de-bund');
  expect(new Set(schreiben.mock.calls.map(([key]) => key))).toEqual(
    new Set(schreiben.mock.calls.length ? ['lexlata.aktivierung'] : []),
  );
  const norm = liesSpeicherbareNorm();
  expect(norm).not.toBeNull();

  // Modale Überdeckung: gleiche speicherbare Norm, Textansicht nicht bedienbar.
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  expect(finde('[data-mobile-hauptansicht]')?.hasAttribute('inert')).toBe(true);
  expect(liesSpeicherbareNorm()).toBe(norm);
  await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));
  expect(liesSpeicherbareNorm()).toBe(norm);

  // Wechsel: Norm des neuen Gesetzes; Überschrift ist nicht speicherbar.
  // A beginnt mit einer Überschrift (Startelement): nicht speicherbar.
  await oeffneA();
  expect(liesSpeicherbareNorm()).toBeNull();
  await tippeNorm('a2');
  expect(liesSpeicherbareNorm()).toMatchObject({ bezeichnung: '§ 2' });
  expect(liesSpeicherbareNorm()?.gesetz.normgeber).toBe('de-bund');
  const ueberschrift = () =>
    [...dom.host.querySelectorAll<HTMLElement>('[data-xml-id]')].find((e) =>
      e.textContent?.includes('Teil 1'),
    );
  const tippeUeberschrift = () =>
    klicke(ueberschrift()?.querySelector('.gt-klapp-zeile') ?? ueberschrift()?.firstElementChild);
  await tippeUeberschrift();
  expect(liesSpeicherbareNorm()).toBeNull();
  // Abbau leert (Überschrift erneut tippen klappt wieder auf).
  if (!text().includes('Text A2')) await tippeUeberschrift();
  await tippeNorm('a2');
  expect(liesSpeicherbareNorm()).toMatchObject({ bezeichnung: '§ 2' });
  await act(async () => dom.root.render(null));
  expect(liesSpeicherbareNorm()).toBeNull();
});

it('erhält beim erneuten Öffnen ohne Normziel die laufende Lesestelle und zeigt eine geänderte Fassung', async () => {
  kontrollierteUhr();
  await starten('lexlata://de-bund/bgb/433');
  await warteAufRuhendeTextansicht(dom.host);
  await tippeNorm('p1');
  expect(aktiv('p1')).toBe(true);
  const bisher = finde('[aria-label="Gesetzestext"]');
  assert(bisher instanceof HTMLElement);
  bisher.scrollTop = 137;
  await warm('lexlata://de-bund/bgb');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(bisher);
  expect(bisher.scrollTop).toBe(137);
  expect(aktiv('p1')).toBe(true);

  const datei = 'gesetze/BGB_de-bund.xml';
  const xml = io.dateien.get(datei);
  assert(typeof xml === 'string');
  io.dateien.set(datei, xml.replace('Anfang de-bund', 'Neuer Wortlaut'));
  await act(async () => {
    for (const empfangen of io.listener.get('gesetze-geaendert') ?? [])
      empfangen({ payload: [{ kurztitel: 'BGB', normgeber: 'de-bund' }] });
  });
  await warm('lexlata://de-bund/bgb');
  await vi.waitFor(() => expect(text()).toContain('Neuer Wortlaut'));
  expect(aktiv('p1')).toBe(true);
});

it('behält ohne Öffnungsauftrag bei einer neuen Fassung die aktive Norm trotz gleicher Normbezeichnungen', async () => {
  const datei = 'gesetze/BGB_de-bund.xml';
  const xml = io.dateien.get(datei);
  assert(typeof xml === 'string');
  const mitDoppelterBezeichnung = xml.replace('§ 433', '§ 1');
  io.dateien.set(datei, mitDoppelterBezeichnung);
  await starten('lexlata://de-bund/bgb');
  expect(aktiv('p1')).toBe(true);
  await tippeNorm('p433');
  expect(aktiv('p433')).toBe(true);

  io.dateien.set(datei, mitDoppelterBezeichnung.replace('Ziel de-bund', 'Neuer Wortlaut'));
  await gesetzGeaendert('BGB');
  await vi.waitFor(() => expect(text()).toContain('Neuer Wortlaut'));
  expect(aktiv('p433')).toBe(true);
  expect(aktiv('p1')).toBe(false);
});

it('behält bei aktualisiertem Prüfzeitpunkt die Ansicht und verwendet bei entfallener XML-ID die Rückfallregel', async () => {
  kontrollierteUhr();
  await starten('lexlata://de-bund/bgb/433');
  await warteAufRuhendeTextansicht(dom.host);
  const vorher = finde('[aria-label="Gesetzestext"]');
  assert(vorher);
  vorher.scrollTop = 137;
  const datei = 'gesetze/BGB_de-bund.xml';
  const xml = io.dateien.get(datei);
  assert(typeof xml === 'string');
  let gelesen = false;
  io.vorLesen = (pfad) => {
    if (pfad.endsWith(datei)) gelesen = true;
    return undefined;
  };
  io.dateien.set(
    datei,
    xml.replace('</infos>', '<quellabrufzeit>2026-11-30T12:00:00Z</quellabrufzeit></infos>'),
  );
  await gesetzGeaendert('BGB');
  await vi.waitFor(() => expect(gelesen).toBe(true));
  expect(finde('[aria-label="Gesetzestext"]')).toBe(vorher);
  expect(vorher.scrollTop).toBe(137);
  expect(aktiv('p433')).toBe(true);

  io.dateien.set(datei, xml.replace(/<norm id="p433">.*?<\/norm>/, ''));
  await gesetzGeaendert('BGB');
  await vi.waitFor(() => expect(aktiv('p1')).toBe(true));
  expect(finde('[aria-label="Gesetzestext"]')).not.toBe(vorher);
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
});

it('teilt den Verlauf zwischen Leistenpfeilen und Alt-Pfeiltasten und kehrt zur Lesestelle zurück', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const zurueck = finde<HTMLButtonElement>('.mobile-seitenleiste [aria-label="Zurück"]');
  const vorwaerts = finde<HTMLButtonElement>('.mobile-seitenleiste [aria-label="Vorwärts"]');
  assert(zurueck && vorwaerts);
  expect(zurueck.disabled).toBe(true);
  expect(vorwaerts.disabled).toBe(true);

  await tippeNorm('p1');
  expect(zurueck.disabled).toBe(false);
  await klicke(zurueck);
  expect(aktiv('p433')).toBe(true);
  expect(zurueck.disabled).toBe(true);
  expect(vorwaerts.disabled).toBe(false);

  const fokus = document.createElement('select');
  document.body.append(fokus);
  try {
    fokus.focus();
    expect(await altPfeil('ArrowRight')).toBe(false);
    expect(aktiv('p433')).toBe(true);
  } finally {
    fokus.remove();
  }
  await act(async () => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        altKey: true,
        cancelable: true,
      }),
    );
  });
  expect(aktiv('p1')).toBe(true);
  expect(vorwaerts.disabled).toBe(true);
});

const pfeil = (name: 'Zurück' | 'Vorwärts') =>
  finde<HTMLButtonElement>(`.mobile-seitenleiste [aria-label="${name}"]`);
const verlaufZurueck = () => klicke(pfeil('Zurück'));
const verlaufVorwaerts = () => klicke(pfeil('Vorwärts'));

async function altPfeil(key: 'ArrowLeft' | 'ArrowRight') {
  const ereignis = new KeyboardEvent('keydown', { key, altKey: true, cancelable: true });
  await act(async () => window.dispatchEvent(ereignis));
  return ereignis.defaultPrevented;
}

async function gesetzGeaendert(kurztitel: string) {
  await act(async () => {
    for (const empfangen of io.listener.get('gesetze-geaendert') ?? [])
      empfangen({ payload: [{ kurztitel, normgeber: 'de-bund' }] });
  });
}

async function verlaufMitAUndBgb() {
  await starten('lexlata://de-bund/bgb/433');
  await oeffneA();
  await warm('lexlata://de-bund/a/2');
  await warm('lexlata://de-bund/bgb/1');
  expect(aktiv('p1')).toBe(true);
}

it('trägt bei einem Verweis ausschließlich die angeklickte inaktive Norm nach', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await oeffneA();
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  await tippeNorm('a2');
  await klicke(verweis('Kaufrecht'));
  expect(aktiv('p433')).toBe(true);
  await verlaufZurueck();
  expect(aktiv('a1')).toBe(true);
  await verlaufZurueck();
  expect(finde('[data-xml-id]')?.textContent).toContain('Teil 1');
  expect(finde('[data-xml-id="ueberschrift:001"]')?.style.color).toBe('var(--aktiv-element)');
  expect(aktiv('a2')).toBe(false);
  // § 433 ist bereits der neueste Eintrag und bleibt nur einmal in der Liste.
  expect(pfeil('Zurück')?.disabled).toBe(true);
});

it('reiht Verlaufsschritte und wertet sie gegen das bestätigte Ziel des Vorgängers aus', async () => {
  await verlaufMitAUndBgb();
  const freigeben = halteLesen('A_de-bund.xml');
  await gesetzGeaendert('A');
  await verlaufZurueck();
  expect(await altPfeil('ArrowLeft')).toBe(true);
  expect(aktiv('p1')).toBe(true);
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  await freigeben();
  expect(aktiv('a1')).toBe(false);
  expect(finde('[data-xml-id="ueberschrift:001"]')?.style.color).toBe('var(--aktiv-element)');
  await verlaufVorwaerts();
  expect(aktiv('a2')).toBe(true);
  await verlaufVorwaerts();
  expect(aktiv('p1')).toBe(true);
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
});

it('zeigt beim fehlenden Verlaufsziel das Gesetz mit Startelement und behält den bestätigten Zeiger', async () => {
  await verlaufMitAUndBgb();
  io.dateien.set('gesetze/A_de-bund.xml', XML_A.replace(/<norm id="a2".*?<\/norm>/, ''));
  await gesetzGeaendert('A');
  await verlaufZurueck();
  expect(bannerTexte()).toContain('Norm nicht gefunden.');
  expect(text()).toContain('Teil 1');
  expect(finde('[data-xml-id="ueberschrift:001"]')?.style.color).toBe('var(--aktiv-element)');
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  expect(pfeil('Zurück')?.disabled).toBe(false);
  await verlaufZurueck();
  expect(aktiv('p1')).toBe(true);
  await verlaufVorwaerts();
  expect(text()).toContain('Teil 1');
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
});

it('bestätigt die Wiederholung erst nach tatsächlichem Wechsel und entwertet sie bei neuerer Bedienung derselben Norm', async () => {
  await verlaufMitAUndBgb();
  io.dateien.set('gesetze/A_de-bund.xml', '<gesetz><infos>');
  await gesetzGeaendert('A');
  await verlaufZurueck();
  const wiederholung = () =>
    leseBannerStand().find((banner) => banner.aktion?.label === 'Erneut versuchen')?.aktion;
  const veraltet = wiederholung();
  assert(veraltet);
  expect(aktiv('p1')).toBe(true);
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  await tippeNorm('p1');
  await act(async () => veraltet.onClick());
  expect(wiederholung()).toBeUndefined();
  expect(aktiv('p1')).toBe(true);

  await verlaufZurueck();
  const gueltig = wiederholung();
  assert(gueltig);
  io.dateien.set('gesetze/A_de-bund.xml', XML_A);
  const freigeben = halteLesen('A_de-bund.xml');
  await gesetzGeaendert('A');
  await act(async () => gueltig.onClick());
  expect(aktiv('p1')).toBe(true);
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  await freigeben();
  expect(aktiv('a2')).toBe(true);
  expect(pfeil('Vorwärts')?.disabled).toBe(false);
  await verlaufVorwaerts();
  expect(aktiv('p1')).toBe(true);
});

it('bricht auch eine wartende Befehlsreihe bei neuerer Bedienung derselben Norm ab', async () => {
  await verlaufMitAUndBgb();
  const freigeben = halteLesen('A_de-bund.xml');
  await gesetzGeaendert('A');
  await verlaufZurueck();
  await altPfeil('ArrowLeft');
  await tippeNorm('p1');
  expect(aktiv('p1')).toBe(true);
  await freigeben();
  expect(aktiv('p1')).toBe(true);
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  await verlaufZurueck();
  expect(aktiv('a2')).toBe(true);
});

it.each([
  { unterbrechung: 'Overlay', frist: 59_999, gebucht: false },
  { unterbrechung: 'Overlay', frist: 60_000, gebucht: true },
  { unterbrechung: 'Hintergrund', frist: 59_999, gebucht: false },
  { unterbrechung: 'Hintergrund', frist: 60_000, gebucht: true },
])(
  'wertet die Lesefrist nach $unterbrechung bei $frist ms aus',
  async ({ unterbrechung, frist, gebucht }) => {
    await starten('lexlata://de-bund/bgb/433');
    const sichtbarkeit = vi.spyOn(document, 'visibilityState', 'get');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const warte = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
    async function sichtbar(zustand: 'hidden' | 'visible') {
      sichtbarkeit.mockReturnValue(zustand);
      await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    }
    try {
      await warte(60_000);
      expect(pfeil('Zurück')?.disabled).toBe(true);
      await tippeNorm('p1');
      await warte(40_000);
      if (unterbrechung === 'Overlay') {
        await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
        await klicke(
          [...dom.host.querySelectorAll('[data-overlay-art="menue"] [role="button"]')].find(
            (element) => element.textContent === 'Einstellungen',
          ),
        );
        expect(await altPfeil('ArrowLeft')).toBe(false);
        await warte(80_000);
        await klicke(finde('[data-overlay-art="einstellungen"] [aria-label="Zurück"]'));
        await warte(80_000);
        await klicke(finde('[data-overlay-art="menue"] [aria-label="Zurück"]'));
      } else {
        await sichtbar('hidden');
        await warte(80_000);
        await sichtbar('visible');
      }
      await warte(50_000);
      // Ein Randbefehl erhält die Restfrist.
      await altPfeil('ArrowRight');
      await warte(frist - 50_000);
      await verlaufZurueck();
      expect(aktiv('p433')).toBe(true);
      expect(pfeil('Vorwärts')?.disabled).toBe(false);
      // Ein Schritt löscht die Rückkehrmarke. Ein gebuchter Eintrag bleibt.
      await tippeNorm('p1');
      expect(pfeil('Vorwärts')?.disabled).toBe(!gebucht);
    } finally {
      vi.useRealTimers();
      sichtbarkeit.mockRestore();
    }
  },
);

it('unterscheidet eine bloße Klappstufe von einem Ebenenwechsel nach links', async () => {
  await starten();
  await oeffneA();
  await warm('lexlata://de-bund/a/2');
  const klappeEin = () => klicke(finde('.mobile-seitenleiste [aria-label="Einklappen"]'));

  await klappeEin();
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 2');
  expect(finde('[data-xml-id="a2"] [data-scroll-koerper]')).toBeNull();
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  await verlaufZurueck();
  expect(finde('[data-xml-id="ueberschrift:001"]')?.style.color).toBe('var(--aktiv-element)');
  expect(pfeil('Zurück')?.disabled).toBe(true);
  await verlaufVorwaerts();

  // Die linke Pfeiltaste springt zur Elternüberschrift. Diese rückt an die Spitze.
  await act(async () =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        cancelable: true,
      }),
    ),
  );
  expect(finde('[data-xml-id="ueberschrift:001"]')?.style.color).toBe('var(--aktiv-element)');
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  await verlaufZurueck();
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 2');
});

it('trägt beim globalen Einklappen erst den Sprung zur Elternüberschrift in den Verlauf ein', async () => {
  await starten();
  io.dateien.set('gesetze/A_de-bund.xml', XML_A);
  await warm('lexlata://de-bund/a/2');
  expect(aktiv('a2')).toBe(true);
  expect(pfeil('Zurück')?.disabled).toBe(true);
  const klappeEin = () => klicke(finde('.mobile-seitenleiste [aria-label="Einklappen"]'));

  await klappeEin();
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 2');
  expect(finde('[data-xml-id="a2"] [data-scroll-koerper]')).toBeNull();
  expect(pfeil('Zurück')?.disabled).toBe(true);

  await klappeEin();
  expect(finde('[data-xml-id="a2"]')).toBeNull();
  expect(finde('[data-xml-id="ueberschrift:001"]')?.style.color).toBe('var(--aktiv-element-blass)');
  expect(pfeil('Zurück')?.disabled).toBe(false);
  await verlaufZurueck();
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 2');
  expect(pfeil('Zurück')?.disabled).toBe(true);
});

it('erhält ältere Wege bei einem neuen Sprung nach Zurück und hält höchstens 100 verschiedene Stellen', async () => {
  const anzahl = 102;
  io.dateien.set(
    'gesetze/LANG_de-bund.xml',
    `<gesetz><infos><kurztitel>LANG</kurztitel><normgeber>de-bund</normgeber></infos><inhalt>
    ${Array.from(
      { length: anzahl },
      (_, i) =>
        `<norm id="n${i + 1}"><bezeichnung>§ ${i + 1}</bezeichnung><text>Text ${i + 1}</text></norm>`,
    ).join('')}</inhalt></gesetz>`,
  );
  await starten('lexlata://de-bund/lang/1');
  for (let nummer = 2; nummer < anzahl; nummer++) await warm(`lexlata://de-bund/lang/${nummer}`);
  await verlaufZurueck();
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 100');
  await warm('lexlata://de-bund/lang/102');
  expect(pfeil('Vorwärts')?.disabled).toBe(true);
  for (const nummer of [100, 101]) {
    await verlaufZurueck();
    expect(liesSpeicherbareNorm()?.bezeichnung).toBe(`§ ${nummer}`);
  }
  for (let i = 0; i < 97; i++) await verlaufZurueck();
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 3');
  expect(pfeil('Zurück')?.disabled).toBe(true);
}, 25_000);

it('hält die Lesefrist bei erneuter ausdrücklicher Wahl des schon aktiven Elements ein', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await warm('lexlata://de-bund/bgb/1');
  await verlaufZurueck();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const warte = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  try {
    await tippeNorm('p1');
    await warte(40_000);
    await warm('lexlata://de-bund/bgb/1');
    expect(pfeil('Vorwärts')?.disabled).toBe(false);
    await warte(20_000);
    expect(pfeil('Vorwärts')?.disabled).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('erhält den bestätigten Zeiger und die Rückkehrmarke bei Warmrückkehr', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await tippeNorm('p1');
  await verlaufZurueck();
  const sichtbarkeit = vi.spyOn(document, 'visibilityState', 'get');
  try {
    for (const zustand of ['hidden', 'visible'] as const) {
      sichtbarkeit.mockReturnValue(zustand);
      await act(async () => document.dispatchEvent(new Event('visibilitychange')));
      expect(aktiv('p433')).toBe(true);
      expect(pfeil('Zurück')?.disabled).toBe(true);
      expect(pfeil('Vorwärts')?.disabled).toBe(false);
    }
    await verlaufVorwaerts();
    expect(aktiv('p1')).toBe(true);
  } finally {
    sichtbarkeit.mockRestore();
  }
});

it('behält beim Wiederherstellungsecho nach einer Gesetzesaktualisierung die laufende Lesefrist', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await warm('lexlata://de-bund/bgb/1');
  await verlaufZurueck();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const warte = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  try {
    await tippeNorm('p1');
    await warte(40_000);
    const datei = 'gesetze/BGB_de-bund.xml';
    const xml = io.dateien.get(datei);
    assert(typeof xml === 'string');
    io.dateien.set(datei, xml.replace('Anfang de-bund', 'Neuer Wortlaut'));
    await gesetzGeaendert('BGB');
    await warm('lexlata://de-bund/bgb');
    expect(text()).toContain('Neuer Wortlaut');
    expect(aktiv('p1')).toBe(true);
    expect(pfeil('Vorwärts')?.disabled).toBe(false);
    await warte(20_000);
    expect(pfeil('Vorwärts')?.disabled).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('startet ohne Gesetz mit leerem Verlauf und nach dem ersten Öffnen mit genau einem Eintrag', async () => {
  await starten();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await act(async () => vi.advanceTimersByTimeAsync(120_000));
    expect(pfeil('Zurück')).toBeNull();
    expect(await altPfeil('ArrowLeft')).toBe(false);
    await klicke(
      [...dom.host.querySelectorAll('[data-idx]')].find((zeile) =>
        zeile.textContent?.startsWith('BGB'),
      ),
    );
    expect(pfeil('Zurück')?.disabled).toBe(true);
    expect(pfeil('Vorwärts')?.disabled).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('führt nach Nutzerscrollen eine Norm als Leseschritt nach und erhält den Eintrag am Zeiger', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const container = finde<HTMLDivElement>('[aria-label="Gesetzestext"]');
  assert(container);
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.style.visibility).not.toBe('hidden');
  });
  expect(aktiv('p433')).toBe(true);
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
  const urspruenglichesRechteck = HTMLElement.prototype.getBoundingClientRect;
  const messung = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      if (!this.closest('[data-xml-id="p433"]')) return urspruenglichesRechteck.call(this);
      return new DOMRect(0, -100, 390, 40);
    });
  try {
    await act(async () => {
      container.scrollTop = 8;
      container.dispatchEvent(new WheelEvent('wheel', { deltaY: 8 }));
      container.dispatchEvent(new Event('scroll'));
    });
    await act(async () => vi.advanceTimersToNextFrame());
    await act(async () => vi.advanceTimersByTimeAsync(249));
    expect(aktiv('p433')).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(aktiv('p1')).toBe(true);
    expect(pfeil('Vorwärts')?.disabled).toBe(true);
    await verlaufZurueck();
    expect(aktiv('p433')).toBe(true);
    expect(pfeil('Zurück')?.disabled).toBe(true);
    await verlaufVorwaerts();
    expect(aktiv('p1')).toBe(true);
  } finally {
    messung.mockRestore();
    vi.useRealTimers();
  }
});

it('übergibt dem Suchoverlay das aktive Element als Artikelkontext', async () => {
  io.dateien.set(
    'gesetze/EG_de-bund.xml',
    '<gesetz><infos><kurztitel>EG</kurztitel><normgeber>de-bund</normgeber></infos><inhalt>' +
      '<norm id="4" gliederungskennzahl="004"><bezeichnung>Art. 4</bezeichnung><text>Text Art. 4</text></norm>' +
      '<norm id="246a" gliederungskennzahl="246"><bezeichnung>Art. 246a</bezeichnung></norm>' +
      '<norm id="246a-3"><bezeichnung>§ 3</bezeichnung><text>Text drei</text></norm>' +
      '<norm id="246a-4"><bezeichnung>§ 4</bezeichnung><text>Text vier</text></norm>' +
      '</inhalt></gesetz>',
  );
  await starten('lexlata://de-bund/eg');
  await vi.waitFor(() => expect(text()).toContain('Text drei'));
  await tippeNorm('246a-3');
  expect(aktiv('246a-3')).toBe(true);
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  const eingabe = finde<HTMLInputElement>('[data-overlay-art="suche"] input');
  assert(eingabe);
  await tippe(eingabe, '§ 4');
  const ersterTreffer = finde('[data-overlay-art="suche"] [data-idx="0"]');
  expect(ersterTreffer?.textContent).toMatch(/^Art\.\s246a\s?§\s4/);
  await klicke(ersterTreffer);
  await vi.waitFor(() => expect(aktiv('246a-4')).toBe(true));
});
