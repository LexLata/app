// bedienflaeche.test.ts
// Mindestgröße mobiler Touch-Ziele je UI-Größe.
import { expect, it } from 'vitest';
import { mindestBedienflaeche } from './bedienflaeche';

it('liefert 44 bei Klein und Normal und 51 bei Groß', () => {
  expect(mindestBedienflaeche(0.9)).toBe(44);
  expect(mindestBedienflaeche(1)).toBe(44);
  expect(mindestBedienflaeche(1.15)).toBe(51);
});
