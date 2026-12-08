// useMobileTrefferlistenBedienung.ts
// Gemeinsame Hardwaretastatur-Bedienung mobiler Trefferlisten (MobileSuchtrefferListe):
// ↑/↓ verschieben die Markierung innerhalb der angezeigten Treffer und scrollen mit,
// Enter öffnet. Wirkt aus dem Suchfeld, ohne Fokus und aus einer fokussierten
// Trefferzeile; dort geht die Bewegung von der fokussierten Zeile aus und der Fokus
// wandert mit. Andere fokussierte Bedienelemente behalten ihre Tastaturereignisse.
import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { MobileTrefferlistenaktion } from '@/mobile/tastenkuerzel/mobileTastenkuerzel';

export function useMobileTrefferlistenBedienung({
  aktiv,
  inputRef,
  suchfeldHatVorrang = false,
  viewportRef,
  trefferzahl,
  markierterIndex,
  erkenneAktion,
  markiere,
  oeffne,
}: {
  /** Nur die oberste bedienbare Ebene reagiert. */
  aktiv: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Bei fokussierter Suche native Texteingabe und -bearbeitung erlauben. */
  suchfeldHatVorrang?: boolean;
  /** Scrollbereich der Trefferliste; Zeilen tragen ihren Index als data-idx. */
  viewportRef: RefObject<HTMLDivElement | null>;
  /** Anzahl der angezeigten, per Tastatur erreichbaren Treffer. */
  trefferzahl: number;
  /** Markierter Treffer; -1, wenn keiner markiert ist. */
  markierterIndex: number;
  erkenneAktion: (e: KeyboardEvent) => MobileTrefferlistenaktion | null;
  markiere: (index: number) => void;
  /** Öffnet den Treffer am Index (fokussierte, sonst markierte Zeile; -1: keine Markierung). */
  oeffne: (index: number) => void;
}) {
  const bediene = useEffectEvent((e: KeyboardEvent) => {
    if (!aktiv || e.defaultPrevented || e.isComposing || e.key === 'Process') return;
    const viewport = viewportRef.current;
    const fokus = document.activeElement;
    const suchfeldFokussiert = fokus !== null && fokus === inputRef.current;
    if (suchfeldFokussiert && suchfeldHatVorrang) return;
    const fokusInListe =
      fokus instanceof HTMLElement && fokus.hasAttribute('data-idx') && !!viewport?.contains(fokus);
    const dialogFokussiert = fokus === viewport?.closest('[role="dialog"]');
    if (
      !suchfeldFokussiert &&
      fokus !== document.body &&
      fokus !== null &&
      !fokusInListe &&
      !dialogFokussiert
    )
      return;
    const aktion = erkenneAktion(e);
    if (!aktion || trefferzahl === 0) return;
    e.preventDefault();
    const ausgang = fokusInListe ? Number(fokus.dataset.idx ?? markierterIndex) : markierterIndex;
    if (aktion === 'oeffnen') {
      if (!e.repeat) oeffne(ausgang);
      return;
    }
    const richtung = aktion === 'vorherige' ? -1 : 1;
    const index = Math.max(0, Math.min(ausgang + richtung, trefferzahl - 1));
    markiere(index);
    const zeile = viewport?.querySelector<HTMLElement>(`[data-idx="${index}"]`);
    if (fokusInListe) zeile?.focus({ preventScroll: true });
    zeile?.scrollIntoView?.({ block: 'nearest' });
  });

  useEffect(() => {
    if (!aktiv) return;
    const listener = (e: KeyboardEvent) => bediene(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [aktiv]);
}
