// eingabefeldStile.test.ts
// Gemeinsamer Grundstil umrandeter Eingaben und rahmenloser Suchkopf.
import { expect, it } from 'vitest';
import { erzeugeEingabefeldStile } from './eingabefeldStile';
import { erzeugeTextRollen } from './textRollen';
import { erzeugeRadiusRollen } from './radiusRollen';
import type { Plattformart } from '@/lib/plattform/plattformart';

function stile(faktor: number, plattformart: Plattformart) {
  return erzeugeEingabefeldStile(
    faktor,
    plattformart,
    erzeugeTextRollen(faktor, plattformart),
    erzeugeRadiusRollen(faktor),
  );
}

it('entspricht am Desktop den bisherigen Such-, Textarea- und Auswahlfeldern', () => {
  const s = stile(1, 'desktop');
  expect(s.suchfeld()).toEqual({
    fontSize: 13,
    fontWeight: 400,
    color: 'var(--text-primaer)',
    lineHeight: 1.4,
    width: '100%',
    padding: '6px 8px',
    background: 'var(--bg-eingabe)',
    border: '1px solid var(--rahmen)',
    borderRadius: 6,
    outline: 'none',
    boxSizing: 'border-box',
  });
  expect(s.mehrzeilig(50)).toMatchObject({ padding: '6px 8px', minHeight: 50, resize: 'none' });
  expect(stile(1.15, 'desktop').mehrzeilig(30).minHeight).toBe(35);
  expect(s.auswahl()).toMatchObject({ padding: '4px 8px', borderRadius: 6, cursor: 'pointer' });
  expect(s.auswahl(true).cursor).toBe('default');
  expect(s.auswahl().minHeight).toBeUndefined();
  expect(s.rahmenlos()).toEqual({
    background: 'none',
    border: 'none',
    padding: 0,
    outline: 'none',
  });
});

it('gibt umrandeten Feldern auf Mobile Touchfläche und sichtbaren Fokus', () => {
  const s = stile(1.15, 'mobile');
  expect(s.suchfeld()).toMatchObject({ minHeight: 51, fontSize: 18 });
  expect(s.suchfeld().outline).toBeUndefined();
  expect(s.auswahl().minHeight).toBe(51);
  // Mehrzeilig: größere eigene Mindesthöhe bleibt, sonst Mindestbedienfläche.
  expect(s.mehrzeilig(60).minHeight).toBe(69);
  expect(stile(1, 'mobile').mehrzeilig(30).minHeight).toBe(44);
});
