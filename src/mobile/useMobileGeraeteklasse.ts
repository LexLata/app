// Fragt die native Geräteklasse einmal für die Lebensdauer der App-Hülle ab.
import { useEffect, useRef, useState } from 'react';
import {
  rufeBefehl,
  type MobileGeraeteklasse,
} from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

/** Einmal je App-Hülle ermitteln. undefined steht für die laufende Abfrage, null für unbekannt. */
export function useMobileGeraeteklasse() {
  const [klasse, setKlasse] = useState<MobileGeraeteklasse | null>();
  const abfrage = useRef<Promise<MobileGeraeteklasse | null> | null>(null);
  useEffect(() => {
    abfrage.current ??= rufeBefehl('mobile_geraeteklasse_lesen');
    let aktiv = true;
    const setze = (wert: unknown) => {
      if (aktiv) setKlasse(wert === 'handy' || wert === 'tablet' ? wert : null);
    };
    void abfrage.current.then(setze, () => setze(null));
    return () => {
      aktiv = false;
    };
  }, []);
  return klasse;
}
