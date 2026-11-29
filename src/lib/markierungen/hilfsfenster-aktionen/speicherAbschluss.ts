// Startet die Historienübernahme für einen gespeicherten Markierungseintrag.
import type { MarkierungsAktion } from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import {
  schliesseGespeicherteMarkierungsAktionAb,
  type MarkierungsSpeicherAbschluss,
} from './markierungsUebertragung';

export async function schliesseHilfsfensterSpeicherungAb<Befund extends { art: string }>(
  befund: Befund | { art: 'erfolg'; aktion: MarkierungsAktion },
  empfaengerLabel: string,
  signal?: AbortSignal,
): Promise<Befund | MarkierungsSpeicherAbschluss> {
  if (!('aktion' in befund)) return befund;
  return schliesseGespeicherteMarkierungsAktionAb(befund.aktion, empfaengerLabel, signal);
}
