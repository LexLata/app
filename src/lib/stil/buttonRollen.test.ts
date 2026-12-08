// buttonRollen.test.ts
// Buttonrollen je Plattformart und UI-Größe: Standardradius, Varianten,
// mobile Mindestfläche und explizite adaptive Geometrie ohne Doppelskalierung.
import { describe, expect, it } from 'vitest';
import { erzeugeButtonRollen } from './buttonRollen';
import { erzeugeTextRollen } from './textRollen';
import { erzeugeRadiusRollen } from './radiusRollen';
import type { Plattformart } from '@/lib/plattform/plattformart';

const FAKTOREN = [0.9, 1, 1.15] as const;
const MINDEST = { 0.9: 44, 1: 44, 1.15: 51 } as const;

function rollen(faktor: number, plattformart: Plattformart) {
  return erzeugeButtonRollen(
    faktor,
    erzeugeTextRollen(faktor, plattformart),
    erzeugeRadiusRollen(faktor),
    plattformart,
  );
}

describe.each(FAKTOREN)('UI-Faktor %s', (faktor) => {
  const radius = Math.round(6 * faktor);

  it('behält am Desktop Padding, Farben und Standardradius ohne Mindesthöhe', () => {
    const r = rollen(faktor, 'desktop');
    const padding = `${Math.round(6 * faktor)}px ${Math.round(16 * faktor)}px`;
    const kompakt = `${Math.round(5 * faktor)}px ${Math.round(14 * faktor)}px`;
    expect(r.primaer()).toMatchObject({
      padding,
      borderRadius: radius,
      background: 'var(--akzent-einheitlich)',
      color: '#fff',
    });
    expect(r.primaer(true)).toMatchObject({
      background: 'var(--rahmen)',
      color: 'var(--text-sekundaer)',
      cursor: 'not-allowed',
    });
    expect(r.sekundaer()).toMatchObject({ padding, border: '1px solid var(--rahmen)' });
    expect(r.sekundaer(true).opacity).toBe(0.4);
    expect(r.primaerKompakt().padding).toBe(kompakt);
    expect(r.sekundaerKompakt().padding).toBe(kompakt);
    for (const stil of [r.primaer(), r.sekundaer(), r.textbutton(), r.iconButton()]) {
      expect(stil.minHeight).toBeUndefined();
      expect(stil.borderRadius).toBe(radius);
    }
    expect(r.iconButton()).toMatchObject({ padding: Math.round(4 * faktor), border: 'none' });
    expect(r.iconButton().width).toBeUndefined();
  });

  it('ergänzt rahmenlose Text-, Icon- und destruktive Varianten', () => {
    for (const plattformart of ['desktop', 'mobile'] as const) {
      const r = rollen(faktor, plattformart);
      const text = erzeugeTextRollen(faktor, plattformart);
      expect(r.textbutton()).toMatchObject({
        ...text.standardtext,
        border: 'none',
        background: 'transparent',
        borderRadius: radius,
        cursor: 'pointer',
      });
      expect(r.textbutton(true)).toMatchObject({ opacity: 0.4, cursor: 'not-allowed' });
      expect(r.destruktiv()).toMatchObject({
        color: 'var(--akzent-warnung)',
        background: 'transparent',
        fontSize: text.standardtext.fontSize,
      });
      expect(r.destruktiv(true).opacity).toBe(0.4);
      expect(r.iconButton()).toMatchObject({ border: 'none', borderRadius: radius });
    }
  });

  it('gibt auf Mobile allen Buttons die Mindestfläche 44/44/51', () => {
    const r = rollen(faktor, 'mobile');
    const mindest = MINDEST[faktor];
    for (const stil of [r.primaer(), r.sekundaerKompakt(), r.textbutton(), r.destruktiv()]) {
      expect(stil.minHeight).toBe(mindest);
    }
    expect(r.iconButton()).toMatchObject({ width: mindest, height: mindest, padding: 0 });
  });

  it('übernimmt eine explizite Seitenlänge unverändert (keine zweite Skalierung)', () => {
    for (const plattformart of ['desktop', 'mobile'] as const) {
      expect(rollen(faktor, plattformart).iconButton(false, 38)).toMatchObject({
        width: 38,
        height: 38,
        minHeight: 38,
      });
    }
  });
});
