// suchkuerzel.ts
// Gemeinsame fachliche Regeln der suchbezogenen Hardware-Tastenkürzel (Desktop und Mobile).
import type { Suchziel } from './suchzustand';

const SUCHKUERZEL_ZIELE = {
  oeffnen: { modus: 'normmodus' },
  'volltext-suche': { modus: 'volltextmodus', bereich: 'aktivesGesetz' },
  'volltext-alle': { modus: 'volltextmodus', bereich: 'alleGesetze' },
} as const satisfies Record<string, Suchziel>;

/** Katalog-ID eines Suchkürzels (Suchaufruf, Modus- und Bereichswechsel). */
type SuchkuerzelId = keyof typeof SUCHKUERZEL_ZIELE;

/** Suchziel eines Suchkürzels; null für andere Kürzel. */
export function suchzielFuerKuerzel(id: SuchkuerzelId): Suchziel;
export function suchzielFuerKuerzel(id: string | null): Suchziel | null;
export function suchzielFuerKuerzel(id: string | null): Suchziel | null {
  const ziele: Readonly<Record<string, Suchziel | undefined>> = SUCHKUERZEL_ZIELE;
  return (id !== null && Object.hasOwn(ziele, id) && ziele[id]) || null;
}
