// Wählt und öffnet den Adapter der konfigurierten Bundes-Datenquelle für Gesetzes- und
// Importindexpflege; kein automatischer Fallback.
import type { BundDatenquelle, BundQuellenkontext, CloudBundQuelle } from './bundQuelle';
import { oeffneAmtlicheBundQuelle } from './bundQuelleAmtlich';
import { oeffneQuantlawBundQuelle } from './bundQuelleQuantlaw';

/** Öffnet die konfigurierte Bundes-Datenquelle; kein automatischer Fallback. */
export function oeffneCloudBundQuelle(
  datenquelle: BundDatenquelle,
  kontext: BundQuellenkontext,
): Promise<CloudBundQuelle> {
  return datenquelle === 'quantlaw'
    ? oeffneQuantlawBundQuelle(kontext)
    : Promise.resolve(oeffneAmtlicheBundQuelle(kontext));
}
