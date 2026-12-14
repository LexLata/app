// @vitest-environment jsdom
// MobileApp.overlay.integration.test.tsx
// Echte Mobile-Wurzel mit Testbestand: Öffnen als Hauptansicht und als
// Vollbildoverlay über dem Gesetzestext (Lesekontext bleibt erhalten),
// Menü und Einstellungen als Vollbildoverlays, Zielwechsel schließt den Stapel, Ladefehler
// erhalten Stapel und Eingabe; genau ein mobiler Bannerhost in allen Ansichten.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import * as appApi from '@tauri-apps/api/app';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { zeigeBanner } from '@/lib/banner/banner.index';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  drueckeMobileTaste as drueckeTaste,
  tippe,
  kontrollierteUhr,
  warteAufRuhendeTextansicht,
} from '@/test/mobile/mobileAppTestumgebung';
import MobileApp from './MobileApp';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten } = mobileAppTestumgebung(native);

const finde = <T extends HTMLElement = HTMLElement>(selektor: string) =>
  dom.host.querySelector<T>(selektor);
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
afterEach(() => dom.host.remove());

const overlayArten = () => offeneOverlayArten(dom.host);
const einstellungsZeile = () =>
  [...dom.host.querySelectorAll<HTMLElement>('[data-overlay-art="menue"] [role="button"]')].find(
    (zeile) => zeile.textContent === 'Einstellungen',
  );
const hauptansicht = () => finde('[data-mobile-hauptansicht]');
const text = () => dom.host.textContent?.replaceAll(' ', ' ') ?? '';

function bgbZeile(bereich: ParentNode = dom.host) {
  return [...bereich.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith('BGB'),
  );
}
async function oeffneBgb() {
  await klicke(bgbZeile());
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
}

it('zeigt Öffnen als Hauptansicht ohne Zurück und als Vollbildoverlay, das den Lesekontext erhält', async () => {
  kontrollierteUhr();
  await starten();
  expect(finde('[role="region"][aria-label="Gesetz oder Norm öffnen"] input')).not.toBeNull();
  expect(finde('[aria-label="Menü"]')).not.toBeNull();
  expect(finde('h1')).toBeNull();
  expect(overlayArten()).toEqual([]);
  expect(finde('[aria-label="Zurück"]')).toBeNull();
  expect(hauptansicht()?.hasAttribute('inert')).toBe(false);
  await oeffneBgb();
  await warteAufRuhendeTextansicht(dom.host);

  const textstelle = finde('[aria-label="Gesetzestext"]');
  assert(textstelle);
  // Klappzustand und aktives Element: § 1 zuklappen (tippen aktiviert die Norm).
  await klicke(finde('[data-xml-id="p1"] .gt-klapp-zeile'));
  expect(text()).not.toContain('Anfang de-bund');
  const aktivVorher = finde('[data-xml-id="p1"] [style*="var(--aktiv-element)"]') !== null;
  await act(async () => {
    textstelle.scrollTop = 120;
    textstelle.dispatchEvent(new Event('scroll'));
  });

  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  expect(overlayArten()).toEqual(['suche']);
  expect(hauptansicht()?.hasAttribute('inert')).toBe(true);
  const overlay = finde('[data-overlay-art="suche"]');
  assert(overlay);
  expect(
    overlay.querySelector('[role="dialog"][aria-label="Gesetz oder Norm öffnen"]'),
  ).not.toBeNull();
  expect(overlay.querySelector('h1')).toBeNull();
  expect(overlay.querySelector('[aria-label="Menü"]')).not.toBeNull();
  expect(overlay.querySelector('input')).not.toBeNull();
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);

  await klicke(overlay.querySelector('[aria-label="Zurück"]'));
  expect(overlayArten()).toEqual([]);
  expect(hauptansicht()?.hasAttribute('inert')).toBe(false);
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);
  expect(textstelle.scrollTop).toBe(120);
  expect(text()).not.toContain('Anfang de-bund');
  expect(finde('[data-xml-id="p1"] [style*="var(--aktiv-element)"]') !== null).toBe(aktivVorher);
});

