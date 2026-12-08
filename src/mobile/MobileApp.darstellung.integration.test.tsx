// @vitest-environment jsdom
// MobileApp.darstellung.integration.test.tsx
// Echte Mobile-Wurzel: Gesetzestext und globale Farbwirkung folgen nur bestätigten
// Einstellungen (gewöhnliche Übernahme, Import, Neustart); die Bearbeitung im
// Einstellungsoverlay wirkt bis zum Abschluss nur in dessen lokalem Bereich.
// Lesekontext und Verlauf bleiben bei Darstellungsänderungen unberührt.
import '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { afterEach, assert, expect, it, vi } from 'vitest';
import {
  baueEinstellungenXML,
  einstellungen,
  uebernehmeEinstellungen,
  wendeEinstellungenXMLAn,
} from '@/lib/einstellungen/einstellungen.index';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { initialisiereFensterFarbschema } from '@/hooks/einstellungen/farbschemaAnwendung';
import { mobileAppTestumgebung, tippe } from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten: appStarten } = mobileAppTestumgebung(native);
// Wie main.tsx: Plattform vor dem ersten Lesen der Einstellungen bekannt.
async function starten() {
  await holePlattform();
  await appStarten();
}
afterEach(() => dom.host.remove());

function finde<T extends HTMLElement = HTMLElement>(selektor: string) {
  const element = dom.host.querySelector<T>(selektor);
  assert(element, selektor);
  return element;
}
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
async function oeffneBgb() {
  await klicke(
    [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
      e.textContent?.startsWith('BGB'),
    ),
  );
  await vi.waitFor(() => finde('[aria-label="Gesetzestext"]'));
}
async function oeffneEinstellungen() {
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  await klicke(
    [...dom.host.querySelectorAll<HTMLElement>('[data-overlay-art="menue"] [role="button"]')].find(
      (zeile) => zeile.textContent === 'Einstellungen',
    ),
  );
  return finde('[data-overlay-art="einstellungen"]');
}
async function waehle(auswahl: HTMLSelectElement, wert: string) {
  await act(async () => {
    auswahl.value = wert;
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/** Tatsächlicher Gesetzestext: Darstellungsrahmen, Textspalte und Normtext. */
function gesetzestext() {
  const rahmen = finde('.mobiler-gesetzestext [lang]');
  const spalte = [...rahmen.querySelectorAll<HTMLElement>('div')].find(
    (div) => div.style.width === '100%' && div.parentElement?.style.paddingInline,
  );
  assert(spalte);
  const normtext = finde('[data-xml-id="p1"] [data-scroll-koerper] [data-leaf]');
  return {
    lang: rahmen.lang,
    schrift: rahmen.style.fontFamily,
    zeilenabstand: rahmen.style.getPropertyValue('--zeilen-abstand'),
    ausrichtung: rahmen.style.getPropertyValue('--text-align'),
    silbentrennung: rahmen.style.getPropertyValue('--hyphens'),
    rand: spalte.parentElement?.style.paddingInline,
    maxBreite: spalte.style.maxWidth,
    schriftgroesse: normtext.style.fontSize,
  };
}
const verlaufZurueckGesperrt = () =>
  finde<HTMLButtonElement>('.mobile-seitenleiste [aria-label="Zurück"]').disabled;

it('wendet bestätigte Textpräferenzen und Import auf den Gesetzestext an, ohne Lesekontext oder Verlauf zu ändern', async () => {
  await starten();
  await oeffneBgb();
  const textstelle = finde('[aria-label="Gesetzestext"]');
  // Mobile Ausgangswerte: Schrift 13, Rand normal 16, Breitenreferenz 600 bei 15.
  expect(gesetzestext()).toMatchObject({
    lang: 'de',
    zeilenabstand: '1.2',
    ausrichtung: 'justify',
    silbentrennung: 'auto',
    rand: '16px',
    maxBreite: `${(600 * 13) / 15}px`,
    schriftgroesse: '13px',
  });
  expect(gesetzestext().schrift).not.toContain('Source Serif');
  expect(verlaufZurueckGesperrt()).toBe(true);

  await act(async () => {
    uebernehmeEinstellungen({
      schriftgroesse: 24,
      schriftart: 'serif',
      zeilenabstand: 1.6,
      blocksatz: false,
      silbentrennung: false,
      randbreite: 'breit',
      lesbareZeilenlaengeBreite: 'schmal',
    });
  });
  expect(gesetzestext()).toMatchObject({
    zeilenabstand: '1.6',
    ausrichtung: 'left',
    silbentrennung: 'none',
    rand: '32px',
    maxBreite: `${(500 * 24) / 15}px`,
    schriftgroesse: '24px',
  });
  expect(gesetzestext().schrift).toContain('Source Serif 4');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);
  expect(verlaufZurueckGesperrt()).toBe(true);

  // Export und Import der übertragbaren Präferenzen (absolute Schriftgröße nicht).
  const xml = baueEinstellungenXML();
  await act(async () => {
    uebernehmeEinstellungen({
      schriftart: 'sans',
      randbreite: 'schmal',
      lesbareZeilenlaenge: false,
    });
  });
  expect(gesetzestext()).toMatchObject({ rand: '8px', maxBreite: '' });
  await act(async () => {
    await wendeEinstellungenXMLAn(xml);
  });
  expect(gesetzestext()).toMatchObject({
    rand: '32px',
    maxBreite: `${(500 * 24) / 15}px`,
    schriftgroesse: '24px',
  });
  expect(gesetzestext().schrift).toContain('Source Serif 4');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textstelle);
  expect(verlaufZurueckGesperrt()).toBe(true);
});

it('wendet bearbeitete Werte bis zum Abschluss nur im lokalen Einstellungsbereich an', async () => {
  await starten();
  await oeffneBgb();
  const html = document.documentElement;
  const ebene = await oeffneEinstellungen();
  const bereich = finde('[data-overlay-art="einstellungen"] [data-farbbereich]');
  expect(bereich.contains(finde('[data-overlay-art="einstellungen"] [aria-label="Zurück"]'))).toBe(
    true,
  );
  expect(bereich.dataset).toMatchObject({
    farbschema: 'hell',
    appAkzent: html.dataset.appAkzent,
    gesetzestextAkzent: html.dataset.gesetzestextAkzent,
    markierungsfarbe: html.dataset.markierungsfarbe,
  });
  const markierungVorher = html.dataset.markierungsfarbe;
  expect(markierungVorher).not.toBe('rot');

  const regler = finde<HTMLInputElement>('#schriftgroesse-slider');
  await tippe(regler, '20');
  await waehle(finde<HTMLSelectElement>('#markierungsfarbe-select'), 'rot');
  expect(bereich.dataset.markierungsfarbe).toBe('rot');
  // Außerhalb: bestätigte Werte für Oberfläche und tatsächlichen Gesetzestext.
  expect(html.dataset.markierungsfarbe).toBe(markierungVorher);
  expect(gesetzestext().schriftgroesse).toBe('13px');

  await klicke(ebene.querySelector('[aria-label="Zurück"]'));
  expect(html.dataset.markierungsfarbe).toBe('rot');
  expect(gesetzestext().schriftgroesse).toBe('20px');
  expect(verlaufZurueckGesperrt()).toBe(true);
});

it('wendet Farbschema und Farbwahlen beim Start und nach Import global an', async () => {
  einstellungen.farbschema.schreibe('dunkel');
  einstellungen.appAkzentfarbe.schreibe('rot');
  einstellungen.gesetzestextAkzentfarbe.schreibe('gruen');
  einstellungen.markierungsfarbe.schreibe('gelb');
  const xml = baueEinstellungenXML();
  localStorage.clear();
  const abmelden = await initialisiereFensterFarbschema();
  try {
    await starten();
    const html = document.documentElement;
    expect(html.dataset).toMatchObject({
      farbschema: 'hell',
      appAkzent: 'blau',
      gesetzestextAkzent: 'blau',
      markierungsfarbe: 'blau',
    });
    await act(async () => {
      await wendeEinstellungenXMLAn(xml);
    });
    expect(html.dataset).toMatchObject({
      farbschema: 'dunkel',
      appAkzent: 'rot',
      gesetzestextAkzent: 'gruen',
      markierungsfarbe: 'gelb',
    });

    // Neustart liest die bestätigten Werte.
    await act(async () => dom.root.render(<></>));
    html.removeAttribute('data-app-akzent');
    html.removeAttribute('data-gesetzestext-akzent');
    await starten();
    expect(html.dataset).toMatchObject({ appAkzent: 'rot', gesetzestextAkzent: 'gruen' });
  } finally {
    abmelden();
  }
});
