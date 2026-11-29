// Eingaben und Sammelergebnis für Importe aus den Gesetzesquellen.

import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';

/** Eingabe für Bund/BW; EU und mitgelieferte GesetzesXML-Dateien benötigen CELEX oder Dateiname als abrufkennung. */
export type GesetzImportEingabe = string | { kurztitel: string; abrufkennung: string };

export interface GesetzImportErgebnis {
  erfolgreiche: GesetzDarstellung[];
  fehlgeschlagene: { kurztitel: string; fehler: ImportFehler }[];
}
