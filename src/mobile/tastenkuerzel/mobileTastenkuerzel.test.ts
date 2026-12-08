// mobileTastenkuerzel.test.ts
// Mobile Freigabe der Katalogkürzel: CmdOrCtrl je App-Plattform (iOS Command,
// Android Strg), freigegebene IDs, keine positionsbezogenen Sammlungs- oder
// Desktop-Fenster-/Tab-Kürzel.
import { afterEach, expect, it, vi } from 'vitest';
import { erkenneMobilesTastenkuerzel, mobileTastenkuerzel } from './mobileTastenkuerzel';

const taste = (
  key: string,
  modifier: Partial<Record<'meta' | 'ctrl' | 'shift' | 'alt', boolean>> = {},
  code = '',
) => ({
  key,
  code,
  metaKey: modifier.meta ?? false,
  ctrlKey: modifier.ctrl ?? false,
  shiftKey: modifier.shift ?? false,
  altKey: modifier.alt ?? false,
});

it('liest CmdOrCtrl als Command auf iOS und als Strg auf Android', () => {
  expect(erkenneMobilesTastenkuerzel(taste('o', { meta: true }), 'ios')).toBe('oeffnen');
  expect(erkenneMobilesTastenkuerzel(taste('o', { ctrl: true }), 'ios')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(taste('o', { ctrl: true }), 'android')).toBe('oeffnen');
  expect(erkenneMobilesTastenkuerzel(taste('o', { meta: true }), 'android')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(taste('D', { meta: true, shift: true }), 'ios')).toBe(
    'favorit-speichern',
  );
  expect(erkenneMobilesTastenkuerzel(taste('D', { ctrl: true, shift: true }), 'android')).toBe(
    'favorit-speichern',
  );
});

it('gibt die Gesetzesinformation mit dem jeweiligen Plattformmodifikator frei', () => {
  expect(erkenneMobilesTastenkuerzel(taste('i', { meta: true }), 'ios')).toBe('gesetz-info');
  expect(erkenneMobilesTastenkuerzel(taste('i', { ctrl: true }), 'ios')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(taste('i', { ctrl: true }), 'android')).toBe('gesetz-info');
  expect(erkenneMobilesTastenkuerzel(taste('i', { meta: true }), 'android')).toBeNull();
});

it('öffnet Aktualisieren mit Cmd+R auf iOS und Strg+R auf Android', () => {
  const cmd = taste('r', { meta: true });
  const strg = taste('r', { ctrl: true });
  expect(erkenneMobilesTastenkuerzel(cmd, 'ios')).toBe('gesetze-aktualisieren');
  expect(erkenneMobilesTastenkuerzel(strg, 'android')).toBe('gesetze-aktualisieren');
  expect(erkenneMobilesTastenkuerzel(cmd, 'android')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(strg, 'ios')).toBeNull();
});

it('öffnet die Gesetzesübersicht mit Umschalt+O und dem passenden Plattformmodifikator', () => {
  const cmd = taste('O', { meta: true, shift: true });
  const strg = taste('O', { ctrl: true, shift: true });
  expect(erkenneMobilesTastenkuerzel(cmd, 'ios')).toBe('gesetzesuebersicht');
  expect(erkenneMobilesTastenkuerzel(strg, 'android')).toBe('gesetzesuebersicht');
  expect(erkenneMobilesTastenkuerzel(cmd, 'android')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(strg, 'ios')).toBeNull();
});

it('erkennt Esc, Ziffern und § ohne Modifikator', () => {
  expect(erkenneMobilesTastenkuerzel(taste('Escape'), 'ios')).toBe('overlays-schliessen');
  for (const ziffer of ['0', '5', '9'])
    expect(erkenneMobilesTastenkuerzel(taste(ziffer), 'android')).toBe('oeffnen-vorbelegt');
  expect(erkenneMobilesTastenkuerzel(taste('§'), 'ios')).toBe('oeffnen-paragraf');
  expect(erkenneMobilesTastenkuerzel(taste('5', { meta: true }), 'ios')).toBeNull();
});

it('erkennt Lesezeichen-Umschalten und Sammellöschung (Phase 4)', () => {
  expect(erkenneMobilesTastenkuerzel(taste('d', { ctrl: true }), 'android')).toBe(
    'lesezeichen-speichern',
  );
  expect(erkenneMobilesTastenkuerzel(taste('d', { meta: true }), 'ios')).toBe(
    'lesezeichen-speichern',
  );
  expect(erkenneMobilesTastenkuerzel(taste('d', { meta: true }), 'android')).toBeNull();
  expect(
    erkenneMobilesTastenkuerzel(
      taste('D', { ctrl: true, alt: true, shift: true }, 'KeyD'),
      'android',
    ),
  ).toBe('alle-lesezeichen-entfernen');
  expect(
    erkenneMobilesTastenkuerzel(taste('Î', { meta: true, alt: true, shift: true }, 'KeyD'), 'ios'),
  ).toBe('alle-lesezeichen-entfernen');
});

it('gibt Unterstreichen und Hervorheben mit dem jeweiligen Plattformmodifikator frei', () => {
  expect(erkenneMobilesTastenkuerzel(taste('u', { meta: true }), 'ios')).toBe('unterstreichen');
  expect(erkenneMobilesTastenkuerzel(taste('u', { ctrl: true }), 'android')).toBe('unterstreichen');
  expect(erkenneMobilesTastenkuerzel(taste('U', { meta: true, shift: true }), 'ios')).toBe(
    'hervorheben',
  );
  expect(erkenneMobilesTastenkuerzel(taste('U', { ctrl: true, shift: true }), 'android')).toBe(
    'hervorheben',
  );
  expect(erkenneMobilesTastenkuerzel(taste('u', { ctrl: true }), 'ios')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(taste('u', { meta: true }), 'android')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(taste('u'), 'ios')).toBeNull();
});

