// Liest das Intervall für die automatische Gesetzesaktualisierung und liefert die Wartezeiten.
// Bearbeitet wird es über useEinstellungsbearbeitung.
import {
  einstellungen,
  type AutoAktualisierungsIntervall,
} from '@/lib/einstellungen/einstellungen.index';

/** Millisekunden je Intervall-Einstellung – 'nie' hat keinen sinnvollen
 *  Wert, wird von useHintergrundAktualisierung.ts vorher separat abgefangen. */
export const INTERVALL_MS: Record<Exclude<AutoAktualisierungsIntervall, 'nie'>, number> = {
  taeglich: 24 * 60 * 60 * 1000,
  woechentlich: 7 * 24 * 60 * 60 * 1000,
  zweiwoechentlich: 14 * 24 * 60 * 60 * 1000,
};

export const leseAutoAktualisierungsIntervall = einstellungen.autoAktualisierungsIntervall.lese;
