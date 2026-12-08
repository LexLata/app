// Verbindet die Kommentarbearbeitung mit dem Abschluss im Hilfsfenster.
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  bearbeiteKommentar,
  type KommentarBefund,
} from '@/lib/markierungen/intern/eintragsbearbeitung/eintragsbearbeitung.index';
import type { KommentarKontext, KommentarAnfrage } from './markierungen.hilfsfensterKontext';
import {
  schliesseMarkierungsspeicherungAb,
  type DirekteHistorienuebernahme,
} from './speicherAbschluss';
import type { MarkierungsSpeicherAbschluss } from './markierungsUebertragung';

export type SpeichernErgebnisKommentar = KommentarBefund | MarkierungsSpeicherAbschluss;

/** Speichert gemeinsam; Desktop bestätigt per Fensterübertragung,
 *  Mobile übernimmt die bestätigte Aktion synchron und ohne Fenstertransport. */
export async function speichereKommentar(
  kontext: KommentarKontext,
  ladeGesetz: GesetzLader,
  kommentarTextRoh: string,
  textbezug: boolean,
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<SpeichernErgebnisKommentar>;
export async function speichereKommentar(
  kontext: KommentarAnfrage & DirekteHistorienuebernahme,
  ladeGesetz: GesetzLader,
  kommentarTextRoh: string,
  textbezug: boolean,
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<KommentarBefund | { art: 'erfolg' }>;
export async function speichereKommentar(
  kontext: KommentarKontext | (KommentarAnfrage & DirekteHistorienuebernahme),
  ladeGesetz: GesetzLader,
  kommentarTextRoh: string,
  textbezug: boolean,
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<SpeichernErgebnisKommentar> {
  const { gesetz, ausgangsstelle, auswahl, bearbeiten } = kontext;
  const befund = await bearbeiteKommentar(
    { gesetz, ausgangsstelle, auswahl, bearbeiten },
    ladeGesetz,
    kommentarTextRoh,
    textbezug,
    meldungEmpfangen,
  );
  return schliesseMarkierungsspeicherungAb(befund, kontext, signal);
}
