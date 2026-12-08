// @vitest-environment jsdom
// GesetzestextVorschau.test.tsx
// Prüft die Live-Vorschau: genau die fiktive Beispielnorm über den tatsächlichen
// Normrenderer, beide Satzmodi, Schrift-, Rand- und Zeilenlängenwerte aus der
// gemeinsamen Ableitung, visueller Aktivzeiger, keine Bedienung, keine Nutzerdaten.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Plattformart } from '@/lib/plattform/plattformart';
import type { GesetzestextPraeferenzen } from '@/lib/stil/gesetzTextDarstellung';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { GesetzestextVorschau } from './GesetzestextVorschau';

const STANDARD: GesetzestextPraeferenzen = {
  schriftgroesse: 13,
  schriftart: 'sans',
  zeilenabstand: 1.2,
  satzNeuZeile: true,
  blocksatz: true,
  silbentrennung: true,
  randbreite: 'normal',
  strukturKontextLeisteGroesse: 'normal',
  lesbareZeilenlaenge: true,
  lesbareZeilenlaengeBreite: 'normal',
};
const SATZ_1 =
  'Die zuständige Behörde trifft die erforderlichen Maßnahmen zur Durchführung dieses Gesetzes.';
const SATZ_2 = 'Sie wahrt die Verhältnismäßigkeit.';

const dom = domTestWurzel();
beforeEach(() => {
  // Zeilenhöhe für den Aktivzeiger; jsdom misst kein Layout.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
  // Textmessung über Canvas ist eine externe Grenze; jsdom bietet keinen Kontext.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => vi.restoreAllMocks());

async function zeige(
  aenderung: Partial<GesetzestextPraeferenzen> = {},
  plattformart: Plattformart = 'mobile',
) {
  await act(async () =>
    dom.root.render(
      <GesetzestextVorschau
        praeferenzen={{ ...STANDARD, ...aenderung }}
        plattformart={plattformart}
      />,
    ),
  );
}
const normiert = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
function html(el: Element | null | undefined): HTMLElement {
  if (!(el instanceof HTMLElement)) throw new Error('Element fehlt');
  return el;
}
const vorschau = () => html(dom.host.querySelector('[data-gesetzestext-vorschau]'));
const begrenzung = () => html(vorschau().firstElementChild);
const rahmen = () => html(begrenzung().firstElementChild);
const spalte = () => html(rahmen().firstElementChild);
const textspalte = () => html(spalte().firstElementChild);
/** Kleinstes Element, das den vollständigen Satztext enthält. */
function satzElement(text: string): HTMLElement {
  const kandidaten = [...vorschau().querySelectorAll<HTMLElement>('*')].filter((el) =>
    normiert(el.textContent).includes(text),
  );
  const kleinstes = kandidaten.at(-1);
  if (!kleinstes) throw new Error(`Satz fehlt: ${text}`);
  return kleinstes;
}

it('zeigt genau die Beispielnorm mit zwei nummerierten Sätzen, der zweite deutlich kürzer', async () => {
  const getItem = vi.spyOn(Storage.prototype, 'getItem');
  await zeige();
  const text = normiert(vorschau().textContent);
  // Bezeichnung und Titel trennt eine feste Wortlücke (Abstand), kein Leerzeichen.
  expect(text).toBe(`§ 1Allgemeine Vorschriften1${SATZ_1}2${SATZ_2}`);
  expect(SATZ_2.length * 2).toBeLessThan(SATZ_1.length);
  // Keine harten Umbrüche im Satz, keine Nutzerdaten, keine Bedienung.
  expect(vorschau().querySelector('br')).toBeNull();
  for (const el of vorschau().querySelectorAll<HTMLElement>('*')) {
    if (normiert(el.textContent).includes('Behörde'))
      expect(el.style.whiteSpace).not.toBe('nowrap');
  }
  expect(getItem).not.toHaveBeenCalled();
  expect(begrenzung().hasAttribute('inert')).toBe(true);
});

it('beginnt Satz 2 nur bei „Neue Zeile für jeden Satz“ in eigener Zeile', async () => {
  await zeige({ satzNeuZeile: true });
  const eigeneZeilen = satzElement(SATZ_1).closest('div') !== satzElement(SATZ_2).closest('div');
  expect(eigeneZeilen).toBe(true);
  await zeige({ satzNeuZeile: false });
  const absatz = satzElement(`${SATZ_1}`).closest('div');
  expect(normiert(absatz?.textContent)).toContain(SATZ_2);
  expect(satzElement(SATZ_2).closest('div')).toBe(absatz);
});

it('wendet Schrift, Zeilenabstand, Blocksatz und Silbentrennung im gemeinsamen Rahmen an', async () => {
  await zeige();
  expect(rahmen().style.getPropertyValue('--text-align')).toBe('justify');
  expect(rahmen().style.getPropertyValue('--hyphens')).toBe('auto');
  expect(rahmen().lang).toBe('de');
  await zeige({
    schriftgroesse: 20,
    schriftart: 'serif',
    zeilenabstand: 1.8,
    blocksatz: false,
    silbentrennung: false,
  });
  expect(rahmen().style.fontFamily).toContain('Source Serif 4');
  expect(rahmen().style.getPropertyValue('--zeilen-abstand')).toBe('1.8');
  expect(rahmen().style.getPropertyValue('--text-align')).toBe('left');
  expect(rahmen().style.getPropertyValue('--hyphens')).toBe('none');
  expect(dom.host.querySelector<HTMLElement>('.gt-klapp-zeile')?.style.fontSize).toBe('20px');
});

it.each([
  ['mobile', 'schmal', 8],
  ['mobile', 'normal', 16],
  ['mobile', 'breit', 32],
  ['desktop', 'normal', 52],
] as const)('setzt auf %s für Randstufe %s %i px Textrand genau einmal', async (art, rand, px) => {
  await zeige({ randbreite: rand }, art);
  expect(spalte().style.paddingInline).toBe(`${px}px`);
  expect(textspalte().style.paddingInline).toBe('');
  expect(begrenzung().style.paddingInline).toBe('');
});

it.each([
  [{}, '520px'],
  [{ schriftgroesse: 15, lesbareZeilenlaengeBreite: 'breit' }, '750px'],
  [{ schriftgroesse: 18, lesbareZeilenlaengeBreite: 'schmal' }, '600px'],
  [{ lesbareZeilenlaenge: false }, ''],
] as const)('deckelt die Zeilenlänge proportional zur Schrift (%o → %s)', async (werte, deckel) => {
  await zeige(werte);
  expect(textspalte().style.maxWidth).toBe(deckel);
  expect(textspalte().style.width).toBe('100%');
});

it('nutzt die volle Elternbreite; begrenzt nur durch Ränder und Zeilenlängendeckel', async () => {
  await zeige({ lesbareZeilenlaenge: false });
  expect(begrenzung().style.width).toBe('100%');
  expect(begrenzung().style.maxWidth).toBe('');
  expect(spalte().style.paddingInline).toBe('16px');
  expect(textspalte().style.maxWidth).toBe('');
});

it('zeigt den Aktivzeiger rein visuell in der Gesetzestext-Akzentfarbe, ohne Klappsymbol', async () => {
  await zeige();
  const zeiger = vorschau().querySelector<HTMLElement>('span[aria-hidden="true"]');
  expect(zeiger?.style.background).toBe('var(--aktiv-element)');
  expect(vorschau().querySelector('svg')).toBeNull();
});
