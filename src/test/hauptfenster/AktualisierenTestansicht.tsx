// Bindet die tatsächliche fensterlokale Steuerung an die Desktop-Testansicht.
import type { ComponentProps } from 'react';
import { AktualisierenOverlay } from '@/desktop/components/hauptfenster/gesetze/aktualisieren-overlay/AktualisierenOverlay';
import { useAktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';

interface Props extends Omit<ComponentProps<typeof AktualisierenOverlay>, 'steuerung'> {
  sichtbar?: boolean;
  onInfoAktualisiert: Parameters<typeof useAktualisierungssteuerung>[0]['onInfoAktualisiert'];
}

export function AktualisierenTestansicht({
  sichtbar = true,
  onInfoAktualisiert,
  onSchliessen,
  ...props
}: Props) {
  const steuerung = useAktualisierungssteuerung({
    istAnsichtSichtbar: () => sichtbar,
    onInfoAktualisiert,
  });
  return sichtbar ? (
    <AktualisierenOverlay
      {...props}
      steuerung={steuerung}
      onSchliessen={() => {
        steuerung.ansichtGeschlossen();
        onSchliessen();
      }}
    />
  ) : null;
}
