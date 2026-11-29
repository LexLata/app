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

  function setWert(neu: T) {
    setWertState(neu);
    wertRef.current = neu;
    einstellung.schreibe(neu);
  }

  return [wert, setWert, wertRef] as const;
}
