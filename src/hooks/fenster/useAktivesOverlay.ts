// useAktivesOverlay.ts
// Hält die Overlay-Auswahl für Fensteraktionen sofort lesbar.
import { useCallback, useRef, useState, type SetStateAction } from 'react';
import type { AktivesOverlay } from '@/lib/domain/app/appTypes';

export function useAktivesOverlay(initial: AktivesOverlay | null = null) {
  const auswahl = useRef(initial);
  const [aktivesOverlay, rendereOverlay] = useState(initial);

  const setAktivesOverlay = useCallback((aktion: SetStateAction<AktivesOverlay | null>) => {
    const ziel = typeof aktion === 'function' ? aktion(auswahl.current) : aktion;
    auswahl.current = ziel;
    rendereOverlay(ziel);
  }, []);

  // Fensterereignisse sehen die letzte Auswahl auch vor dem nächsten Render.
  const leseAktivesOverlay = useCallback(() => auswahl.current, []);
  return { aktivesOverlay, leseAktivesOverlay, setAktivesOverlay };
}
