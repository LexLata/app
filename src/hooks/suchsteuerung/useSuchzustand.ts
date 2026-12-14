// useSuchzustand.ts
// Hält die Suchsitzung eines Fensters sofort lesbar und wendet die Übergangsregeln an.
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { SuchOverlayVorbelegung } from '@/lib/domain/app/appTypes';
import {
  sucheAufrufen,
  suchbereichNormalisieren,
  sucheVorbelegen,
  suchtextSetzen,
  type Suchsitzung,
  type Suchziel,
} from './suchzustand';

export function useSuchzustand(gesetzAktiv: boolean) {
  const stand = useRef<Suchsitzung | null>(null);
  const [sitzung, rendereSitzung] = useState<Suchsitzung | null>(null);
  const gesetzAktivRef = useRef(gesetzAktiv);
  gesetzAktivRef.current = gesetzAktiv;

  const setze = useCallback((neu: Suchsitzung | null) => {
    if (neu === stand.current) return neu;
    stand.current = neu;
    rendereSitzung(neu);
    return neu;
  }, []);

  const aufrufen = useCallback(
    (ziel: Suchziel, optionen: { umschalten?: boolean; gesperrt?: boolean } = {}) =>
      setze(
        sucheAufrufen(
          stand.current,
          ziel,
          { gesetzAktiv: gesetzAktivRef.current, gesperrt: optionen.gesperrt },
          optionen.umschalten,
        ),
      ),
    [setze],
  );
  const vorbelegen = useCallback(
    (vorbelegung: SuchOverlayVorbelegung) => setze(sucheVorbelegen(vorbelegung)),
    [setze],
  );
  const beenden = useCallback(() => setze(null), [setze]);
  const setSuchtext = useCallback(
    (text: string) => {
      if (stand.current) setze(suchtextSetzen(stand.current, text));
    },
    [setze],
  );
  const leseSitzung = useCallback(() => stand.current, []);
  const istAuftragGueltig = useCallback(
    (auftrag: number) => stand.current?.auftrag === auftrag,
    [],
  );

  // Entfällt das aktive Gesetz während der Suche, gilt dauerhaft „alle Gesetze“.
  useLayoutEffect(() => {
    if (stand.current) setze(suchbereichNormalisieren(stand.current, gesetzAktiv));
  }, [gesetzAktiv, sitzung, setze]);

  return { sitzung, leseSitzung, aufrufen, vorbelegen, beenden, setSuchtext, istAuftragGueltig };
}
