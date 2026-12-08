// useSystemZurueck.ts
//
// Android-System-Zurück der Mobile-App (Plan Mobile 1, Verträge). Reihenfolge:
// Native Dialoge und native Tastatur behandelt das System selbst; danach
// 1. sichtbare LexLata-Tastatur der aktiven Ebene schließen,
// 2. aktive App-Textauswahl (sichtbare Auswahlleiste) beenden,
// 3. Zurück der obersten Overlay-Ebene über die Overlay-Steuerung (`zurueck`:
//    interne Zurück-Aktion, sonst Schließvertrag mit Sperre/Bestätigung).
// Ist nichts davon konsumierbar, bleibt die Taste unbeansprucht und der
// Plattformstandard gilt: der native Handler wird nur angemeldet, solange eine
// Aktion ansteht. Kein fachlicher Verlauf, kein Schließen des Gesetzes, kein
// künstlicher Browser-Verlauf.
//
// Die sichtbare LexLata-Tastatur meldet ihre Schließaktion über
// `TastaturZurueckKontext` (nur aus der aktiven Ebene); die Zustandsquelle der
// Tastatur bleibt die aktive Suchansicht oder das aktive Formular.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { OverlaySteuerung } from '@/mobile/overlay/stapel/useOverlaySteuerung';
import { uebernimmSystemZurueck } from '@/lib/plattform/tauriHelpers';

export interface SystemZurueckLage {
  /** Schließaktion einer sichtbaren LexLata-Tastatur der aktiven Ebene. */
  tastaturSchliessen: (() => void) | null;
  /** Abbruch der aktiven App-Textauswahl; null = keine aktiv. */
  auswahlAbbrechen?: (() => void) | null;
  /** Mindestens eine Overlay-Ebene liegt im Stapel. */
  overlayOffen: boolean;
  /** Die oberste Ebene ist bedienbar (kein laufender Öffnungsauftrag). */
  bedienbar: boolean;
  overlayZurueck: () => void;
}

/** Aktion für System-Zurück; null überlässt die Taste der Plattform. */
export function systemZurueckAktion(lage: SystemZurueckLage): (() => void) | null {
  if (lage.tastaturSchliessen) return lage.tastaturSchliessen;
  if (lage.auswahlAbbrechen) return lage.auswahlAbbrechen;
  if (!lage.overlayOffen) return null;
  // Unbedienbare oberste Ebene: beansprucht, aber ohne Wirkung (wie Esc).
  return lage.bedienbar ? lage.overlayZurueck : () => {};
}

/** Meldet die Schließaktion der sichtbaren LexLata-Tastatur; liefert die Abmeldung. */
export const TastaturZurueckKontext = createContext<(schliessen: () => void) => () => void>(
  () => () => {},
);

/** Meldet `schliessen`, solange `sichtbar` gilt (aktive Ebene, Tastatur sichtbar). */
export function useTastaturZurueckMelden(sichtbar: boolean, schliessen: () => void): void {
  const melde = useContext(TastaturZurueckKontext);
  useEffect(() => (sichtbar ? melde(schliessen) : undefined), [sichtbar, schliessen, melde]);
}

type Abbruch = (() => void) | null;

/** Zustand der gemeldeten Abbruchaktion der App-Textauswahl (Auswahlleiste)
 *  samt stabiler Meldefunktion für die Textansicht. */
export function useAuswahlAbbruchFuerZurueck(): [Abbruch, (abbrechen: Abbruch) => void] {
  const [abbruch, setAbbruch] = useState<Abbruch>(null);
  const melde = useCallback((abbrechen: Abbruch) => setAbbruch(() => abbrechen), []);
  return [abbruch, melde];
}

/** Meldet den nativen Handler nur an, solange eine Aktion ansteht. */
export function useSystemZurueck(aktion: (() => void) | null): void {
  const aktuell = useRef(aktion);
  useLayoutEffect(() => {
    aktuell.current = aktion;
  });
  const benoetigt = aktion !== null;
  useEffect(() => {
    if (!benoetigt) return;
    let beendet = false;
    let abmelden: (() => Promise<void>) | undefined;
    uebernimmSystemZurueck(() => aktuell.current?.())
      .then((ab) => {
        if (beendet) void ab();
        else abmelden = ab;
      })
      .catch((fehler: unknown) => console.error('System-Zurück nicht anmeldbar:', fehler));
    return () => {
      beendet = true;
      void abmelden?.();
    };
  }, [benoetigt]);
}

/** Bindet System-Zurück an den Overlay-Stapel und liefert die Tastatur-Meldung für seine Ebenen. */
export function useMobilerOverlayRueckweg(
  overlays: Pick<OverlaySteuerung, 'stapel' | 'zurueck'>,
  bedienbar: boolean,
  auswahlAbbrechen: Abbruch,
) {
  const [tastaturSchliessen, setTastaturSchliessen] = useState<Abbruch>(null);
  const meldeTastatur = useCallback((schliessen: () => void) => {
    setTastaturSchliessen(() => schliessen);
    return () => setTastaturSchliessen((aktuell) => (aktuell === schliessen ? null : aktuell));
  }, []);
  useSystemZurueck(
    systemZurueckAktion({
      tastaturSchliessen,
      auswahlAbbrechen,
      overlayOffen: overlays.stapel.length > 0,
      bedienbar,
      overlayZurueck: () => void overlays.zurueck(),
    }),
  );
  return meldeTastatur;
}
