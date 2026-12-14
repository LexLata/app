// Erkannte Formate und Ergebnisse der Dateioperation im Datei-Import.

import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { NachbereitungBeiImport } from '@/lib/einstellungen/einstellungen.index';
import type { GesetzInfos } from '@/lib/domain/gesetz/gesetzInfos';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';

export type GesetzDateiFormat = 'bja-xml' | 'kanonisch-xml' | 'html-bw';

/** Nachbereitungsfehler melden ausgelassenen Satzaufbau einzelner Normen;
 * das sichere Importergebnis bleibt für Speicherung oder Konfliktentscheidung erhalten. */
export type GesetzDateiErgebnis =
  | {
      art: 'neu' | 'unveraendert';
      kurztitel: string;
      /** Bei neu: gespeicherte Kopfangaben, Grundlage der gezielten Prüfung. */
      gesetz?: GesetzInfos;
      nachbereitungsfehler?: string[];
    }
  | {
      art: 'konflikt';
      kurztitel: string;
      neuesXML: string;
      neuesGesetz: GesetzInfos;
      nachbereitungsfehler?: string[];
      bestehendeQuellabrufzeit?: Date;
      importierteQuellabrufzeit?: Date;
    }
  | { art: 'fehler'; fehler: ImportFehler };

export type GesetzDateiImport = (
  format: GesetzDateiFormat,
  inhalt: string,
  optionen?: {
    nachbereitungBeiImport?: NachbereitungBeiImport;
    /** Dateiweise Diagnosezustellung; keine Aussage über den Speichererfolg. */
    meldungEmpfangen?: AktionsMeldungEmpfaenger;
  },
) => Promise<GesetzDateiErgebnis>;
