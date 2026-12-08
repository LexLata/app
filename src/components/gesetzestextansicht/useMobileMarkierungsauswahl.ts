// Sichert den ursprünglichen Auswahlkontext einer mobilen Markierungsanfrage.
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { ermittleAuswahl } from '@/lib/domain/textpfad/textpfad.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { erfassteAuswahl } from './auswahl/auswahl.index';
import type { GesetzestextansichtProps } from './Gesetzestextansicht.types';

export function useMobileMarkierungsauswahl({
  containerRef,
  leiste,
  gesetz,
  markierungenNachXmlId,
  auswahlBedienbar,
  initialNormKennung,
  aktivesElementId,
  anfrage,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  leiste: Parameters<typeof erfassteAuswahl>[0] | null;
  gesetz: GesetzDarstellung;
  markierungenNachXmlId: Map<string, MarkierungsEintrag[]>;
  auswahlBedienbar: boolean;
  initialNormKennung?: number;
  aktivesElementId: string | null | undefined;
  anfrage: GesetzestextansichtProps['onMobilerKommentarAnfrage'];
}) {
  const auswahlGeneration = useRef(0);
  const entwerteAuswahl = useCallback(() => {
    auswahlGeneration.current++;
  }, []);
  useLayoutEffect(
    () => entwerteAuswahl,
    [
      entwerteAuswahl,
      gesetz,
      markierungenNachXmlId,
      auswahlBedienbar,
      initialNormKennung,
      aktivesElementId,
    ],
  );
  const angebunden = !!anfrage;
  useEffect(() => {
    if (!angebunden) return;
    const auswahlGeaendert = () => {
      // Das absichtliche Aufheben nach einem Klick ändert den erfassten
      // Bezug nicht. Eine neue Auswahl entwertet den laufenden Auftrag.
      if (window.getSelection()?.isCollapsed === false) auswahlGeneration.current++;
    };
    document.addEventListener('selectionchange', auswahlGeaendert);
    return () => document.removeEventListener('selectionchange', auswahlGeaendert);
  }, [angebunden]);

  function fordereMarkierungAn(auswahl?: ReturnType<typeof ermittleAuswahl>) {
    if (!anfrage || !auswahlBedienbar) return;
    const generation = ++auswahlGeneration.current;
    anfrage(auswahl, aktivesElementId, () => generation === auswahlGeneration.current);
  }

  function anfragePerKuerzel() {
    const auswahl = window.getSelection();
    if (auswahl?.isCollapsed === false) {
      if (
        !containerRef.current?.contains(auswahl.anchorNode) ||
        !containerRef.current.contains(auswahl.focusNode)
      )
        return;
      fordereMarkierungAn(ermittleAuswahl(auswahl));
    } else if (!leiste) {
      fordereMarkierungAn();
    }
  }

  return {
    perKuerzel: angebunden ? anfragePerKuerzel : undefined,
    perAuswahlleiste:
      angebunden && leiste ? () => fordereMarkierungAn(erfassteAuswahl(leiste)) : undefined,
  };
}
