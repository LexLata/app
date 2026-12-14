// suchkuerzel.test.ts
// Gemeinsame Wirkung der Suchkürzel auf Desktop und Mobile.
import { expect, it } from 'vitest';
import { suchkuerzelWirkung, suchzielFuerKuerzel } from './suchsteuerung.index';
import type { Suchsitzung } from './suchsteuerung.index';

const sitzung = (modus: Suchsitzung['modus'], bereich: Suchsitzung['bereich']): Suchsitzung => ({
  modus,
  bereich,
  suchtext: 'Treu',
  vorbelegung: '',
  auftrag: 1,
});

it('ordnet nur die Suchkürzel einem Suchziel zu', () => {
  expect(suchzielFuerKuerzel('oeffnen')).toEqual({ modus: 'normmodus' });
  expect(suchzielFuerKuerzel('volltext-suche')).toEqual({
    modus: 'volltextmodus',
    bereich: 'aktivesGesetz',
  });
  expect(suchzielFuerKuerzel('volltext-alle')).toEqual({
    modus: 'volltextmodus',
    bereich: 'alleGesetze',
  });
  expect(suchzielFuerKuerzel('einstellungen')).toBeNull();
  expect(suchzielFuerKuerzel(null)).toBeNull();
});

it.each([
  // [Sitzung, Kürzel, gesetzAktiv, Hauptansicht, Wirkung]
  [sitzung('normmodus', 'aktivesGesetz'), 'oeffnen', true, false, 'schliessen'],
  [sitzung('normmodus', 'aktivesGesetz'), 'oeffnen', true, true, 'keine'],
  [sitzung('normmodus', 'aktivesGesetz'), 'volltext-suche', true, false, 'wechseln'],
  [sitzung('volltextmodus', 'aktivesGesetz'), 'volltext-suche', true, false, 'schliessen'],
  [sitzung('volltextmodus', 'aktivesGesetz'), 'volltext-alle', true, false, 'wechseln'],
  [sitzung('volltextmodus', 'alleGesetze'), 'volltext-alle', true, true, 'keine'],
  [sitzung('volltextmodus', 'aktivesGesetz'), 'oeffnen', true, true, 'wechseln'],
  // Ohne aktives Gesetz gilt nur „alle Gesetze“: beide Volltextkürzel treffen das wirksame Ziel.
  [sitzung('volltextmodus', 'alleGesetze'), 'volltext-suche', false, false, 'schliessen'],
  [sitzung('volltextmodus', 'alleGesetze'), 'volltext-suche', false, true, 'keine'],
] as const)('%o mit %s (Gesetz %s, Hauptansicht %s) → %s', (s, id, gesetzAktiv, haupt, wirkung) => {
  expect(suchkuerzelWirkung(s, suchzielFuerKuerzel(id), { gesetzAktiv, umschalten: !haupt })).toBe(
    wirkung,
  );
});
