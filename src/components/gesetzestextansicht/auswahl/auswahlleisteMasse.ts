// auswahlleisteMasse.ts
//
// Maße und Rahmen der Auswahlleiste: Desktop-Symbolmaße fest skaliert, mobil
// proportional zur tatsächlichen Buttonseite; mobile Rahmung unten mittig.

import type { CSSProperties } from 'react';
import { pxSkaliert } from '@/lib/stil/paddingRollen';

/** Gemeinsamer Rahmen beider Darstellungen. */
export const LEISTENRAHMEN: CSSProperties = {
  background: 'var(--bg-panel)',
  border: '1px solid var(--rahmen)',
  boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
  zIndex: 1000,
};

/** Mobil: unten mittig im positionierten Textspaltenbereich, nicht breiter
 *  als dieser, ohne eigene Textauswahl. */
export function mobilerLeistenStil(rand: number, radius: number | string): CSSProperties {
  return {
    ...LEISTENRAHMEN,
    position: 'absolute',
    left: '50%',
    bottom: rand,
    transform: 'translateX(-50%)',
    maxWidth: `calc(100% - ${2 * rand}px)`,
    boxSizing: 'border-box',
    overflow: 'hidden',
    borderRadius: radius,
    userSelect: 'none',
    WebkitUserSelect: 'none',
    WebkitTouchCallout: 'none',
  };
}

/** Untergrenze der quadratischen mobilen Touch-Ziele bei Platzmangel (CSS-px). */
const MOBIL_MINDESTSEITE = 36;
/** Desktop-Symbolmaße (Rohwerte); mobil proportional zur tatsächlichen Seite. */
export const SYMBOL_SEITE_ROH = 28;
const ICON_ROH = 15;
const SCHRIFT_ROH = 13;
const KAESTCHEN_ROH = 16;
const KAESTCHEN_SCHRIFT_ROH = 11;
const KAESTCHEN_RADIUS_ROH = 3;

export interface Symbolmasse {
  /** Feste Seitenlänge (mobil); undefined = Desktopmaß. */
  seite?: number;
  icon: number;
  schrift: number;
  kaestchen: number;
  kaestchenSchrift: number;
  kaestchenRadius: number;
}

function desktopMasse(uiFaktor: number): Symbolmasse {
  return {
    icon: pxSkaliert(ICON_ROH, uiFaktor),
    schrift: pxSkaliert(SCHRIFT_ROH, uiFaktor),
    kaestchen: pxSkaliert(KAESTCHEN_ROH, uiFaktor),
    kaestchenSchrift: pxSkaliert(KAESTCHEN_SCHRIFT_ROH, uiFaktor),
    kaestchenRadius: pxSkaliert(KAESTCHEN_RADIUS_ROH, uiFaktor),
  };
}

/** Icongrößen proportional aus der tatsächlichen Buttonseite – kein zweiter UI-Faktor. */
function mobileMasse(seite: number): Symbolmasse {
  const anteil = (roh: number) => Math.round((seite * roh) / SYMBOL_SEITE_ROH);
  return {
    seite,
    icon: anteil(ICON_ROH),
    schrift: anteil(SCHRIFT_ROH),
    kaestchen: anteil(KAESTCHEN_ROH),
    kaestchenSchrift: anteil(KAESTCHEN_SCHRIFT_ROH),
    kaestchenRadius: anteil(KAESTCHEN_RADIUS_ROH),
  };
}

/** Mobile Buttonseite: reguläre Bediengröße, bei Enge bis MOBIL_MINDESTSEITE
 *  verkleinert; reicht auch das nicht, scrollt die Leiste horizontal. */
function mobileSymbolseite(
  basis: number,
  verfuegbareBreite: number,
  anzahl: number,
  festerAnteil: number,
): number {
  if (verfuegbareBreite <= 0 || anzahl === 0) return basis;
  const passend = Math.floor((verfuegbareBreite - festerAnteil) / anzahl);
  return Math.max(MOBIL_MINDESTSEITE, Math.min(basis, passend));
}

/** Symbolmaße der jeweiligen Darstellung; `platz` nur mobil maßgeblich. */
export function symbolmasse(
  mobil: boolean,
  uiFaktor: number,
  platz: { basis: number; verfuegbareBreite: number; anzahl: number; festerAnteil: number },
): Symbolmasse {
  if (!mobil) return desktopMasse(uiFaktor);
  return mobileMasse(
    mobileSymbolseite(platz.basis, platz.verfuegbareBreite, platz.anzahl, platz.festerAnteil),
  );
}
