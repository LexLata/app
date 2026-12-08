// checkboxRolle.test.ts
// Die Checkbox verwendet in beiden Themen die gemeinsamen Farbvariablen.
import { expect, it } from 'vitest';
import { erzeugeCheckboxRolle } from './checkboxRolle';

it('zeichnet skalierte Kästchen mit Themenfarben und gedämpftem deaktivierten Zustand', () => {
  const leer = erzeugeCheckboxRolle(1, false, false, 'desktop');
  expect(leer).toMatchObject({
    appearance: 'none',
    width: 14,
    height: 14,
    background: 'var(--bg-eingabe)',
    border: '1px solid var(--rahmen)',
    opacity: 1,
  });
  expect(erzeugeCheckboxRolle(2, true, true, 'desktop')).toMatchObject({
    width: 28,
    height: 28,
    background: 'var(--akzent-einheitlich)',
    border: '1px solid var(--akzent-einheitlich)',
    opacity: 0.4,
  });
});

it('verwendet Rohgröße 14 am Desktop und 18 auf Mobile, je einmal skaliert', () => {
  expect(erzeugeCheckboxRolle(1, false, false, 'mobile')).toMatchObject({ width: 18, height: 18 });
  expect(erzeugeCheckboxRolle(1.15, false, false, 'mobile')).toMatchObject({ width: 21 });
  expect(erzeugeCheckboxRolle(0.9, false, false, 'desktop')).toMatchObject({ width: 13 });
});
