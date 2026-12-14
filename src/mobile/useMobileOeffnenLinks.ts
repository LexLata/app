// Mobile Ausführung von Öffnen-Links (lexlata://oeffnen/…) über die gemeinsame Suche
// (useOeffnenLinkNavigation); Desktop: nativer Empfänger in useInterneNavigation.
import { useEffect, useRef } from 'react';
import {
  beiErfolgreichemSuchverzeichnisabgleich,
  oeffnenLinkErgebnis,
  useOeffnenLinkNavigation,
  type OeffnenLinkErgebnis,
} from '@/hooks/useOeffnenLinkNavigation';
import type { OeffnenLinkZiel } from '@/lib/domain/app/tiefenLink';
import type { OVERLAY_DARSTELLUNG } from '@/mobile/overlay/mobileOverlayArten';
import type { OverlaySteuerung } from '@/mobile/overlay/stapel/useOverlaySteuerung';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

/**
 * Liefert die Ausführung eines Öffnen-Links: Der erste Treffer öffnet sich in der
 * Hauptansicht (ggf. nach Import); ohne Treffer oder bei Fehler öffnet sich das
 * Suchoverlay (Norm öffnen) mit Linkeingabe und Meldung. Ein neuerer Öffnen-Link, ein neuerer
 * Gesetzes- oder Normlink, ein ungültiger Link oder eine ausdrückliche Zielwahl löst den
 * laufenden samt Suche, Öffnung und Vormerkung ab; nach dem Abbau bleibt ein laufender
 * Auftrag wirkungslos. Ein vorübergehend unausführbarer Auftrag wird nach dem nächsten
 * erfolgreichen Suchverzeichnisabgleich wiederholt.
 */
export function useMobileOeffnenLinks(
  ziele: ReturnType<typeof useZielnavigation>,
  overlays: OverlaySteuerung<MobileOverlayArt>,
  /** Bedarfspfad des App-Starts: Jeder Auftrag wartet auf die gemeinsame Importindexvorbereitung. */
  importindizesVorbereiten: () => Promise<void>,
) {
  const auftrag = useRef<{
    kennung: number;
    eingehaengt: boolean;
    abbrechen: () => void;
    /** Wiederholung des vorübergehend unausführbaren aktuellen Auftrags. */
    vorgemerkt?: () => void;
    /** Ein erfolgreicher Abgleich während des laufenden Versuchs. */
    abgleichWaehrendVersuch: boolean;
    /** Zielwahlstand, unter dem der aktuelle Auftrag gilt. */
    zielwahlStand: number;
  }>({
    kennung: 0,
    eingehaengt: false,
    abbrechen: () => {},
    abgleichWaehrendVersuch: false,
    zielwahlStand: 0,
  });
  const { zielwahlStand } = ziele;
  useEffect(() => {
    const zustand = auftrag.current;
    zustand.eingehaengt = true;
    const abmelden = beiErfolgreichemSuchverzeichnisabgleich(() => {
      zustand.abgleichWaehrendVersuch = true;
      const wiederholen = zustand.vorgemerkt;
      zustand.vorgemerkt = undefined;
      // Eine inzwischen ausdrücklich gewählte Norm entwertet die Vormerkung.
      if (zustand.zielwahlStand === zielwahlStand()) wiederholen?.();
    });
    return () => {
      zustand.eingehaengt = false;
      zustand.vorgemerkt = undefined;
      abmelden();
      zustand.abbrechen();
    };
  }, [zielwahlStand]);
  const ausfuehren = useOeffnenLinkNavigation({
    importindizesVorbereiten,
    zeigeSuchfehler: ({ suchtext, meldung, ohneAktivesGesetz }) =>
      overlays.oeffne('suche', (id) => ziele.entwerte((besitzer) => besitzer === id), {
        suchziel: { modus: 'normmodus' },
        suchtext,
        meldung,
        ohneAktivesGesetz,
      }),
  });

  function versuche(ziel: OeffnenLinkZiel, kennung: number, wiederholung = false) {
    const zustand = auftrag.current;
    // Eine ausdrückliche Zielwahl oder ein neuerer Link entwertet den Auftrag auch vor der
    // Zielübergabe; die eigene Übergabe aktualisiert den erwarteten Stand.
    const gilt = () =>
      zustand.eingehaengt &&
      zustand.kennung === kennung &&
      zustand.zielwahlStand === ziele.zielwahlStand();
    zustand.abgleichWaehrendVersuch = false;
    void ausfuehren(
      ziel,
      () => Promise.resolve(gilt()),
      (navigationsziel, suchimport) =>
        new Promise<OeffnenLinkErgebnis>((resolve) => {
          const { abbrechen } = ziele.oeffne(navigationsziel, {
            ...suchimport,
            melden: (erfolg, grund) => resolve(oeffnenLinkErgebnis(erfolg, grund)),
          });
          if (zustand.kennung === kennung) {
            zustand.abbrechen = abbrechen;
            zustand.zielwahlStand = ziele.zielwahlStand();
          } else abbrechen();
        }),
      wiederholung,
    )
      .then((ergebnis) => {
        if (ergebnis !== 'unausfuehrbar' || !gilt()) return;
        // Bis zum nächsten erfolgreichen Abgleich vorgemerkt; ein Abgleich während des
        // Versuchs stößt die Wiederholung sofort an.
        if (zustand.abgleichWaehrendVersuch) versuche(ziel, kennung, true);
        else zustand.vorgemerkt = () => versuche(ziel, kennung, true);
      })
      .catch((fehler: unknown) => console.error('Öffnen-Link fehlgeschlagen:', fehler));
  }

  return (ziel: OeffnenLinkZiel) => {
    const zustand = auftrag.current;
    const kennung = ++zustand.kennung;
    zustand.abbrechen();
    zustand.abbrechen = () => {};
    zustand.vorgemerkt = undefined;
    zustand.zielwahlStand = ziele.zielwahlStand();
    versuche(ziel, kennung);
  };
}
