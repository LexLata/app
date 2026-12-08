// Gemeinsamer Zustand der Gesetzesübersicht auf Desktop und Mobile: Suchtext, Auswahl,
// Treffer mit Anzahltext und Leerhinweis sowie unterscheidbare Kurztitel.
import { useEffect, useMemo, useState } from 'react';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { bestimmeGesetzesuebersicht } from '@/lib/domain/gesetz/gesetzesuebersicht';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { unterscheidbarerKurztitel } from '@/lib/domain/gesetz/unterscheidbarerKurztitel';

/**
 * Hält Suchtext und Auswahl einer geöffneten Gesetzesübersicht; beide verfallen mit der Ansicht.
 * Eine Auswahl, die die Suche herausfiltert oder die aus dem Bestand verschwindet, fällt weg.
 * `unterscheidbarerTitel` liefert den Kurztitel, bei gleichem Kurztitel im Bestand mit Normgeber.
 */
export function useGesetzesuebersicht(
  gesetze: readonly LesbarerSuchverzeichniseintrag[],
  wirdVorbereitet: boolean,
) {
  const [suchtext, setSuchtext] = useState('');
  const [auswahlSchluessel, setAuswahlSchluessel] = useState<string | null>(null);
  const { treffer, anzahltext, leerhinweis } = useMemo(
    () => bestimmeGesetzesuebersicht(gesetze, suchtext, wirdVorbereitet),
    [gesetze, suchtext, wirdVorbereitet],
  );
  const titel = useMemo(() => unterscheidbareTitel(gesetze), [gesetze]);
  const ausgewaehlt =
    treffer.find((gesetz) => gesetzesreferenzSchluessel(gesetz) === auswahlSchluessel) ?? null;

  useEffect(() => {
    if (auswahlSchluessel && !ausgewaehlt) setAuswahlSchluessel(null);
  }, [ausgewaehlt, auswahlSchluessel]);

  return {
    suchtext,
    setSuchtext,
    treffer,
    anzahltext,
    leerhinweis,
    auswahlSchluessel: ausgewaehlt ? auswahlSchluessel : null,
    setAuswahlSchluessel,
    ausgewaehlt,
    unterscheidbarerTitel: (gesetz: Gesetzesreferenz) =>
      titel.get(gesetzesreferenzSchluessel(gesetz)) ?? gesetz.kurztitel,
  };
}

// Vergleicht nur Gesetze mit gleicher Kurztitel-Vergleichsform, damit große Bestände
// nicht jedes Gesetz mit jedem anderen vergleichen.
function unterscheidbareTitel(gesetze: readonly Gesetzesreferenz[]) {
  const gruppen = new Map<string, Gesetzesreferenz[]>();
  for (const gesetz of gesetze) {
    const form = kurztitelVergleichsform(gesetz.kurztitel);
    gruppen.set(form, [...(gruppen.get(form) ?? []), gesetz]);
  }
  const titel = new Map<string, string>();
  for (const gruppe of gruppen.values()) {
    if (gruppe.length < 2) continue;
    for (const gesetz of gruppe)
      titel.set(gesetzesreferenzSchluessel(gesetz), unterscheidbarerKurztitel(gesetz, gruppe));
  }
  return titel;
}
