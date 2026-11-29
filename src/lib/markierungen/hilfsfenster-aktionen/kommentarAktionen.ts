// Verbindet die Kommentarbearbeitung mit dem Abschluss im Hilfsfenster.
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  bearbeiteKommentar,
  type KommentarBefund,
} from '@/lib/markierungen/intern/eintragsbearbeitung/eintragsbearbeitung.index';
import type { KommentarKontext } from './markierungen.hilfsfensterKontext';
import { schliesseHilfsfensterSpeicherungAb } from './speicherAbschluss';
import type { MarkierungsSpeicherAbschluss } from './markierungsUebertragung';

export type SpeichernErgebnisKommentar = KommentarBefund | MarkierungsSpeicherAbschluss;

/** Speichert und wartet bei einer Änderung auf die bestätigte Historienübernahme. */
export async function speichereKommentar(
  { gesetz, ausgangsstelle, auswahl, bearbeiten, openerLabel }: KommentarKontext,
  ladeGesetz: GesetzLader,
  kommentarTextRoh: string,
  textbezug: boolean,
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<SpeichernErgebnisKommentar> {
  const befund = await bearbeiteKommentar(
    { gesetz, ausgangsstelle, auswahl, bearbeiten },
    ladeGesetz,
    kommentarTextRoh,
    textbezug,
    meldungEmpfangen,
  );
  return schliesseHilfsfensterSpeicherungAb(befund, openerLabel, signal);
}
