// Bestimmt die stabile XML-ID der beim erstmaligen Zeigen aktiven Stelle.
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { xmlIdZuSprungZiel } from '@/lib/domain/norm/norm.index';
import { ladeAktivierungXmlId } from '@/lib/persistenz/nutzerdaten/aktivierungSpeicher';

export function startelementFuerGesetz(
  gesetz: GesetzDarstellung,
  ziel?: string,
): string | undefined {
  if (ziel) return ziel;
  const gespeichert = ladeAktivierungXmlId(gesetz);
  return (
    gesetz.elemente.find((element) => element.data.xmlId === gespeichert)?.data.xmlId ??
    gesetz.elemente[0]?.data.xmlId
  );
}

/** Bereits beauftragtes Ziel, noch gültige XML-ID der sichtbaren Stelle, gespeicherte Aktivierung. */
export function startelementNachGesetzesaktualisierung(
  gesetz: GesetzDarstellung,
  bisherigeXmlId?: string,
  ausstehendesZiel?: string,
): string | undefined {
  if (ausstehendesZiel) return ausstehendesZiel;
  if (bisherigeXmlId && xmlIdZuSprungZiel(gesetz.elemente, bisherigeXmlId)) return bisherigeXmlId;
  return ladeAktivierungXmlId(gesetz) ?? undefined;
}
