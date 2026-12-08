// Sammlungsliste.tsx
//
// Scrollbarer Listenbereich der mobilen Sammlungs-Teiloverlays (Favoriten,
// Lesezeichen, Ausgewählte Gesetze): füllt den Platz unter dem festen Hinzufügen-Button, scrollt
// innen ohne horizontalen Überlauf und zeigt im Leerzustand ausschließlich den
// Hinweis der jeweiligen Sammlung.

import type { ReactElement, Ref } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { leererZustandPadding, overlayAussenPadding } from '@/lib/stil/paddingRollen';

interface SammlungslisteProps {
  sammlung: 'favoriten' | 'lesezeichen' | 'ausgewaehlte-gesetze';
  /** Geladen und ohne Einträge. */
  leer: boolean;
  leerhinweis: string;
  zeilen: ReactElement[];
  /** Scrollbereich, z. B. zum Erhalt der Listenposition beim Inhaltswechsel. */
  listeRef?: Ref<HTMLDivElement>;
}

export function Sammlungsliste({
  sammlung,
  leer,
  leerhinweis,
  zeilen,
  listeRef,
}: SammlungslisteProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const textRollen = useTextRollen();
  return (
    <div
      ref={listeRef}
      data-sammlung-liste={sammlung}
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        overscrollBehavior: 'contain',
      }}
    >
      {leer ? (
        <TextAnzeige
          element="div"
          text={leerhinweis}
          style={{
            ...textRollen.hinweistext,
            padding: leererZustandPadding(uiFaktor),
            paddingInline: overlayAussenPadding(uiFaktor, plattformart),
          }}
        />
      ) : (
        zeilen
      )}
    </div>
  );
}
