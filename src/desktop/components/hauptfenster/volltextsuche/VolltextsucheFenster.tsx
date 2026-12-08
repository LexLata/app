// VolltextsucheFenster.tsx
// Hält den flüchtigen Suchindex des Hauptfensters und bindet das aktive Suchoverlay ein.
import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { VolltextSucheOverlay } from './VolltextSucheOverlay';
import { useLayoutEffect, useRef } from 'react';
import { useVolltextSuchtext } from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';

type Volltextsuchmodus = 'volltextSuche' | 'volltextAlle';

interface VolltextsucheProps {
  modus: Volltextsuchmodus | null;
  aktivesGesetz?: GesetzDarstellung;
  suchverzeichniseintraege: Suchverzeichniseintrag[];
  suchverzeichnisWirdVorbereitet?: boolean;
  suchverzeichnisWirdAktualisiert?: boolean;
  ladeGesetz: GesetzLader;
  onSchliessen: () => void;
  ausgangsTabId?: string;
  onNormOeffnen: (
    gesetzesreferenz: Gesetzesreferenz,
    normXmlId: string,
    modus: Volltextsuchmodus,
    onErfolg: () => void,
  ) => () => void;
  minimalistischerModus: boolean;
  onModusWechseln?: (ziel: Volltextsuchmodus) => void;
  onZumOeffnen?: () => void;
  sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
}

export function Volltextsuche({
  modus,
  aktivesGesetz,
  suchverzeichniseintraege,
  suchverzeichnisWirdVorbereitet = true,
  suchverzeichnisWirdAktualisiert,
  ladeGesetz,
  onSchliessen,
  ausgangsTabId,
  onNormOeffnen,
  minimalistischerModus,
  onModusWechseln,
  onZumOeffnen,
  sucheingabe,
}: VolltextsucheProps) {
  const suchstand = useVolltextSuchtext(
    suchverzeichniseintraege,
    suchverzeichnisWirdVorbereitet,
    ladeGesetz,
    modus === 'volltextAlle',
    suchverzeichnisWirdAktualisiert,
  );

  const abbruch = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    return () => {
      abbruch.current?.();
      abbruch.current = undefined;
    };
  }, [modus, ausgangsTabId]);

  function schliessen() {
    abbruch.current?.();
    abbruch.current = undefined;
    onSchliessen();
  }

  function navigieren(referenz: Gesetzesreferenz, xmlId: string) {
    if (!modus) return;
    abbruch.current?.();
    abbruch.current = onNormOeffnen(referenz, xmlId, modus, onSchliessen);
  }

  if (modus === 'volltextSuche' && aktivesGesetz) {
    return (
      <VolltextSucheOverlay
        gesetz={aktivesGesetz}
        onSchliessen={schliessen}
        onNormNavigieren={navigieren}
        minimalistischerModus={minimalistischerModus}
        sucheingabe={sucheingabe}
        onZumOeffnen={onZumOeffnen}
        suchverzeichniseintraege={suchverzeichniseintraege}
        suchbereichAktion={
          onModusWechseln && {
            kurztitel: aktivesGesetz.kurztitel,
            wechseln: () => onModusWechseln('volltextAlle'),
          }
        }
      />
    );
  }
  if (modus === 'volltextAlle') {
    return (
      <VolltextSucheOverlay
        suchstand={suchstand}
        onSchliessen={schliessen}
        onNormNavigieren={navigieren}
        minimalistischerModus={minimalistischerModus}
        sucheingabe={sucheingabe}
        onZumOeffnen={onZumOeffnen}
        suchverzeichniseintraege={suchverzeichniseintraege}
        suchbereichAktion={
          aktivesGesetz &&
          onModusWechseln && {
            kurztitel: aktivesGesetz.kurztitel,
            wechseln: () => onModusWechseln('volltextSuche'),
          }
        }
      />
    );
  }
  return null;
}
