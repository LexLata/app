// mobileAppTestumgebung.tsx
// Gemeinsame jsdom-Umgebung für Integrationstests der echten Mobile-Wurzel:
// Testbestand (BGB in zwei Normgebercodes, leere Importindizes je Kategorie), Geometrie,
// ResizeObserver sowie Start und warme Tiefenlinkzustellung. Die Tauri-Mocks
// (path, deep-link) stehen wegen der Hoisting-Regel in der Testdatei.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, vi, type Mock } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { alleBannerSchliessen } from '@/lib/banner/banner.index';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
import MobileApp from '@/mobile/MobileApp';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { bundImportindexFuerTest } from '@/test/import/importlaufAttrappe';
import { bundAbrufFuerTest, type Bundabrufe } from '@/test/import/bundAbrufAttrappe';

export function mobileAppTestumgebung(native: { getCurrent: Mock }) {
  // Reine Abbruchgrenze: Diese Tests starten die ganze Mobile-Wurzel (einzeln < 1 s),
  // werden im parallelen Gesamtlauf aber um ein Vielfaches langsamer.
  vi.setConfig({ testTimeout: 15_000 });
  const dom = domTestWurzel();
  // Läuft vor dem Aushängen (Hooks in umgekehrter Reihenfolge): Ein noch laufender
  // Speicherbatch samt Nachlauf darf nicht in den Folgetest hineinwirken
  // (verspätete Suchverzeichnispflege setzt sonst dort `abgeglichen = false`).
  afterEach(async () => {
    await act(() => warteAufSpeicherBatchAbschluss());
    vi.useRealTimers();
  });
  function richteResizeObserverEin(zeilenweise = false) {
    vi.stubGlobal(
      'ResizeObserver',
      class implements ResizeObserver {
        constructor(private callback: ResizeObserverCallback) {}
        observe(target: Element) {
          queueMicrotask(() => {
            const groesse = [
              {
                inlineSize: 390,
                blockSize: zeilenweise && target.hasAttribute('data-index') ? 40 : 800,
              },
            ];
            this.callback(
              [
                {
                  target,
                  contentRect: target.getBoundingClientRect(),
                  borderBoxSize: groesse,
                  contentBoxSize: groesse,
                  devicePixelContentBoxSize: groesse,
                },
              ],
              this,
            );
          });
        }
        unobserve() {}
        disconnect() {}
      },
    );
  }
  beforeEach(() => {
    nativeAttrappeZuruecksetzen();
    localStorage.clear();
    alleBannerSchliessen();
    native.getCurrent.mockResolvedValue(null);
    richteResizeObserverEin();
    Object.defineProperties(HTMLElement.prototype, {
      clientHeight: { configurable: true, get: () => 800 },
      clientWidth: { configurable: true, get: () => 390 },
      offsetHeight: { configurable: true, get: () => 40 },
      offsetWidth: { configurable: true, get: () => 390 },
    });
    HTMLElement.prototype.getBoundingClientRect = () => ({
      top: 0,
      left: 0,
      right: 390,
      bottom: 800,
      width: 390,
      height: 800,
      x: 0,
      y: 0,
      toJSON() {},
    });
    HTMLElement.prototype.scrollTo = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    for (const kategorie of ['de-bund', 'de-bw', 'eu'])
      io.dateien.set(
        `resources/importindizes/${kategorie}.xml`,
        `<importindex version="1"><infos><quellabrufzeit>2026-10-26T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-26T00:00:00Z</letzteNeuerung><normgeber>${kategorie}</normgeber><datenquelle name="Test"/></infos><inhalt/></importindex>`,
      );
    Element.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
    for (const code of ['de-bund', 'bund'])
      io.dateien.set(
        `gesetze/BGB_${code}.xml`,
        `<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>${code}</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Anfang ${code}</text></norm><norm id="p433"><bezeichnung>§ 433</bezeichnung><text>Ziel ${code}</text></norm></inhalt></gesetz>`,
      );
  });
  async function starten(url?: string) {
    native.getCurrent.mockResolvedValue(url ? [url] : null);
    await act(async () => dom.root.render(<MobileApp />));
    await vi.waitFor(() => expect(dom.host.textContent).not.toContain('Lädt …'));
    await act(async () => {
      // Startaufgaben nach der ersten Anzeige (u. a. Suchverzeichnisabgleich) beendet.
      await vi.waitFor(() => expect(io.startaufgabenBeendet()).toBe(true), { timeout: 2000 });
    });
  }
  async function zustellen(url: string, art: 'kalt' | 'warm') {
    if (art === 'kalt') await starten(url);
    else {
      await starten();
      await warm(url);
    }
  }
  async function warm(url: string) {
    await act(async () => {
      const empfaenger = io.listener.get('tiefenlink-oeffnen');
      expect(empfaenger?.size).toBeGreaterThan(0);
      for (const callback of empfaenger ?? []) callback({ payload: [url] });
    });
  }
  return { dom, starten, warm, zustellen, richteResizeObserverEin };
}

