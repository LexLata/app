// Verbindet die Volltextsuche (Suchstand, Vorbelegung, Trefferwahl) mit der
// Zielnavigation und dem gemeinsamen Overlay-Stack.
import { useState } from 'react';
import { flushSync } from 'react-dom';
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { useVolltextSuchtext } from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { MobileVolltextsuche } from '@/mobile/screens/MobileVolltextsuche';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import type { OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlayEbene, OverlaySteuerung } from './stapel/useOverlaySteuerung';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

export function useMobileVolltextsuche({
  overlays,
  ziele,
  suchverzeichnis,
  ladeGesetz,
  aktivesGesetz,
  lexLataTastatur,
}: {
  overlays: OverlaySteuerung<MobileOverlayArt>;
  ziele: ReturnType<typeof useZielnavigation>;
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>;
  ladeGesetz: GesetzLader | undefined;
  aktivesGesetz: GesetzDarstellung | undefined;
  lexLataTastatur: boolean;
}) {
  const [gesamtsucheAngefordert, setGesamtsucheAngefordert] = useState(false);
  const fordereGesamtsucheAn = () => setGesamtsucheAngefordert(true);
  const suchstand = useVolltextSuchtext(
    suchverzeichnis.eintraege,
    suchverzeichnis.wirdVorbereitet,
    ladeGesetz,
    gesamtsucheAngefordert,
    suchverzeichnis.wirdAktualisiert,
  );
  const entwerteEbene = (id: number) => ziele.entwerte((besitzer) => besitzer === id);

  return {
    /** Öffnet die Suche; ohne angezeigtes Gesetz immer über alle Gesetze. */
    oeffne(alle: boolean, suchtext = '') {
      const volltextGesamtmodus = alle || !aktivesGesetz;
      return flushSync(() => {
        const geoeffnet = overlays.oeffne('volltextsuche', entwerteEbene, {
          suchtext,
          volltextGesamtmodus,
        });
        if (geoeffnet && volltextGesamtmodus) fordereGesamtsucheAn();
        return geoeffnet;
      });
    },
    /** Tauscht eine Öffnen-Ebene nach ihrem Schließvertrag gegen die Volltextsuche. */
    async ersetzeOeffnen(id: number, alle: boolean, suchtext: string) {
      const volltextGesamtmodus = alle || !aktivesGesetz;
      const gewechselt = await flushSync(() =>
        overlays.ersetzeOberste(id, 'volltextsuche', entwerteEbene, {
          suchtext,
          volltextGesamtmodus,
        }),
      );
      if (gewechselt && volltextGesamtmodus) fordereGesamtsucheAn();
    },
    rendere({ id, oberflaeche }: OverlayEbene<MobileOverlayArt>, onZumOeffnen: () => void) {
      return (
        <MobileVolltextsuche
          lexLataTastatur={lexLataTastatur}
          aktivesGesetz={aktivesGesetz}
          alleGesetzeBeiAufruf={oberflaeche?.volltextGesamtmodus ?? !aktivesGesetz}
          vorbelegung={oberflaeche?.suchtext}
          fordereGesamtsucheAn={fordereGesamtsucheAn}
          suchstand={suchstand}
          suchverzeichniseintraege={suchverzeichnis.eintraege}
          onZumOeffnen={onZumOeffnen}
          onSuchbereichGewechselt={() => entwerteEbene(id)}
          onTrefferGewaehlt={(treffer) =>
            void ziele.oeffne(
              {
                gesetzesreferenz: treffer.gesetz,
                xmlId: treffer.norm.xmlId,
                nurInstalliert: true,
                exaktesNormziel: true,
              },
              { besitzer: id },
            )
          }
        />
      );
    },
  };
}