it('gibt positionsbezogene Sammlungs- und Desktop-Kürzel nicht frei', () => {
  for (const [ereignis, plattform] of [
    [taste('a'), 'ios'],
    [taste('A', { shift: true }), 'ios'],
    [taste('å', { alt: true }, 'KeyA'), 'ios'],
    [taste('¡', { alt: true }, 'Digit1'), 'ios'],
    [taste('1', { meta: true }), 'ios'],
    [taste('t', { meta: true }), 'ios'],
    [taste('w', { ctrl: true }), 'android'],
  ] as const)
    expect(erkenneMobilesTastenkuerzel(ereignis, plattform)).toBeNull();
});

it.each([
  ['ios', { meta: true }, { ctrl: true }],
  ['android', { ctrl: true }, { meta: true }],
] as const)(
  'ordnet Rückgängig und Wiederholen auf %s dem Plattformmodifikator zu',
  (plattform, richtig, falsch) => {
    expect(erkenneMobilesTastenkuerzel(taste('z', richtig), plattform)).toBe(
      'markierung-rueckgaengig',
    );
    expect(erkenneMobilesTastenkuerzel(taste('Z', { ...richtig, shift: true }), plattform)).toBe(
      'markierung-wiederholen',
    );
    expect(erkenneMobilesTastenkuerzel(taste('z', falsch), plattform)).toBeNull();
  },
);

it('gibt die Pfeiltasten des Gesetzestexts plattformabhängig frei', () => {
  const faelle = [
    [taste('ArrowUp'), 'scrollen-hoch'],
    [taste('ArrowDown'), 'scrollen-runter'],
    [taste('ArrowLeft'), 'elternelement'],
    [taste('ArrowRight'), 'element-aufklappen'],
    [taste('ArrowLeft', { shift: true }), 'elternelement-einklappen'],
    [taste('ArrowRight', { shift: true }), 'element-einzeln-aufklappen'],
    [taste('ArrowUp', { alt: true }), 'element-vorheriges'],
    [taste('ArrowDown', { alt: true }), 'element-naechstes'],
    [taste('ArrowUp', { meta: true }), 'ueberschrift-vorherige'],
    [taste('ArrowDown', { meta: true }), 'ueberschrift-naechste'],
    [taste('ArrowLeft', { meta: true }), 'klappstufe-zuklappen'],
    [taste('ArrowRight', { meta: true }), 'klappstufe-aufklappen'],
  ] as const;
  for (const [ereignis, id] of faelle) {
    expect(erkenneMobilesTastenkuerzel(ereignis, 'ios')).toBe(id);
    expect(erkenneMobilesTastenkuerzel(ereignis, 'android')).toBe(ereignis.metaKey ? null : id);
    if (ereignis.metaKey)
      expect(
        erkenneMobilesTastenkuerzel({ ...ereignis, metaKey: false, ctrlKey: true }, 'android'),
      ).toBe(id);
  }
  expect(erkenneMobilesTastenkuerzel(taste('ArrowLeft', { alt: true }), 'ios')).toBe(
    'verlauf-zurueck',
  );
  expect(erkenneMobilesTastenkuerzel(taste('ArrowRight', { alt: true }), 'android')).toBe(
    'verlauf-vor',
  );
});

afterEach(() => vi.unstubAllEnvs());

it('bietet die Kürzel für Import und Export auch im regulären Build an', () => {
  const cmd = taste('e', { meta: true });
  const strg = taste('e', { ctrl: true });
  const importCmd = taste('I', { meta: true, shift: true });
  const importStrg = taste('I', { ctrl: true, shift: true });
  vi.stubEnv('DEV', false);
  expect(mobileTastenkuerzel()).toContain('export');
  expect(mobileTastenkuerzel()).toContain('dateien-importieren');
  expect(erkenneMobilesTastenkuerzel(cmd, 'ios')).toBe('export');
  expect(erkenneMobilesTastenkuerzel(strg, 'android')).toBe('export');
  expect(erkenneMobilesTastenkuerzel(cmd, 'android')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(strg, 'ios')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(importCmd, 'ios')).toBe('dateien-importieren');
  expect(erkenneMobilesTastenkuerzel(importStrg, 'android')).toBe('dateien-importieren');
  expect(erkenneMobilesTastenkuerzel(importCmd, 'android')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(importStrg, 'ios')).toBeNull();
  expect(mobileTastenkuerzel()).not.toContain('export-starten');
  expect(mobileTastenkuerzel()).not.toContain('export-kategorie');
  expect(mobileTastenkuerzel()).not.toContain('export-sammlung');
});

it('öffnet die Einstellungen mit Cmd+, auf iOS und Strg+, auf Android', () => {
  expect(mobileTastenkuerzel()).toContain('einstellungen');
  expect(erkenneMobilesTastenkuerzel(taste(',', { meta: true }), 'ios')).toBe('einstellungen');
  expect(erkenneMobilesTastenkuerzel(taste(',', { ctrl: true }), 'android')).toBe('einstellungen');
  expect(erkenneMobilesTastenkuerzel(taste(',', { ctrl: true }), 'ios')).toBeNull();
  expect(erkenneMobilesTastenkuerzel(taste(','), 'ios')).toBeNull();
});
