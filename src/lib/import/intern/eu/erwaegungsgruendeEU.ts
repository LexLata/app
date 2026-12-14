// erwaegungsgruendeEU.ts
// Zentrale Entscheidung und reine Extraktion der ergänzenden Erwägungsgründe.
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { GesammelteNorm } from '@/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index';
import { extrahiereFormexZip } from './formexZip';
import { leseErwaegungsgruende } from './formexParser';
/** Der Bestand ändert den Bedarf nicht; er bestimmt erst die App-Fehlerbehandlung. */
export function brauchtEuOriginal(
  fassung: EuFassung,
  konsolidiert: boolean,
  normen: GesammelteNorm[],
): boolean {
  return (
    fassung === 'konsolidiert-mit-erwaegungsgruenden' &&
    konsolidiert &&
    !normen.some((norm) => norm.type === 'gliederung' && norm.bez === 'Erwägungsgründe')
  );
}
/**
 * Liest nur die Ergänzung, ohne Anforderungen an weitere Normen des Originals.
 * Fehler: Original nicht lesbar oder ohne Haupttext mit Artikeln.
 * Leere `normen`: Original lesbar mit Artikeln, aber ohne `CONSID` in der Präambel; es enthält
 * nachweislich keine Erwägungsgründe, die Kombination ist regulär nicht verfügbar.
 */
export function extrahiereEuErwaegungsgruende(
  zip: Uint8Array,
): { normen: GesammelteNorm[] } | { fehler: ImportFehler } {
  const archiv = extrahiereFormexZip(zip);
  if ('fehler' in archiv)
    return { fehler: { grund: archiv.grund ?? 'entpacken', meldung: archiv.fehler } };
  const doc = new DOMParser().parseFromString(archiv.hauptdatei, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length)
    return { fehler: { grund: 'format' as const, meldung: 'Ungültiges Formex-Original.' } };
  const mitArtikeln = Array.from(doc.getElementsByTagName('ENACTING.TERMS')).some(
    (e) => e.getElementsByTagName('ARTICLE').length > 0,
  );
  if (!mitArtikeln)
    return {
      fehler: { grund: 'format' as const, meldung: 'Keine Artikel im Formex-Original gefunden.' },
    };
  return { normen: leseErwaegungsgruende(doc) };
}
