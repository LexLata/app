// React-Zustand für lokale Werte mit Speicherereignissen aus anderen Fenstern.
import { useEffect, useEffectEvent, useRef, useState } from 'react';

interface Optionen<T> {
  /** Wandelt den rohen (garantiert nicht-null) localStorage-String in T um.
   *  Standard: String-Passthrough (nur für T = string sinnvoll). */
  parse?: (roh: string) => T;
  /** Wandelt T zum Schreiben in localStorage in einen String um.
   *  Standard: String(wert). */
  serialisiere?: (wert: T) => string;
}

export function useLocalStorageState<T>(key: string, standardwert: T, optionen: Optionen<T> = {}) {
  const parse = optionen.parse ?? ((roh: string) => roh as unknown as T);
  const serialisiere = optionen.serialisiere ?? ((wert: T) => String(wert));

  const [wert, setWertState] = useState<T>(() => {
    try {
      const gespeichert = localStorage.getItem(key);
      return gespeichert === null ? standardwert : parse(gespeichert);
    } catch {
      return standardwert;
    }
  });
  const wertRef = useRef(wert);

  const aufStorageReagieren = useEffectEvent((e: StorageEvent) => {
    if (e.key !== key) return;
    const neu = e.newValue === null ? standardwert : parse(e.newValue);
    setWertState(neu);
    wertRef.current = neu;
  });
  useEffect(() => {
    const listener = (e: StorageEvent) => aufStorageReagieren(e);
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, [key]);

  function setWert(neu: T) {
    setWertState(neu);
    wertRef.current = neu;
    try {
      localStorage.setItem(key, serialisiere(neu));
    } catch {
      // Bei fehlendem Speicher bleibt der Wert für diese Sitzung gültig.
    }
  }

  return [wert, setWert, wertRef] as const;
}
