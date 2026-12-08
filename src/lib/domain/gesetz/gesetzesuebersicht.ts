// Gemeinsame Suche, Reihenfolge und Anzahltexte für den lesbaren Gesetzesbestand.
import {
  kurztitelVergleichsform,
  vergleicheNachKurztitelUndNormgeber,
} from '@/lib/domain/gesetz/kurztitelVergleich';

type Uebersichtseintrag = { kurztitel: string; langtitel: string; normgeber: string };

/** Filtert schreibungsunabhängig nach Kurz- oder Langtitel und sortiert nach Kurztitel und
 * Normgeber, ohne die Eingabe zu verändern; liefert Treffer, Anzahltext und Leerhinweis. */
export function bestimmeGesetzesuebersicht<T extends Uebersichtseintrag>(
  gesetze: readonly T[],
  suchtext: string,
  wirdVorbereitet: boolean,
) {
  const suchform = kurztitelVergleichsform(suchtext);
  const treffer = gesetze
    .filter(
      (gesetz) =>
        kurztitelVergleichsform(gesetz.kurztitel).includes(suchform) ||
        kurztitelVergleichsform(gesetz.langtitel).includes(suchform),
    )
    .sort(vergleicheNachKurztitelUndNormgeber);

  const gesamt = gesetze.length;
  const anzahltext = suchtext
    ? `${treffer.length} von ${gesamt} ${gesamt === 1 ? 'Gesetz' : 'Gesetzen'}`
    : `${gesamt} ${gesamt === 1 ? 'Gesetz' : 'Gesetze'}`;
  const leerhinweis = wirdVorbereitet
    ? 'Gesetzesliste wird vorbereitet …'
    : gesamt === 0
      ? 'Noch keine Gesetze auf dem Gerät.'
      : 'Keine Treffer.';

  return { treffer, anzahltext, leerhinweis };
}
