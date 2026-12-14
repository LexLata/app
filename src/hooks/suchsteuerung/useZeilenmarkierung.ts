// Gemeinsame Markierung einer Ergebnisliste der Suchansicht (Normmodus und Volltextmodus).
import { useState } from 'react';

/**
 * Hält die Markierung an der Zeilenkennung, nicht an der Position. Ohne eigene Wahl ist die
 * Vorauswahl markiert; entfällt die gewählte Zeile bei einer Listenaktualisierung oder ändert
 * sich `neubeginn` (etwa Suchtext oder Suchbereich), gilt wieder die Vorauswahl.
 */
export function useZeilenmarkierung(
  kennungen: readonly string[],
  {
    neubeginn,
    vorauswahl = 0,
  }: {
    neubeginn: string;
    /** Index der vorab markierten Zeile; -1 markiert nichts vorab. */
    vorauswahl?: number;
  },
) {
  const [gewaehlt, setGewaehlt] = useState<{ kennung?: string; neubeginn: string }>({
    neubeginn,
  });
  if (gewaehlt.neubeginn !== neubeginn) setGewaehlt({ neubeginn });
  function indexBei(stand: { kennung?: string; neubeginn: string }) {
    const kennung = stand.neubeginn === neubeginn ? stand.kennung : undefined;
    const index = kennung === undefined ? -1 : kennungen.indexOf(kennung);
    return index >= 0 ? index : vorauswahl < kennungen.length ? vorauswahl : -1;
  }
  const markierterIndex = indexBei(gewaehlt);
  // Entfällt die gewählte Zeile aus einer nicht leeren Liste, gilt die Markierung fortan der
  // Vorauswahl, auch wenn die Zeile später zurückkehrt. Eine leere Zwischenliste (etwa während
  // ein Index neu geladen wird) verwirft die Wahl nicht.
  if (
    gewaehlt.kennung !== undefined &&
    gewaehlt.neubeginn === neubeginn &&
    kennungen.length > 0 &&
    !kennungen.includes(gewaehlt.kennung)
  )
    setGewaehlt({ neubeginn, kennung: kennungen[vorauswahl] });

  function markiere(index: number) {
    const kennung = kennungen[index];
    if (kennung !== undefined) setGewaehlt({ kennung, neubeginn });
  }
  /** Bewegt die Markierung innerhalb der Liste um eine Zeile. */
  function verschiebe(richtung: -1 | 1) {
    if (!kennungen.length) return;
    // Funktional, damit mehrere Bewegungen vor dem nächsten Rendern aufeinander aufbauen.
    setGewaehlt((bisher) => ({
      neubeginn,
      kennung: kennungen[Math.max(0, Math.min(indexBei(bisher) + richtung, kennungen.length - 1))],
    }));
  }
  return { markierterIndex, markiere, verschiebe };
}
