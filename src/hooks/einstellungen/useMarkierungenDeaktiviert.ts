// Bindet die Markierungseinstellung an die Oberfläche und hält sie für Tastaturaktionen aktuell.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useMarkierungenDeaktiviert() {
  const [markierungenDeaktiviert, setMarkierungenDeaktiviert, markierungenDeaktiviertRef] =
    useEinstellung(einstellungen.markierungenDeaktiviert);

  return { markierungenDeaktiviert, markierungenDeaktiviertRef, setMarkierungenDeaktiviert };
}

/** Banner-Hinweis, wenn ein Markierungs-Feature (⌘U/⇧⌘U/⌘K/⇧⌘K bzw. die
 *  jeweiligen Menüpunkte) trotz deaktivierter Markierungen versucht wird –
 *  gemeinsam genutzt von useMarkierungen.ts (Unterstreichen/Hervorheben)
 *  und useVerweismarkierungUndKommentarHilfsfenster.ts (Verweismarkierung/Kommentar), damit
 *  Text und Konfiguration (Typ, Auto-Dismiss) an nur einer Stelle gepflegt
 *  werden. Jeder Aufrufer entscheidet selbst, WANN er ruft (siehe dortige
 *  Kommentare) – z.B. nicht bei jedem Tastendruck ohne erkennbaren
 *  Nutzer-Vorsatz, um nicht bei versehentlichen Tastenkombinationen zu
 *  nerven. */
export async function zeigeMarkierungenDeaktiviertBanner(): Promise<void> {
  const { zeigeBanner } = await import('@/lib/banner/banner.index');
  zeigeBanner({
    art: 'bedienhinweis',
    text: 'Markierungen sind deaktiviert. Aktiviere sie in den Einstellungen, um Text zu markieren.',
    typ: 'warnung',
  });
}
