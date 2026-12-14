// Vorladen zuletzt angezeigter installierter Gesetze in den Fensterbestand, einmal je Bestand.
// Reihenfolge aus bestehenden Anzeigezeitpunkten; erzeugt keine Anzeigezeit, keinen Tab/Verlauf.
import { useEffect, useRef } from 'react';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { ladeAnzeigezeitpunkte } from '@/lib/persistenz/nutzerdaten/zuletztAngezeigtSpeicher';
import { vergleicheSuchverzeichnisDateistempel } from '@/lib/persistenz/gesetz/gesetz.index';
import { messeAsync } from '@/lib/utils/perfMessung';

export type Vorladen = (referenzen: readonly Gesetzesreferenz[]) => Promise<void>;

export function useGesetzeVorladen(freigegeben: boolean, vorladen: Vorladen | undefined) {
  const begonnenFuer = useRef<Vorladen | undefined>(undefined);
  useEffect(() => {
    if (!freigegeben || !vorladen || begonnenFuer.current === vorladen) return;
    let aktiv = true;
    // Ordnerauflistung mit Dateistempeln: nur installierte, eindeutig auflösbare Referenzen.
    void messeAsync('Fensterstart: Dateistempelvergleich', vergleicheSuchverzeichnisDateistempel)
      .then(async ({ referenzen }) => {
        if (!aktiv) return;
        begonnenFuer.current = vorladen;
        const zeitpunkte = ladeAnzeigezeitpunkte();
        const zuletzt = referenzen.filter((ref) => zeitpunkte.has(gesetzesreferenzSchluessel(ref)));
        zuletzt.sort(
          (a, b) =>
            (zeitpunkte.get(gesetzesreferenzSchluessel(b)) ?? 0) -
            (zeitpunkte.get(gesetzesreferenzSchluessel(a)) ?? 0),
        );
        await messeAsync('Fensterstart: Vorladen', () => vorladen(zuletzt));
      })
      .catch((fehler: unknown) => console.error('Vorladen fehlgeschlagen:', fehler));
    return () => {
      aktiv = false;
    };
  }, [freigegeben, vorladen]);
}
