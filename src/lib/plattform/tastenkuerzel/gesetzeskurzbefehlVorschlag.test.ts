import { expect, it } from 'vitest';
import {
  pruefeGesetzeskurzbefehl,
  schlageGesetzeskurzbefehlVor,
  type Gesetzeskurzbefehl,
} from './tastenkuerzel.index';
import type { PlattformName } from '@/lib/plattform/tauriHelpers';

function kombination(taste: string, shift = true, alt = false, mac = false): Gesetzeskurzbefehl {
  return { taste, shift, alt, meta: mac, ctrl: !mac };
}

function belegungen(mac: boolean, tasten: string, alt = false) {
  return Object.fromEntries(
    [...tasten].flatMap((taste) => [
      [`${alt}-${taste}`, kombination(taste, false, alt, mac)],
      [`${alt}-${taste}-shift`, kombination(taste, true, alt, mac)],
    ]),
  );
}

const buchstaben = 'abcdefghijklmnopqrstuvwxyz';

it('bevorzugt den ersten freien Titelbuchstaben mit Umschalt unabhängig von Großschreibung und Wiederholung', () => {
  const titel = 'BBbGgJ';
  expect(schlageGesetzeskurzbefehlVor(titel, 'eigen', {}, 'windows')).toEqual(kombination('b'));
  expect(
    schlageGesetzeskurzbefehlVor(titel, 'eigen', { fremd: kombination('B') }, 'windows'),
  ).toEqual(kombination('g'));
  expect(
    schlageGesetzeskurzbefehlVor(
      titel,
      'eigen',
      { fremd: kombination('B'), zweiter: kombination('g') },
      'windows',
    ),
  ).toEqual(kombination('j'));
});

it.each([
  ['Ä', 'a'],
  ['ö', 'o'],
  ['Ü', 'u'],
  ['ẞ', 's'],
])('berücksichtigt den Kurztitel %s', (titel, taste) => {
  expect(
    schlageGesetzeskurzbefehlVor(
      titel,
      'eigen',
      belegungen(true, buchstaben + '0123456789'),
      'macos',
    ),
  ).toEqual(kombination(taste, true, true, true));
});

it('beginnt ohne Titelbuchstaben bei A', () => {
  expect(schlageGesetzeskurzbefehlVor('§ 17 漢', 'eigen', {}, 'windows')).toEqual(kombination('a'));
});

it('bevorzugt einen Titelbuchstaben ohne Umschalt und nimmt die eigene Belegung aus', () => {
  expect(
    schlageGesetzeskurzbefehlVor(
      'B',
      'eigen',
      { fremd: kombination('b'), eigen: kombination('b', false) },
      'windows',
    ),
  ).toEqual(kombination('b', false));
});

it('überspringt App- und Systemreservierungen', () => {
  expect(
    schlageGesetzeskurzbefehlVor(
      'E',
      'eigen',
      { fremd: kombination('e', true, false, true) },
      'macos',
    ),
  ).toEqual(kombination('a', true, false, true));
  expect(
    schlageGesetzeskurzbefehlVor(
      'Q',
      'eigen',
      { fremd: kombination('q', true, false, true) },
      'macos',
    ),
  ).toEqual(kombination('a', true, false, true));
});

it.each<PlattformName>(['macos', 'windows', 'linux'])(
  'schlägt auf %s nur verfügbare und zulässige Kombinationen vor',
  (plattform) => {
    const bestand: Record<string, Gesetzeskurzbefehl> = {};
    let anzahl = 0;
    for (let index = 0; index < 145; index++) {
      const vorschlag = schlageGesetzeskurzbefehlVor('BGB', 'eigen', bestand, plattform);
      if (!vorschlag) break;
      expect(pruefeGesetzeskurzbefehl(vorschlag, plattform, { bestand })).toBe('ok');
      expect(vorschlag.ctrl).toBe(plattform !== 'macos');
      bestand[index] = vorschlag;
      anzahl++;
    }
    expect(anzahl).toBeGreaterThan(0);
    expect(schlageGesetzeskurzbefehlVor('BGB', 'eigen', bestand, plattform)).toBeNull();
  },
);

it('wechselt zu Ziffern und danach nur auf dem Mac zu Option', () => {
  expect(
    schlageGesetzeskurzbefehlVor('BGB', 'eigen', belegungen(false, buchstaben), 'windows'),
  ).toEqual(kombination('0'));
  const alle = buchstaben + '0123456789';
  expect(schlageGesetzeskurzbefehlVor('BGB', 'eigen', belegungen(false, alle), 'linux')).toBeNull();
  expect(schlageGesetzeskurzbefehlVor('BGB', 'eigen', belegungen(true, alle), 'macos')).toEqual(
    kombination('b', true, true, true),
  );
  expect(
    schlageGesetzeskurzbefehlVor(
      'BGB',
      'eigen',
      { ...belegungen(true, alle), ...belegungen(true, alle, true) },
      'macos',
    ),
  ).toBeNull();
});
