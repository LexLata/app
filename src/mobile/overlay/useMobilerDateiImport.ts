// Bindet Systemauswahl, Importbericht und Hintergrundabschluss an den Overlay-Stack.
import { useCallback } from 'react';
import { useDateiImportAbschluss } from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';
import { zeigeBanner } from '@/lib/banner/banner.index';
import {
  leseDateiImportZustand,
  verwerfeDateiImportErgebnis,
  waehleUndStarteMobilenDateiImport,
} from '@/lib/import-export/import-export.index';
import type { OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlaySteuerung } from './stapel/useOverlaySteuerung';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

export function dateiImportPerTasteVerfuegbar(
  bedienbar: boolean,
  art: MobileOverlayArt | undefined,
): boolean {
  if (!bedienbar) return false;
  return (
    !art ||
    art === 'oeffnen' ||
    art === 'menue' ||
    art === 'dateiaustausch' ||
    art === 'dateiImport'
  );
}

export function useMobilerDateiImport({
  liesStapel,
  oeffne,
  istGesperrt,
}: OverlaySteuerung<MobileOverlayArt>) {
  const oeffneDateiImport = useCallback(() => {
    if (liesStapel().some(({ art }) => art === 'dateiImport')) return;
    oeffne('dateiImport', verwerfeDateiImportErgebnis);
  }, [liesStapel, oeffne]);
  const leseOverlay = useCallback(() => liesStapel().at(-1)?.art ?? null, [liesStapel]);
  const importZugaenglich = useCallback(() => {
    const oben = liesStapel().at(-1);
    return oben === undefined || !istGesperrt(oben.id);
  }, [liesStapel, istGesperrt]);
  const zeigeDateiImport = useDateiImportAbschluss(
    leseOverlay,
    oeffneDateiImport,
    importZugaenglich,
  );

  return async function frageDateiImportAn() {
    if (!importZugaenglich()) return;
    if (leseDateiImportZustand().art !== 'kein') {
      zeigeDateiImport();
      return;
    }
    const ursprung = liesStapel();
    try {
      await waehleUndStarteMobilenDateiImport(() => {
        if (liesStapel() === ursprung) zeigeDateiImport();
      });
    } catch (fehler) {
      zeigeBanner({
        art: 'systemfehler',
        typ: 'fehler',
        text: `Die Dateiauswahl ist fehlgeschlagen: ${fehler instanceof Error ? fehler.message : String(fehler)}`,
      });
    }
  };
}
