// Ergebnis der Verweistextanalyse; reine Typen ohne Auflösungslogik.
// Ablauf und Verantwortlichkeiten stehen im Kopf von verweistextParser.ts.

import type { MehrdeutigeNormgrenze, Normabschnitt } from './verweiserkennung.types';

export interface VerweistextAnalyse {
  abschnitte: Normabschnitt[];
  ambiguitaeten: MehrdeutigeNormgrenze[];
}
