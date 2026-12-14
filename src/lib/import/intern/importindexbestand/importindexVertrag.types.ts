// importindexVertrag.types.ts
// Gemeinsame reine Typen ohne Rückabhängigkeit auf Laufzeitimplementierungen.
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { ImportindexSucheEintrag } from '@/lib/domain/importindex/importindexSucheEintrag';
export type { ImportindexSucheEintrag } from '@/lib/domain/importindex/importindexSucheEintrag';

export type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
export type ImportindexErstellungErgebnis =
  { erfolg: true; anzahl: number } | { erfolg: false; fehler: string };

export type ReferenzQuelle = ImportindexKategorie;
export interface VerzeichnisFehler {
  quelle: ReferenzQuelle;
  meldung: string;
}
export interface VerzeichnisErgebnis {
  eintraege: ImportindexSucheEintrag[];
  fehler: VerzeichnisFehler[];
}

export type ImportindexHerkunft = 'standard' | 'nutzer' | 'datenbank';
