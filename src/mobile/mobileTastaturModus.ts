// Wählt den Tastaturmodus und entscheidet, für welche Eingabearten er gilt.
import type { MobileTastaturModus } from '@/lib/einstellungen/einstellungen.index';
import type { MobileGeraeteklasse } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

import { kannGraphemeBearbeiten } from './tastaturTextBearbeiten';

export type MobileTastaturEingabeart =
  'oeffnen' | 'verweis' | 'kommentar' | 'volltextsuche' | 'sonstige';

/** Bestimmt den wirksamen Modus aus Plattformfähigkeit, gespeicherter Wahl und Geräteklasse. */
export function wirksamerTastaturModus(
  gespeichert: MobileTastaturModus | null,
  geraeteklasse: MobileGeraeteklasse | null,
): MobileTastaturModus {
  if (!kannGraphemeBearbeiten()) return 'system';
  return gespeichert ?? (geraeteklasse === 'handy' ? 'normeingaben' : 'system');
}

/** Gespeicherte Wahl zu einem im Einstellungsoverlay gewählten Modus: Der wirksame
 *  Gerätestandard gilt als keine eigene Wahl (null). */
export function tastaturModusWahl(
  gewaehlt: MobileTastaturModus,
  geraeteklasse: MobileGeraeteklasse | null,
): MobileTastaturModus | null {
  return gewaehlt === wirksamerTastaturModus(null, geraeteklasse) ? null : gewaehlt;
}

/** Entscheidet für eine Eingabeart anhand des wirksamen Modus. */
export function verwendetLexLataTastatur(
  modus: MobileTastaturModus,
  art: MobileTastaturEingabeart,
): boolean {
  if (art === 'sonstige' || modus === 'system') return false;
  return modus === 'lexlata' || art === 'oeffnen' || art === 'verweis';
}
