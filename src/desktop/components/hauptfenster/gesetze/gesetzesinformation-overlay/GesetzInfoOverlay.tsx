// GesetzInfoOverlay.tsx
// Overlay mit Metadaten zum aktuell geöffneten Gesetz.
// Modelliert nach GesetzInfoView.swift aus dem alten Projekt.

import {
  OverlayRahmen,
  OVERLAY_BREITE_NORMAL,
  OverlayKopfzeile,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { OVERLAY_AUSSEN_ROH, pxSkaliert } from '@/lib/stil/paddingRollen';
import { Info } from '@phosphor-icons/react';
import { Gesetzesinformation } from '@/components/gesetze/gesetzesinformation/gesetzesinformation.index';

/** Informationen zum übergebenen Gesetz ohne Änderung der Gesetzesdaten. */
export interface GesetzInfoOverlayProps {
  gesetz: GesetzDarstellung;
  onSchliessen: () => void;
}

export function GesetzInfoOverlay({ gesetz, onSchliessen }: GesetzInfoOverlayProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_NORMAL}>
      <OverlayKopfzeile icon={Info} titel={gesetz.kurztitel} />

      {/* Inhalt – scrollbar, z. B. falls Lang-/Kurztitel oder Fundstelle sehr lang sind */}
      <div
        style={{
          padding: `0 ${pxSkaliert(24, uiFaktor)}px ${pxSkaliert(OVERLAY_AUSSEN_ROH, uiFaktor)}px`,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
        }}
      >
        <Gesetzesinformation gesetz={gesetz} />
      </div>
    </OverlayRahmen>
  );
}
