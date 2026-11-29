// Meldet bestätigte Änderungen einer nichtamtlicheTitelXML einzeln an angemeldete Empfänger.
import {
  erfasseAktionsFolgelauf,
  type AktionsMeldungEmpfaenger,
} from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { alsFehler } from '@/lib/utils/fehler';

type TitelSubscriber = (
  gesetz: Gesetzesreferenz,
  vorgang?: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
) => void | Promise<void>;
const titelSubscriber = new Set<TitelSubscriber>();

/** Meldet eine Funktion an, die aufgerufen wird, sobald eine
 *  nichtamtlicheTitel-Datei für ein Gesetz geschrieben oder nach vollständiger
 *  Sicherung entfernt wurde (siehe
 *  meldeNichtamtlicheTitelGeschrieben, EINZIGER Aufrufort in
 *  nichtamtlicheTitelSpeicher.ts). Gibt eine Abmeldefunktion zurück. */
export function beiNichtamtlicheTitelGeschrieben(fn: TitelSubscriber): () => void {
  titelSubscriber.add(fn);
  return () => titelSubscriber.delete(fn);
}

/** Benachrichtigt alle über beiNichtamtlicheTitelGeschrieben angemeldeten
 *  Subscriber nach Schreiben oder bestätigter Archivierung. Der bestehende
 *  Funktionsname bleibt für beide Änderungen erhalten. Ermöglicht
 *  nichtamtlicheTitelSpeicher.ts, eine Prüfung in
 *  markierungen anzustoßen, ohne markierungen selbst zu importieren –
 *  markierungen meldet sich stattdessen hier als Abonnent an (siehe
 *  markierungskonflikteSpeicher.ts). */
export function meldeNichtamtlicheTitelGeschrieben(
  gesetz: Gesetzesreferenz,
  vorgang?: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): void {
  for (const fn of titelSubscriber) {
    try {
      const lauf = meldungEmpfangen
        ? fn(gesetz, vorgang, meldungEmpfangen)
        : vorgang === undefined
          ? fn(gesetz)
          : fn(gesetz, vorgang);
      if (lauf) {
        erfasseAktionsFolgelauf(meldungEmpfangen, lauf);
        void lauf.catch((fehler) =>
          console.error('Benachrichtigung nach Titeländerung fehlgeschlagen:', fehler),
        );
      }
    } catch (fehler) {
      console.error('Benachrichtigung nach Titeländerung fehlgeschlagen:', fehler);
      if (meldungEmpfangen)
        erfasseAktionsFolgelauf(meldungEmpfangen, Promise.reject(alsFehler(fehler)));
    }
  }
}
