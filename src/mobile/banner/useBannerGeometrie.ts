// useBannerGeometrie.ts
// Misst sichtbaren Viewport, Textspalte und Überlauf ohne Einfluss des Sammelkopfs.

import { useLayoutEffect, useRef, useState } from 'react';

function leseViewport() {
  const viewport = window.visualViewport;
  return { hoehe: viewport?.height ?? window.innerHeight, oben: viewport?.offsetTop ?? 0 };
}

export function useBannerGeometrie(textspalte: HTMLDivElement | null, seitenleisteLinks: boolean) {
  const hostRef = useRef<HTMLDivElement>(null);
  const inhaltRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(leseViewport);
  const [spaltenrand, setSpaltenrand] = useState(0);
  const [scrollbar, setScrollbar] = useState(false);

  useLayoutEffect(() => {
    const aktualisiereViewport = () => setViewport(leseViewport());
    const visuell = window.visualViewport;
    visuell?.addEventListener('resize', aktualisiereViewport);
    visuell?.addEventListener('scroll', aktualisiereViewport);
    window.addEventListener('resize', aktualisiereViewport);
    return () => {
      visuell?.removeEventListener('resize', aktualisiereViewport);
      visuell?.removeEventListener('scroll', aktualisiereViewport);
      window.removeEventListener('resize', aktualisiereViewport);
    };
  }, []);

  useLayoutEffect(() => {
    if (!textspalte) return;
    const messen = () => {
      const rechteck = textspalte.getBoundingClientRect();
      setSpaltenrand(
        seitenleisteLinks
          ? rechteck.left
          : Math.max(0, document.documentElement.clientWidth - rechteck.right),
      );
    };
    messen();
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(textspalte);
    window.addEventListener('resize', messen);
    return () => {
      beobachter.disconnect();
      window.removeEventListener('resize', messen);
    };
  }, [textspalte, seitenleisteLinks]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    const inhalt = inhaltRef.current;
    if (!host || !inhalt) return;
    const messen = () => {
      // Der Host misst die zulässige Höhe inklusive Safe Areas. Die Liste
      // behält auch innerhalb des Scrollbereichs ihre natürliche Höhe.
      setScrollbar(inhalt.getBoundingClientRect().height > host.getBoundingClientRect().height);
    };
    messen();
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(host);
    beobachter.observe(inhalt);
    return () => beobachter.disconnect();
  }, []);

  const inset = (seite: 'left' | 'right') => `env(safe-area-inset-${seite}, 0px)`;
  return {
    hostRef,
    inhaltRef,
    viewport,
    scrollbar,
    links: textspalte && seitenleisteLinks ? `${spaltenrand}px` : inset('left'),
    rechts: textspalte && !seitenleisteLinks ? `${spaltenrand}px` : inset('right'),
  };
}
