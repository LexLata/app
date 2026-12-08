// LexLataTastatur.masse.test.ts
// Responsives Maßsystem der LexLata-Tastatur: Ausgangsoptik, begrenzte
// Verkleinerung bei Enge, keine Vergrößerung auf Tablets, keine Überbreite.
import { describe, expect, it } from 'vitest';
import { berechneTastaturMasse } from './LexLataTastatur.masse';

const AUSGANG = {
  tastenHoehe: 42,
  tastenRadius: 6,
  zeichenGroesse: 20,
  funktionsBeschriftung: 15,
  tastenAbstand: 6,
  reihenAbstand: 12,
  randTastenAbstand: 14,
  shiftIcon: 19,
  bubbleMinBreite: 46,
  bubbleHoehe: 56,
  bubbleRadius: 10,
  bubbleZeichen: 30,
  alternativenAbstand: 6,
  alternativenRadius: 8,
  alternativeHoehe: 40,
  containerRandOben: 8,
  containerRandSeitlich: 6,
  untereFreiflaeche: 40,
};

/** Breite einer Taste der breitesten Reihe (11 Tasten) bei gegebener Breite. */
function tastenbreiteBreitesteReihe(breite: number) {
  const m = berechneTastaturMasse(breite);
  return (breite - 2 * m.containerRandSeitlich - 10 * m.tastenAbstand) / 11;
}

/** Breite einer Buchstabentaste in der ⇧-y…m-⌫-Reihe (Flex 1,5 + 7 + 1,5). */
function tastenbreiteRandreihe(breite: number) {
  const m = berechneTastaturMasse(breite);
  const innen = breite - 2 * m.containerRandSeitlich - 2 * m.randTastenAbstand;
  const buchstabenBereich = (innen * 7) / 10;
  return (buchstabenBereich - 6 * m.tastenAbstand) / 7;
}

describe('berechneTastaturMasse', () => {
  it('liefert bei üblichen Smartphone-Breiten die Ausgangsoptik', () => {
    expect(berechneTastaturMasse(375)).toEqual(AUSGANG);
    expect(berechneTastaturMasse(390)).toEqual(AUSGANG);
    expect(berechneTastaturMasse(430)).toEqual(AUSGANG);
  });

  it('vergrößert auf Tablets nicht', () => {
    expect(berechneTastaturMasse(820)).toEqual(AUSGANG);
    expect(berechneTastaturMasse(1366)).toEqual(AUSGANG);
  });

  it('gilt ohne gültige Messung die Ausgangsoptik', () => {
    expect(berechneTastaturMasse(undefined)).toEqual(AUSGANG);
    expect(berechneTastaturMasse(0)).toEqual(AUSGANG);
  });

  it('verkleinert bei schmalen Viewports alle Maße gemeinsam, nicht die Freifläche', () => {
    const m = berechneTastaturMasse(300);
    expect(m.tastenHoehe).toBeCloseTo(33.6);
    expect(m.zeichenGroesse).toBeCloseTo(16);
    expect(m.funktionsBeschriftung).toBeCloseTo(12);
    expect(m.tastenRadius).toBeCloseTo(4.8);
    expect(m.bubbleRadius).toBeCloseTo(8);
    expect(m.shiftIcon).toBeCloseTo(15.2);
    expect(m.tastenAbstand).toBeCloseTo(4.8);
    expect(m.untereFreiflaeche).toBe(40);
  });

  it('begrenzt die Verkleinerung nach unten', () => {
    const m = berechneTastaturMasse(200);
    expect(m.tastenHoehe).toBeCloseTo(42 * 0.7);
    expect(m.zeichenGroesse).toBeCloseTo(14);
    expect(m.tastenRadius).toBeCloseTo(4.2);
    expect(berechneTastaturMasse(100)).toEqual(m);
  });

  it.each([240, 280, 320, 360, 375, 390, 430, 768, 1024])(
    'erzeugt bei %i px keine Überbreite und lässt Zeichen und Icon vollständig in die Taste passen',
    (breite) => {
      const m = berechneTastaturMasse(breite);
      const breiteste = tastenbreiteBreitesteReihe(breite);
      expect(breiteste).toBeGreaterThan(0);
      expect(breiteste * 11 + 10 * m.tastenAbstand + 2 * m.containerRandSeitlich).toBeCloseTo(
        breite,
      );
      // Ein Zeichen braucht höchstens etwa seine Schriftgröße an Breite.
      expect(breiteste).toBeGreaterThanOrEqual(m.zeichenGroesse);
      expect(tastenbreiteRandreihe(breite)).toBeGreaterThanOrEqual(m.zeichenGroesse);
      // ⇧ (Flex 1,5) fasst das Icon.
      const innen = breite - 2 * m.containerRandSeitlich - 2 * m.randTastenAbstand;
      expect((innen * 1.5) / 10).toBeGreaterThanOrEqual(m.shiftIcon);
      // Radien bleiben kleiner als die halbe Tastenhöhe.
      expect(m.tastenRadius).toBeLessThan(m.tastenHoehe / 2);
      expect(m.bubbleRadius).toBeLessThan(m.bubbleHoehe / 2);
    },
  );
});
