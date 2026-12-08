// Öffnet die gemeinsame Verweisanfrage im nativen Desktop-Hilfsfenster.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { bereiteVerweisBearbeitungVor } from '@/hooks/markierungen/bearbeitungsanfrage/bearbeitungsanfrage.index';
import { oeffneVerweismarkierungFenster } from './useVerweismarkierungUndKommentarHilfsfenster.oeffnen';

export async function bearbeiteVerweismarkierung(
  gesetz: Gesetzesreferenz,
  ladeGesetz: GesetzLader,
  eintrag: MarkierungsEintrag,
  meldungEmpfangen: AktionsMeldungEmpfaenger,
) {
  const anfrage = await bereiteVerweisBearbeitungVor(gesetz, ladeGesetz, eintrag, meldungEmpfangen);
  if (anfrage)
    await oeffneVerweismarkierungFenster(
      { ...anfrage, openerLabel: '', ausKonfliktfenster: true },
      true,
    );
}
