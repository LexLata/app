// Prüft Accelerator-Grammatik und stabile Normalisierung unabhängig vom Katalog.
import { expect, it } from 'vitest';
import fc from 'fast-check';
import {
  findeTastenkuerzel,
  parseTastenkuerzel,
  reservierteTastenkuerzel,
  tastenkuerzelAnzeige,
  tastenkuerzelKatalog,
} from './tastenkuerzelKatalog';
it.each([
  'A',
  '7',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
  'Enter',
  'Escape',
  'Space',
  'Delete',
  'Backspace',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  'F4',
  '.',
  ',',
])('liest Taste %s mit allen Modifiern', (taste) => {
  expect(parseTastenkuerzel(`CmdOrCtrl+Shift+Alt+${taste}`)).toMatchObject({
    primaer: 'CmdOrCtrl',
    shift: true,
    alt: true,
  });
});
it('unterscheidet Strg von CmdOrCtrl', () => {
  expect(parseTastenkuerzel('Ctrl+Tab').primaer).toBe('Ctrl');
  expect(parseTastenkuerzel('CmdOrCtrl+Tab').primaer).toBe('CmdOrCtrl');
});
it.each([
  '',
  '+',
  'CmdOrCtrl',
  'CmdOrCtrl++A',
  'CmdOrCtrl+Ctrl+A',
  'Shift+Shift+A',
  'Meta+A',
  'Shift+Unbekannt',
  'A+Shift',
  'AB',
])('verwirft %s', (wert) => expect(() => parseTastenkuerzel(wert)).toThrow());
it('zerlegt Primärtaste, Shift, Alt und Taste unabhängig von der Eingabereihenfolge der Bestandteile', () => {
  fc.assert(
    fc.property(
      fc.constantFrom('', 'Ctrl+', 'CmdOrCtrl+'),
      fc.boolean(),
      fc.boolean(),
      fc.constantFrom('A', '9', ',', 'Tab', 'Space'),
      (primaer, shift, alt, taste) => {
        const ergebnis = parseTastenkuerzel(
          `${primaer}${shift ? 'Shift+' : ''}${alt ? 'Alt+' : ''}${taste}`,
        );
        expect(ergebnis.primaer).toBe(primaer ? primaer.slice(0, -1) : null);
        expect(ergebnis.shift).toBe(shift);
        expect(ergebnis.alt).toBe(alt);
      },
    ),
  );
});

it('ermittelt mobile Katalogtreffer mit exakten Modifikatoren und physischen Tasten', () => {
  const event = {
    key: 'd',
    code: 'KeyD',
    metaKey: true,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
  };
  expect(findeTastenkuerzel(event)?.id).toBe('lesezeichen-speichern');
  expect(findeTastenkuerzel({ ...event, key: 'D' })?.id).toBe('lesezeichen-speichern');
  expect(findeTastenkuerzel({ ...event, metaKey: false, ctrlKey: true })?.id).toBe(
    'lesezeichen-speichern',
  );
  expect(findeTastenkuerzel({ ...event, key: 'ß', shiftKey: true, altKey: true })?.id).toBe(
    'alle-lesezeichen-entfernen',
  );
  expect(findeTastenkuerzel({ ...event, altKey: true })).toBeUndefined();
  expect(findeTastenkuerzel({ ...event, ctrlKey: true })).toBeUndefined();
  expect(
    findeTastenkuerzel({ ...event, key: 'ß', code: 'KeyS', shiftKey: true, altKey: true }),
  ).toBeUndefined();
});

it('zeigt Katalogkürzel plattformgerecht und meldet unbekannte IDs', () => {
  expect(tastenkuerzelAnzeige('alle-lesezeichen-entfernen', true)).toBe('⌥\u202f⇧\u202f⌘\u202fD');
  expect(tastenkuerzelAnzeige('alle-lesezeichen-entfernen', false)).toBe('Strg+Alt+Umschalt+D');
  expect(tastenkuerzelAnzeige('tab-naechster', true)).toBe('⌃\u202fTab');
  expect(tastenkuerzelAnzeige('tab-naechster', false)).toBe('Strg+Tab');
  expect(tastenkuerzelAnzeige('verlauf-zurueck', true)).toBe('⌥\u202f←');
  expect(tastenkuerzelAnzeige('oeffnen-neuer-tab', true)).toBe('⌘\u202f↩');
  expect(tastenkuerzelAnzeige('oeffnen-neuer-tab', false)).toBe('Strg+Enter');
  expect(tastenkuerzelAnzeige('klappstufe-aufklappen', false)).toBe('Strg+→');
  expect(() => tastenkuerzelAnzeige('unbekannt', true)).toThrow('unbekannt');
});
it('zeigt Familienmitglieder aus dem Katalog', () => {
  expect(tastenkuerzelAnzeige('favoriten-27-52', true, 0)).toBe('⇧\u202fa');
  expect(tastenkuerzelAnzeige('favoriten-53-78', false, 25)).toBe('Alt+z');
  expect(tastenkuerzelAnzeige('lesezeichen-1-10', true, 0)).toBe('⌥\u202f0');
  expect(tastenkuerzelAnzeige('lesezeichen-1-10', true, 9)).toBe('⌥\u202f9');
  expect(tastenkuerzelAnzeige('tab-position', true)).toBe('⌘\u202f1–9');
  expect(() => tastenkuerzelAnzeige('favoriten-27-52', true, 26)).toThrow();
});
it('zeigt plattformübergreifend dieselbe Zahl an Modifikatoren', () => {
  fc.assert(
    fc.property(fc.constantFrom(...tastenkuerzelKatalog), (eintrag) => {
      const mac = tastenkuerzelAnzeige(eintrag.id, true);
      const andere = tastenkuerzelAnzeige(eintrag.id, false);
      const winLinuxModifikatoren = andere.match(/(?:^|(?<=\+))(?:Strg|Alt|Umschalt)(?=\+)/g);
      expect((mac.match(/[⌃⌘⌥⇧]/g) ?? []).length).toBe(winLinuxModifikatoren?.length ?? 0);
    }),
  );
});

