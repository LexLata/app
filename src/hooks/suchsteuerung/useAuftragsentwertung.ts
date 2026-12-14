// useAuftragsentwertung.ts
// Gemeinsamer Entwertungsweg laufender Zielöffnungen einer Suchsitzung (Desktop und Mobile).
import { useEffectEvent, useLayoutEffect, useRef } from 'react';

/**
 * Ruft `entwerte` auf, sobald die Auftragskennung einer bestehenden Suchsitzung wechselt
 * (zulässiger Modus-/Bereichswechsel, Vorbelegung, Normalisierung) oder die Sitzung endet
 * (Kennung entfällt). Der Beginn einer Sitzung löst nichts aus.
 */
export function useAuftragsentwertung(auftrag: number | undefined, entwerte: () => void) {
  const bisher = useRef(auftrag);
  const melde = useEffectEvent(entwerte);
  useLayoutEffect(() => {
    const vorher = bisher.current;
    bisher.current = auftrag;
    if (vorher !== undefined && vorher !== auftrag) melde();
  }, [auftrag]);
}
