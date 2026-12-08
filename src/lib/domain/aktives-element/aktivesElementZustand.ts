// aktivesElementZustand.ts
// Flüchtiger fensterlokaler Stand der aktiven, eindeutig speicherbaren Norm; ist das aktive
// Element nicht speicherbar, hält er dessen Bewertung für Hinweise beim Speichern.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { NichtSpeicherbaresElement, Speicherbarkeit } from './speicherbarkeit';
export interface SpeicherbareNorm {
  gesetz: Gesetzesreferenz;
  bezeichnung: string;
  istFavorit: boolean;
}
let snapshot: SpeicherbareNorm | null = null;
let nichtSpeicherbar: NichtSpeicherbaresElement | null = null;
const abonnenten = new Set<() => void>();
export function liesSpeicherbareNorm() {
  return snapshot;
}
export function schreibeSpeicherbareNorm(
  wert: SpeicherbareNorm | null,
  nichtSpeicherbaresElement: NichtSpeicherbaresElement | null = null,
) {
  nichtSpeicherbar =
    !wert && nichtSpeicherbaresElement
      ? { ...nichtSpeicherbaresElement, gesetz: referenzVon(nichtSpeicherbaresElement.gesetz) }
      : null;
  if (
    snapshot === wert ||
    (snapshot &&
      wert &&
      istGleichesGesetz(snapshot.gesetz, wert.gesetz) &&
      snapshot.bezeichnung === wert.bezeichnung &&
      snapshot.istFavorit === wert.istFavorit)
  )
    return;
  snapshot = wert ? { ...wert, gesetz: referenzVon(wert.gesetz) } : null;
  abonnenten.forEach((melden) => melden());
}
export function abonniereSpeicherbareNorm(melden: () => void) {
  abonnenten.add(melden);
  return () => {
    abonnenten.delete(melden);
  };
}

export function liesAktivesElement(angezeigt: Gesetzesreferenz): Speicherbarkeit | null {
  if (snapshot)
    return istGleichesGesetz(snapshot.gesetz, angezeigt)
      ? { speicherbar: true, gesetz: snapshot.gesetz, bezeichnung: snapshot.bezeichnung }
      : null;
  return nichtSpeicherbar && istGleichesGesetz(nichtSpeicherbar.gesetz, angezeigt)
    ? nichtSpeicherbar
    : null;
}
