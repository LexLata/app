// textRollen.test.ts
// Prüft die öffentliche Farbzuordnung der Textrollen einschließlich UI-Skalierung
// sowie die mobile Mindestschrift der Eingaberolle.
import { expect, it } from 'vitest';
import { erzeugeIconGroessen, erzeugeTextRollen, textRollen } from './textRollen';

it.each([1, 1.5])('stellt Hinweise und Kürzel bei Faktor %s als Sekundärtext dar', (faktor) => {
  const rollen = erzeugeTextRollen(faktor, 'desktop');
  expect(rollen.hinweistext.color).toBe('var(--text-sekundaer)');
  expect(rollen.mikrotext.color).toBe('var(--text-sekundaer)');
  expect(textRollen).not.toHaveProperty('hinweistext' + 'Kontrastreich');
});

// Faktoren der UI-Größen Klein/Normal/Groß: 0,9 / 1 / 1,15.
it.each([
  ['Klein', 0.9, 'mobile', 16],
  ['Normal', 1, 'mobile', 16],
  ['Groß', 1.15, 'mobile', 18],
  ['Klein', 0.9, 'desktop', 13],
  ['Normal', 1, 'desktop', 14],
  ['Groß', 1.15, 'desktop', 16],
] as const)(
  'setzt eingabetext bei UI-Größe %s (%s) auf %s auf %i px – Mobile nie unter 16 px',
  (_name, faktor, plattformart, erwartet) => {
    expect(erzeugeTextRollen(faktor, plattformart).eingabetext.fontSize).toBe(erwartet);
  },
);

it.each([
  [0.9, 18],
  [1, 20],
  [1.15, 23],
] as const)(
  'skaliert Desktop-Schnellaktionssymbole bei Faktor %s auf %i px',
  (faktor, erwartet) => {
    expect(erzeugeIconGroessen(faktor, 'desktop').schnellaktion).toBe(erwartet);
  },
);

it('lässt übrige mobile Rollen bei Klein normal schrumpfen', () => {
  const klein = erzeugeTextRollen(0.9, 'mobile');
  expect(klein.standardtext.fontSize).toBe(14);
  expect(klein.hinweistext.fontSize).toBe(12);
});
