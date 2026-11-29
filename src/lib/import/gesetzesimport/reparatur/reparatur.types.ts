// Ergebniszustände einer Reparatur für eine konkrete Gesetzdatei.

import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzReparaturZiel, ImportFehler } from '@/lib/import/intern/importvertrag.types';

/** Tatsächlich erreichter Zustand eines einzelnen Reparaturziels. */
export type GesetzReparaturErgebnis =
  | {
      status: 'repariert' | 'bereits_gueltig';
      ziel: GesetzReparaturZiel;
      gesetz: GesetzDarstellung;
    }
  | {
      status: 'archiviert' | 'gesichert_aber_nicht_entfernt';
      ziel: GesetzReparaturZiel;
      sicherungspfad: string;
    }
  | { status: 'fehlt' | 'leer'; ziel: GesetzReparaturZiel }
  | {
      status: 'beschaeftigt' | 'verbindungsfehler' | 'fehler';
      ziel: GesetzReparaturZiel;
      fehler: ImportFehler;
    }
  | { status: 'unlesbar' | 'sicherung_fehlgeschlagen'; ziel: GesetzReparaturZiel; fehler: string };
