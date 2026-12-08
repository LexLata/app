// Gemeinsamer Vertrag für plattformspezifische Bestände beim Datei-Import und Export.
import type { Plattformart } from '@/lib/plattform/plattformart';

const PLATTFORM_NACH_BESTAND: ReadonlyMap<string, Plattformart> = new Map([
  ['gesetzeskurzbefehle', 'desktop'],
  ['ausgewaehlteGesetze', 'mobile'],
]);

/** Gibt die exklusive Plattformart an. Gemeinsame Bestände haben keine Vorgabe. */
export function plattformFuerAustauschbestand(bestand: string): Plattformart | undefined {
  return PLATTFORM_NACH_BESTAND.get(bestand);
}

/** Gemeinsame Bestände stehen auf beiden Plattformarten zur Verfügung. */
export function unterstuetztAustauschbestand(bestand: string, plattform: Plattformart): boolean {
  const benoetigtePlattform = plattformFuerAustauschbestand(bestand);
  return benoetigtePlattform === undefined || plattform === benoetigtePlattform;
}
