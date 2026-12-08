// hilfsfensterWurzel.ts
// Ordnet ein Hilfsfenster-Label seiner Wurzelkomponente zu und lädt nur diese nach.

import type { ComponentType } from 'react';
import { bestimmeFensterart } from '@/lib/plattform/fensterart';

/** Vertrag aus Aufrufersicht: hilfsfenster.index.ts. Andere Labels liefern null. */
export async function ladeHilfsfensterWurzel(label: string): Promise<ComponentType | null> {
  const art = bestimmeFensterart(label);
  if (art === 'verweismarkierung') {
    const { default: VerweismarkierungFenster } =
      await import('@/desktop/components/hilfsfenster/verweismarkierung/VerweismarkierungFenster');
    return VerweismarkierungFenster;
  }
  if (art === 'kommentar') {
    const { default: KommentarFenster } =
      await import('@/desktop/components/hilfsfenster/kommentar/KommentarFenster');
    return KommentarFenster;
  }
  if (art === 'markierungskonflikte') {
    const { default: MarkierungskonfliktFenster } =
      await import('@/desktop/components/hilfsfenster/markierungskonflikte/MarkierungskonfliktFenster');
    return MarkierungskonfliktFenster;
  }
  if (art === 'einstellungen') {
    const { EinstellungenFenster } =
      await import('@/desktop/components/hilfsfenster/einstellungsfenster/einstellungsfenster.index');
    return EinstellungenFenster;
  }
  return null;
}
