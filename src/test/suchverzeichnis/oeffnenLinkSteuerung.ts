// Öffnen-Link-Ausführung mit echter Öffnungssteuerung: Importtreffer laufen wie in der App über
// Bestandsprüfung, Quellenimport und Normauflösung; die Anzeige erhält das geöffnete Gesetz.
import { useCallback, useState } from 'react';
import type { ElementOeffnenParams, Navigationsziel } from '@/lib/domain/app/appTypes';
import {
  useOeffnungssteuerung,
  type Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { ladeGesetzFuerTest, vergissReferenzimporte } from '@/test/import/referenzimportAttrappe';
import { oeffnenLinkErgebnis, type OeffnenLinkErgebnis } from '@/hooks/useOeffnenLinkNavigation';

/** Liefert den Öffnen-Rückruf für useOeffnenLinkNavigation mit dem gemeinsamen
 * Abschlussmaßstab der Apps (oeffnenLinkErgebnis). */
export function useOeffnenLinkSteuerung(anzeige: (ziel: ElementOeffnenParams) => void) {
  // Jede eingehängte Anbindung beginnt ohne Übernahmen früherer Tests.
  useState(vergissReferenzimporte);
  const steuerung = useOeffnungssteuerung(ladeGesetzFuerTest);
  return useCallback(
    (ziel: ElementOeffnenParams | Navigationsziel, suchimport?: Suchimport) => {
      if (!('gesetzesreferenz' in ziel)) {
        anzeige(ziel);
        return Promise.resolve<OeffnenLinkErgebnis>('erledigt');
      }
      return new Promise<OeffnenLinkErgebnis>((resolve) => {
        steuerung.starten({
          ...suchimport,
          ziel,
          melden: (erfolg, grund) => resolve(oeffnenLinkErgebnis(erfolg, grund)),
          anzeigen: (wechsle) => {
            wechsle((gesetz, xmlId) => {
              anzeige({ gesetz, xmlId: xmlId ?? undefined });
              return true;
            });
          },
        });
      });
    },
    [anzeige, steuerung],
  );
}
