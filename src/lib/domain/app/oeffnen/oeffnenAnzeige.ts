// oeffnenAnzeige.ts
// Anzeigezeitpunkte und stabile Rangfolge installierter Gesetze.
import type { VorbereitetesGesetz } from './suchbestand/oeffnenInstallierte';

export type Anzeigezeitpunkte = ReadonlyMap<string, number>;

type MitReferenz = Pick<VorbereitetesGesetz, 'referenz'>;

export function vergleicheNachAnzeige(zeitpunkte: Anzeigezeitpunkte = new Map()) {
  if (!zeitpunkte.size) return () => 0;
  return (a: MitReferenz, b: MitReferenz): number =>
    (zeitpunkte.get(b.referenz) ?? 0) - (zeitpunkte.get(a.referenz) ?? 0);
}

export function sortiereNachAnzeige<T extends MitReferenz>(
  liste: readonly T[],
  zeitpunkte?: Anzeigezeitpunkte,
): readonly T[] {
  if (!zeitpunkte?.size) return liste;
  return [...liste].sort(vergleicheNachAnzeige(zeitpunkte));
}
