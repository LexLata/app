// LexLataTastatur.types.ts
//
// Gemeinsame Typen für LexLataTastatur.tsx, LexLataTastatur.Taste.tsx und
// LexLataTastatur.ModusUmschaltTaste.tsx.

/** Imperative Steuerung einer Taste, damit der Container (in
 *  LexLataTastatur.tsx) einen im Zwischenraum begonnenen Tastendruck an die
 *  nächstgelegene Taste durchreichen kann. Siehe Bugfix-Kommentar in
 *  LexLataTastatur.tsx zur Historie (synthetisches PointerEvent hat sich als
 *  unzuverlässig erwiesen; diese imperative Steuerung ersetzt das). */
export interface TastenHandle {
  simulateDown: () => void;
  simulateMove: (clientX: number, clientY: number) => void;
  simulateUp: () => void;
  simulateCancel: () => void;
}
