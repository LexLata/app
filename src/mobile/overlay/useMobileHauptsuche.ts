// Suchmodi der mobilen Sucheinbettungen für MobileApp (Tastenkürzelfreigaben, Öffnen-Bedarf):
// Suchsitzung der Suchansicht als Hauptansicht ohne Gesetz (endet mit dieser Ansicht) und die
// von den Suchoverlay-Ebenen gemeldeten Suchmodi.
import { useCallback, useLayoutEffect, useState } from 'react';
import { useSuchzustand, type Suchsitzung } from '@/hooks/suchsteuerung/suchsteuerung.index';
import type { OverlayOberflaeche } from './stapel/useOverlaySteuerung';

export function useMobileHauptsuche(hauptIstSuche: boolean) {
  const suche = useSuchzustand(false);
  const { beenden } = suche;
  useLayoutEffect(() => {
    if (!hauptIstSuche) beenden();
  }, [hauptIstSuche, beenden]);
  return { suche, suchmodus: hauptIstSuche ? suche.sitzung?.modus : undefined };
}

/**
 * Suchmodus je Suchoverlay-Ebene als React-Zustand, von der Ebene gemeldet (Quelle: ihre
 * Suchsitzung); bis zur ersten Meldung gilt das Suchziel aus dem Anfangszustand der Ebene.
 */
export function useSuchoverlayModi(
  stapel: readonly { id: number; oberflaeche?: OverlayOberflaeche }[],
) {
  const [modi, setModi] = useState<ReadonlyMap<number, Suchsitzung['modus']>>(() => new Map());
  const meldeSuchmodus = useCallback(
    (id: number, modus: Suchsitzung['modus'] | undefined) =>
      setModi((bisher) => {
        if (bisher.get(id) === modus) return bisher;
        const neu = new Map(bisher);
        if (modus) neu.set(id, modus);
        else neu.delete(id);
        return neu;
      }),
    [],
  );
  const suchmodusDerEbene = (id: number) =>
    modi.get(id) ?? stapel.find((ebene) => ebene.id === id)?.oberflaeche?.suchziel?.modus;
  return { suchmodusDerEbene, meldeSuchmodus };
}
