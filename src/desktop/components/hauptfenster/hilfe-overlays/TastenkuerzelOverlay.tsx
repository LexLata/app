// Zeigt eine redaktionell gekürzte Übersicht; alle Belegungen stammen aus dem Katalog.
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
  OverlayKopfzeile,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { useSeitenleistenTastenkuerzel } from '@/hooks/einstellungen/useSeitenleistenTastenkuerzel';
import { Keyboard } from '@phosphor-icons/react';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { TastenkuerzelUebersicht } from '@/components/hilfe/hilfe.index';

export function TastenkuerzelOverlay({ onSchliessen }: { onSchliessen: () => void }) {
  const abstand = useAbstandRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const { istMac } = usePlattform();
  const { seitenleistenTastenkuerzel } = useSeitenleistenTastenkuerzel();
  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_GROSS}>
      <OverlayKopfzeile icon={Keyboard} titel="Tastenkürzel" />
      <div
        style={{
          overflowY: 'auto',
          minHeight: 0,
          padding: overlayAussenPadding(uiFaktor),
          display: 'flex',
          flexDirection: 'column',
          gap: abstand.gross,
        }}
      >
        <TastenkuerzelUebersicht
          macModifikator={istMac}
          zeigeSeitenleistenHinweis={!seitenleistenTastenkuerzel}
        />
      </div>
    </OverlayRahmen>
  );
}
