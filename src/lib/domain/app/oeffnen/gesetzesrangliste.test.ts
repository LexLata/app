// gesetzesrangliste.test.ts
// Gesetzesrangliste: gültige, eindeutige Referenzen in redaktioneller Reihenfolge.
import { expect, it } from 'vitest';
import rangliste from './gesetzesrangliste.json';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { bildeGesetzesrangliste, gesetzesrangNachSchluessel } from './gesetzesrangliste';

const gesetzesrang = (referenz: Gesetzesreferenz) =>
  gesetzesrangNachSchluessel(gesetzesreferenzSchluessel(referenz));

it('vergibt jeder Referenz der Rangliste ihre Arrayposition als Rang', () => {
  expect(rangliste.length).toBeGreaterThan(0);
  rangliste.forEach((e, i) => expect(gesetzesrang(e)).toBe(i));
});

it('unterscheidet gleiche Kurztitel verschiedener Normgeber', () => {
  const lboBw = gesetzesrang({ kurztitel: 'LBO', normgeber: 'de-bw' });
  expect(lboBw).toBeLessThan(rangliste.length);
  expect(gesetzesrang({ kurztitel: 'LBO', normgeber: 'de-bund' })).toBe(rangliste.length);
});

it('gibt nicht enthaltenen Referenzen einen gemeinsamen Nachrang', () => {
  expect(gesetzesrang({ kurztitel: 'Unbekannt', normgeber: 'de-bund' })).toBe(rangliste.length);
  expect(gesetzesrang({ kurztitel: 'BGB', normgeber: 'eu' })).toBe(rangliste.length);
});

it('akzeptiert Listen beliebiger Länge', () => {
  expect(bildeGesetzesrangliste([]).size).toBe(0);
  const rang = bildeGesetzesrangliste([
    { kurztitel: 'A', normgeber: 'de-bund' },
    { kurztitel: 'A', normgeber: 'de-bw' },
    { kurztitel: 'B', normgeber: 'eu' },
  ]);
  expect([...rang.values()]).toEqual([0, 1, 2]);
});

it('verhindert doppelte normalisierte Referenzen', () => {
  expect(() =>
    bildeGesetzesrangliste([
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      { kurztitel: 'bgb', normgeber: 'de-bund' },
    ]),
  ).toThrow(/doppelte/);
});

it.each([
  [{ kurztitel: '', normgeber: 'de-bund' }],
  [{ kurztitel: 'BGB' }],
  [{ kurztitel: 'BGB', normgeber: 'UNGÜLTIG!' }],
  ['BGB'],
  [null],
])('weist ungültigen Eintrag %j ab', (eintrag) => {
  expect(() => bildeGesetzesrangliste([eintrag])).toThrow();
});
