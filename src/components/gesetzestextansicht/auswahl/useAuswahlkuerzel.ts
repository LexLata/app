// useAuswahlkuerzel.ts
//
// Hardwarekürzel für die direkten Markierungsaktionen der sichtbaren
// Auswahlleiste (mobil: Cmd/Strg+U, Cmd/Strg+Shift+U). Ein Kürzel wirkt genau
// wie das entsprechende Leistensymbol: derselbe Handler mit dem beim Anzeigen
// erfassten Auswahlkontext, danach wird die Leiste ausgeblendet. Ohne sichtbare
// Leiste, ohne angebundene Aktion oder bei unbekannter Taste bleibt das
// Ereignis unberührt. Gehaltene Tasten werden beansprucht, lösen aber nichts aus.

import { useEffect, useEffectEvent } from 'react';

type Auswahlkuerzelaktion = 'unterstreichung' | 'hervorhebung' | 'kommentar' | 'verweismarkierung';

interface Optionen {
  /** Die Auswahlleiste ist sichtbar (gültige fachliche Textauswahl erfasst). */
  leisteSichtbar: boolean;
  /** Freigabe: ordnet ein Tastenereignis einer Aktion zu; fehlt = kein Kürzel. */
  erkenne?: (ereignis: KeyboardEvent) => Auswahlkuerzelaktion | null;
  /** Dieselben Handler wie die Leistensymbole U und H; fehlend = nicht angebunden. */
  aktionen: Partial<Record<Auswahlkuerzelaktion, () => void>>;
  /** Abschluss wie nach einem Leistensymbol (Leiste ausblenden). */
  onAusgefuehrt: () => void;
}

export function useAuswahlkuerzel({ leisteSichtbar, erkenne, aktionen, onAusgefuehrt }: Optionen) {
  const behandle = useEffectEvent((ereignis: KeyboardEvent) => {
    if (!erkenne) return;
    const art = erkenne(ereignis);
    if (!leisteSichtbar && art !== 'kommentar' && art !== 'verweismarkierung') return;
    const aktion = art && aktionen[art];
    if (!aktion) return;
    ereignis.preventDefault();
    if (ereignis.repeat) return;
    aktion();
    onAusgefuehrt();
  });

  const aktiv = !!erkenne;
  useEffect(() => {
    if (!aktiv) return;
    const listener = (ereignis: KeyboardEvent) => behandle(ereignis);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [aktiv]);
}
