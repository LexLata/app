// entwicklerlaufEinstieg.ts
// Einstieg in den Entwicklerauftrag; lädt den Start des Entwicklerlaufs erst beim Aufruf nach.

import type { EntwicklerlaufAuftrag } from '@/lib/plattform/entwicklerlaufAuftrag';

export async function starteEntwicklerlauf(auftrag: EntwicklerlaufAuftrag): Promise<void> {
  const { fuehreEntwicklerlaufAuftragAus } = await import('./entwicklerlaufStart');
  await fuehreEntwicklerlaufAuftragAus(auftrag);
}
