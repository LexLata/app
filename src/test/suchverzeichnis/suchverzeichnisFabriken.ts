// Eingabe- und Trefferformen des Öffnen-Overlays für bestehende Verhaltensbeispiele.
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { leiteSuchverzeichniseintragAb } from '@/lib/domain/app/oeffnen/oeffnen.index';

export function alsSuchverzeichniseintrag(gesetz: GesetzDarstellung) {
  return leiteSuchverzeichniseintragAb(gesetz, { groesse: '1', aenderungszeit: '1' });
}
export function alsSuchverzeichniseintraege(gesetze: readonly GesetzDarstellung[]) {
  return gesetze.map(alsSuchverzeichniseintrag);
}
export function suchtrefferKopfangaben(gesetz: Gesetzesreferenz & { langtitel: string }) {
  return {
    gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
    langtitel: gesetz.langtitel,
  };
}

/** Die ersten 30 Referenzen der redaktionellen Rangliste (gesetzesrangliste.json), unabhängig
 * von der Implementierung abgeschrieben: füllen eine leere Eingabe ohne Importangebote. */
export const DREISSIG_RANGLISTENREFERENZEN: readonly Gesetzesreferenz[] = (
  [
    ['BGB', 'de-bund'],
    ['GG', 'de-bund'],
    ['StGB', 'de-bund'],
    ['ZPO', 'de-bund'],
    ['VwGO', 'de-bund'],
    ['StPO', 'de-bund'],
    ['HGB', 'de-bund'],
    ['VwVfG', 'de-bund'],
    ['EUV', 'eu'],
    ['AEUV', 'eu'],
    ['GVG', 'de-bund'],
    ['GRCh', 'eu'],
    ['BauGB', 'de-bund'],
    ['PolG', 'de-bw'],
    ['GemO', 'de-bw'],
    ['LBO', 'de-bw'],
    ['EGBGB', 'de-bund'],
    ['DSGVO', 'eu'],
    ['LV', 'de-bw'],
    ['BVerfGG', 'de-bund'],
    ['GmbHG', 'de-bund'],
    ['KSchG', 'de-bund'],
    ['OWiG', 'de-bund'],
    ['AGG', 'de-bund'],
    ['InsO', 'de-bund'],
    ['LVwVfG', 'de-bw'],
    ['Rom-I-VO', 'eu'],
    ['Rom-II-VO', 'eu'],
    ['BauNVO', 'de-bund'],
    ['FamFG', 'de-bund'],
  ] as const
).map(([kurztitel, normgeber]) => ({ kurztitel, normgeber }));

export function suchverzeichnisTestdatei(gesetze: readonly GesetzDarstellung[]) {
  return JSON.stringify({
    version: 1,
    abgeglichen: true,
    eintraege: alsSuchverzeichniseintraege(gesetze),
  });
}
