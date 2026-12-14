// Lädt die benötigte Ausgangsquelle und prüft die eindeutige Zuordnung vor dem Speichern.

import type { Ausgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type {
  GesetzDarstellung,
  Gesetzesreferenz,
  NormDarstellung,
  UeberschriftDarstellung,
} from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { findeElementZuBezeichnung } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';

/** Der gezielte Zugriff darf Ladefehler der benötigten Ausgangsquelle nicht
 * als fehlendes Gesetz behandeln und dadurch einen vorhandenen Elementstand löschen. */
export async function ladeGesetzeMitGepruefterAusgangsquelle(
  gesetz: Gesetzesreferenz,
  ladeGesetz: GesetzLader,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<GesetzDarstellung[]> {
  const ergebnis = await ladeGesetz(gesetz, meldungEmpfangen);
  if (ergebnis.status === 'nicht-lesbar')
    throw new Error(
      'Die Datei mit der Ausgangsstelle konnte nicht zuverlässig gelesen werden. Bitte beheben Sie den Ladefehler und versuchen Sie es erneut.',
    );
  return ergebnis.status === 'geladen' ? [ergebnis.gesetz] : [];
}

/** Derselbe gezielte Zugriff und strikte Maßstab wie beim Speichern; Ladefehler
 * werden weitergegeben und dürfen im Formular nicht als fehlende Stelle gelten. */
export async function istMarkierungsAusgangsstelleZuordenbar(
  kontext: { ausgangsstelle: Ausgangsstelle; gesetz: Gesetzesreferenz },
  ladeGesetz: GesetzLader,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<boolean> {
  const alle = await ladeGesetzeMitGepruefterAusgangsquelle(
    kontext.gesetz,
    ladeGesetz,
    meldungEmpfangen,
  );
  return !!findeMarkierungsAusgangselement(kontext, alle);
}

/** Verwendet denselben strikten Auflöser wie die Vorabprüfung. */
export function findeMarkierungsAusgangselement(
  kontext: { ausgangsstelle: Ausgangsstelle; gesetz: Gesetzesreferenz },
  alle: GesetzDarstellung[],
): NormDarstellung | UeberschriftDarstellung | undefined {
  const gesetz = alle.find((g) => istGleichesGesetz(g, kontext.gesetz));
  return gesetz ? findeElementZuBezeichnung(gesetz, kontext.ausgangsstelle) : undefined;
}
