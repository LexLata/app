// useScrollFades.ts
// Misst die sichtbaren Kanten horizontaler und vertikaler Scrollbereiche.
import { useCallback, useLayoutEffect, useState, type RefObject } from 'react';

export function berechneScrollKanten(position: number, viewport: number, inhalt: number) {
  return {
    vorAnfang: position > 1,
    nachEnde: position + viewport < inhalt - 1,
  };
}

export function useScrollFades(
  viewportRef: RefObject<HTMLElement | null>,
  achse: 'horizontal' | 'vertikal',
) {
  const [kanten, setKanten] = useState({ vorAnfang: false, nachEnde: false });
  const aktualisieren = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const neu =
      achse === 'horizontal'
        ? berechneScrollKanten(viewport.scrollLeft, viewport.clientWidth, viewport.scrollWidth)
        : berechneScrollKanten(viewport.scrollTop, viewport.clientHeight, viewport.scrollHeight);
    setKanten((bisher) =>
      bisher.vorAnfang === neu.vorAnfang && bisher.nachEnde === neu.nachEnde ? bisher : neu,
    );
  }, [viewportRef, achse]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const groesse =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(aktualisieren);
    const inhaltMessen = () => {
      groesse?.disconnect();
      groesse?.observe(viewport);
      for (const kind of viewport.children) groesse?.observe(kind);
      aktualisieren();
    };
    const beobachter = viewport.ownerDocument.defaultView?.MutationObserver;
    const inhalt = beobachter && new beobachter(inhaltMessen);
    inhalt?.observe(viewport, { childList: true });
    viewport.addEventListener('scroll', aktualisieren, { passive: true });
    inhaltMessen();
    return () => {
      groesse?.disconnect();
      inhalt?.disconnect();
      viewport.removeEventListener('scroll', aktualisieren);
    };
  }, [viewportRef, aktualisieren]);

  return { ...kanten, aktualisieren };
}
