// useScrollMeldungen.ts
// Meldet Scrollstand und Leseposition unter Beachtung laufender Positionskorrekturen.
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { ScrollPosition, ScrollStand, ScrollSteuerungOptionen } from './ScrollSteuerung.types';
import type { ScrollVorgang } from './ScrollVorgang';
import { messeScrollStand } from './messeScrollStand';
import { SCROLL_MARGIN } from './virtualizer';

export function useScrollMeldungen({
  aktuell,
  containerRef,
  springeAktivRef,
  resizeVorgangRef,
  eigeneScrollPositionRef,
  leisteHoeheRef,
  leseZeilen,
  fuehreResizeAnkerNach,
}: {
  aktuell: RefObject<ScrollSteuerungOptionen>;
  containerRef: ScrollSteuerungOptionen['containerRef'];
  springeAktivRef: RefObject<boolean>;
  resizeVorgangRef: RefObject<ScrollVorgang | null>;
  eigeneScrollPositionRef: RefObject<number | null>;
  leisteHoeheRef: RefObject<number>;
  leseZeilen: () => ScrollStand['zeilen'];
  fuehreResizeAnkerNach: (indexwechsel: boolean, stabilisieren: boolean) => void;
}) {
  const ankerPositionRef = useRef<ScrollPosition>({ index: 0, offsetInItem: 0 });
  function meldeStand(benutzerscrollen = false) {
    const container = containerRef.current;
    // Der Listener wird auch bei einer neuen Klappliste neu eingerichtet.
    // Bis zur endgültigen Platzierung keinen Zwischenstand veröffentlichen.
    if (!container || springeAktivRef.current) return;
    benutzerscrollen &&= !resizeVorgangRef.current?.istGueltig();
    if (!benutzerscrollen) eigeneScrollPositionRef.current = container.scrollTop;
    const zeilen = leseZeilen();
    const messgrundlage = { ...aktuell.current, leisteHoehe: leisteHoeheRef.current };
    const stand = messeScrollStand(container, zeilen, messgrundlage, benutzerscrollen);
    aktuell.current.onScrollStandGeaendert(stand);
    if (resizeVorgangRef.current?.istGueltig()) return;
    if (meldePosition(container, zeilen)) fuehreResizeAnkerNach(false, true);
  }
  function meldePosition(
    container: HTMLDivElement,
    zeilen: ScrollStand['zeilen'],
    nurBeiAenderung = false,
  ) {
    const offset = Math.max(
      0,
      container.scrollTop - SCROLL_MARGIN + aktuell.current.effektiveLeisteHoehe,
    );
    const erste =
      zeilen.find((zeile) => zeile.start + zeile.size > offset) ?? zeilen[zeilen.length - 1];
    if (!erste) return false;
    const position = {
      index: erste.index,
      offsetInItem: container.scrollTop - SCROLL_MARGIN - erste.start,
    };
    if (
      nurBeiAenderung &&
      ankerPositionRef.current.index === position.index &&
      ankerPositionRef.current.offsetInItem === position.offsetInItem
    )
      return true;
    ankerPositionRef.current = position;
    aktuell.current.onPositionGeaendert(position);
    return true;
  }
  const meldeStandRef = useRef(meldeStand);
  useLayoutEffect(() => {
    meldeStandRef.current = meldeStand;
  });
  return { meldeStandRef, meldePosition };
}
