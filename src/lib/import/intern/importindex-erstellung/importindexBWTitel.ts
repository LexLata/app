// Vergleichsregeln für Kurz- und Langtitel beim BW-Abgleich.

import type { ImportindexEintrag } from './importindexErstellung';

// Die Quelle liefert mitunter einzelne Fehl-Leerzeichen mitten im Wort.
function normiereTitel(titel: string): string {
  return titel.replace(/\s+/g, '').toLowerCase();
}

export function gleicheBWTitel(a: string, b: string): boolean {
  return normiereTitel(a) === normiereTitel(b);
}

export function schluesselBWTitel({
  kurztitel,
  langtitel,
}: Pick<ImportindexEintrag, 'kurztitel' | 'langtitel'>): string {
  return `${normiereTitel(kurztitel)}\u0000${normiereTitel(langtitel)}`;
}
