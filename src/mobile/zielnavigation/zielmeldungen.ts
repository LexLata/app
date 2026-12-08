// Gemeinsame Meldungsanzeige für mobile Öffnungs- und Sternaufträge.
import { meldeDateibefund, zeigeBanner } from '@/lib/banner/banner.index';
import { istDateibefund, type AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';

/** Meldet Dateibefunde sofort. Zielhinweise bleiben bis zur Freigabe zurückgestellt. */
export function bereiteZielmeldungenVor(meldungen: readonly AktionsMeldung[]): () => void {
  const hinweise: AktionsMeldung[] = [];
  for (const meldung of meldungen) {
    if (istDateibefund(meldung)) meldeDateibefund(meldung);
    else hinweise.push(meldung);
  }
  return () => {
    for (const meldung of hinweise)
      zeigeBanner({ art: 'bedienhinweis', text: meldung.text, typ: meldung.typ });
  };
}
