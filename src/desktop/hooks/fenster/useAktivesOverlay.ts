// useAktivesOverlay.ts
// Hält die Overlay-Auswahl für Fensteraktionen sofort lesbar.
import { useCallback, useRef, useState, type SetStateAction } from 'react';
import type { AktivesOverlay, SuchOverlayVorbelegung } from '@/lib/domain/app/appTypes';

type Suchoverlay = Extract<AktivesOverlay, 'oeffnen' | 'volltextSuche' | 'volltextAlle'>;

export function useAktivesOverlay(initial: AktivesOverlay | null = null) {
  const beimVerlassen = useRef<((overlay: AktivesOverlay) => void) | null>(null);
  const beimVerlassenAnmelden = useCallback((rueckruf: (overlay: AktivesOverlay) => void) => {
    beimVerlassen.current = rueckruf;
    return () => {
      beimVerlassen.current = null;
    };
  }, []);
  const auswahl = useRef(initial);
  const [aktivesOverlay, rendereOverlay] = useState(initial);

  const setAktivesOverlay = useCallback((aktion: SetStateAction<AktivesOverlay | null>) => {
    const vorher = auswahl.current;
    const ziel = typeof aktion === 'function' ? aktion(vorher) : aktion;
    auswahl.current = ziel;
    rendereOverlay(ziel);
    if (vorher && vorher !== ziel) beimVerlassen.current?.(vorher);
  }, []);

  const [suchtext, setSuchtext] = useState('');
  const [oeffnenOverlayInitial, setOeffnenOverlayInitial] = useState<SuchOverlayVorbelegung>('');

  const belegeSucheVor = useCallback((vorbelegung: SuchOverlayVorbelegung) => {
    setOeffnenOverlayInitial(vorbelegung);
    setSuchtext(typeof vorbelegung === 'string' ? vorbelegung : vorbelegung.suchtext);
  }, []);

  /** Tastenkürzel, Menü und Suchoberflächen nutzen dieselbe laufende Eingabe. */
  function sucheAufrufen(ziel: Suchoverlay, gesetzOffen: boolean, umschalten = false) {
    const vorher = auswahl.current;
    const modus = ziel === 'volltextSuche' && !gesetzOffen ? 'volltextAlle' : ziel;
    if (vorher === modus) {
      if (umschalten) setAktivesOverlay(null);
      return;
    }
    const laufendeSuche =
      vorher === 'oeffnen' || vorher === 'volltextSuche' || vorher === 'volltextAlle';
    if (!laufendeSuche) belegeSucheVor('');
    else if (vorher === 'oeffnen') setOeffnenOverlayInitial('');
    setAktivesOverlay(modus);
  }

  // Fensterereignisse sehen die letzte Auswahl auch vor dem nächsten Render.
  const leseAktivesOverlay = useCallback(() => auswahl.current, []);
  return {
    aktivesOverlay,
    leseAktivesOverlay,
    setAktivesOverlay,
    beimVerlassenAnmelden,
    sucheAufrufen,
    belegeSucheVor,
    oeffnenOverlayInitial,
    suchtext,
    setSuchtext,
  };
}
