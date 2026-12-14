// @vitest-environment jsdom
// MobileApp.systemZurueck.integration.test.tsx
// Echte Mobile-Wurzel unter Android (Plan Mobile 1, Phase 2, P2-A2): System-Zurück
// schließt zuerst die sichtbare LexLata-Tastatur der aktiven Ebene, dann die
// oberste Overlay-Ebene über die Overlay-Steuerung; ohne konsumierbaren Zustand
// ist kein Handler angemeldet (Plattformstandard). Kein fachlicher Verlauf und
// kein Schließen des Gesetzes.
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  setzeNativeGeraeteklasse,
  tippe,
} from '@/test/mobile/mobileAppTestumgebung';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';

vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: async (pfad: string) => pfad,
  join: async (...teile: string[]) => teile.join('/'),
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'android' }));
const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten, warm } = mobileAppTestumgebung(native);

beforeEach(() => void document.body.appendChild(dom.host));
afterEach(() => {
  dom.host.remove();
});
const arten = () => offeneOverlayArten(dom.host);
const tastaturSichtbar = () => dom.host.querySelector('.lexlata-tastatur-taste') !== null;

/** Drückt System-Zurück; liefert, ob ein Handler die Taste beansprucht hat. */
async function systemZurueck() {
  const handler = [...io.zurueckHandler];
  await act(async () => handler.forEach((h) => h()));
  await act(async () => {});
  return handler.length > 0;
}
/** Wartet, bis die Anmeldung dem erwarteten Zustand entspricht. */
async function erwarteAngemeldet(angemeldet: boolean) {
  await vi.waitFor(() => expect(io.zurueckHandler.size).toBe(angemeldet ? 1 : 0));
}
/** Klickt das erste passende Element (Tippen auf einen Bedienknopf). */
async function tippeAn(selektor: string, textanfang?: string) {
  const el = [...dom.host.querySelectorAll<HTMLElement>(selektor)].find(
    (e) => textanfang === undefined || e.textContent?.startsWith(textanfang),
  );
  assert(el);
  await act(async () => el.click());
}
/** System-Zurück schließt zuerst die sichtbare LexLata-Tastatur, dann die Suchebene als Ganzes. */
async function schliesseTastaturDannSuche() {
  await vi.waitFor(() => expect(tastaturSichtbar()).toBe(true));
  await erwarteAngemeldet(true);

  expect(await systemZurueck()).toBe(true);
  expect(tastaturSichtbar()).toBe(false);
  expect(arten()).toEqual(['suche']);

  expect(await systemZurueck()).toBe(true);
  expect(arten()).toEqual([]);
  await erwarteAngemeldet(false);
  expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).not.toBeNull();
}
async function starteTextansicht() {
  await starten();
  await tippeAn('[data-idx]', 'BGB');
  await vi.waitFor(() => assert(dom.host.querySelector('[aria-label="Gesetzestext"]')));
}

it('überlässt System-Zurück ohne Overlay der Plattform und schließt das Gesetz nicht', async () => {
  await starteTextansicht();
  await warm('lexlata://de-bund/bgb/433');
  await erwarteAngemeldet(false);
  expect(await systemZurueck()).toBe(false);
  expect(
    dom.host.querySelector('[data-xml-id="p433"] [style*="var(--aktiv-element)"]'),
  ).not.toBeNull();
  await tippeAn('.mobile-seitenleiste [aria-label="Zurück"]');
  expect(
    dom.host.querySelector('[data-xml-id="p1"] [style*="var(--aktiv-element)"]'),
  ).not.toBeNull();
});

it('schließt die oberste Ebene und gibt danach an die Plattform zurück', async () => {
  await starteTextansicht();
  const textstelle = dom.host.querySelector('[aria-label="Gesetzestext"]');
  await tippeAn('.mobile-seitenleiste [aria-label="Menü"]');
  expect(arten()).toEqual(['menue']);
  await erwarteAngemeldet(true);
  expect(await systemZurueck()).toBe(true);
  expect(arten()).toEqual([]);
  await erwarteAngemeldet(false);
  expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).toBe(textstelle);
});

it('schließt zuerst die LexLata-Tastatur, dann das Suchoverlay', async () => {
  setzeNativeGeraeteklasse('handy');
  await starteTextansicht();
  await tippeAn('[aria-label="Gesetz oder Norm öffnen"]');
  expect(arten()).toEqual(['suche']);
  await schliesseTastaturDannSuche();
});

it('schließt in der Suchansicht als Hauptansicht die Tastatur und gibt danach an die Plattform zurück', async () => {
  setzeNativeGeraeteklasse('handy');
  await starten();
  await vi.waitFor(() => expect(tastaturSichtbar()).toBe(true));
  await erwarteAngemeldet(true);
  expect(await systemZurueck()).toBe(true);
  expect(tastaturSichtbar()).toBe(false);
  await erwarteAngemeldet(false);
  expect(dom.host.querySelector('[data-mobile-hauptansicht] input')).not.toBeNull();
});

