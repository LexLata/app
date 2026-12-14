// Verbindet den langlebigen Aktualisierungsauftrag mit dem mobilen Overlay-Stapel.
import { useLayoutEffect, useMemo, useState } from 'react';
import { useHintergrundAktualisierung } from '@/hooks/useHintergrundAktualisierung';
import { useAktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import {
  MobileAktualisierungsansicht,
  MobileAktualisierungsinfos,
} from './MobileAktualisierungsansicht';
import type { MobileBedienkontext, OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlaySteuerung } from './stapel/useOverlaySteuerung';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

export function useMobileAktualisierung(
  overlays: OverlaySteuerung<MobileOverlayArt>,
  startAbgeschlossen: boolean,
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>,
  onInfoAktualisiert: (gesetze: GesetzDarstellung[]) => void,
) {
  const steuerung = useAktualisierungssteuerung({
    istAnsichtSichtbar: () => {
      const obersteArt = overlays.liesStapel().at(-1)?.art;
      return (
        document.visibilityState === 'visible' &&
        (obersteArt === 'aktualisieren' || obersteArt === 'aktualisierungsinfos')
      );
    },
    onInfoAktualisiert,
  });
  const { ansichtGeschlossen } = steuerung;
  const { beimEntfernenAnmelden } = overlays;
  useLayoutEffect(
    () =>
      beimEntfernenAnmelden((art) => {
        if (art === 'aktualisieren') ansichtGeschlossen();
      }),
    [beimEntfernenAnmelden, ansichtGeschlossen],
  );
  const { eintraege, wirdVorbereitet } = suchverzeichnis;
  const gesetze = useMemo(
    () => eintraege.filter((gesetz) => gesetz.status === 'in-ordnung'),
    [eintraege],
  );
  useHintergrundAktualisierung({
    gesetze,
    startAbgeschlossen,
    bestandAbgeglichen: !wirdVorbereitet,
    steuerung,
    mobil: true,
  });
  // Der Hinweis gehört zur geöffneten Info-Ebene und bleibt beim Ausblenden lesbar.
  const [hinweise, setHinweise] = useState<ReadonlyMap<number, string | undefined>>(
    () => new Map(),
  );

  function oeffneInfos(hinweis: string | undefined) {
    if (overlays.liesStapel().at(-1)?.art !== 'aktualisieren') return;
    const id = overlays.oeffneMitId('aktualisierungsinfos', (ausgeblendeteId) => {
      setHinweise((stand) => {
        const neu = new Map(stand);
        neu.delete(ausgeblendeteId);
        return neu;
      });
    });
    if (id !== undefined) setHinweise((stand) => new Map(stand).set(id, hinweis));
  }

  return {
    perTasteVerfuegbar(bedienbar: boolean, art: MobileBedienkontext) {
      if (!bedienbar) return false;
      return !art || art === 'normmodus' || art === 'menue' || art === 'aktualisieren';
    },
    oeffne: () => {
      if (overlays.liesStapel().at(-1)?.art !== 'aktualisieren') overlays.oeffne('aktualisieren');
    },
    rendere(id: number, art: 'aktualisieren' | 'aktualisierungsinfos') {
      return art === 'aktualisieren' ? (
        <MobileAktualisierungsansicht
          gesetze={gesetze}
          wirdVorbereitet={wirdVorbereitet}
          steuerung={steuerung}
          onInfosOeffnen={oeffneInfos}
        />
      ) : (
        <MobileAktualisierungsinfos hinweis={hinweise.get(id)} />
      );
    },
  };
}
