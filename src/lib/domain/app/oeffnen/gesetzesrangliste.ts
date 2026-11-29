// gesetzesrangliste.ts
// Gesetzesrangliste: redaktionell festgelegte Liste wichtiger Gesetze als vollständige
// Gesetzesreferenzen; Arrayposition = Rang.
import rangliste from './gesetzesrangliste.json';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  liesPflichtNormgeber,
} from '@/lib/domain/gesetz/gesetzesreferenz';

/** Rang je Gesetzesreferenz-Schlüssel; ungültige oder doppelte Einträge werfen. */
export function bildeGesetzesrangliste(eintraege: unknown): ReadonlyMap<string, number> {
  if (!Array.isArray(eintraege)) throw new Error('Gesetzesrangliste muss ein Array sein.');
  const rang = new Map<string, number>();
  eintraege.forEach((wert: unknown, i) => {
    const objekt = typeof wert === 'object' && wert !== null ? wert : {};
    const kurztitel = 'kurztitel' in objekt ? objekt.kurztitel : undefined;
    const normgeber = 'normgeber' in objekt ? objekt.normgeber : undefined;
    if (typeof kurztitel !== 'string' || !kurztitel.trim())
      throw new Error(`Gesetzesrangliste: Eintrag ${i + 1} ohne Kurztitel.`);
    const schluessel = gesetzesreferenzSchluessel({
      kurztitel,
      normgeber: liesPflichtNormgeber(typeof normgeber === 'string' ? normgeber : undefined),
    });
    if (rang.has(schluessel))
      throw new Error(`Gesetzesrangliste: doppelte Referenz ${kurztitel} (${String(normgeber)}).`);
    rang.set(schluessel, i);
  });
  return rang;
}

const RANG = bildeGesetzesrangliste(rangliste);

/** Referenzschlüssel der Gesetzesrangliste in Rangfolge. */
export const RANGLISTENREFERENZEN: readonly string[] = [...RANG.keys()];

/** Rang der Referenz; nicht in der Rangliste enthaltene teilen sich einen gemeinsamen Nachrang. */
export function gesetzesrang(referenz: Gesetzesreferenz): number {
  return RANG.get(gesetzesreferenzSchluessel(referenz)) ?? RANG.size;
}
