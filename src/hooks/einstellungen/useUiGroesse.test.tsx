// @vitest-environment jsdom
// Prüft die Skalierung während einer Sitzung mit gesperrtem localStorage. Eine nicht
// gespeicherte Auswahl wirkt nicht vorübergehend (siehe useEinstellungsbearbeitung.test).
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { UiGroesseProvider } from './UiGroesseProvider';
import { useUiSkalierungsFaktor } from './useUiGroesse';

it('zeigt bei gesperrtem Speicher den Standard', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const verweigern = () => {
    throw new Error('Speicher gesperrt');
  };
  const lesen = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(verweigern);
  const setzen = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(verweigern);
  const host = document.createElement('div');
  const root = createRoot(host);
  function Probe() {
    return <output>{useUiSkalierungsFaktor()}</output>;
  }
  try {
    await act(async () =>
      root.render(
        <UiGroesseProvider>
          <Probe />
        </UiGroesseProvider>,
      ),
    );
    expect(host.textContent).toBe('1');
  } finally {
    await act(async () => root.unmount());
    lesen.mockRestore();
    setzen.mockRestore();
    vi.unstubAllGlobals();
  }
});
