// zuletztAngezeigtesGesetz.ts
//
// Kaltstart der Mobile-App (Plan Mobile 1, Phase 2): Zuerst wird aus den
// gemeinsamen Anzeigezeitpunkten das tatsächlich jüngste Gesetz bestimmt und
// erst danach gegen den vorhandenen Bestand aufgelöst. Fehlt genau dieses
// Gesetz, gibt es kein Ziel – kein Rückgriff auf ein älteres Gesetz.

import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { juengsterAnzeigeschluessel } from '@/lib/persistenz/nutzerdaten/zuletztAngezeigtSpeicher';
import { vergleicheSuchverzeichnisDateistempel } from '@/lib/persistenz/gesetz/gesetz.index';

/** Referenz des zuletzt angezeigten Gesetzes, sofern genau dieses vorhanden ist. */
export async function zuletztAngezeigteReferenz(): Promise<Gesetzesreferenz | null> {
  const schluessel = juengsterAnzeigeschluessel();
  if (!schluessel) return null;
  const { referenzen } = await vergleicheSuchverzeichnisDateistempel();
  return referenzen.find((ref) => gesetzesreferenzSchluessel(ref) === schluessel) ?? null;
}