it.each([
  { klasse: 'handy', vollbild: false },
  { klasse: 'tablet', vollbild: false },
  { klasse: 'handy', vollbild: true },
  { klasse: 'tablet', vollbild: true },
])(
  'kehrt per System-Zurück zur Suche zurück ($klasse, Vollbildoverlay $vollbild)',
  async ({ klasse, vollbild }) => {
    setzeNativeGeraeteklasse(klasse);
    if (vollbild) {
      await starteTextansicht();
      await tippeAn('[aria-label="Gesetz oder Norm öffnen"]');
    } else {
      await starten();
    }

    const basis = vollbild ? ['suche'] : [];
    const suche = vollbild ? '[data-overlay-art="suche"]' : '[data-mobile-hauptansicht]';
    const feld = dom.host.querySelector<HTMLInputElement>(`${suche} input`);
    assert(feld);
    await vi.waitFor(() => expect(document.activeElement).toBe(feld));
    await tippe(feld, 'BGB');
    const treffer = [...dom.host.querySelectorAll(`${suche} [data-idx]`)];
    expect(treffer.length).toBeGreaterThan(0);
    expect(tastaturSichtbar()).toBe(klasse === 'handy');

    await tippeAn(`${suche} [aria-label="Menü"]`);
    expect(arten()).toEqual([...basis, 'menue']);
    expect(tastaturSichtbar()).toBe(false);
    expect(feld.closest('[inert]')).not.toBeNull();
    expect(document.activeElement).toBe(
      dom.host.querySelector('[aria-label="Menü"][role="dialog"]'),
    );
    await tippeAn('[data-overlay-art="menue"] [role="button"]', 'Einstellungen');
    expect(arten()).toEqual([...basis, 'menue', 'einstellungen']);
    expect(tastaturSichtbar()).toBe(false);

    await erwarteAngemeldet(true);
    expect(await systemZurueck()).toBe(true);
    expect(arten()).toEqual([...basis, 'menue']);
    expect(await systemZurueck()).toBe(true);
    expect(arten()).toEqual(basis);
    expect(feld.closest('[inert]')).toBeNull();
    expect(feld.value).toBe('BGB');
    expect([...dom.host.querySelectorAll(`${suche} [data-idx]`)]).toEqual(treffer);
    await vi.waitFor(() => expect(document.activeElement).toBe(feld));
    expect(tastaturSichtbar()).toBe(klasse === 'handy');
  },
);

it('behält Text und Auswahl, wenn System-Zurück zuerst die Tastatur im Verweis schließt', async () => {
  localStorage.setItem('lexlata.mobile.tastaturModus', 'normeingaben');
  await starteTextansicht();
  const imText = dom.host.querySelector<HTMLElement>('[aria-label="Gesetzestext"]');
  assert(imText);
  await tippeAn('[data-xml-id="p433"] .gt-klapp-zeile');
  await act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }),
    );
  });
  const feld = dom.host.querySelector<HTMLTextAreaElement>('[data-overlay-art="verweis"] textarea');
  assert(feld);
  await vi.waitFor(() => expect(document.activeElement).toBe(feld));
  await act(async () => {
    const setze = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    setze?.call(feld, '§ 433\nBGB');
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    feld.setSelectionRange(2, 5);
  });
  expect(tastaturSichtbar()).toBe(true);
  await erwarteAngemeldet(true);
  expect(await systemZurueck()).toBe(true);
  expect(arten()).toEqual(['verweis']);
  expect(tastaturSichtbar()).toBe(false);
  expect(feld.value).toBe('§ 433\nBGB');
  expect([feld.selectionStart, feld.selectionEnd]).toEqual([2, 5]);
  await act(async () => feld.click());
  expect(tastaturSichtbar()).toBe(true);
  expect([feld.selectionStart, feld.selectionEnd]).toEqual([2, 5]);
  expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).toBe(imText);
});

it('wechselt in der Suchansicht als Hauptansicht ohne Ebene und ohne künstliches Zurück-Ziel in die Volltextsuche', async () => {
  setzeNativeGeraeteklasse('tablet');
  await starten();
  const hauptfeld = () =>
    dom.host.querySelector<HTMLInputElement>('[data-mobile-hauptansicht] input');
  const oeffnenFeld = hauptfeld();
  assert(oeffnenFeld);
  await vi.waitFor(() => expect(document.activeElement).toBe(oeffnenFeld));
  await tippe(oeffnenFeld, '  433 BGB  ');
  const kuerzel = new KeyboardEvent('keydown', {
    key: 'f',
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => void oeffnenFeld.dispatchEvent(kuerzel));
  expect(kuerzel.defaultPrevented).toBe(true);
  expect(arten()).toEqual([]);
  expect(
    dom.host.querySelector(
      '[data-mobile-hauptansicht] [role="region"][aria-label="Volltextsuche"]',
    ),
  ).not.toBeNull();
  expect(hauptfeld()?.value).toBe('  433 BGB  ');
  await erwarteAngemeldet(false);
});

it('schließt nach Moduswechsel zuerst die LexLata-Tastatur, dann die Suche als eine Ebene', async () => {
  localStorage.setItem('lexlata.mobile.tastaturModus', 'lexlata');
  setzeNativeGeraeteklasse('handy');
  await starteTextansicht();
  await tippeAn('[aria-label="Gesetz oder Norm öffnen"]');
  const id = dom.host.querySelector<HTMLElement>('[data-overlay-art="suche"]')?.dataset.overlayId;
  await tippeAn('[data-overlay-art="suche"] [role="group"] button[aria-pressed="false"]');
  expect(arten()).toEqual(['suche']);
  expect(dom.host.querySelector<HTMLElement>('[data-overlay-art="suche"]')?.dataset.overlayId).toBe(
    id,
  );
  expect(
    dom.host
      .querySelector('[data-overlay-art="suche"] [role="dialog"]')
      ?.getAttribute('aria-label'),
  ).toBe('Volltextsuche');
  await schliesseTastaturDannSuche();
});
