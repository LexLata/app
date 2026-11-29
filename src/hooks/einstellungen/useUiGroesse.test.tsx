// @vitest-environment jsdom
// Prüft die Skalierung während einer Sitzung mit gesperrtem localStorage.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { UiGroesseProvider } from './UiGroesseProvider';
import { useUiGroesseEinstellung, useUiSkalierungsFaktor } from './useUiGroesse';

it('zeigt bei gesperrtem Speicher den Standard und übernimmt die vorübergehende Auswahl', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const verweigern = () => {
    throw new Error('Speicher gesperrt');
  };
  const lesen = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(verweigern);
  const setzen = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(verweigern);
  const host = document.createElement('div');
  const root = createRoot(host);
  function Probe() {
    const { uiGroesse, setUiGroesse } = useUiGroesseEinstellung();
    const faktor = useUiSkalierungsFaktor();
    return (
      <button onClick={() => setUiGroesse('gross')}>
        {uiGroesse} {faktor}
      </button>
    );
  }
  try {
    await act(async () =>
      root.render(
        <UiGroesseProvider>
          <Probe />
        </UiGroesseProvider>,
      ),
    );
    expect(host.textContent).toBe('normal 1');
    await act(async () => host.querySelector('button')?.click());
    expect(host.textContent).toBe('gross 1.15');
  } finally {
    await act(async () => root.unmount());
    lesen.mockRestore();
    setzen.mockRestore();
    vi.unstubAllGlobals();
  }
});
