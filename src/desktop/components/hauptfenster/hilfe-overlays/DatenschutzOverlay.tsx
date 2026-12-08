// Zeigt ausschließlich den beim Build eingebetteten Root-Datenschutzhinweis.
// Markdown-Knoten werden als geschützte React-Textblätter ausgegeben, niemals als HTML.
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
  OverlayKopfzeile,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { Shield } from '@phosphor-icons/react';
import { LesetextBereich, Datenschutzhinweis } from '@/components/hilfe/hilfe.index';

/** Rein lesbares Overlay ohne Datenabruf oder eigene Zustandsquelle. */
export interface DatenschutzOverlayProps {
  onSchliessen: () => void;
}

export function DatenschutzOverlay({ onSchliessen }: DatenschutzOverlayProps) {
  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_GROSS}>
      <OverlayKopfzeile icon={Shield} titel="Datenschutz" />
      <LesetextBereich>
        <Datenschutzhinweis />
      </LesetextBereich>
    </OverlayRahmen>
  );
}
