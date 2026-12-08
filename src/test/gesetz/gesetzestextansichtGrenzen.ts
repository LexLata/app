// gesetzestextansichtGrenzen.ts
// Externe Grenzen für Tests mit echter Gesetzestextansicht: Die Virtualisierung
// zeigt alle Zeilen (je 100 px), Browsergeometrie und Frames sind gestubbt.
import { vi } from 'vitest';

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: (o: { count: number; getItemKey: (i: number) => string }) => ({
    getVirtualItems: () =>
      Array.from({ length: o.count }, (_, index) => ({
        index,
        key: o.getItemKey(index),
        start: index * 100,
        size: 100,
      })),
    getTotalSize: () => o.count * 100,
    getOffsetForIndex: (i: number) => [i * 100],
    measureElement: () => {},
  }),
}));

/** Stubbt ResizeObserver, Canvas-Messung und Animationsframes; Aufheben über
 *  vi.unstubAllGlobals und vi.restoreAllMocks. */
export function stubbeBrowsergrenzenDerAnsicht() {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
}
