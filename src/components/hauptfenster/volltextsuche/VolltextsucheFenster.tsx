// VolltextsucheFenster.tsx
// Hält den flüchtigen Suchindex des Hauptfensters und bindet das aktive Suchoverlay ein.
import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { VolltextSucheOverlay } from './VolltextSucheOverlay';
import { useVolltextSuchtext } from './useVolltextSuchtext';

type Volltextsuchmodus = 'volltextSuche' | 'volltextAlle';

interface VolltextsucheProps {
  modus: Volltextsuchmodus | null;
  aktivesGesetz?: GesetzDarstellung;
  suchverzeichniseintraege: Suchverzeichniseintrag[];
  suchverzeichnisWirdVorbereitet?: boolean;
  suchverzeichnisWirdAktualisiert?: boolean;
  ladeGesetz: GesetzLader;
  onSchliessen: () => void;
  onNormImAktivenGesetzOeffnen: (gesetz: GesetzDarstellung, normXmlId: string) => void;
  onInstallierteNormOeffnen: (gesetzesreferenz: Gesetzesreferenz, normXmlId: string) => void;
  minimalistischerModus: boolean;
  onModusWechseln: (ziel: Volltextsuchmodus) => void;
}

export function Volltextsuche({
  modus,
  aktivesGesetz,
  suchverzeichniseintraege,
  suchverzeichnisWirdVorbereitet = true,
  suchverzeichnisWirdAktualisiert,
  ladeGesetz,
  onSchliessen,
  onNormImAktivenGesetzOeffnen,
  onInstallierteNormOeffnen,
  minimalistischerModus,
  onModusWechseln,
}: VolltextsucheProps) {
  const suchstand = useVolltextSuchtext(
    suchverzeichniseintraege,
    suchverzeichnisWirdVorbereitet,
    ladeGesetz,
    modus === 'volltextAlle',
    suchverzeichnisWirdAktualisiert,
  );

  if (modus === 'volltextSuche' && aktivesGesetz) {
    return (
      <VolltextSucheOverlay
        gesetz={aktivesGesetz}
        onSchliessen={onSchliessen}
        onNormNavigieren={onNormImAktivenGesetzOeffnen}
        minimalistischerModus={minimalistischerModus}
        onModusUmschalten={() => onModusWechseln('volltextAlle')}
      />
    );
  }
  if (modus === 'volltextAlle') {
    return (
      <VolltextSucheOverlay
        suchstand={suchstand}
        onSchliessen={onSchliessen}
        onNormNavigieren={onInstallierteNormOeffnen}
        minimalistischerModus={minimalistischerModus}
        onModusUmschalten={aktivesGesetz ? () => onModusWechseln('volltextSuche') : undefined}
      />
    );
  }
  return null;
}
