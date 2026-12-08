// speicherbarkeit.ts
// Bewertung des aktiven Elements für Lesezeichen und Favoriten: eindeutig speicherbare Norm
// mit voller Bezeichnung oder Grund, warum das Element nicht gespeichert werden kann.
import type {
  DarstellungsElement,
  GesetzDarstellung,
  Gesetzesreferenz,
} from '@/lib/domain/gesetz/gesetzTypes';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  pruefeKurzform,
  vollstaendigeBezeichnung,
  type KurzformPruefung,
} from '@/lib/domain/norm/norm.index';

export type Speicherbarkeit =
  { speicherbar: true; gesetz: Gesetzesreferenz; bezeichnung: string } | NichtSpeicherbaresElement;

export type NichtSpeicherbaresElement =
  | { speicherbar: false; gesetz: Gesetzesreferenz; grund: 'ueberschrift' }
  | {
      speicherbar: false;
      gesetz: Gesetzesreferenz;
      grund: 'kurzform';
      /** Volle Bezeichnung des aktiven Elements für die Meldung. */
      bezeichnung: string;
      pruefung: Extract<KurzformPruefung, { ok: false }>;
    };

export function pruefeSpeicherbarkeit(
  gesetz: GesetzDarstellung,
  el: DarstellungsElement,
): Speicherbarkeit | null {
  const referenz = referenzVon(gesetz);
  if (el.typ !== 'norm') return { speicherbar: false, gesetz: referenz, grund: 'ueberschrift' };
  const pruefung = pruefeKurzform(gesetz, el);
  if (!pruefung) return null;
  const bezeichnung = vollstaendigeBezeichnung(gesetz, el.data.xmlId) ?? el.data.bezeichnung;
  return pruefung.ok
    ? { speicherbar: true, gesetz: referenz, bezeichnung }
    : { speicherbar: false, gesetz: referenz, grund: 'kurzform', bezeichnung, pruefung };
}