it('enthält keine veraltete Suchschließtaste und keine Hinweise Gesetz offen', () => {
  expect(tastenkuerzelKatalog.some((e) => e.id === 'oeffnen-schliessen')).toBe(false);
  expect(tastenkuerzelKatalog.some((e) => e.bedingung === 'Gesetz offen')).toBe(false);
});

it.each([true, false])(
  'zeigt unmodifizierte Favoritenfamilien klein und modifizierte groß (Mac: %s)',
  (istMac) => {
    expect(tastenkuerzelAnzeige('favoriten-1-26', istMac)).toBe('a–z');
    expect(tastenkuerzelAnzeige('favoriten-27-52', istMac)).toBe(
      istMac ? '⇧\u202fA–Z' : 'Umschalt+A–Z',
    );
    expect(tastenkuerzelAnzeige('favoriten-53-78', istMac)).toBe(istMac ? '⌥\u202fA–Z' : 'Alt+A–Z');
    expect(tastenkuerzelAnzeige('favoriten-1-26', istMac, 0)).toBe('a');
    expect(tastenkuerzelAnzeige('favoriten-1-26', istMac, 1)).toBe('b');
  },
);

it.each(['macos', 'windows', 'linux', 'unbekannt'] as const)(
  'reserviert App- und Systemvarianten exakt auf %s',
  (plattform) => {
    const { tasten, codes } = reservierteTastenkuerzel(plattform);
    const mac = plattform === 'macos';
    const normal = { meta: false, ctrl: false, shift: false, alt: false };
    const primaer = { ...normal, meta: mac, ctrl: !mac };
    const reserviert = (taste: string, modifier = primaer) =>
      tasten.some(
        (k) =>
          k.taste === taste &&
          k.meta === modifier.meta &&
          k.ctrl === modifier.ctrl &&
          k.shift === modifier.shift &&
          k.alt === modifier.alt,
      );
    for (const taste of ['x', 'c', 'v', 'a', 'd']) expect(reserviert(taste)).toBe(true);
    for (const taste of ['h', 'm', 'q']) expect(reserviert(taste)).toBe(mac);
    expect(reserviert('l', { ...normal, ctrl: true })).toBe(mac);
    expect(reserviert('l', { ...normal, ctrl: true, shift: true })).toBe(false);
    expect(reserviert('m', { ...primaer, alt: true })).toBe(false);
    expect(reserviert('f4', { ...normal, alt: true })).toBe(!mac);
    expect(reserviert('f4', { ...normal, alt: true, shift: true })).toBe(false);
    expect(reserviert('+', primaer)).toBe(true);
    expect(reserviert('+', { ...primaer, shift: true })).toBe(true);
    expect(reserviert('+', { ...primaer, shift: true, alt: true })).toBe(false);
    expect(codes).toContainEqual({ code: 'KeyD', ...primaer, alt: true, shift: true });
    expect(codes.some((k) => k.code === 'KeyF' && k.ctrl && k.alt && k.shift && !k.meta)).toBe(mac);
  },
);

it.each(['macos', 'windows', 'linux', 'unbekannt'] as const)(
  'matcht Primärmodifier, Plus-Varianten und physische Option-Tasten auf %s',
  (plattform) => {
    const mac = plattform === 'macos';
    const normal = {
      key: '+',
      code: 'Equal',
      metaKey: mac,
      ctrlKey: !mac,
      shiftKey: false,
      altKey: false,
    };
    expect(findeTastenkuerzel(normal, undefined, plattform)?.id).toBe(
      'gesetzesschrift-vergroessern',
    );
    expect(findeTastenkuerzel({ ...normal, shiftKey: true }, undefined, plattform)?.id).toBe(
      'gesetzesschrift-vergroessern',
    );
    expect(
      findeTastenkuerzel({ ...normal, metaKey: !mac, ctrlKey: mac }, undefined, plattform),
    ).toBeUndefined();
    const option = { ...normal, key: 'ß', code: 'KeyD', altKey: true, shiftKey: true };
    expect(findeTastenkuerzel(option, undefined, plattform)?.id).toBe('alle-lesezeichen-entfernen');
    expect(findeTastenkuerzel({ ...option, code: 'KeyS' }, undefined, plattform)).toBeUndefined();
    const system = { ...normal, key: 'F4', metaKey: false, ctrlKey: false, altKey: true };
    expect(findeTastenkuerzel(system, undefined, plattform)?.id).toBe(
      mac ? undefined : 'system-fenster-schliessen-f4',
    );
  },
);
