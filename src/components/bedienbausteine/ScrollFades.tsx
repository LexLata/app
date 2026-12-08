// ScrollFades.tsx
// Kantenverläufe über einem Scrollviewport ohne Einfluss auf Layout oder Bedienung.
import type { CSSProperties } from 'react';

const FADE_TIEFE = 24;

interface ScrollFadesProps {
  achse: 'horizontal' | 'vertikal';
  vorAnfang: boolean;
  nachEnde: boolean;
  /** Fläche, in die die Verläufe auslaufen; Standard je Achse. */
  hintergrund?: string;
}

export function ScrollFades({ achse, vorAnfang, nachEnde, hintergrund }: ScrollFadesProps) {
  const horizontal = achse === 'horizontal';
  const farbe = hintergrund ?? (horizontal ? 'var(--bg-leiste)' : 'var(--bg-haupt)');
  const quer: CSSProperties = horizontal
    ? { top: 0, bottom: 0, width: FADE_TIEFE }
    : { left: 0, right: 0, height: FADE_TIEFE };
  const stil: CSSProperties = {
    ...quer,
    position: 'absolute',
    pointerEvents: 'none',
    zIndex: 2,
    transition: 'opacity 0.15s',
  };
  return (
    <>
      <div
        data-scroll-fade="anfang"
        aria-hidden="true"
        style={{
          ...stil,
          ...(horizontal ? { left: 0 } : { top: 0 }),
          background: `linear-gradient(to ${horizontal ? 'right' : 'bottom'}, ${farbe}, transparent)`,
          opacity: vorAnfang ? 1 : 0,
        }}
      />
      <div
        data-scroll-fade="ende"
        aria-hidden="true"
        style={{
          ...stil,
          ...(horizontal ? { right: 0 } : { bottom: 0 }),
          background: `linear-gradient(to ${horizontal ? 'left' : 'top'}, ${farbe}, transparent)`,
          opacity: nachEnde ? 1 : 0,
        }}
      />
    </>
  );
}
