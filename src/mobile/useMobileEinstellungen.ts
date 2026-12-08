// useMobileEinstellungen.ts
//
// Bestätigte mobile Seitenleisten- und Tastatureinstellungen sowie die gemeinsamen
// Markierungseinstellungen (Farbe, deaktivieren) zum Lesen. Geändert werden sie
// über das mobile Einstellungsoverlay (useMobileEinstellungsbearbeitung).

import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import { useMarkierungsfarbe } from '@/hooks/einstellungen/useMarkierungsfarbe';
import { useMarkierungenDeaktiviert } from '@/hooks/einstellungen/useMarkierungenDeaktiviert';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import type { MobileGeraeteklasse } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { wirksamerTastaturModus } from './mobileTastaturModus';

export function useMobileEinstellungen(geraeteklasse: MobileGeraeteklasse | null) {
  const [seitenleistenGroesse] = useEinstellung(einstellungen.seitenleistenGroesse);
  const [seitenleisteLinks] = useEinstellung(einstellungen.seitenleisteLinks);
  const [gespeicherterTastaturModus] = useEinstellung(einstellungen.tastaturModus);
  const tastaturModus = wirksamerTastaturModus(gespeicherterTastaturModus, geraeteklasse);

  // Gemeinsame Markierungseinstellungen (wie Desktop) mit bestätigten Werten.
  // useMarkierungsfarbe spiegelt die Farbe zugleich in das CSS-Datenattribut.
  const { markierungenDeaktiviert } = useMarkierungenDeaktiviert();
  const { markierungsfarbe } = useMarkierungsfarbe();

  return {
    markierungenDeaktiviert,
    markierungsfarbe,
    seitenleistenGroesse,
    seitenleisteLinks,
    tastaturModus,
  };
}
