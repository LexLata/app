// Plattformart der App: Desktop oder Mobile einschließlich Handy und Tablet.
import { plattformFallsBekannt } from './tauriHelpers';

export type Plattformart = 'desktop' | 'mobile';

/** Leitet die Plattformart aus der tatsächlich laufenden App ab. */
export function aktuellePlattformart(): Plattformart {
  const plattform = plattformFallsBekannt();
  return plattform === 'ios' || plattform === 'android' ? 'mobile' : 'desktop';
}