/** Vorbereitung für Importtests der Mobile-Wurzel: freie Import- und Dateisperren,
 * Bundesimportindex mit den genannten Kurztiteln, deren Abrufe der Test über die
 * gelieferte Map abschließt, erreichbares Landesrecht mit optionalem BW-Indexinhalt
 * und leere EU-Quellen. Die Tauri-Mocks (path, deep-link, os, http) stehen wegen der
 * Hoisting-Regel in der Testdatei; native.fetch ist der Mock von plugin-http. */
export function mobileImportTestvorbereitung(
  native: { fetch: Mock },
  kurztitel: readonly string[],
  { bwIndexinhalt = '' }: { bwIndexinhalt?: string } = {},
): Bundabrufe {
  const abrufe: Bundabrufe = new Map();
  const bundabruf = bundAbrufFuerTest(kurztitel, abrufe);
  beforeEach(() => {
    abrufe.clear();
    initialisiereMarkierungen();
    gibImportsperrenFrei();
    native.fetch.mockImplementation((url: string) =>
      url === 'https://www.landesrecht-bw.de/' ? Promise.resolve({ ok: true }) : bundabruf(url),
    );
    const indizes = {
      'de-bund': bundImportindexFuerTest(kurztitel),
      'de-bw': importindexFixture('de-bw', bwIndexinhalt),
      eu: importindexFixture('eu', ''),
    };
    for (const [kategorie, xml] of Object.entries(indizes)) {
      io.dateien.set(`importindizes/${kategorie}.xml`, xml);
      io.dateien.set(`resources/importindizes/${kategorie}.xml`, xml);
    }
    io.dateien.set('resources/europa/europaKuratiert.json', '[]');
  });
  return abrufe;
}

/** Führt den im iOS-WebView ausgelösten Fokus-Rückruf im Test-DOM aus. */
export function meldeIosMarkierungsfokus(kennung: string) {
  window.dispatchEvent(new CustomEvent('lexlata-ios-markierungsfokus', { detail: kennung }));
}

/** Ersetzt den nativen Fokusaufruf. Ein eigener Rückruf kann die Zustellung verzögern. */
export async function setzeIosMarkierungsfokusAttrappe(
  fokussieren: (kennung: string) => void = meldeIosMarkierungsfokus,
) {
  await holePlattform();
  const invoke = io.invoke.getMockImplementation();
  const fokusAufruf = vi.fn(fokussieren);
  io.invoke.mockImplementation(async (befehl, args) => {
    if (befehl === 'ios_markierungsfeld_fokussieren') {
      fokusAufruf(args.kennung);
      return;
    }
    return invoke?.(befehl, args);
  });
  return fokusAufruf;
}

/** Antwort des nativen Geräteklassenbefehls für den nächsten App-Start. */
export function setzeNativeGeraeteklasse(klasse: unknown, fehler = false) {
  const bisher = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name !== 'mobile_geraeteklasse_lesen') return bisher?.(name, args);
    if (fehler) throw new Error('Geräteklasse nicht verfügbar');
    return klasse;
  });
}

/** Arten der nicht gerade schließenden Overlay-Ebenen in Stapelreihenfolge. */
export function offeneOverlayArten(host: ParentNode) {
  return [
    ...host.querySelectorAll<HTMLElement>('[data-overlay-art]:not([data-overlay-schliessend])'),
  ].map((e) => e.dataset.overlayArt);
}

/** Kontrollierte Uhr für Tests mit fester Scrollposition (vor `starten` aufrufen): Zeit vergeht
 * weiter wie gewohnt, kann aber mit `warteAufRuhendeTextansicht` ohne Echtzeit vorgestellt werden.
 * Zurücksetzen mit `vi.useRealTimers()`. */
export function kontrollierteUhr() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
}

/** Wartet, bis die Textansicht sichtbar ist (Anzeigetor, ggf. 300-ms-Rückfall), und stellt die
 * kontrollierte Uhr über die Ruhezeit (150 ms) einer danach nachgeholten Breitenkorrektur hinaus
 * vor; für Tests mit fester Scrollposition, die erst nach dem vollständigen Start beginnen. */
