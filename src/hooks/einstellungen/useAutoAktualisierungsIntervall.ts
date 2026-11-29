// Bindet das Intervall für die automatische Gesetzesaktualisierung an die Oberfläche und liefert die Wartezeiten.
import {
  einstellungen,
  type AutoAktualisierungsIntervall,
} from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useAutoAktualisierungsIntervall() {
  const [autoAktualisierungsIntervall, setAutoAktualisierungsIntervall] = useEinstellung(
    einstellungen.autoAktualisierungsIntervall,
  );

  return { autoAktualisierungsIntervall, setAutoAktualisierungsIntervall };
}

export type { AutoAktualisierungsIntervall } from '@/lib/einstellungen/einstellungen.index';
/** Millisekunden je Intervall-Einstellung – 'nie' hat keinen sinnvollen
 *  Wert, wird von useHintergrundAktualisierung.ts vorher separat abgefangen. */
export const INTERVALL_MS: Record<Exclude<AutoAktualisierungsIntervall, 'nie'>, number> = {
  taeglich: 24 * 60 * 60 * 1000,
  woechentlich: 7 * 24 * 60 * 60 * 1000,
  zweiwoechentlich: 14 * 24 * 60 * 60 * 1000,
};

export const leseAutoAktualisierungsIntervall = einstellungen.autoAktualisierungsIntervall.lese;
