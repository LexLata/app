// useMarkierungenAnzeige.ts
// Hält die Zuordnung gespeicherter Markierungen nach XML-ID über Fenstergrenzen aktuell.
import { beginneMessspanne } from '@/lib/utils/perfMessung';

import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { empfangeMarkierungsAnzeigeAenderungen } from '@/lib/markierungen/eintrag/eintrag.index';
import { useEffect, useEffectEvent, useState } from 'react';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';

export function useMarkierungenAnzeige(
  gesetz: GesetzDarstellung,
  markierungenDeaktiviert: boolean = false,
) {
  const gesetzSchluessel = gesetzesreferenzSchluessel(gesetz);
  const [version, setVersion] = useState(0);
  const [markierungenNachXmlId, setMarkierungenNachXmlId] = useState<
    Map<string, MarkierungsEintrag[]>
  >(new Map());

  const leseGesetz = useEffectEvent(() => gesetz);

  useEffect(() => {
    const gesetz = leseGesetz();
    // Einstellung "Markierungen deaktivieren" (siehe useMarkierungenDeaktiviert.ts):
    // gespeicherte Einträge bleiben unangetastet auf der Platte, werden hier
    // nur nicht geladen/angezeigt – bei erneutem Aktivieren (deaktiviert wird
    // wieder false, Effekt läuft erneut) erscheinen sie unverändert wieder.
    if (markierungenDeaktiviert) {
      setMarkierungenNachXmlId(new Map());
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
        setMarkierungenNachXmlId(zuordnung);
      })
      .catch(() => {
        if (!abgebrochen) setMarkierungenNachXmlId(new Map());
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

  return { markierungenNachXmlId };
}
