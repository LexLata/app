// Zeigt ausschließlich den beim Build eingebetteten Root-Datenschutzhinweis.
// Markdown-Knoten werden als geschützte React-Textblätter ausgegeben, niemals als HTML.
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
  OverlayKopfzeile,
} from '@/components/hauptfenster/overlay-rahmen/overlay-rahmen.index';
import datenschutzText from '@/../DATENSCHUTZ.md?raw';
import { Shield } from '@phosphor-icons/react';
import { parseMiniMarkdown } from '@/lib/utils/miniMarkdown';
import { LesetextBereich, MarkdownBloecke } from './MarkdownBloecke';

const bloecke = parseMiniMarkdown(datenschutzText);

/** Rein lesbares Overlay ohne Datenabruf oder eigene Zustandsquelle. */
export interface DatenschutzOverlayProps {
  onSchliessen: () => void;
}

export function DatenschutzOverlay({ onSchliessen }: DatenschutzOverlayProps) {
  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_GROSS}>
      <OverlayKopfzeile icon={Shield} titel="Datenschutz" />
      <LesetextBereich>
        <MarkdownBloecke bloecke={bloecke} />
      </LesetextBereich>
    </OverlayRahmen>
  );
}