export async function warteAufRuhendeTextansicht(host: HTMLElement) {
  if (!vi.isFakeTimers())
    throw new Error('warteAufRuhendeTextansicht erfordert kontrollierteUhr()');
  await vi.waitFor(() =>
    expect(host.querySelector<HTMLElement>('[aria-label="Gesetzestext"]')?.style.visibility).toBe(
      'visible',
    ),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
}

/** Setzt den Wert eines Eingabefelds wie eine Nutzereingabe. */
export async function tippe(eingabe: HTMLInputElement, wert: string) {
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(setzen);
  await act(async () => {
    setzen.call(eingabe, wert);
    eingabe.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

// Zeigergesten auf Sammlungszeilen mit festen Zeitstempeln: Gesten gelten
// unabhängig von der Rechnerlast als langsame Züge (die Schließgeste des
// Overlays wertet die Geschwindigkeit aus).
let zeigerZeit = 1000;
export function sendeTouchzeiger(ziel: Element, typ: string, clientX: number, clientY = 100) {
  const event = new MouseEvent(typ, { bubbles: true, cancelable: true, clientX, clientY });
  Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
  Object.defineProperty(event, 'timeStamp', { value: (zeigerZeit += 1000) });
  ziel.dispatchEvent(event);
}
/** Wischt eine Sammlungszeile waagerecht um dx (und senkrecht um dy); endet mit Loslassen oder Abbruch. */
export async function wischeSammlungszeile(
  zeile: HTMLElement,
  dx: number,
  ende: 'pointerup' | 'pointercancel' = 'pointerup',
  dy = 0,
) {
  const ziel = zeile.querySelector('[role="button"]');
  assert(ziel);
  await act(async () => {
    sendeTouchzeiger(ziel, 'pointerdown', 300);
    sendeTouchzeiger(ziel, 'pointermove', 300 + dx / 2, 100 + dy / 2);
    sendeTouchzeiger(ziel, 'pointermove', 300 + dx, 100 + dy);
    sendeTouchzeiger(ziel, ende, 300 + dx, 100 + dy);
    ziel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}
/** Waagerechter Versatz einer Sammlungszeile (Freilegen der Entfernen-Aktion). */
export const sammlungszeilenVersatz = (zeile: HTMLElement) =>
  zeile.querySelector<HTMLElement>('.mobile-sammlungszeile')?.style.transform ?? '';

/** Ziehen und Loslassen oder Abbruch auf einem Banner oder einem seiner Bedienelemente. */
export async function wischeBanner(
  ziel: HTMLElement | null | undefined,
  dy: number,
  ende: 'pointerup' | 'pointercancel' = 'pointerup',
) {
  assert(ziel);
  await act(async () => {
    sendeTouchzeiger(ziel, 'pointerdown', 100, 160);
    sendeTouchzeiger(ziel, 'pointermove', 100, 160 + dy / 2);
    sendeTouchzeiger(ziel, 'pointermove', 100, 160 + dy);
    sendeTouchzeiger(ziel, ende, 100, 160 + dy);
  });
}

/** Native Grenze für Importtests: Import- und Dateisperren sind frei, Prüfvorgänge
 * ohne offene Arbeit; alle übrigen Aufrufe gehen an die bisherige Attrappe. */
export function gibImportsperrenFrei() {
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return true;
    if (name === 'gesetz_vorgangs_sperre_freigeben') return;
    if (name === 'import_aktualisierung_starten') return args?.vorgangskennung;
    if (name === 'datei_sperre_fortsetzen') return true;
    if (name === 'datei_sperre_unterbrechen') return;
    if (name === 'pruefvorgang_registrieren') return 'pruefvorgang';
    if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
    if (name.startsWith('pruefvorgang_'))
      return { offeneQuellen: 0, offenePruefungen: 0, vollbedarf: false };
    return invoke?.(name, args);
  });
}

/** Sendet eine Hardwaretaste an das aktuelle Fokusziel und meldet, ob sie beansprucht wurde. */
export async function drueckeMobileTaste(key: string, optionen: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...optionen,
  });
  await act(async () => (document.activeElement ?? window).dispatchEvent(event));
  return event.defaultPrevented;
}

/** Nimmt den Fokus aus der fokussierten Eingabe (z. B. dem Suchfeld der Hauptansicht). */
export async function verlasseEingabe() {
  await act(async () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
}
