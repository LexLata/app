// Zeilenstand der Aktualisierungsansicht je Gesetz und seine Ableitung aus Fortschrittsmeldungen.
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type {
  aktualisiereGesetze,
  AktualisierungsKategorie,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';

export interface Abbruch {
  angefordert: boolean;
  abbrechen: () => void;
}

export type Aktualisierungszeilenstand =
  | { kategorie: AktualisierungsKategorie }
  /** Regulär geprüft, keine geeignete Aktualisierung verfügbar. */
  | { keineUebernahme: true }
  | { fehler: string }
  | { uebersprungen: 'beschaeftigt' | 'fehlt' | 'geschuetzt' }
  | { laedt: LesbarerSuchverzeichniseintrag; abbruch?: Abbruch }
  | { abgebrochen: true };

type Fortschritt = Parameters<NonNullable<Parameters<typeof aktualisiereGesetze>[1]>>;

/** Zeilenstand nach einer Fortschrittsmeldung; undefined entfernt die Zeile. */
export function zeilenstandNachFortschritt(
  gesetz: LesbarerSuchverzeichniseintrag,
  status: Fortschritt[1],
  befund: Fortschritt[2],
): Aktualisierungszeilenstand | undefined {
  if (status === 'laden') return { laedt: gesetz };
  if (status === 'abgebrochen') return { abgebrochen: true };
  if (status === 'geschuetzt') return { uebersprungen: 'geschuetzt' };
  if (status === 'uebersprungen') return { uebersprungen: befund ? 'beschaeftigt' : 'fehlt' };
  if (befund && 'kategorie' in befund) return { kategorie: befund.kategorie };
  if (befund && 'keineUebernahme' in befund) return { keineUebernahme: true };
  if (befund) return { fehler: befund.meldung };
  return undefined;
}
