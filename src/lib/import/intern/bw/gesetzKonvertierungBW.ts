// gesetzKonvertierungBW.ts
// Konvertiert die HTML-Gesamtausgabe und meldet den Beginn des Parsens.
import { importiereGesetzHTMLBW, LANDESRECHT_BW_QUELLE } from './HTMLImporterBW';
import type { ImportFortschritt } from '@/lib/import/intern/importvertrag.types';

export function parseGeladenesGesetz(
  gesamtausgabeHTML: string,
  kurztitel: string,
  fortschritt?: (f: ImportFortschritt) => void,
) {
  fortschritt?.({ phase: 'parsen', meldung: 'HTML wird importiert …' });
  return importiereGesetzHTMLBW(gesamtausgabeHTML, LANDESRECHT_BW_QUELLE, true, kurztitel);
}
