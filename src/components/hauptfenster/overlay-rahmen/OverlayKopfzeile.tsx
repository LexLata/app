// OverlayKopfzeile.tsx
// Titelzeile der Standardoverlays mit optionalem Icon, Schließen-Knopf und Trennlinie.
// Öffnen-Overlay und Volltextsuche verwenden an dieser Stelle das Suchfeld.

import { useContext } from 'react';
import { OverlaySchliessen } from './overlaySchliessen';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import type { Icon } from '@phosphor-icons/react';
import { OverlaySchliessenButton } from './OverlaySchliessenButton';
import { useTextRollen, useIconGroessen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { overlayKopfPadding } from '@/lib/stil/paddingRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';

interface OverlayKopfzeileProps {
  /** Phosphor-Icon-Komponente (nicht das JSX-Element selbst), damit Größe/
   *  Farbe/Gewicht hier zentral statt an jeder Verwendungsstelle gesetzt
   *  werden. z. B. `icon={Star}`. */
  icon?: Icon;
  titel: string | number;
  /** Schließen-Kreuz weglassen (z. B. LinuxTitelleistenAbfrage: die
   *  Entscheidung ist nicht überspringbar, siehe dortiger Kommentar).
   *  Standard: true. */
  zeigeSchliessen?: boolean;
}

export function OverlayKopfzeile({
  icon: Icon,
  titel,
  zeigeSchliessen = true,
}: OverlayKopfzeileProps) {
  const schliessen = useContext(OverlaySchliessen);
  const textRollen = useTextRollen();
  const iconGroessen = useIconGroessen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: abstandRollen.standard,
        padding: overlayKopfPadding(uiFaktor),
        borderBottom: '1px solid var(--rahmen)',
        flexShrink: 0,
      }}
    >
      {Icon ? (
        <Icon size={iconGroessen.standard} weight="regular" color="var(--text-sekundaer)" />
      ) : null}
      <TextAnzeige style={{ ...textRollen.overlayUeberschrift, flex: 1 }} text={titel} />
      {zeigeSchliessen && schliessen ? (
        <OverlaySchliessenButton
          onClick={schliessen.onSchliessen}
          deaktiviert={!schliessen.kannSchliessen}
        />
      ) : null}
    </div>
  );
}
