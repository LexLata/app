// Anzeige der Gesetzeskurzbefehle und Übereinstimmung mit dem Tastenkürzel-Katalog.
import { expect, it } from 'vitest';
import {
  findeGesetzFuerEvent,
  gesetzeskurzbefehlVonEvent,
  pruefeGesetzeskurzbefehl,
  gesetzeskurzbefehlAlsText,
  tastenkuerzelAnzeige,
} from './tastenkuerzel.index';

const ohneModifikatoren = { meta: false, ctrl: false, alt: false, shift: false };

it.each([
  ['macos', true, '⇧\u202f⌘\u202fB', '⇧\u202f⌘\u202fO'],
  ['windows', false, 'Strg+Umschalt+B', 'Strg+Umschalt+O'],
  ['linux', false, 'Strg+Umschalt+B', 'Strg+Umschalt+O'],
  ['unbekannt', false, 'Strg+Umschalt+B', 'Strg+Umschalt+O'],
] as const)('zeigt physische Primärtasten auf %s einheitlich an', (plattform, mac, b, o) => {
  const modifier = { meta: mac, ctrl: !mac, alt: false, shift: true };
  expect(gesetzeskurzbefehlAlsText({ ...modifier, taste: 'b' }, plattform)).toBe(b);
  expect(gesetzeskurzbefehlAlsText({ ...modifier, taste: 'o' }, plattform)).toBe(o);
  expect(tastenkuerzelAnzeige('gesetzesuebersicht', mac)).toBe(o);
});

it.each([
  ['macos', '⌃\u202f⌥\u202f⇧\u202f⌘\u202fB'],
  ['windows', 'Strg+Alt+Umschalt+Windows-Taste+B'],
  ['linux', 'Strg+Alt+Umschalt+Super+B'],
] as const)('unterscheidet Control von Meta auf %s', (plattform, erwartet) => {
  expect(
    gesetzeskurzbefehlAlsText(
      { taste: 'b', meta: true, ctrl: true, alt: true, shift: true },
      plattform,
    ),
  ).toBe(erwartet);
});

it.each([
  [' ', 'Leertaste', 'Leertaste'],
  ['\u00a0', 'Leertaste', 'Leertaste'],
  ['tab', 'Tab', 'Tab'],
  ['escape', 'Esc', 'Esc'],
  ['enter', '↩', 'Enter'],
  ['backspace', '⌫', 'Rücktaste'],
  ['delete', '⌦', 'Entf'],
  ['arrowup', '↑', '↑'],
  ['arrowdown', '↓', '↓'],
  ['arrowleft', '←', '←'],
  ['arrowright', '→', '→'],
])('beschriftet die Sondertaste %j auf Mac und Windows', (taste, mac, windows) => {
  expect(gesetzeskurzbefehlAlsText({ ...ohneModifikatoren, taste, meta: true }, 'macos')).toBe(
    `⌘\u202f${mac}`,
  );
  expect(gesetzeskurzbefehlAlsText({ ...ohneModifikatoren, taste, ctrl: true }, 'windows')).toBe(
    `Strg+${windows}`,
  );
});

function taste(key: string, felder: Partial<KeyboardEvent> = {}) {
  return {
    key,
    code: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...felder,
  };
}

