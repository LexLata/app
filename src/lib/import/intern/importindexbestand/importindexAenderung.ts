// Erfolgreiche Schreibungen lokal melden und mit technischer Absenderkennung an andere Fenster senden.
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { sendeGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
export const importindexAbsender = crypto.randomUUID();
// Erfolgreiche Schreibungen melden; Lesen und unveränderter Abgleich bleiben stumm.
const empfaenger = new Set<() => void>();
const schreibstaende = new Map<ImportindexKategorie, number>();

/** Zählt erfolgreiche Schreibungen dieses Fensters je Kategorie seit Programmstart. */
export function importindexSchreibstand(kategorie: ImportindexKategorie): number {
  return schreibstaende.get(kategorie) ?? 0;
}

export function beiImportindexGeschrieben(empfangen: () => void): () => void {
  empfaenger.add(empfangen);
  return () => {
    empfaenger.delete(empfangen);
  };
}

export function meldeImportindexGeschrieben(kategorie: ImportindexKategorie): void {
  schreibstaende.set(kategorie, importindexSchreibstand(kategorie) + 1);
  void sendeGlobal('importindex-geaendert', { kategorie, absender: importindexAbsender }).catch(
    (fehler: unknown) =>
      console.error('Importindex-Änderung konnte nicht gesendet werden:', fehler),
  );
  for (const empfangen of empfaenger) {
    try {
      empfangen();
    } catch (fehler) {
      console.error('Importindex-Schreibbenachrichtigung fehlgeschlagen:', fehler);
    }
  }
}
