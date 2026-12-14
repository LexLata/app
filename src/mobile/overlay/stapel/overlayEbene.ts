// overlayEbene.ts
//
// Kontext der Ebene, in der eine mobile Ansicht gerendert wird: Hauptansicht
// oder eine Overlay-Ebene. Abgeleitet aus dem Stapel der Overlay-Steuerung,
// keine eigene Zustandsquelle. Inhalte beschränken Autofokus und Eingabe auf
// die aktive (oberste) Ebene; der gemeinsame Rahmen meldet darüber seinen
// Schließvertrag und schließt über die Steuerung.

import { createContext, useContext } from 'react';
import type { OverlayEbene, OverlaySteuerung } from './useOverlaySteuerung';

export interface OverlayEbenenKontext {
  /** Oberste bedienbare Ebene (bei Hauptansicht: kein Overlay offen). */
  aktiv: boolean;
  /** Nur für Overlay-Ebenen gesetzt. */
  ebene?: Pick<OverlayEbene, 'id' | 'darstellung' | 'oberflaeche'> & {
    steuerung: Pick<
      OverlaySteuerung,
      | 'istOffen'
      | 'meldeVertrag'
      | 'pruefungFuerGeste'
      | 'zurueck'
      | 'schliesseOberste'
      | 'registriereOberflaeche'
      | 'istGesperrt'
    >;
  };
}

export const EbenenKontext = createContext<OverlayEbenenKontext>({ aktiv: true });

export function useOverlayEbene(): OverlayEbenenKontext {
  return useContext(EbenenKontext);
}
