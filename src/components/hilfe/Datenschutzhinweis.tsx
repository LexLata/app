// Stellt den eingebetteten Root-Datenschutzhinweis als geschützten Text dar.
import datenschutzText from '@/../DATENSCHUTZ.md?raw';
import { parseMiniMarkdown } from '@/lib/utils/miniMarkdown';
import { MarkdownBloecke } from './MarkdownBloecke';

const bloecke = parseMiniMarkdown(datenschutzText);

export function Datenschutzhinweis() {
  return <MarkdownBloecke bloecke={bloecke} />;
}
