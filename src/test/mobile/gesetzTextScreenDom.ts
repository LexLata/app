// gesetzTextScreenDom.ts
// Gemeinsame jsdom-Umgebung für Tests des echten Mobil-Screens: ersetzt nur
// Fenstergeometrie (Virtualisierung, Canvas-Messung, ResizeObserver).
import { afterEach, beforeEach, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';

/** Ersatz für '@tanstack/react-virtual': rendert alle Zeilen mit fester Höhe.
 *  Nutzung: vi.mock('@tanstack/react-virtual', async () =>
 *  (await import('@/test/mobile/gesetzTextScreenDom')).virtualisiererAttrappe); */
export const virtualisiererAttrappe = {
  useVirtualizer: (options: { count: number; getItemKey(index: number): string | number }) => ({
    getVirtualItems: () =>
      Array.from({ length: options.count }, (_, index) => ({
        index,
        key: options.getItemKey(index),
        start: index * 1000,
        size: 1000,
      })),
    getOffsetForIndex: (index: number) => [index * 1000],
    getTotalSize: () => options.count * 1000,
    measureElement: () => {},
  }),
};

/** Testwurzel im Dokument samt Geometrie-Ersatz; räumt Auswahl und Mocks auf. */
export function gesetzTextScreenDom() {
  const dom = domTestWurzel();
  beforeEach(() => {
    document.body.append(dom.host);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.getSelection()?.removeAllRanges();
    dom.host.remove();
  });
  return dom;
}
