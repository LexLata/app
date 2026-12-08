// Sperre gegen doppeltes Löschen aus der Gesetzesübersicht beider Apps.
import { useCallback, useRef, useState } from 'react';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

/**
 * Führt höchstens einen Löschvorgang der Ansicht zugleich aus. `loesche` liefert false ohne
 * Wirkung, solange einer läuft, sonst nach dessen Ende true; Ablehnungen von `loeschen` reicht
 * es weiter. `loescht` dient der Sperre der Aktionen, `laeuft()` gilt schon vor dem Rendern.
 */
export function useGesetzLoeschung(loeschen: (referenz: Gesetzesreferenz) => Promise<unknown>) {
  const laufend = useRef(false);
  const [loescht, setLoescht] = useState(false);

  const loesche = useCallback(
    async (referenz: Gesetzesreferenz): Promise<boolean> => {
      if (laufend.current) return false;
      laufend.current = true;
      setLoescht(true);
      try {
        await loeschen(referenz);
        return true;
      } finally {
        laufend.current = false;
        setLoescht(false);
      }
    },
    [loeschen],
  );

  return { loescht, loesche, laeuft: () => laufend.current };
}
