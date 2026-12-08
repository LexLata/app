// useMarkierungenAnzeige.ts
// Hält die Zuordnung gespeicherter Markierungen nach XML-ID über Fenstergrenzen aktuell.
import { beginneMessspanne } from '@/lib/utils/perfMessung';

import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { empfangeMarkierungsAnzeigeAenderungen } from '@/lib/markierungen/eintrag/eintrag.index';
import { useEffect, useEffectEvent, useState } from 'react';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';

const LEERE_ZUORDNUNG = new Map<string, MarkierungsEintrag[]>();

function gleicheZuordnungen(
  vorher: ReadonlyMap<string, MarkierungsEintrag[]>,
  nachher: ReadonlyMap<string, MarkierungsEintrag[]>,
): boolean {
  if (vorher.size !== nachher.size) return false;
  for (const [xmlId, eintraege] of nachher) {
    // Der XML-Lader liefert dieselben Felder in konstanter Reihenfolge.
    if (JSON.stringify(vorher.get(xmlId)) !== JSON.stringify(eintraege)) return false;
  }
  return true;
}

export function useMarkierungenAnzeige(
  gesetz: GesetzDarstellung,
  markierungenDeaktiviert: boolean = false,
) {
  const gesetzSchluessel = gesetzesreferenzSchluessel(gesetz);
  const [version, setVersion] = useState(0);
  const [anzeigestand, setAnzeigestand] = useState<{
    gesetzSchluessel: string;
    markierungenNachXmlId: Map<string, MarkierungsEintrag[]>;
  } | null>(null);

  const leseGesetz = useEffectEvent(() => gesetz);

  useEffect(() => {
    const gesetz = leseGesetz();
    // Einstellung "Markierungen deaktivieren" (siehe useMarkierungenDeaktiviert.ts):
    // gespeicherte Einträge bleiben unangetastet auf der Platte, werden hier
    // nur nicht geladen/angezeigt – bei erneutem Aktivieren (deaktiviert wird
    // wieder false, Effekt läuft erneut) erscheinen sie unverändert wieder.
    if (markierungenDeaktiviert) {
      setAnzeigestand(null);
      return;
    }
    const messungBeenden = beginneMessspanne('Markierungen geladen');
    let abgebrochen = false;
    (async () => {
      const { ladeMarkierungenNachXmlId } =
        await import('@/lib/markierungen/eintrag/eintrag.index');
      return ladeMarkierungenNachXmlId(gesetz);
    })()
      .then((zuordnung) => {
        if (abgebrochen) return;
        messungBeenden();
        setAnzeigestand((bisher) => {
          if (
            bisher?.gesetzSchluessel === gesetzSchluessel &&
            gleicheZuordnungen(bisher.markierungenNachXmlId, zuordnung)
          )
            return bisher;
          return {
            gesetzSchluessel,
            markierungenNachXmlId: zuordnung.size ? zuordnung : LEERE_ZUORDNUNG,
          };
        });
      })
      .catch(() => {
        if (!abgebrochen) setAnzeigestand(null);
        if (!abgebrochen) messungBeenden('Lesefehler');
      });
    return () => {
      messungBeenden('abgebrochen');
      abgebrochen = true;
    };
  }, [gesetzSchluessel, version, markierungenDeaktiviert]);

  const { kurztitel, normgeber } = gesetz;
  useEffect(() => {
    // Bei deaktivierten Markierungen wird trotzdem weiter zugehört (billig,
    // löst nur ein setVersion aus) – sobald wieder aktiviert wird, ist
    // `version` damit garantiert schon auf dem neuesten Stand.
    return empfangeMarkierungsAnzeigeAenderungen({ kurztitel, normgeber }, () => {
      setVersion((v) => v + 1);
      // Die Textauswahl kann auch nach dem Aktualisieren auf unveränderten
      // Textknoten stehen bleiben. Daher wird sie bei jeder Änderung aufgehoben.
      window.getSelection()?.removeAllRanges();
    });
  }, [kurztitel, normgeber]);

  return {
    markierungenNachXmlId:
      !markierungenDeaktiviert && anzeigestand?.gesetzSchluessel === gesetzSchluessel
        ? anzeigestand.markierungenNachXmlId
        : LEERE_ZUORDNUNG,
  };
}