it('zeigt im Menü drei Gruppen und öffnet die Einstellungen per Tastatur', async () => {
  document.body.append(dom.host);
  await starten();
  await oeffneBgb();
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  expect(overlayArten()).toEqual(['menue']);
  const dialog = finde('[role="dialog"][aria-label="Menü"]');
  assert(dialog);
  expect(document.activeElement).toBe(dialog);
  const gruppen = [...dialog.querySelectorAll('[role="group"]')];
  expect(
    gruppen.map((gruppe) =>
      [...gruppe.querySelectorAll('[role="button"]')].map((zeile) => zeile.textContent),
    ),
  ).toEqual([
    ['Gesetzesübersicht'],
    ['Gesetze aktualisieren', 'Import / Export', 'Markierungskonflikte'],
    ['Einstellungen', 'Tastenkürzel', 'Datenschutz', 'Über LexLata'],
  ]);
  const zeilen = [...dialog.querySelectorAll<HTMLElement>('[role="button"]')];
  for (const zeile of zeilen) {
    expect(zeile.querySelectorAll('svg')).toHaveLength(2);
    expect(zeile.getAttribute('aria-disabled')).not.toBe('true');
  }
  const einstellungen = zeilen.find((zeile) => zeile.textContent === 'Einstellungen');
  assert(einstellungen);
  einstellungen.focus();
  expect(document.activeElement).toBe(einstellungen);
  await act(async () =>
    einstellungen.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(overlayArten()).toEqual(['menue', 'einstellungen']);
  expect(dialog.closest('[inert]')).not.toBeNull();
  await klicke(finde('[data-overlay-art="einstellungen"] [aria-label="Zurück"]'));
  expect(overlayArten()).toEqual(['menue']);
  expect(document.activeElement).toBe(einstellungen);
});

it.each(['Hauptansicht', 'Vollbildoverlay'])(
  'kehrt mit der iOS-Randgeste zur unveränderten Öffnen-Suche zurück (%s)',
  async (ansicht) => {
    document.body.append(dom.host);
    await holePlattform();
    await starten();
    const vollbild = ansicht === 'Vollbildoverlay';
    if (vollbild) {
      await oeffneBgb();
      await klicke(finde('.mobile-seitenleiste [aria-label="Gesetz oder Norm öffnen"]'));
    }
    const bereich = vollbild ? finde('[data-overlay-art="suche"]') : hauptansicht();
    const eingabe = bereich?.querySelector('input');
    assert(eingabe);
    await vi.waitFor(() => expect(document.activeElement).toBe(eingabe));
    await tippe(eingabe, 'BGB');
    await klicke(bereich?.querySelector('[aria-label="Menü"]'));
    expect(overlayArten()).toEqual(vollbild ? ['suche', 'menue'] : ['menue']);
    const menue = finde('[role="dialog"][aria-label="Menü"]');
    assert(menue);

    await act(async () => {
      for (const [typ, clientX] of [
        ['pointerdown', 8],
        ['pointermove', 135],
        ['pointermove', 260],
        ['pointerup', 260],
      ] as const) {
        const event = new MouseEvent(typ, { bubbles: true, clientX, clientY: 400 });
        Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
        menue.dispatchEvent(event);
      }
    });
    expect(overlayArten()).toEqual(vollbild ? ['suche'] : []);
    expect(bereich?.querySelector('input')).toBe(eingabe);
    expect(eingabe.value).toBe('BGB');
    await vi.waitFor(() => expect(document.activeElement).toBe(eingabe));
  },
);

it('öffnet die Einstellungen als bedienbares Vollbildoverlay über dem Gesetzestext und schließt per Pfeil', async () => {
  await starten();
  await oeffneBgb();
  const textstelle = finde('[aria-label="Gesetzestext"]');
  const leiste = finde('.mobile-seitenleiste-scroll');
  assert(leiste);
  document.body.append(dom.host);
  const ausloeser = finde<HTMLButtonElement>('.mobile-seitenleiste [aria-label="Menü"]');
  assert(ausloeser);
  const fokussieren = vi.spyOn(ausloeser, 'focus');
  ausloeser.focus();
  await klicke(ausloeser);
  await klicke(einstellungsZeile());
  expect(overlayArten()).toEqual(['menue', 'einstellungen']);
  const ebene = finde('[data-overlay-art="einstellungen"]');
  expect(ebene?.querySelector('.mobile-overlay-vollbild')).not.toBeNull();
  expect(ebene?.querySelector('[data-overlay-hintergrund]')).toBeNull();
  expect(ebene?.querySelector('[aria-label="Schließen"]')).toBeNull();
  expect(hauptansicht()?.hasAttribute('inert')).toBe(true);
  const klappbefehl = new KeyboardEvent('keydown', {
    key: 'ArrowLeft',
    metaKey: true,
    cancelable: true,
  });
  await act(async () => window.dispatchEvent(klappbefehl));
  expect(klappbefehl.defaultPrevented).toBe(false);
  expect(text()).toContain('Anfang de-bund');
  const regler = finde<HTMLInputElement>('#schriftgroesse-slider');
  assert(regler);
  const vorher = Number(regler.value);
  await tippe(regler, String(vorher + 1));
  expect(regler.value).toBe(String(vorher + 1));
  const auswahl = finde<HTMLSelectElement>('#seitenleistengroesse-select');
  assert(auswahl);
  expect(auswahl.value).toBe('44');
  await act(async () => {
    auswahl.value = '56';
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const links = [...dom.host.querySelectorAll('label')].find(
    (label) => label.textContent === 'Seitenleiste links anzeigen',
  );
  await klicke(links?.querySelector('input'));
  // UI-Größe skaliert die Seitenleistengröße nicht.
  const uiGroesse = finde<HTMLSelectElement>('#ui-groesse-select');
  assert(uiGroesse);
  await act(async () => {
    uiGroesse.value = 'gross';
    uiGroesse.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // Übernahme erst beim Schließen des Einstellungsoverlays.
  expect(localStorage.getItem('lexlata.mobile.seitenleistenGroesse')).toBeNull();
  expect(localStorage.getItem('lexlata.mobile.seitenleisteLinks')).toBeNull();
  expect(finde('.mobiler-gesetzestext')?.dataset.seitenleisteLinks).not.toBe('true');
  expect(ausloeser.style.width).toBe('44px');
  await klicke(ebene?.querySelector('[aria-label="Zurück"]'));
  expect(overlayArten()).toEqual(['menue']);
  expect(finde('.mobiler-gesetzestext')?.dataset.seitenleisteLinks).toBe('true');
  expect(finde('.mobile-seitenleiste-scroll')).toBe(leiste);
  expect(ausloeser.style.width).toBe('56px');
  expect(localStorage.getItem('lexlata.mobile.seitenleistenGroesse')).toBe('56');
  expect(localStorage.getItem('lexlata.mobile.seitenleisteLinks')).toBe('true');
  await klicke(finde('[data-overlay-art="menue"] [aria-label="Zurück"]'));
  expect(overlayArten()).toEqual([]);
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);
  expect(document.activeElement).toBe(ausloeser);
  expect(fokussieren).toHaveBeenLastCalledWith({ preventScroll: true });
});

it('schließt den Stapel erst beim erfolgreichen Zielwechsel und erhält ihn bei Ladefehler', async () => {
  const xmlA =
    '<gesetz><infos><kurztitel>A</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Text A</text></norm></inhalt></gesetz>';
  io.dateien.set('gesetze/A_de-bund.xml', xmlA);
  await starten();
  await oeffneBgb();
  const ausgang = finde('[aria-label="Gesetzestext"]');
  const leiste = finde('.mobile-seitenleiste-scroll');
  assert(leiste);
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  const overlay = finde('[data-overlay-art="suche"]');
  assert(overlay);
  const eingabe = overlay.querySelector('input');
  assert(eingabe);
  await tippe(eingabe, '1');
  const zeileA = () =>
    [...overlay.querySelectorAll<HTMLElement>('[data-idx]')].find(
      (e) => e.textContent?.includes('A') && !e.textContent.includes('BGB'),
    );
  // Fehlschlag: Gesetz zwischenzeitlich entfernt → Stapel, Eingabe und Textansicht bleiben.
  io.dateien.delete('gesetze/A_de-bund.xml');
  await klicke(zeileA());
  await vi.waitFor(() => expect(text()).toContain('Gesetz nicht mehr vorhanden.'));
  expect(overlayArten()).toEqual(['suche']);
  expect(finde<HTMLInputElement>('[data-overlay-art="suche"] input')?.value).toBe('1');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(ausgang);
  // Erfolg: Stapel schließt mit dem bestätigten Wechsel.
  io.dateien.set('gesetze/A_de-bund.xml', xmlA);
  await klicke(zeileA());
  await vi.waitFor(() => expect(overlayArten()).toEqual([]));
  expect(text()).toContain('Text A');
  expect(finde('[aria-label="Gesetzestext"]')).not.toBe(ausgang);
  expect(finde('.mobile-seitenleiste-scroll')).toBe(leiste);
});

function pruefeEinenBannerhost(meldung: string) {
  expect(dom.host.querySelectorAll('[data-mobile-bannerhost]')).toHaveLength(1);
  expect(text().split(meldung)).toHaveLength(2);
}

it('zeigt Banner in Lade-, Öffnen- und Gesetzesansicht über genau einen mobilen Host', async () => {
  let freigeben = () => {};
  const halten = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  native.getCurrent.mockImplementation(async () => {
    await halten;
    return null;
  });
  await act(async () => dom.root.render(<MobileApp />));
  expect(text()).toContain('Lädt …');
  await act(async () => void zeigeBanner({ art: 'systemfehler', text: 'Meldung beim Laden' }));
  pruefeEinenBannerhost('Meldung beim Laden');
  const host = finde('[data-mobile-bannerhost]');
  expect(host?.closest('[inert]')).toBeNull();
  await act(async () => {
    freigeben();
    await halten;
  });
  await vi.waitFor(() => expect(text()).not.toContain('Lädt …'));
  // Suchansicht als Hauptansicht: derselbe Banner bleibt im selben einzigen Host.
  pruefeEinenBannerhost('Meldung beim Laden');
  expect(finde('[data-mobile-bannerhost]')).toBe(host);
  await oeffneBgb();
  pruefeEinenBannerhost('Meldung beim Laden');
  expect(finde('[data-mobile-bannerhost]')).toBe(host);
});

it('behält beim Öffnen eines Overlays die laufende Bannerfrist', async () => {
  await starten();
  await oeffneBgb();
  vi.useFakeTimers();
  try {
    await act(async () => void zeigeBanner({ art: 'bedienhinweis', text: 'Kurzer Hinweis' }));
    await act(async () => vi.advanceTimersByTime(3000));
    const host = finde('[data-mobile-bannerhost]');
    await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
    expect(overlayArten()).toEqual(['menue']);
    expect(finde('[data-mobile-bannerhost]')).toBe(host);
    pruefeEinenBannerhost('Kurzer Hinweis');
    await act(async () => vi.advanceTimersByTime(1999));
    pruefeEinenBannerhost('Kurzer Hinweis');
    await act(async () => vi.advanceTimersByTime(1));
    expect(finde('[data-mobile-bannerhost]')).toBeNull();
    expect(overlayArten()).toEqual(['menue']);
  } finally {
    vi.useRealTimers();
  }
});

it('hält Banner über modalen Overlays bedienbar, ohne die Ebene zu schließen', async () => {
  await starten();
  await oeffneBgb();
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  await klicke(einstellungsZeile());
  const aktion = vi.fn();
  await act(
    async () =>
      void zeigeBanner({
        art: 'systemfehler',
        text: 'Speichern fehlgeschlagen',
        aktion: { label: 'Erneut versuchen', onClick: aktion },
      }),
  );
  pruefeEinenBannerhost('Speichern fehlgeschlagen');
  const host = finde('[data-mobile-bannerhost]');
  const ebene = finde('[data-overlay-art="einstellungen"]');
  assert(host && ebene);
  expect(Number(host.style.zIndex)).toBeGreaterThan(Number(ebene.style.zIndex));
  expect(host.closest('[inert]')).toBeNull();
  expect(ebene.contains(host)).toBe(false);
  const knopf = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'Erneut versuchen',
  );
  await klicke(knopf);
  expect(aktion).toHaveBeenCalledTimes(1);
  expect(overlayArten()).toEqual(['menue', 'einstellungen']);
  await klicke(host.querySelector('[aria-label="Banner schließen"]'));
  expect(text()).not.toContain('Speichern fehlgeschlagen');
  expect(overlayArten()).toEqual(['menue', 'einstellungen']);
});

it('bietet in der Gesetzesansicht Öffnen und Menü über die Seitenleiste statt Zurück im Kopf', async () => {
  await starten();
  await oeffneBgb();
  expect(finde('.mobile-seitenleiste [aria-label="Zurück"]:disabled')).not.toBeNull();
  expect(finde('[aria-label="Zurück"]:not(:disabled)')).toBeNull();
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  expect(overlayArten()).toEqual(['suche']);
  expect(finde('[data-overlay-art="suche"] input')).not.toBeNull();
  await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  expect(overlayArten()).toEqual(['menue']);
  await klicke(finde('[data-overlay-art="menue"] [aria-label="Zurück"]'));
  expect(overlayArten()).toEqual([]);
});

it('öffnet die Gesetzesinformation am fokussierbaren Gesetzeskopf und erhält den Lesekontext', async () => {
  document.body.append(dom.host);
  kontrollierteUhr();
  await starten();
  await oeffneBgb();
  await warteAufRuhendeTextansicht(dom.host);
  const kopf = finde<HTMLButtonElement>('button[aria-label="BGB – Gesetzesinformation öffnen"]');
  const textstelle = finde('[aria-label="Gesetzestext"]');
  assert(kopf && textstelle);
  expect(textstelle.contains(kopf)).toBe(false);
  expect(kopf.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  kopf.focus();
  expect(document.activeElement).toBe(kopf);

  await klicke(finde('[data-xml-id="p1"] .gt-klapp-zeile'));
  expect(text()).not.toContain('Anfang de-bund');
  const aktiveNorm = finde('[data-xml-id="p1"] [style*="var(--aktiv-element)"]');
  textstelle.scrollTop = 120;

  await klicke(kopf);
  const info = finde('[role="dialog"][aria-label="Gesetzesinformation"]');
  assert(info);
  expect(info.querySelector('h1')?.textContent).toBe('Gesetzesinformation');
  expect(info.textContent).toContain('KurztitelBGBNormgeberBund');
  expect(info.textContent).toContain('UmfangNormen2');
  expect(info.textContent).toContain('ImportZuletzt geprüftunbekanntLetzte Neuerungunbekannt');
  expect(info.textContent).not.toContain('Fundstelle');
  expect(hauptansicht()?.hasAttribute('inert')).toBe(true);
  await klicke(info.querySelector('[aria-label="Zurück"]'));
  expect(overlayArten()).toEqual([]);
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);
  expect(textstelle.scrollTop).toBe(120);
  expect(text()).not.toContain('Anfang de-bund');
  expect(finde('[data-xml-id="p1"] [style*="var(--aktiv-element)"]')).toBe(aktiveNorm);
  expect(document.activeElement).toBe(kopf);
});

it('bindet Cmd+I an die unüberdeckte Gesetzestextansicht und zeigt nach einem Gesetzeswechsel dessen Daten', async () => {
  const kurztitel = 'LangesTestgesetz'.repeat(12);
  const langtitel = 'Ein langer amtlicher Titel '.repeat(12).trim();
  io.dateien.set(
    `gesetze/${kurztitel}_de-bund.xml`,
    `<gesetz><infos><kurztitel>${kurztitel}</kurztitel><langtitel>${langtitel}</langtitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Anderer Normtext</text></norm></inhalt></gesetz>`,
  );
  async function drueckeInfoTaste(ziel: EventTarget = window) {
    const event = new KeyboardEvent('keydown', {
      key: 'i',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => ziel.dispatchEvent(event));
    return event.defaultPrevented;
  }

  document.body.append(dom.host);
  await holePlattform();
  await starten();
  expect(await drueckeInfoTaste()).toBe(false);
  await oeffneBgb();
  expect(await drueckeInfoTaste()).toBe(true);
  expect(overlayArten()).toEqual(['gesetzesinformation']);
  expect(await drueckeInfoTaste()).toBe(false);
  await klicke(finde('[data-overlay-art="gesetzesinformation"] [aria-label="Zurück"]'));

  const eingabe = document.createElement('input');
  hauptansicht()?.append(eingabe);
  eingabe.focus();
  expect(await drueckeInfoTaste(eingabe)).toBe(false);
  eingabe.remove();

  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  const suchdialog = finde('[data-overlay-art="suche"]');
  assert(suchdialog);
  const suche = suchdialog.querySelector('input');
  assert(suche);
  expect(await drueckeInfoTaste(suche)).toBe(false);
  await tippe(suche, kurztitel.slice(0, 20));
  await klicke(
    [...suchdialog.querySelectorAll('[data-idx]')].find((zeile) =>
      zeile.textContent?.includes(kurztitel),
    ),
  );
  await vi.waitFor(() => expect(text()).toContain('Anderer Normtext'));

  const kopf = finde<HTMLButtonElement>(
    `button[aria-label="${kurztitel} – Gesetzesinformation öffnen"]`,
  );
  assert(kopf);
  expect(kopf.querySelector('span')?.style.textOverflow).toBe('ellipsis');
  expect(kopf.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(await drueckeInfoTaste()).toBe(true);
  const info = finde('[role="dialog"][aria-label="Gesetzesinformation"]');
  expect(info?.textContent).toContain(langtitel);
  expect(info?.textContent).toContain(kurztitel);
  expect(info?.textContent).not.toContain('BGB');
});

it('öffnet die drei Informationsansichten aus dem Menü und gibt den Fokus zurück', async () => {
  const getVersion = vi.spyOn(appApi, 'getVersion').mockResolvedValue('9.9.9');
  document.body.append(dom.host);
  await holePlattform();
  await starten();
  await klicke(finde('[aria-label="Menü"]'));
  const menue = finde('[data-overlay-art="menue"]');
  assert(menue);
  for (const name of ['Markierung rückgängig machen', 'Markierung wiederholen']) {
    expect(menue.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)?.disabled).toBe(
      true,
    );
  }
  for (const [titel, inhalt] of [
    ['Tastenkürzel', '⌘\u202fI'],
    ['Datenschutz', 'Datenschutzhinweis LexLata'],
    ['Über LexLata', 'Version 9.9.9'],
  ]) {
    const zeile = [...menue.querySelectorAll<HTMLElement>('[role="button"]')].find(
      (e) => e.textContent === titel,
    );
    assert(zeile);
    zeile.focus();
    await klicke(zeile);
    const dialog = finde(`[role="dialog"][aria-label="${titel}"]`);
    assert(dialog);
    expect(dialog.textContent).toContain(inhalt);
    if (titel === 'Tastenkürzel') {
      expect(dialog.textContent).toContain('Markierung rückgängig');
      expect(dialog.textContent).toContain('Markierung wiederholen');
      expect(dialog.textContent).toContain('Im Verlauf vorwärts / zurück');
      expect(dialog.textContent).toContain('⌥\u202f←');
      expect(dialog.textContent).toContain('⌥\u202f→');
      expect(dialog.textContent).not.toContain('Nächster Tab');
    }
    expect(menue.hasAttribute('inert')).toBe(true);
    expect(
      [...dialog.querySelectorAll<HTMLElement>('div')].filter((e) => e.style.overflowY === 'auto'),
    ).toHaveLength(1);
    if (titel === 'Über LexLata') {
      expect(dialog.querySelector('pre')).toBeNull();
      const lizenzen = dialog.querySelector('button[aria-expanded]');
      await klicke(lizenzen);
      await vi.waitFor(() =>
        expect(dialog.querySelector('pre')?.textContent?.length).toBeGreaterThan(100),
      );
      await klicke(lizenzen);
      expect(dialog.querySelector('pre')).toBeNull();
    }
    await klicke(dialog.querySelector('[aria-label="Zurück"]'));
    expect(overlayArten()).toEqual(['menue']);
    expect(document.activeElement).toBe(zeile);
  }
  expect(getVersion).toHaveBeenCalledTimes(1);
});

it('ignoriert verspätete Versionen geschlossener Über-Ansichten und meldet den Fehler einer offenen Ansicht', async () => {
  let liefereVersion: (version: string) => void = () => {};
  vi.spyOn(appApi, 'getVersion')
    .mockImplementationOnce(() => new Promise<string>((resolve) => (liefereVersion = resolve)))
    .mockRejectedValueOnce(new Error('Version fehlt'));
  await starten();
  await klicke(finde('[aria-label="Menü"]'));
  const zeile = [...dom.host.querySelectorAll('[data-overlay-art="menue"] [role="button"]')].find(
    (e) => e.textContent === 'Über LexLata',
  );
  await klicke(zeile);
  const ersteAnsicht = finde('[data-overlay-art="ueber"]');
  assert(ersteAnsicht);
  await klicke(ersteAnsicht.querySelector('[aria-label="Zurück"]'));
  await act(async () => liefereVersion('Veraltete Version'));
  expect(ersteAnsicht.textContent).not.toContain('Veraltete Version');

  await klicke(zeile);
  const offen = finde('[data-overlay-art="ueber"]:not([data-overlay-schliessend])');
  assert(offen);
  expect(offen.textContent).toContain('Version konnte nicht ermittelt werden.');
  await klicke(offen.querySelector('[aria-label="Zurück"]'));
  expect(overlayArten()).toEqual(['menue']);
});

it('wendet die gemeinsame EU-Einstellung auf Vorschläge und exakte Kurztitel an', async () => {
  io.dateien.set(
    'resources/importindizes/eu.xml',
    '<importindex version="1"><infos><quellabrufzeit>2026-10-26T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-26T00:00:00Z</letzteNeuerung><normgeber>eu</normgeber><datenquelle name="Test"/></infos><inhalt><gesetz typ="durchfuehrungsverordnung"><kurztitel>DVO 2019/947</kurztitel><langtitel>Regeln für den Drohnenbetrieb</langtitel><abrufkennung>32019R0947</abrufkennung></gesetz></inhalt></importindex>',
  );
  document.body.append(dom.host);
  await starten();
  const eingabe = finde<HTMLInputElement>('[data-mobile-hauptansicht] input');
  assert(eingabe);
  const hatDurchfuehrungsakt = () =>
    [...dom.host.querySelectorAll('[data-idx]')].some((zeile) =>
      zeile.textContent?.startsWith('DVO 2019/947'),
    );
  await tippe(eingabe, 'DVO 2019/947');
  await vi.waitFor(() => expect(hatDurchfuehrungsakt()).toBe(true));
  await tippe(eingabe, 'DVO');
  expect(hatDurchfuehrungsakt()).toBe(false);

  await klicke(finde('[data-mobile-hauptansicht] [aria-label="Menü"]'));
  await klicke(einstellungsZeile());
  const label = [...dom.host.querySelectorAll('label')].find((element) =>
    element.textContent?.startsWith('Durchführungsrechtsakte'),
  );
  const schalter = label?.querySelector('input');
  assert(schalter);
  expect(schalter.checked).toBe(false);
  await klicke(schalter);
  expect(schalter.checked).toBe(true);
  expect(localStorage.getItem('lexlata.euDurchfuehrungsaktSuche')).toBeNull();
  await klicke(finde('[data-overlay-art="einstellungen"] [aria-label="Zurück"]'));
  expect(localStorage.getItem('lexlata.euDurchfuehrungsaktSuche')).toBe('true');
  await klicke(finde('[data-overlay-art="menue"] [aria-label="Zurück"]'));

  expect(eingabe.value).toBe('DVO');
  expect(hatDurchfuehrungsakt()).toBe(true);
});

const gesetzesuebersicht = () => finde('[role="dialog"][aria-label="Gesetze verwalten"]');

it('erhält Suche, Listenposition und Fokus bei Gesetzesübersichtsaktionen und schließt erst nach Zielwechsel', async () => {
  io.dateien.set(
    'gesetze/A_de-bund.xml',
    '<gesetz><infos><kurztitel>A</kurztitel><langtitel>Änderungsgesetz</langtitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Text A</text></norm></inhalt></gesetz>',
  );
  document.body.append(dom.host);
  await starten();
  await oeffneBgb();
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  const eintrag = [...dom.host.querySelectorAll('[data-overlay-art="menue"] [role="button"]')].find(
    (zeile) => zeile.textContent === 'Gesetzesübersicht',
  );
  await klicke(eintrag);

  const dialog = gesetzesuebersicht();
  const eingabe = dialog?.querySelector('input');
  const liste = dialog?.querySelector<HTMLElement>('.mobile-suchtreffer-scroll');
  assert(dialog && eingabe && liste);
  expect(document.activeElement).toBe(dialog);
  expect(liste.contains(eingabe)).toBe(false);
  expect(dialog.textContent).toContain('3 Gesetze');
  expect([...liste.querySelectorAll('[data-idx]')].map((zeile) => zeile.textContent)).toEqual([
    'AÄnderungsgesetz',
    // Gleiche Kurztitel mit nicht unterscheidbaren Normgeber-Anzeigenamen: Normgebercode.
    'BGB (bund)',
    'BGB (de-bund)',
  ]);
  expect(liste.querySelector('[aria-current]')).toBeNull();

  eingabe.focus();
  await tippe(eingabe, 'ÄNDERUNG');
  expect(dialog.textContent).toContain('1 von 3 Gesetzen');
  await act(async () => {
    liste.scrollTop = 20;
    liste.dispatchEvent(new Event('scroll'));
  });
  expect(document.activeElement).toBe(eingabe);
  await act(async () => {
    liste.dispatchEvent(new WheelEvent('wheel', { deltaY: 22, bubbles: true }));
    liste.scrollTop = 42;
    liste.dispatchEvent(new Event('scroll'));
  });
  expect(document.activeElement).not.toBe(eingabe);
  const aktionen = liste.querySelector<HTMLButtonElement>('[aria-label="Aktionen für A"]');
  await klicke(aktionen);
  expect(overlayArten()).toEqual(['menue', 'gesetzesuebersicht', 'gesetzesuebersichtsaktionen']);
  expect(dialog.closest('[inert]')).not.toBeNull();
  const teiloverlay = finde('[data-overlay-art="gesetzesuebersichtsaktionen"] [role="dialog"]');
  assert(teiloverlay);
  expect(teiloverlay.getAttribute('aria-label')).toBe('A');
  expect(teiloverlay.querySelector('[aria-label="A exportieren"]')).toHaveProperty(
    'disabled',
    false,
  );
  expect(await drueckeTaste('Enter')).toBe(false);
  await klicke(teiloverlay.querySelector('[aria-label="Schließen"]'));
  expect(gesetzesuebersicht()?.querySelector('input')).toBe(eingabe);
  expect(eingabe.value).toBe('ÄNDERUNG');
  expect(liste.scrollTop).toBe(42);
  expect(document.activeElement).toBe(aktionen);

  io.dateien.delete('gesetze/A_de-bund.xml');
  await klicke(liste.querySelector('[data-idx="0"]'));
  await vi.waitFor(() => expect(text()).toContain('Gesetz nicht mehr vorhanden.'));
  expect(overlayArten()).toEqual(['menue', 'gesetzesuebersicht']);
  io.dateien.set(
    'gesetze/A_de-bund.xml',
    '<gesetz><infos><kurztitel>A</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Text A</text></norm></inhalt></gesetz>',
  );
  // Die Antwort des ersten Auftrags trifft ein, während die Aktionen darüber liegen.
  let freigeben!: () => void;
  const wartet = new Promise<void>((resolve) => (freigeben = resolve));
  const leseA = vi.fn(() => wartet);
  io.vorLesen = (pfad) => (pfad.endsWith('/A_de-bund.xml') ? leseA() : undefined);
  await klicke(liste.querySelector('[data-idx="0"]'));
  expect(leseA).toHaveBeenCalledOnce();
  await klicke(aktionen);
  await act(async () => freigeben());
  expect(overlayArten()).toEqual(['menue', 'gesetzesuebersicht', 'gesetzesuebersichtsaktionen']);
  expect(finde('[aria-label="Gesetzestext"]')?.textContent).not.toContain('Text A');
  await klicke(
    finde(
      '[data-overlay-art="gesetzesuebersichtsaktionen"]:not([data-overlay-schliessend]) [aria-label="Schließen"]',
    ),
  );
  await klicke(liste.querySelector('[data-idx="0"]'));
  await vi.waitFor(() => expect(overlayArten()).toEqual([]));
  expect(text()).toContain('Text A');
});

it('wählt sichtbare Gesetze per iOS-Tastenkürzel und lässt die native Eingabe vorgehen', async () => {
  document.body.append(dom.host);
  await holePlattform();
  await starten();
  expect(await drueckeTaste('o', { ctrlKey: true, shiftKey: true })).toBe(false);
  expect(await drueckeTaste('o', { metaKey: true, shiftKey: true })).toBe(true);
  const dialog = gesetzesuebersicht();
  const eingabe = dialog?.querySelector('input');
  assert(dialog && eingabe);
  expect(await drueckeTaste('ArrowDown')).toBe(true);
  expect(dialog.querySelector('[aria-current="true"]')).toBe(
    dialog.querySelector('[data-idx="0"]'),
  );
  expect(await drueckeTaste('ArrowDown')).toBe(true);
  expect(dialog.querySelector('[aria-current="true"]')).toBe(
    dialog.querySelector('[data-idx="1"]'),
  );
  expect(await drueckeTaste('Delete')).toBe(false);
  expect(await drueckeTaste('Backspace')).toBe(false);

  eingabe.focus();
  expect(await drueckeTaste('ArrowUp')).toBe(false);
  expect(await drueckeTaste('Enter')).toBe(false);
  await tippe(eingabe, 'kein Treffer');
  expect(dialog.textContent).toContain('0 von 2 Gesetzen');
  expect(dialog.textContent).toContain('Keine Treffer.');
  eingabe.blur();
  expect(await drueckeTaste('ArrowDown')).toBe(false);
  expect(await drueckeTaste('Enter')).toBe(false);
  await tippe(eingabe, 'BGB');
  expect(await drueckeTaste('ArrowDown')).toBe(true);
  expect(await drueckeTaste('Enter', { repeat: true })).toBe(true);
  expect(overlayArten()).toEqual(['gesetzesuebersicht']);
  expect(await drueckeTaste('Enter')).toBe(true);
  await vi.waitFor(() => expect(overlayArten()).toEqual([]));
  expect(io.dateien.has('gesetze/BGB_de-bund.xml')).toBe(true);
  expect(io.dateien.has('gesetze/BGB_bund.xml')).toBe(true);
});
