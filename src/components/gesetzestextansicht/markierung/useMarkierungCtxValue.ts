// useMarkierungCtxValue.ts
// Baut den Value für MarkierungCtx.Provider zusammen (siehe
// markierungContext.ts) – inkl. der Rechtsklick-Kontextmenü-
// Logik (welche Einträge je nach Markierungstyp erscheinen). Ausgelagert aus
// Gesetzestextansicht.tsx, da das keine reine Verdrahtung mehr ist, sondern
// eigene (wenn auch kleine) Fachlogik.

import { useMemo } from 'react';
import type { MarkierungState } from '@/components/gesetzestextansicht/markierung/markierungContext';
import type { GesetzestextansichtProps } from '@/components/gesetzestextansicht/Gesetzestextansicht.types';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { zeigeMarkierungKontextMenu } from '@/components/gesetzestextansicht/markierung/kontextMenu';

export function useMarkierungCtxValue({
  markierungenNachXmlId,
  onVerweisKlick,
  onVerweisBearbeiten,
  onKommentarKlick,
  onMarkierungLoeschen,
  kontextmenue = true,
  nurVerlinkteVerweisziele,
}: Pick<
  GesetzestextansichtProps,
  'onVerweisKlick' | 'onVerweisBearbeiten' | 'onKommentarKlick' | 'onMarkierungLoeschen'
> & {
  markierungenNachXmlId: Map<string, MarkierungsEintrag[]>;
  /** false = kein natives Kontextmenü (Mobile): Rechtsklick/Langdruck bleibt
   *  unbehandelt und damit native Textauswahl; Tap-, Bearbeitungs- und
   *  Löschcallbacks bleiben davon getrennt. Standard true. */
  kontextmenue?: boolean;
  nurVerlinkteVerweisziele?: boolean;
}): MarkierungState {
  return useMemo(
    () => ({
      markierungenNachXmlId,
      nurVerlinkteVerweisziele,
      onVerweisKlick,
      onMarkierungRechtsklick: !kontextmenue
        ? undefined
        : (ausgangsXmlId: string, eintrag: MarkierungsEintrag) => {
            const items = [];
            if (eintrag.typ === 'verweismarkierung' && onVerweisBearbeiten) {
              items.push({
                text: 'Verweis bearbeiten',
                action: () => onVerweisBearbeiten(ausgangsXmlId, eintrag),
              });
            }
            if (onMarkierungLoeschen) {
              items.push({
                text: 'Markierung löschen',
                action: () => onMarkierungLoeschen(ausgangsXmlId, eintrag),
              });
            }
            void zeigeMarkierungKontextMenu(items).catch((fehler: unknown) => {
              console.error('Markierungs-Kontextmenü konnte nicht geöffnet werden:', fehler);
            });
          },
      onKommentarKlick,
    }),
    [
      kontextmenue,
      markierungenNachXmlId,
      nurVerlinkteVerweisziele,
      onVerweisKlick,
      onVerweisBearbeiten,
      onKommentarKlick,
      onMarkierungLoeschen,
    ],
  );
}
