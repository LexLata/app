// Bindet die fachliche Schließentscheidung an dieselbe Overlay-Ebene.
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { pruefeMarkierungsSchliessentscheidung } from '@/hooks/markierungen/schliessschutz/schliessentscheidung/schliessentscheidung.index';

interface Schliessstand {
  abschlussSteuerung: {
    beschaeftigtRef: RefObject<boolean>;
    abschlussRef: RefObject<string>;
    montiertRef: RefObject<boolean>;
  };
  ausgangsPruefung: { warteAufAbschluss: () => Promise<void> };
  istGeaendert: boolean;
  speichernBeimSchliessen: () => Promise<boolean>;
  fehlerAnzeigen: (text: string) => void;
}

export function useMarkierungsOverlaySchliessen(
  stand: Schliessstand,
  schliessvorgangRef: RefObject<boolean>,
) {
  const [schliessvorgangAktiv, setSchliessvorgangAktiv] = useState(false);
  const standRef = useRef(stand);
  useLayoutEffect(() => {
    standRef.current = stand;
  });

  // Der Stack bindet eine offene Rückfrage an dieselbe Callback-Referenz.
  const entscheideSchliessen = useCallback(
    async (signal: AbortSignal) => {
      const { abschlussSteuerung, ausgangsPruefung } = standRef.current;
      if (abschlussSteuerung.beschaeftigtRef.current) return false;
      schliessvorgangRef.current = true;
      setSchliessvorgangAktiv(true);
      try {
        await ausgangsPruefung.warteAufAbschluss();
        if (abschlussSteuerung.abschlussRef.current === 'fertig') return !signal.aborted;
        return await pruefeMarkierungsSchliessentscheidung({
          istGeaendert: standRef.current.istGeaendert,
          speichern: () => standRef.current.speichernBeimSchliessen(),
          fehlerAnzeigen: (text) => standRef.current.fehlerAnzeigen(text),
          signal,
        });
      } finally {
        schliessvorgangRef.current = false;
        if (abschlussSteuerung.montiertRef.current) setSchliessvorgangAktiv(false);
      }
    },
    [schliessvorgangRef],
  );

  return { entscheideSchliessen, schliessvorgangAktiv };
}
