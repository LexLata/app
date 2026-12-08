// Gemeinsame DOM-Bedienung der mobilen Markierungsformulare im Integrationstest.
import { act } from 'react';
import { assert } from 'vitest';

export function markierungsformularBedienung(
  liesHost: () => HTMLElement,
  art: 'kommentar' | 'verweis',
) {
  const finde = <T extends HTMLElement = HTMLElement>(selektor: string) =>
    liesHost().querySelector<T>(selektor);
  const overlay = () => finde(`[data-overlay-art="${art}"]:not([data-overlay-schliessend])`);
  const feld = () => overlay()?.querySelector('textarea');

  async function tippe(ziel: HTMLElement | null | undefined) {
    assert(ziel);
    await act(async () => ziel.click());
  }

  async function druecke(key: string, optionen: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...optionen,
    });
    await act(async () => (document.activeElement ?? document.body).dispatchEvent(event));
    return event.defaultPrevented;
  }

  async function schreibe(text: string) {
    const eingabe = feld();
    assert(eingabe);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        eingabe,
        text,
      );
      eingabe.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async function waehleText(von = 0, bis = 6, teiltext = 'Anfang') {
    const text = finde('[data-xml-id="p1"] [data-scroll-koerper]');
    assert(text);
    const baum = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    let knoten = baum.nextNode();
    while (knoten && !knoten.textContent?.includes(teiltext)) knoten = baum.nextNode();
    assert(knoten?.textContent);
    const beginn = knoten.textContent.indexOf(teiltext);
    const bereich = document.createRange();
    bereich.setStart(knoten, beginn + von);
    bereich.setEnd(knoten, beginn + bis);
    const rect = new DOMRect(30, 30, 60, 16);
    Object.defineProperties(window.Range.prototype, {
      getBoundingClientRect: { configurable: true, value: () => rect },
      getClientRects: { configurable: true, value: () => [rect] },
    });
    await act(async () => {
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(bereich);
      document.dispatchEvent(new Event('selectionchange'));
    });
  }

  return { finde, overlay, feld, tippe, druecke, schreibe, waehleText };
}
