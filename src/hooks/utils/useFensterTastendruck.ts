// Meldet jeden Tastendruck im Fenster an den jeweils aktuellen Handler (ein Listener je Einhängen).
import { useEffect, useEffectEvent } from 'react';

export function useFensterTastendruck(handler: (e: KeyboardEvent) => void) {
  const bediene = useEffectEvent(handler);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => bediene(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
