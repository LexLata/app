// Bedienung der Öffnen-Eingabe im Test: Tastendruck am Fenster und Texteingabe ins Suchfeld.
import { act } from 'react';
import { assert } from 'vitest';

export function normmodusBedienung(dom: { host: HTMLElement }) {
  async function taste(key: string) {
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
    );
  }
  async function tippen(text: string) {
    const input = dom.host.querySelector('input');
    const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    assert(input && setzen);
    await act(async () => {
      setzen.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  return { taste, tippen };
}
