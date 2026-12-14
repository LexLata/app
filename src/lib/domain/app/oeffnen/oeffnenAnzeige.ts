// oeffnenAnzeige.ts
// Vergleich vorhandener Anzeigezeitpunkte über die Gesetzesreferenz.

export type Anzeigezeitpunkte = ReadonlyMap<string, number>;

type MitReferenz = { referenz: string; originalReferenz?: string };

export function vergleicheNachAnzeige(zeitpunkte?: Anzeigezeitpunkte) {
  if (!zeitpunkte?.size) return () => 0;
  return (a: MitReferenz, b: MitReferenz): number =>
    (zeitpunkte.get(b.originalReferenz ?? b.referenz) ?? 0) -
    (zeitpunkte.get(a.originalReferenz ?? a.referenz) ?? 0);
}
