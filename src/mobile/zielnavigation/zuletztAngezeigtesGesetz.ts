// zuletztAngezeigtesGesetz.ts
//
// Kaltstart der Mobile-App (Plan Mobile 1, Phase 2): Zuerst wird aus den
// gemeinsamen Anzeigezeitpunkten das tatsächlich jüngste Gesetz bestimmt und
// erst danach gegen die aktuelle Dateiliste aufgelöst (ohne Suchverzeichnisabgleich). Fehlt genau dieses
// Gesetz, gibt es kein Ziel – kein Rückgriff auf ein älteres Gesetz.

import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { juengsterAnzeigeschluessel } from '@/lib/persistenz/nutzerdaten/zuletztAngezeigtSpeicher';
import { leseGesetzesreferenzen } from '@/lib/persistenz/gesetz/gesetz.index';

/** Referenz des zuletzt angezeigten Gesetzes, sofern genau dieses vorhanden ist. */
export async function zuletztAngezeigteReferenz(): Promise<Gesetzesreferenz | null> {
  const schluessel = juengsterAnzeigeschluessel();
  if (!schluessel) return null;
  // Nur die frische Dateiliste, kein Suchverzeichnis: Die genaue Schreibweise des
  // Kurztitels erscheint in Ladeanzeigen; Kollisionen erkennt der Einzelzugriff.
  const referenzen = await leseGesetzesreferenzen();
  return referenzen.find((ref) => gesetzesreferenzSchluessel(ref) === schluessel) ?? null;
}
