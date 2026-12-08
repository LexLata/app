// Verbindet die Sammlungen (Favoriten, Lesezeichen, Ausgewählte Gesetze) samt ihrer
// Bestände mit der Zielnavigation und dem gemeinsamen Overlay-Stack.
import type { ReactElement } from 'react';
import { useFavoritenVersion } from '@/hooks/favoriten/useFavoritenVersion';
import { alleLesezeichenLoeschenNachBestaetigung } from '@/hooks/lesezeichen/lesezeichenAktionen';
import { useLesezeichenBestand } from '@/hooks/useLesezeichenBestand';
import { useNutzerdatenBestand } from '@/hooks/useNutzerdatenBestand';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { ladeAusgewaehlteGesetze } from '@/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher';
import { AusgewaehlteGesetzeOverlay } from '@/mobile/sammlungen/AusgewaehlteGesetzeOverlay';
import { FavoritenOverlay } from '@/mobile/sammlungen/FavoritenOverlay';
import { LesezeichenOverlay } from '@/mobile/sammlungen/LesezeichenOverlay';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import type { OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlaySteuerung } from './stapel/useOverlaySteuerung';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;
type Sammlung = 'favoriten' | 'lesezeichen' | 'ausgewaehlteGesetze';
const KEINE_GESETZE: Gesetzesreferenz[] = [];

export function useMobileSammlungen(
  overlays: OverlaySteuerung<MobileOverlayArt>,
  ziele: ReturnType<typeof useZielnavigation>,
  ladeGesetz: GesetzLader | undefined,
) {
  const { hauptansicht } = ziele;
  const favoritenVersion = useFavoritenVersion();
  const lesezeichenBestand = useLesezeichenBestand();
  // Einziger geladener Bestand der Ausgewählten Gesetze (Liste und Leistenstatus),
  // aktualisiert über `ausgewaehlte-gesetze-geaendert`.
  const ausgewaehlteGesetze = useNutzerdatenBestand(
    'ausgewaehlte-gesetze-geaendert',
    ladeAusgewaehlteGesetze,
    KEINE_GESETZE,
  );
  const entwerteEbene = (id: number) => ziele.entwerte((besitzer) => besitzer === id);

  return {
    favoritenVersion,
    lesezeichen: lesezeichenBestand.lesezeichen,
    istAusgewaehltesGesetz: (gesetz: Gesetzesreferenz) =>
      ausgewaehlteGesetze.eintraege.some((g) => istGleichesGesetz(g, gesetz)),
    oeffne: (art: Sammlung) => overlays.oeffne(art, entwerteEbene),
    rendere(id: number, art: Sammlung): ReactElement {
      if (art === 'lesezeichen')
        return (
          <LesezeichenOverlay
            lesezeichen={lesezeichenBestand.lesezeichen}
            geladen={lesezeichenBestand.geladen}
            onLesezeichenGewaehlt={({ gesetz: ziel, bezeichnung }) =>
              void ziele.oeffne(
                { gesetzesreferenz: ziel, bezeichnung, lesezeichen: true },
                { besitzer: id },
              )
            }
            onAlleLoeschen={() => void alleLesezeichenLoeschenNachBestaetigung()}
          />
        );
      // Favoriten und Ausgewählte Gesetze sind nur aus der Textansicht erreichbar.
      if (hauptansicht.art !== 'textansicht') return <></>;
      const { gesetz } = hauptansicht;
      switch (art) {
        case 'favoriten':
          // Das Overlay zeigt die Favoriten des Gesetzes der Textansicht.
          return (
            <FavoritenOverlay
              gesetz={gesetz}
              favoritenVersion={favoritenVersion}
              onNormGewaehlt={(xmlId) =>
                void ziele.oeffne({ gesetzesreferenz: gesetz, xmlId }, { besitzer: id })
              }
            />
          );
        case 'ausgewaehlteGesetze':
          if (!ladeGesetz) return <></>;
          return (
            <AusgewaehlteGesetzeOverlay
              gesetze={ausgewaehlteGesetze.eintraege}
              geladen={ausgewaehlteGesetze.geladen}
              angezeigt={gesetz}
              favoritenVersion={favoritenVersion}
              ladeGesetz={ladeGesetz}
              onGesetzGewaehlt={(ziel) =>
                void ziele.oeffne({ gesetzesreferenz: ziel }, { besitzer: id })
              }
              onNormGewaehlt={(ziel, xmlId) =>
                void ziele.oeffne({ gesetzesreferenz: ziel, xmlId }, { besitzer: id })
              }
            />
          );
      }
    },
  };
}
