// @vitest-environment jsdom
// Textpräferenzen erhalten ihre Speicheradressen und schreiben keine globale Gesetzestext-CSS.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useTextDarstellung } from './useTextDarstellung';

it('übernimmt gespeicherte Textpräferenzen ohne globale CSS-Schreiboperation oder Canvaszugriff', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.createElement('div'));
  const setProperty = vi.spyOn(document.documentElement.style, 'setProperty');
  const createElementSpy = vi.spyOn(document, 'createElement');
  let zustand: ReturnType<typeof useTextDarstellung> | undefined;
  function Probe() {
    zustand = useTextDarstellung();
    return null;
  }
  try {
    await act(async () => root.render(createElement(Probe)));
    expect(zustand).toMatchObject({
      schriftart: 'sans',
      schriftgroesse: 15,
      randbreite: 'normal',
      zeilenabstand: 1.2,
      blocksatz: true,
      satzNeuZeile: true,
    });
    await act(async () => {
      const werte = {
        'lexlata.schriftart': 'serif',
        'lexlata.schriftgroesse': '24',
        'lexlata.randbreite': 'breit',
        'lexlata.zeilenabstand': '1.8',
        'lexlata.blocksatz': 'false',
        'lexlata.satzNeuZeile': 'false',
      };
      for (const [key, newValue] of Object.entries(werte)) {
        localStorage.setItem(key, newValue);
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
      }
    });
    expect(zustand).toMatchObject({
      schriftart: 'serif',
      schriftgroesse: 24,
      randbreite: 'breit',
      zeilenabstand: 1.8,
      blocksatz: false,
      satzNeuZeile: false,
    });
    await act(async () => {
      for (const [key, newValue] of Object.entries({
        'lexlata.schriftgroesse': '10',
        'lexlata.randbreite': '52',
      })) {
        localStorage.setItem(key, newValue);
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
      }
    });
    expect(zustand).toMatchObject({ schriftgroesse: 15, randbreite: 'normal' });
    expect(setProperty).not.toHaveBeenCalled();
    expect(createElementSpy).not.toHaveBeenCalledWith('canvas');
  } finally {
    await act(async () => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  }
});
