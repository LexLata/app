// @vitest-environment jsdom
// MobileApp.neustart.integration.test.tsx
// Echte Mobile-Wurzel (Plan Mobile 1, Phase 2, P2-A1): Kaltstart mit dem
// tatsächlich zuletzt angezeigten Gesetz und aktivem Element nach
// Desktop-Startelementregeln, Standardklappzustand, keine Overlays/Tastatur;
// fehlendes/defektes jüngstes Gesetz → Öffnen mit Autofokus (kein Rückgriff
// auf ältere Gesetze); ungültige XML-ID; Start-Tiefenlink vorrangig, auch
// gegenüber einem noch laufenden Start; warmes Zurückkehren ohne Remount.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { mobileAppTestumgebung, offeneOverlayArten } from '@/test/mobile/mobileAppTestumgebung';
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import MobileApp from './MobileApp';

// Native Grenzen: Tiefenlinks und Pfade; Persistenz über die native Attrappe.
const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: async (pfad: string) => pfad,
  join: async (...teile: string[]) => teile.join('/'),
}));
const { dom, starten, warm } = mobileAppTestumgebung(native);

const BGB = gesetzesreferenzSchluessel({ kurztitel: 'BGB', normgeber: 'de-bund' });
const A = gesetzesreferenzSchluessel({ kurztitel: 'A', normgeber: 'de-bund' });
const XML_A =
  '<gesetz><infos><kurztitel>A</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="a1"><bezeichnung>§ 1</bezeichnung><text>Text A</text></norm></inhalt></gesetz>';

beforeEach(() => {
  document.body.appendChild(dom.host);
  io.dateien.set('gesetze/A_de-bund.xml', XML_A);
});
afterEach(() => {
  dom.host.remove();
  io.vorLesen = () => undefined;
});

