// Kleine Bearbeitungsschritte anhand der nativen UTF-16-Selektionsgrenzen.
let grapheme: Intl.Segmenter | undefined;

/** Prüft, ob die LexLata-Tastatur vollständige Grapheme bearbeiten kann. */
export function kannGraphemeBearbeiten(): boolean {
  return typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
}

export function tastaturTextBearbeiten(
  text: string,
  start: number,
  ende: number,
  zeichen: string | null,
) {
  if (zeichen === null && start === 0 && ende === 0) return null;
  if (!kannGraphemeBearbeiten()) return null;
  grapheme ??= new Intl.Segmenter('de', { granularity: 'grapheme' });
  const segmente = grapheme.segment(text);
  // Bei einer Position innerhalb eines Graphems nie einen Teil davon stehen lassen.
  const amAnfang = segmente.containing(zeichen === null && start === ende ? start - 1 : start);
  const amEnde = segmente.containing(ende);
  // Einen kollabierten Cursor beim Einfügen ans Ende des berührten Graphems schieben.
  if (zeichen !== null && start === ende) {
    const position =
      amAnfang && amAnfang.index < start ? amAnfang.index + amAnfang.segment.length : start;
    return { von: position, bis: position, einfuegen: zeichen };
  }
  const von = amAnfang?.index ?? start;
  const bis = amEnde && amEnde.index < ende ? amEnde.index + amEnde.segment.length : ende;
  const einfuegen = zeichen ?? '';
  return { von, bis, einfuegen };
}
