// Adapter der Originalquelle gesetze-im-internet.de für den Cloud-Bundesquellenvertrag:
// bestehender ZIP-Download je Gesetz und amtliche TOC-Beschaffung des gemeinsamen Indexkerns.
import { ladeUndEntpackeVonGesetzeImInternet } from '@/lib/import/intern/bundquelle/bundquelle.index';
import { verarbeiteBundImportindex } from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import type { BundQuellenkontext, CloudBundQuelle } from './bundQuelle';

/** Öffnet nichts; Q beginnt je Abruf unmittelbar vor dem jeweiligen Download. */
export function oeffneAmtlicheBundQuelle({
  abrufen,
  signal,
  jetzt,
}: BundQuellenkontext): CloudBundQuelle {
  return {
    herkunft: { datenquelle: 'gesetze-im-internet', status: 'ausgewaehlt' },
    importindex: (auftrag) =>
      verarbeiteBundImportindex({ ...auftrag, abrufen: (url, init) => abrufen(url, init), signal }),
    original: async ({ abrufkennung, kurztitel }) => {
      const abrufbeginn = jetzt();
      const quelle = await ladeUndEntpackeVonGesetzeImInternet(
        abrufkennung,
        kurztitel,
        'ZIP-Abruf fehlgeschlagen.',
        undefined,
        signal,
        abrufen,
      );
      signal?.throwIfAborted();
      if (quelle.fehler !== undefined) throw new Error(quelle.fehler);
      return { xml: quelle.xmlString, abrufbeginn };
    },
    schliessen: async () => {},
  };
}
