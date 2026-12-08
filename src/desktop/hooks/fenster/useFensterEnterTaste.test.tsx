// @vitest-environment jsdom
// useFensterEnterTaste.test.tsx
// Enter am Fenster löst die aktuelle Hauptaktion aus; Umschalt+Enter bleibt Zeilenumbruch.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useFensterEnterTaste } from './useFensterEnterTaste';

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => vi.unstubAllGlobals());

it('löst bei Enter am Fenster die aktuelle Aktion aus, nicht bei Umschalt+Enter oder fokussiertem Knopf', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const erste = vi.fn();
  const zweite = vi.fn();
  function Fenster({ aktion }: { aktion: () => void }) {
    useFensterEnterTaste(aktion);
    return (
      <>
        <textarea />
        <button>Knopf</button>
      </>
    );
  }
  try {
    await act(async () => root.render(<Fenster aktion={erste} />));
    const feld = host.querySelector('textarea');
    const knopf = host.querySelector('button');
    if (!feld || !knopf) throw Error('Bedienelemente fehlen');
    feld.focus();
    const zeilenumbruch = new KeyboardEvent('keydown', {
      key: 'Enter',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => feld.dispatchEvent(zeilenumbruch));
    expect(zeilenumbruch.defaultPrevented).toBe(false);
    expect(erste).not.toHaveBeenCalled();
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
    expect(erste).toHaveBeenCalledOnce();
    await act(async () => root.render(<Fenster aktion={zweite} />));
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
    expect(erste).toHaveBeenCalledOnce();
    expect(zweite).toHaveBeenCalledOnce();
    knopf.focus();
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
    expect(zweite).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
