// Hält den fensterlokalen Volltextsuchindex über Suchsitzungen und verbindet den
// Volltext-Ergebnisinhalt der Suchansicht mit der Zielnavigation.
import { useCallback, useState } from 'react';
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { useVolltextSuchtext } from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { MobileVolltextsuche } from '@/mobile/screens/MobileVolltextsuche';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';

type VolltextInhaltProps = Pick<
  Parameters<typeof MobileVolltextsuche>[0],
  'rahmen' | 'sucheingabe' | 'alleGesetze' | 'onZumOeffnen'
> & {
  /** Ebene der Suchansicht; ohne Ebene ist sie die Hauptansicht. */
  besitzer?: number;
};

export function useMobileVolltextsuche({
  ziele,
  suchverzeichnis,
  ladeGesetz,
  aktivesGesetz,
}: {
  ziele: ReturnType<typeof useZielnavigation>;
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>;
  ladeGesetz: GesetzLader | undefined;
  aktivesGesetz: GesetzDarstellung | undefined;
}) {
  // Der Index bleibt über Moduswechsel und Suchsitzungen erhalten; Aufbau erst bei „alle Gesetze“.
  const [gesamtsucheAngefordert, setGesamtsucheAngefordert] = useState(false);
  const fordereGesamtsucheAn = useCallback(() => setGesamtsucheAngefordert(true), []);
  const suchstand = useVolltextSuchtext(
    suchverzeichnis.eintraege,
    suchverzeichnis.wirdVorbereitet,
    ladeGesetz,
    gesamtsucheAngefordert,
    suchverzeichnis.wirdAktualisiert,
  );

  return {
    fordereGesamtsucheAn,
    /** Kurztitel des aktiven Gesetzes für den Suchbereichswechsel. */
    kurztitel: aktivesGesetz?.kurztitel,
    rendere({ besitzer, rahmen, sucheingabe, alleGesetze, onZumOeffnen }: VolltextInhaltProps) {
      return (
        <MobileVolltextsuche
          rahmen={rahmen}
          sucheingabe={sucheingabe}
          alleGesetze={alleGesetze}
          onZumOeffnen={onZumOeffnen}
          aktivesGesetz={aktivesGesetz}
          suchstand={suchstand}
          suchverzeichniseintraege={suchverzeichnis.eintraege}
          onTrefferGewaehlt={(treffer) =>
            void ziele.oeffne(
              {
                gesetzesreferenz: treffer.gesetz,
                xmlId: treffer.norm.xmlId,
                nurInstalliert: true,
                exaktesNormziel: true,
              },
              { besitzer },
            )
          }
        />
      );
    },
  };
}