it.each([
  ['macos', taste('b', { metaKey: true }), 'kandidat'],
  ['macos', taste('L', { ctrlKey: true, shiftKey: true }), 'kandidat'],
  ['windows', taste('q', { ctrlKey: true }), 'kandidat'],
  ['linux', taste('h', { ctrlKey: true }), 'kandidat'],
  ['unbekannt', taste('m', { ctrlKey: true }), 'kandidat'],
  ['windows', taste('m', { metaKey: true }), 'meta'],
  ['linux', taste('m', { metaKey: true, ctrlKey: true }), 'meta'],
  ['windows', taste('q', { ctrlKey: true, altKey: true }), 'strg-alt'],
  [
    'windows',
    taste('@', { ctrlKey: true, altKey: true, getModifierState: (name) => name === 'AltGraph' }),
    'altgr',
  ],
  ['macos', taste('1', { shiftKey: true }), 'primaertaste-fehlt'],
  ['macos', taste(' ', { altKey: true }), 'primaertaste-fehlt'],
  ['windows', taste('m'), 'primaertaste-fehlt'],
  ['macos', taste('Control', { ctrlKey: true }), 'warten'],
  ['windows', taste('AltGraph', { ctrlKey: true, altKey: true }), 'warten'],
  ['macos', taste('Process', { isComposing: true }), 'warten'],
  ['macos', taste('Process', { metaKey: true }), 'taste-unbekannt'],
  ['macos', taste('Unidentified', { code: 'Digit7', metaKey: true }), 'taste-unbekannt'],
  ['macos', taste('Dead', { code: 'KeyL', metaKey: true, altKey: true }), 'taste-unbekannt'],
  ['macos', taste('l', { ctrlKey: true }), 'system-belegt'],
  ['macos', taste('\f', { code: 'KeyL', ctrlKey: true }), 'system-belegt'],
  ['macos', taste('m', { metaKey: true }), 'system-belegt'],
  ['macos', taste('\u00a0', { code: 'Space', ctrlKey: true, altKey: true }), 'system-belegt'],
  ['macos', taste('µ', { code: 'KeyM', metaKey: true, altKey: true }), 'kandidat'],
  ['macos', taste('+', { code: 'Digit1', metaKey: true, shiftKey: true }), 'app-belegt'],
  [
    'macos',
    taste('B', { code: 'KeyD', metaKey: true, shiftKey: true, altKey: true }),
    'app-belegt',
  ],
  ['macos', taste('B', { code: 'KeyD', metaKey: true, altKey: true }), 'kandidat'],
] as const)('prüft %s %j mit Ergebnis %s', (plattform, event, erwartet) => {
  const ergebnis = gesetzeskurzbefehlVonEvent(event, plattform);
  expect(ergebnis.art === 'abgelehnt' ? ergebnis.grund : ergebnis.art).toBe(erwartet);
});

it.each([
  [taste('/', { code: 'Digit7', metaKey: true, shiftKey: true }), '7', '⇧ ⌘ 7'],
  [taste('€', { code: 'KeyE', metaKey: true, altKey: true }), 'e', '⌥ ⌘ E'],
  [taste('ß', { code: 'KeyS', metaKey: true, altKey: true }), 's', '⌥ ⌘ S'],
  [taste('\f', { code: 'KeyL', ctrlKey: true, shiftKey: true }), 'l', '⌃ ⇧ L'],
  [taste('Z', { code: 'KeyY', metaKey: true, altKey: true }), 'z', '⌥ ⌘ Z'],
  [taste('Z', { code: 'KeyY', ctrlKey: true }), 'z', '⌃ Z'],
] as const)('normalisiert %j für Aufnahme und Ausführung gleich', (event, tastenwert, anzeige) => {
  const kurzbefehl = {
    taste: tastenwert,
    meta: event.metaKey,
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
  };
  expect(gesetzeskurzbefehlVonEvent(event, 'macos')).toEqual({ art: 'kandidat', kurzbefehl });
  expect(gesetzeskurzbefehlAlsText(kurzbefehl, 'macos')).toBe(anzeige);
  expect(findeGesetzFuerEvent(event, { erwartet: kurzbefehl }, 'macos')).toBe('erwartet');
});

it('schützt ohne Ereignis ableitbare physische Belegungen', () => {
  const k = { taste: 'd', meta: true, ctrl: false, alt: true, shift: true };
  expect(pruefeGesetzeskurzbefehl(k, 'macos')).toBe('app-belegt');
  expect(pruefeGesetzeskurzbefehl({ ...k, shift: false }, 'macos')).toBe('ok');
});

it('führt reservierte vorhandene Gesetzeskurzbefehle nicht aus', () => {
  const bestand = {
    bgb: { ...ohneModifikatoren, ctrl: true, taste: 'l' },
    gg: { ...ohneModifikatoren, meta: true, taste: 'o' },
  };
  expect(findeGesetzFuerEvent(taste('l', { ctrlKey: true }), bestand, 'macos')).toBeNull();
  expect(findeGesetzFuerEvent(taste('o', { metaKey: true }), bestand, 'macos')).toBeNull();
});
