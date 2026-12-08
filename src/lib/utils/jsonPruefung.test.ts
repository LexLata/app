// jsonPruefung.test.ts
// Verhalten der gemeinsamen wertprüfenden Bausteine für JSON-Daten.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  istBoolean,
  istGanzzahl,
  istListe,
  istObjekt,
  istText,
  istZahl,
  liesJSON,
  optional,
} from './jsonPruefung';

afterEach(() => vi.restoreAllMocks());

describe('Wertprüfungen', () => {
  it('erkennt nur einfache Objekte als Objekt', () => {
    expect(istObjekt({})).toBe(true);
    expect(istObjekt({ a: 1 })).toBe(true);
    expect(istObjekt(null)).toBe(false);
    expect(istObjekt([])).toBe(false);
    expect(istObjekt('x')).toBe(false);
  });

  it('unterscheidet Text, endliche Zahl, nichtnegative Ganzzahl und Wahrheitswert', () => {
    expect(istText('')).toBe(true);
    expect(istText(1)).toBe(false);
    expect(istZahl(1.5)).toBe(true);
    expect(istZahl(Number.NaN)).toBe(false);
    expect(istZahl(Number.POSITIVE_INFINITY)).toBe(false);
    expect(istGanzzahl(0)).toBe(true);
    expect(istGanzzahl(-1)).toBe(false);
    expect(istGanzzahl(1.5)).toBe(false);
    expect(istGanzzahl(2 ** 53)).toBe(false);
    expect(istBoolean(false)).toBe(true);
    expect(istBoolean(0)).toBe(false);
  });

  it('prüft Listen elementweise und lässt fehlende optionale Werte zu', () => {
    expect(istListe(['a', 'b'], istText)).toBe(true);
    expect(istListe(['a', 1], istText)).toBe(false);
    expect(istListe('a', istText)).toBe(false);
    expect(optional(undefined, istText)).toBe(true);
    expect(optional('a', istText)).toBe(true);
    expect(optional(null, istText)).toBe(false);
  });
});

describe('liesJSON', () => {
  const istEintrag = (w: unknown): w is { name: string } => istObjekt(w) && istText(w.name);

  it('liefert gültige Daten unverändert', () => {
    expect(liesJSON('{"name":"BGB"}', istEintrag)).toEqual({ name: 'BGB' });
  });

  it.each(['{ungültig', '{"name":1}', 'null'])(
    'verwirft %s mit Konsolenhinweis statt zu werfen',
    (json) => {
      const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(liesJSON(json, istEintrag)).toBeNull();
      expect(fehler).toHaveBeenCalledWith('Ungültige JSON-Übergabe verworfen.');
    },
  );
});
