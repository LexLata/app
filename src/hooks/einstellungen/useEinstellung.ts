// Bindet einen typisierten Einstellungszugriff an React-Zustand und einen aktuellen Ref.
import { useEffect, useRef, useState } from 'react';
import type { Einstellung } from '@/lib/einstellungen/einstellungen.index';

export function useEinstellung<T>(einstellung: Einstellung<T>) {
  const [wert, setWertState] = useState(einstellung.lese);
  const wertRef = useRef(wert);

  useEffect(
    () =>
      einstellung.beobachte((neu) => {
        setWertState(neu);
        wertRef.current = neu;
      }),
    [einstellung],
  );

  /** Übernimmt den Wert; false, wenn er nicht gespeichert (und daher nicht gemeldet) wurde. */
  function setWert(neu: T): boolean {
    setWertState(neu);
    wertRef.current = neu;
    return einstellung.schreibe(neu);
  }

  return [wert, setWert, wertRef] as const;
}
