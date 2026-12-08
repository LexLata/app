// stilBuehne.tsx
// Testbühne für Bedienbausteine: rendert in einen UiGroesseContext mit
// gewählter UI-Größe und Plattformart, findet Elemente typgeprüft und
// simuliert Zeigerereignisse mit pointerType (jsdom kennt kein PointerEvent).
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, vi } from 'vitest';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import type { Plattformart } from '@/lib/plattform/plattformart';

export function stilBuehne() {
  const buehne: { host: HTMLDivElement; root?: Root } = { host: document.createElement('div') };
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    buehne.host = document.body.appendChild(document.createElement('div'));
    buehne.root = createRoot(buehne.host);
  });
  afterEach(async () => {
    await act(async () => buehne.root?.unmount());
    buehne.host.remove();
    vi.unstubAllGlobals();
  });

  async function rendere(
    element: ReactElement,
    faktor = 1,
    plattformart: Plattformart = 'desktop',
  ) {
    await act(async () =>
      buehne.root?.render(
        <UiGroesseContext.Provider value={{ faktor, plattformart }}>
          {element}
        </UiGroesseContext.Provider>,
      ),
    );
  }

  function finde<T extends Element>(selektor: string, typ: new () => T, wurzel?: Element): T {
    const treffer = (wurzel ?? buehne.host).querySelector(selektor);
    if (!(treffer instanceof typ)) throw new Error(`${selektor} fehlt`);
    return treffer;
  }

  function alle(selektor: string) {
    return buehne.host.querySelectorAll(selektor);
  }

  async function zeiger(ziel: Element, typ: string, pointerType: string) {
    const event = new MouseEvent(typ, { bubbles: true });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    await act(async () => ziel.dispatchEvent(event));
  }

  return { rendere, finde, alle, zeiger };
}
