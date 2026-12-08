// Desktop-Rahmen für die gemeinsame Ansicht „Über LexLata“.
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
  OverlayKopfzeile,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { Info } from '@phosphor-icons/react';
import { LesetextBereich, UeberLexLata } from '@/components/hilfe/hilfe.index';

/** Rein lesbares Overlay; einziger Zustand sind Version und Aufklappen der Drittlizenzen. */
export interface UeberOverlayProps {
  onSchliessen: () => void;
}

export function UeberOverlay({ onSchliessen }: UeberOverlayProps) {
  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_GROSS}>
      <OverlayKopfzeile icon={Info} titel="Über LexLata" />
      <LesetextBereich>
        <UeberLexLata />
      </LesetextBereich>
    </OverlayRahmen>
  );
}
