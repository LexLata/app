// seitenleistenLayout.test.ts
import { expect, it } from 'vitest';
import { berechneSeitenleistenLayout } from './seitenleistenLayout';

it.each([
  [347.9, 56, 36, 6, true],
  [348, 44, 36, 6, false],
  [350, 36, 36, 6.5, false],
  [356.9, 56, 36, 8.225, false],
  [357, 56, 37, 6, false],
  [420, 44, 44, 6, false],
  [520, 56, 55, 6.25, false],
  [800, 56, 56, 20, false],
  [800, 44, 44, 20, false],
  [800, 36, 36, 20, false],
] as const)(
  'berechnet für %s px gemessene Innenhöhe und %s px Wunschgröße die Inselmaße',
  (hoehe, wunsch, seite, abstand, ueberlauf) => {
    const layout = berechneSeitenleistenLayout(hoehe, wunsch);
    expect(layout.buttonseite).toBe(seite);
    expect(layout.inselabstand).toBeCloseTo(abstand);
    expect(layout.ueberlauf).toBe(ueberlauf);
    if (!ueberlauf)
      expect(9 * layout.buttonseite + 4 * layout.inselabstand).toBeLessThanOrEqual(hoehe);
  },
);
