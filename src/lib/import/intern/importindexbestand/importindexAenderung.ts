// Erfolgreiche Schreibungen lokal melden und mit technischer Absenderkennung an andere Fenster senden.
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { sendeGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
export const importindexAbsender = crypto.randomUUID();
// Erfolgreiche Schreibungen melden; Lesen und unveränderter Abgleich bleiben stumm.
/** Metadatenänderungen (nur Q/N/Herkunft) melden inhaltGeaendert false. */
export interface ImportindexSchreibereignis {
  kategorie: ImportindexKategorie;
  inhaltGeaendert: boolean;
}
const empfaenger = new Set<(ereignis: ImportindexSchreibereignis) => void>();
const schreibstaende = new Map<ImportindexKategorie, number>();

/** Zählt erfolgreiche Schreibungen dieses Fensters je Kategorie seit Programmstart. */
export function importindexSchreibstand(kategorie: ImportindexKategorie): number {
  return schreibstaende.get(kategorie) ?? 0;
}

export function beiImportindexGeschrieben(
  empfangen: (ereignis: ImportindexSchreibereignis) => void,
): () => void {
  empfaenger.add(empfangen);
  return () => {
    empfaenger.delete(empfangen);
  };
}

export function meldeImportindexGeschrieben(
  kategorie: ImportindexKategorie,
  inhaltGeaendert = true,
): void {
  schreibstaende.set(kategorie, importindexSchreibstand(kategorie) + 1);
  const ereignis = { kategorie, inhaltGeaendert };
  void sendeGlobal('importindex-geaendert', { ...ereignis, absender: importindexAbsender }).catch(
    (fehler: unknown) =>
      console.error('Importindex-Änderung konnte nicht gesendet werden:', fehler),
  );
  for (const empfangen of empfaenger) {
    try {
      empfangen(ereignis);
    } catch (fehler) {
      console.error('Importindex-Schreibbenachrichtigung fehlgeschlagen:', fehler);
    }
  }
}
