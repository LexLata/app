// @vitest-environment jsdom
// Checkbox.mobil.test.tsx
// Mobile Checkbox: 18er Kästchen, standalone Touchfläche 44/51, ein Toggle.
import { act, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { stilBuehne } from '@/test/stil/stilBuehne';
import { Checkbox } from './checkbox.index';

const { rendere, finde, alle } = stilBuehne();

function Standalone({ aendern }: { aendern: (wert: boolean) => void }) {
  const [checked, setzen] = useState(false);
  return (
    <Checkbox
      checked={checked}
      aria-label="Auswahl"
      onChange={(wert) => {
        aendern(wert);
        setzen(wert);
      }}
    />
  );
}

it.each([
  [1, 44, 18],
  [0.9, 44, 16],
  [1.15, 51, 21],
])('Faktor %s: Touchfläche %s, sichtbares Kästchen %s', async (faktor, flaeche, kante) => {
  const aendern = vi.fn();
  await rendere(<Standalone aendern={aendern} />, faktor, 'mobile');
  expect(alle('input')).toHaveLength(1);
  const input = finde('input', HTMLInputElement);
  const huelle = finde(':scope > span', HTMLSpanElement);
  expect(huelle.style.width).toBe(`${flaeche}px`);
  expect(huelle.style.height).toBe(`${flaeche}px`);
  // Eingabefeld deckt die ganze Fläche ab, Kästchen liegt zentriert darunter.
  expect(input.style.width).toBe('100%');
  const kaestchen = finde('span[aria-hidden="true"]', HTMLSpanElement);
  expect(kaestchen.style.width).toBe(`${kante}px`);
  expect(huelle.style.justifyContent).toBe('center');
  expect(huelle.style.alignItems).toBe('center');
  expect(input.getAttribute('aria-label')).toBe('Auswahl');

  await act(async () => input.click());
  expect(aendern).toHaveBeenCalledTimes(1);
  expect(aendern).toHaveBeenLastCalledWith(true);
  // Haken liegt im sichtbaren Kästchen und füllt es aus.
  expect(finde('svg', SVGSVGElement, kaestchen).style.inset).toBe('0px');
  input.focus();
  expect(document.activeElement).toBe(input);
});

it('behält am Desktop das Eingabefeld als 14er Kästchen', async () => {
  await rendere(<Standalone aendern={() => {}} />);
  expect(finde('input', HTMLInputElement).style.width).toBe('14px');
  expect(alle('span[aria-hidden="true"]')).toHaveLength(0);
});
