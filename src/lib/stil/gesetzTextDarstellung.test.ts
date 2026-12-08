// gesetzTextDarstellung.test.ts
// Gemeinsame Ableitung der Darstellungsparameter; plattformbezogen sind nur die Randstufen.
import { expect, it } from 'vitest';
import { gesetzestextDarstellung, type GesetzestextPraeferenzen } from './gesetzTextDarstellung';

const praeferenzen: GesetzestextPraeferenzen = {
  schriftgroesse: 17,
  schriftart: 'serif',
  zeilenabstand: 1.4,
  satzNeuZeile: false,
  blocksatz: false,
  silbentrennung: false,
  randbreite: 'normal',
  strukturKontextLeisteGroesse: 'normal',
  lesbareZeilenlaenge: true,
  lesbareZeilenlaengeBreite: 'normal',
};

it('übersetzt alle Präferenzen unverändert in die Ansichtsparameter', () => {
  expect(gesetzestextDarstellung(praeferenzen, 'desktop')).toEqual({
    schriftgroesse: 17,
    schriftart: 'serif',
    zeilenabstand: 1.4,
    satzNeuZeile: false,
    blocksatz: false,
    silbentrennungAktiviert: false,
    randInline: 52,
    strukturKontextLeisteGroesse: 0.85,
    lesbareZeilenlaenge: true,
    maxTextSpalteBreite: 600,
  });
});

it.each([
  ['schmal', 24, 8, 'klein', 0.7, 500],
  ['normal', 52, 16, 'normal', 0.85, 600],
  ['breit', 88, 32, 'gross', 1, 750],
] as const)(
  'Stufe %s: Rand Desktop %i / Mobile %i, Kontextleiste und Breitenreferenz plattformgleich',
  (stufe, randDesktop, randMobile, leiste, leistenFaktor, breite) => {
    const werte = {
      ...praeferenzen,
      randbreite: stufe,
      strukturKontextLeisteGroesse: leiste,
      lesbareZeilenlaengeBreite: stufe,
    };
    const desktop = gesetzestextDarstellung(werte, 'desktop');
    const mobile = gesetzestextDarstellung(werte, 'mobile');
    expect(desktop.randInline).toBe(randDesktop);
    expect(mobile.randInline).toBe(randMobile);
    expect({ ...mobile, randInline: randDesktop }).toEqual(desktop);
    expect(desktop.strukturKontextLeisteGroesse).toBe(leistenFaktor);
    expect(desktop.maxTextSpalteBreite).toBe(breite);
  },
);
