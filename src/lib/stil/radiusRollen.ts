// radiusRollen.ts
//
// Rollen für Eckenradien von Overlays, Bedienelementen und Bedieninseln.
// Die Rohwerte werden mit dem allgemeinen UI-Faktor einmal skaliert.

import { pxSkaliert } from '@/lib/stil/paddingRollen';

// Meistgenutzter Eckenradius: Buttons (siehe buttonRollen.ts), Overlay-/
// Fenster-Kästen, Dropdown, Badges/Chips größerer Bauart.
const STANDARD_ROH = 6;

// Kleinerer Eckenradius: Mini-Badges/Chips, kompakte Zeilen-Highlights.
const KLEIN_ROH = 4;

const BEDIENINSEL_ROH = 10;
const BANNER_ROH = 12;

// Reiner Erzeuger für die React-Anbindung in hooks/stil/useRadiusRollen.ts.
export function erzeugeRadiusRollen(faktor: number) {
  return {
    standard: pxSkaliert(STANDARD_ROH, faktor),
    klein: pxSkaliert(KLEIN_ROH, faktor),
    bedieninsel: pxSkaliert(BEDIENINSEL_ROH, faktor),
    banner: pxSkaliert(BANNER_ROH, faktor),
  };
}

export type RadiusRollen = ReturnType<typeof erzeugeRadiusRollen>;
