// Übergibt genau die von der Fachoperation bestätigte Historienaktion.
import { meldeMarkierungsaenderungNachBearbeitung } from '@/lib/markierungen/intern/anzeigeaenderung/anzeigeaenderung.index';
import type { MarkierungsAktion } from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import {
  schliesseGespeicherteMarkierungsAktionAb,
  type MarkierungsSpeicherAbschluss,
} from './markierungsUebertragung';

export type DirekteHistorienuebernahme = {
  /** Übernimmt eine bestätigte Aktion synchron und ohne Ausnahme in die lebende Historie. */
  uebernimmBestaetigteAktion: (aktion: MarkierungsAktion) => void;
};

export async function schliesseMarkierungsspeicherungAb<Befund extends { art: string }>(
  befund: Befund | { art: 'erfolg'; aktion: MarkierungsAktion },
  empfaenger: { openerLabel: string; ausKonfliktfenster?: true } | DirekteHistorienuebernahme,
  signal?: AbortSignal,
): Promise<Befund | MarkierungsSpeicherAbschluss> {
  if (!('aktion' in befund)) return befund;
  if ('uebernimmBestaetigteAktion' in empfaenger) {
    // Die Mutation ist bereits bestätigt: Auch bei abgelöster Oberfläche übernehmen.
    void meldeMarkierungsaenderungNachBearbeitung(befund.aktion.gesetz);
    empfaenger.uebernimmBestaetigteAktion(befund.aktion);
    return { art: 'erfolg' };
  }
  if (empfaenger.ausKonfliktfenster) {
    void meldeMarkierungsaenderungNachBearbeitung(befund.aktion.gesetz);
    return { art: 'erfolg' };
  }
  return schliesseGespeicherteMarkierungsAktionAb(befund.aktion, empfaenger.openerLabel, signal);
}
