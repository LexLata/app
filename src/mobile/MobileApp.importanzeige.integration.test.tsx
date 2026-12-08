// @vitest-environment jsdom
// Anbindung der Importanzeige im mobilen Öffnen (P3.1): echte Mobile-Wurzel; nur der
// Quellenimport ist Grenze (Zeitpunkt, Sperre, Befunde, Ergebnis steuert der Test).
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { leseBannerStand } from '@/lib/banner/banner.index';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { mobileAppTestumgebung, offeneOverlayArten } from '@/test/mobile/mobileAppTestumgebung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  beendeImportlauf,
  bundImportindexFuerTest,
  importfehlerFuerTest,
  importiereMitBefund,
  neuerImportlauf,
  type Importlauf,
} from '@/test/import/importlaufAttrappe';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
const laeufe = vi.hoisted((): Importlauf[] => []);
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@/lib/import/gesetzesimport/gesetzesimport.index', async (original) => ({
  ...(await original<object>()),
  importiereGesetzesreferenz: (
    referenz: Gesetzesreferenz,
    _fortschritt: unknown,
    meldungEmpfangen: AktionsMeldungEmpfaenger | undefined,
    optionen: { beiWartenAufSperre?: () => void } = {},
  ) => new Promise((beenden) => laeufe.push({ referenz, meldungEmpfangen, beenden, ...optionen })),
}));
const { dom, starten } = mobileAppTestumgebung(native);

beforeEach(() => {
  laeufe.length = 0;
  const xml = bundImportindexFuerTest(['Neuges', 'Zweitges']);
  io.dateien.set('importindizes/de-bund.xml', xml);
  io.dateien.set('resources/importindizes/de-bund.xml', xml);
  io.dateien.set('resources/importindizes/eu.xml', importindexFixture('eu', ''));
  io.dateien.set('resources/europa/europaKuratiert.json', '[]');
});

const finde = (selektor: string) => dom.host.querySelector<HTMLElement>(selektor);
const text = () => dom.host.textContent?.replaceAll(' ', ' ') ?? '';
const zeile = (kurztitel: string) =>
  [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith(kurztitel),
  );
const laedt = (kurztitel: string) => zeile(kurztitel)?.querySelector('[role="progressbar"]');
const statusmeldung = () =>
  [...dom.host.querySelectorAll('[role="status"]')].map((e) => e.textContent).join('');
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
async function suche(wert: string, bereich = '') {
  const eingabe = dom.host.querySelector<HTMLInputElement>(`${bereich} input`);
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(eingabe && setzen);
  await act(async () => {
    setzen.call(eingabe, wert);
    eingabe.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function waehle(kurztitel: string) {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(zeile(kurztitel)).toBeDefined();
  });
  return neuerImportlauf(laeufe, kurztitel, () => klicke(zeile(kurztitel)));
}
const beende = beendeImportlauf;
async function oeffneOverlay() {
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
}
const OVERLAY = '[data-overlay-art="oeffnen"]';

it('zeigt Ladesymbol und Sperrhinweis in der Trefferzeile, ohne Fortschrittsbanner', async () => {
  await starten();
  await suche('Neuges');
  const lauf = await waehle('Neuges');
  await vi.waitFor(() => expect(laedt('Neuges')).not.toBeNull());
  expect(statusmeldung()).toContain('„Neuges" wird importiert …');
  expect(leseBannerStand()).toEqual([]);

  await act(async () => lauf.beiWartenAufSperre?.());
  const sperrhinweis =
    '„Neuges" wird gerade an anderer Stelle gespeichert. Es wird danach geöffnet …';
  expect(zeile('Neuges')?.textContent).toContain(sperrhinweis);
  expect(statusmeldung()).toContain(sperrhinweis);
  expect(laedt('Neuges')).not.toBeNull();
});

it('zeigt den Fehler in der Trefferzeile, bei fehlender Verbindung quellbezogen; erneutes Wählen versucht es erneut', async () => {
  await starten();
  await suche('Neuges');
  const erster = await waehle('Neuges');
  const meldung =
    'Keine Verbindung zu gesetze-im-internet.de möglich. Bitte später erneut versuchen.';
  await beende(erster, importfehlerFuerTest('keineVerbindung', meldung));
  await vi.waitFor(() => expect(zeile('Neuges')?.textContent).toContain(meldung));
  expect(statusmeldung()).toContain(meldung);
  expect(leseBannerStand()).toEqual([]);

  const zweiter = await waehle('Neuges');
  expect(zweiter).not.toBe(erster);
  expect(zeile('Neuges')?.textContent).not.toContain(meldung);
  await vi.waitFor(() => expect(laedt('Neuges')).not.toBeNull());
});

it('bleibt während des Imports bedienbar; eine andere Wahl löst die Öffnung ohne Fehler ab', async () => {
  await starten();
  await suche('Neuges');
  const erster = await waehle('Neuges');
  await suche('Zweitges');
  expect(dom.host.querySelector<HTMLInputElement>('input')?.value).toBe('Zweitges');
  await waehle('Zweitges');
  await vi.waitFor(() => expect(laedt('Zweitges')).not.toBeNull());

  await beende(erster, importfehlerFuerTest('keineVerbindung', 'Keine Verbindung.'));
  expect(text()).not.toContain('Keine Verbindung');
  expect(leseBannerStand()).toEqual([]);
  expect(laedt('Zweitges')).not.toBeNull();
});

it('zeigt Befunde eines abgelösten Imports als Banner „Importiert“, ohne das Gesetz zu öffnen', async () => {
  await starten();
  await suche('Neuges');
  const erster = await waehle('Neuges');
  await suche('Zweitges');
  await waehle('Zweitges');

  await importiereMitBefund(erster);
  expect(laedt('Zweitges')).not.toBeNull();
  expect(finde('[aria-label="Gesetzestext"]')).toBeNull();
});

it('verwirft die Öffnung beim Schließen: kein Fehler, Befunde als Banner „Importiert“', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await oeffneOverlay();
  await suche('Neuges', OVERLAY);
  const fehlschlag = await waehle('Neuges');
  await klicke(finde(`${OVERLAY} [aria-label="Zurück"]`));
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  await beende(fehlschlag, importfehlerFuerTest('keineVerbindung', 'Keine Verbindung.'));
  expect(text()).not.toContain('Keine Verbindung');
  expect(leseBannerStand()).toEqual([]);

  // Die geschlossene Ebene blendet noch aus; erst danach liegt nur das neue Öffnen vor.
  await vi.waitFor(() => expect(finde('[data-overlay-schliessend]')).toBeNull());
  await oeffneOverlay();
  await suche('Zweitges', OVERLAY);
  const lauf = await waehle('Zweitges');
  await klicke(finde(`${OVERLAY} [aria-label="Zurück"]`));
  await importiereMitBefund(lauf);
  expect(text()).toMatch(/^BGB/);
});
