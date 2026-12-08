// Verbindet die Gesetzesübersicht und ihre Aktionen mit dem gemeinsamen Overlay-Stack.
import { useMemo, useState } from 'react';
import { loescheGesetzMitRueckmeldung } from '@/hooks/loescheGesetzMitRueckmeldung';
import { Gesetzesuebersichtsaktionen } from './Gesetzesuebersichtsaktionen';
import { MobileGesetzesuebersicht } from '@/mobile/screens/MobileGesetzesuebersicht';
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import type { OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlaySteuerung } from './stapel/useOverlaySteuerung';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

export function useMobileGesetzesuebersicht(
  overlays: OverlaySteuerung<MobileOverlayArt>,
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>,
  ziele: ReturnType<typeof useZielnavigation>,
) {
  const { eintraege, wirdVorbereitet } = suchverzeichnis;
  const gesetze = useMemo(
    () => eintraege.filter((gesetz) => gesetz.status === 'in-ordnung'),
    [eintraege],
  );
  const [aktionen, setAktionen] = useState<ReadonlyMap<number, Gesetzesreferenz>>(() => new Map());
  const entwerteEbene = (id: number) => ziele.entwerte((besitzer) => besitzer === id);

  function oeffneAktionen(gesetz: Gesetzesreferenz, besitzer: number) {
    const id = overlays.oeffneMitId('gesetzesuebersichtsaktionen', (ausgeblendeteId) => {
      setAktionen((stand) => {
        const neu = new Map(stand);
        neu.delete(ausgeblendeteId);
        return neu;
      });
    });
    if (id === undefined) return;
    entwerteEbene(besitzer);
    setAktionen((stand) => new Map(stand).set(id, gesetz));
  }

  return {
    oeffne: () => overlays.oeffne('gesetzesuebersicht', entwerteEbene),
    rendere(id: number, art: 'gesetzesuebersicht' | 'gesetzesuebersichtsaktionen') {
      if (art === 'gesetzesuebersichtsaktionen') {
        const gesetz = aktionen.get(id);
        return gesetz ? (
          <Gesetzesuebersichtsaktionen
            gesetz={gesetz}
            onLoeschen={async () => {
              await loescheGesetzMitRueckmeldung(gesetz, (referenz) => {
                ziele.bestaetigeLoeschung(referenz);
                suchverzeichnis.entferneGesetze([referenz]);
                void overlays.schliesseOberste(id);
              });
            }}
          />
        ) : (
          <></>
        );
      }
      return (
        <MobileGesetzesuebersicht
          gesetze={gesetze}
          wirdVorbereitet={wirdVorbereitet}
          onGesetzOeffnen={(gesetz) =>
            void ziele.oeffne({ gesetzesreferenz: gesetz, nurInstalliert: true }, { besitzer: id })
          }
          onAktionenOeffnen={(gesetz) => oeffneAktionen(gesetz, id)}
        />
      );
    },
  };
}
