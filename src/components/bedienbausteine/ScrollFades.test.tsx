// @vitest-environment jsdom
// ScrollFades.test.tsx
import { act, useRef } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { ScrollFades } from './ScrollFades';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { berechneScrollKanten, useScrollFades } from '@/hooks/utils/useScrollFades';

const dom = domTestWurzel();
let resize: () => void;
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
});

it('nutzt an beiden Kanten eine Toleranz von 1 CSS-px', () => {
  expect(berechneScrollKanten(1, 100, 102)).toEqual({ vorAnfang: false, nachEnde: false });
  expect(berechneScrollKanten(1.1, 100, 102.2)).toEqual({ vorAnfang: true, nachEnde: true });
});

it.each(['horizontal', 'vertikal'] as const)(
  'stellt Kanten %s dar und aktualisiert sie bei Scroll-, Größen- und Inhaltsänderungen',
  async (achse) => {
    function Ansicht({ hinzugefuegt = false }: { hinzugefuegt?: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      const kanten = useScrollFades(ref, achse);
      return (
        <div>
          <div ref={ref} data-viewport="">
            <div />
            {hinzugefuegt && <div />}
          </div>
          <ScrollFades achse={achse} vorAnfang={kanten.vorAnfang} nachEnde={kanten.nachEnde} />
        </div>
      );
    }
    await act(async () => dom.root.render(<Ansicht />));
    const viewport = dom.host.querySelector<HTMLElement>('[data-viewport]');
    assert(viewport);
    const kanten = [...dom.host.querySelectorAll<HTMLElement>('[data-scroll-fade]')];
    const sichtbar = () => kanten.map((kante) => Number(kante.style.opacity));
    const horizontal = achse === 'horizontal';
    let position = 0;
    let fenster = 100;
    let inhalt = 100;
    Object.defineProperties(viewport, {
      [horizontal ? 'scrollLeft' : 'scrollTop']: { get: () => position },
      [horizontal ? 'clientWidth' : 'clientHeight']: { get: () => fenster },
      [horizontal ? 'scrollWidth' : 'scrollHeight']: { get: () => inhalt },
    });
    expect(sichtbar()).toEqual([0, 0]);
    expect(kanten.map((kante) => kante.style.pointerEvents)).toEqual(['none', 'none']);
    expect(kanten[1]?.style[horizontal ? 'right' : 'bottom']).toBe('0px');
    inhalt = 140;
    await act(async () => dom.root.render(<Ansicht hinzugefuegt />));
    expect(sichtbar()).toEqual([0, 1]);
    position = 20;
    await act(async () => viewport.dispatchEvent(new Event('scroll')));
    expect(sichtbar()).toEqual([1, 1]);
    position = 40;
    await act(async () => viewport.dispatchEvent(new Event('scroll')));
    expect(sichtbar()).toEqual([1, 0]);
    fenster = 90;
    await act(async () => resize());
    expect(sichtbar()).toEqual([1, 1]);
    position = 0;
    fenster = 140;
    await act(async () => resize());
    expect(sichtbar()).toEqual([0, 0]);
  },
);