const finde = (selektor: string) => dom.host.querySelector<HTMLElement>(selektor);
const text = () => dom.host.textContent?.replaceAll(' ', ' ') ?? '';
const aktiv = (xmlId: string) =>
  finde(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`) !== null;
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
function setzeZuletztAngezeigt(zeitpunkte: Record<string, number>) {
  localStorage.setItem('lexlata.zuletztAngezeigt', JSON.stringify(zeitpunkte));
}
/** Kaltstart: neue App-Instanz mit unverändertem lokalem Speicher und Bestand. */
let neustarts = 0;
async function neustart() {
  await act(async () => dom.root.render(<MobileApp key={++neustarts} />));
  await vi.waitFor(() => expect(text()).not.toContain('Lädt …'));
  await vi.waitFor(() => expect(text()).not.toContain('wird geladen'));
  await suchverzeichnisAbgeglichen();
}
/** Wie `starten`: kein laufender Abgleich reicht in den nächsten Test. */
async function suchverzeichnisAbgeglichen() {
  await act(async () => {
    await vi.waitFor(() => {
      const datei = io.dateien.get('cache/suchverzeichnis.json');
      expect(datei && JSON.parse(datei).abgeglichen).toBe(true);
    });
  });
}
async function oeffneAusListe(kurztitel: string) {
  const zeile = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith(kurztitel),
  );
  await klicke(zeile);
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
}
async function erwarteOeffnenMitAutofokus() {
  expect(finde('[aria-label="Gesetzestext"]')).toBeNull();
  const eingabe = finde('[data-mobile-hauptansicht] input');
  assert(eingabe);
  await vi.waitFor(() => expect(document.activeElement).toBe(eingabe));
}

it('stellt nach Lesen und Klappen das letzte Gesetz mit aktivem Element im Standardklappzustand wieder her, ohne Overlay oder Tastatur', async () => {
  window.innerWidth = 390;
  await starten();
  await oeffneAusListe('BGB');
  // § 433 aktivieren und zuklappen; danach ein Overlay offen lassen.
  await klicke(finde('[data-xml-id="p433"] .gt-klapp-zeile'));
  expect(text()).not.toContain('Ziel de-bund');
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  expect(offeneOverlayArten(dom.host)).toEqual(['oeffnen']);

  await neustart();
  expect(text()).toContain('Ziel de-bund');
  expect(aktiv('p433')).toBe(true);
  expect(aktiv('p1')).toBe(false);
  expect(finde('.mobile-seitenleiste [aria-label="Zurück"]:disabled')).not.toBeNull();
  expect(finde('.mobile-seitenleiste [aria-label="Vorwärts"]:disabled')).not.toBeNull();
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(finde('.lexlata-tastatur-taste')).toBeNull();
  expect(finde('[data-mobile-hauptansicht] input')).toBeNull();
});

it('öffnet bei fehlendem jüngstem Gesetz die Öffnen-Hauptansicht statt eines älteren Gesetzes', async () => {
  setzeZuletztAngezeigt({
    [A]: 5,
    [gesetzesreferenzSchluessel({ kurztitel: 'Fehlt', normgeber: 'de-bund' })]: 10,
  });
  await neustart();
  await erwarteOeffnenMitAutofokus();
  expect(text()).not.toContain('Text A');
});

it('öffnet ohne Anzeigezeitpunkte die Öffnen-Hauptansicht mit Autofokus', async () => {
  await neustart();
  await erwarteOeffnenMitAutofokus();
});

it('öffnet bei nicht ladbarem jüngstem Gesetz Öffnen und meldet den Ladefehler', async () => {
  io.dateien.set('gesetze/BGB_de-bund.xml', '<gesetz><infos>');
  setzeZuletztAngezeigt({ [A]: 5, [BGB]: 10 });
  await neustart();
  await erwarteOeffnenMitAutofokus();
  expect(text()).toContain('Das Gesetz konnte nicht verlässlich geladen werden.');
  expect(text()).not.toContain('Text A');
});

it('startet bei ungültiger gespeicherter Aktivierung am ersten Element', async () => {
  setzeZuletztAngezeigt({ [BGB]: 10 });
  localStorage.setItem(
    'lexlata.aktivierung',
    JSON.stringify({ [BGB]: { typ: 'norm', bezeichnung: '§ 999' } }),
  );
  await neustart();
  expect(aktiv('p1')).toBe(true);
  expect(aktiv('p433')).toBe(false);
});

it('gibt dem Start-Tiefenlink Vorrang vor dem zuletzt angezeigten Gesetz', async () => {
  setzeZuletztAngezeigt({ [BGB]: 10 });
  await starten('lexlata://de-bund/a/1');
  await vi.waitFor(() => expect(text()).toContain('Text A'));
  expect(text()).not.toContain('Ziel de-bund');
});

it('meldet das Format einer ungültigen Start-URL und stellt das zuletzt angezeigte Gesetz wieder her', async () => {
  setzeZuletztAngezeigt({ [A]: 5, [BGB]: 10 });
  localStorage.setItem(
    'lexlata.aktivierung',
    JSON.stringify({ [BGB]: { typ: 'norm', bezeichnung: '§ 433' } }),
  );

  await starten('lexlata://de_bund/a/1');

  expect(text()).toContain('Der Link konnte nicht geöffnet werden. Das gültige Format ist:');
  expect(text()).toContain('lexlata://de-bund/bgb/433');
  expect(aktiv('p433')).toBe(true);
});

it('lässt einen während des Starts eintreffenden Tiefenlink gewinnen', async () => {
  setzeZuletztAngezeigt({ [BGB]: 10 });
  let freigeben = () => {};
  // Nur das erste Lesen (Kaltstart) wird angehalten.
  io.vorLesen = (pfad) => {
    if (!pfad.endsWith('BGB_de-bund.xml')) return undefined;
    io.vorLesen = () => undefined;
    return new Promise<void>((weiter) => (freigeben = weiter));
  };
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(finde('.mobiler-startbildschirm')).not.toBeNull());
  await warm('lexlata://de-bund/a/1');
  await act(async () => freigeben());
  // Erst der Start, dann das unabhängig laufende Laden des Linkziels endet.
  await vi.waitFor(() => expect(text()).not.toContain('Lädt …'));
  await vi.waitFor(() => {
    expect(text()).not.toContain('wird geladen');
    expect(text()).toContain('Text A');
  });
  await suchverzeichnisAbgeglichen();
  expect(text()).toContain('Text A');
  expect(text()).not.toContain('Ziel de-bund');
});

it('erhält beim warmen Zurückkehren aus dem Hintergrund Ansicht und Overlay ohne Remount', async () => {
  await starten();
  await oeffneAusListe('BGB');
  const textstelle = finde('[aria-label="Gesetzestext"]');
  await klicke(finde('[data-xml-id="p433"] .gt-klapp-zeile'));
  await klicke(finde('[aria-label="Favoriten"]'));
  const aktivVorher = aktiv('p433');
  for (const zustand of ['hidden', 'visible'] as const) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: zustand });
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  }
  expect(finde('.mobiler-startbildschirm')).toBeNull();
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
  expect(text()).not.toContain('Ziel de-bund');
  expect(aktiv('p433')).toBe(aktivVorher);
});

it.each([240, 1024])(
  'zeigt während des Kaltstarts einen Status mit dekorativem Logo (%d px)',
  async (breite) => {
    window.innerWidth = breite;
    let freigeben!: () => void;
    native.getCurrent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          freigeben = () => resolve(null);
        }),
    );
    await act(async () => dom.root.render(<MobileApp />));
    const start = finde('.mobiler-startbildschirm');
    assert(start);
    expect(start.closest('[inert]')).toBeNull();
    expect(start.querySelector('.lexlata-logo')?.getAttribute('aria-hidden')).toBe('true');
    expect(start.querySelector('.mobiler-startbildschirm-name')?.textContent).toBe('LexLata');
    expect(start.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(start.querySelector('[role="status"]')?.textContent).toBe('Lädt …');
    expect(finde('[data-mobile-hauptansicht] input')).toBeNull();
    await act(async () => freigeben());
    await erwarteOeffnenMitAutofokus();
    expect(finde('.mobiler-startbildschirm')).toBeNull();
    await suchverzeichnisAbgeglichen();
  },
);
