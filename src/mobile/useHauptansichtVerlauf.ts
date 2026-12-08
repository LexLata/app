// useHauptansichtVerlauf.ts
//
// Bindet die mobile Hauptansicht an den fachlichen Verlauf: meldet die
// Sichtbarkeit der Textansicht (Lesefrist läuft nur sichtbar und unüberdeckt)
// und navigiert per Verlaufspfeilen über die gemeinsame Zielnavigation.

import { useEffectEvent, useLayoutEffect } from 'react';
import type { useVerlaufSteuerung } from '@/hooks/verlauf/verlauf.index';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';

export function useHauptansichtVerlauf(
  verlauf: ReturnType<typeof useVerlaufSteuerung>,
  oeffne: ReturnType<typeof useZielnavigation>['oeffne'],
  besitzer: string,
  textansichtAktiv: boolean,
) {
  const meldeVerlaufSichtbarkeit = useEffectEvent(() =>
    verlauf.verlaufSichtbarkeit(
      textansichtAktiv && document.visibilityState === 'visible' ? besitzer : null,
    ),
  );
  useLayoutEffect(() => {
    meldeVerlaufSichtbarkeit();
    const listener = () => meldeVerlaufSichtbarkeit();
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  }, [textansichtAktiv]);

  /** Verlaufspfeile: nur bei sichtbarer, unüberdeckter Textansicht. */
  return function navigiereImVerlauf(richtung: 'zurueck' | 'vorwaerts') {
    if (!textansichtAktiv || document.visibilityState !== 'visible') return;
    verlauf.verlaufNavigieren(
      besitzer,
      richtung,
      (ziel, melden, wiederholungBeginnen) =>
        oeffne({ ...ziel, ohneVerlauf: true }, { melden, wiederholungBeginnen }).abbrechen,
    );
  };
}
