// @vitest-environment jsdom
// Externe Links werden bei Betätigung nativ geöffnet.
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { UeberLexLata } from './UeberLexLata';

const nativ = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: nativ.invoke }));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '9.9.9' }));
const dom = domTestWurzel();
beforeEach(() => {
  nativ.invoke.mockReset().mockResolvedValue(undefined);
});

it('öffnet externe Links erst bei Betätigung über den nativen Befehl', async () => {
  await act(async () => dom.root.render(<UeberLexLata />));
  const links = [...dom.host.querySelectorAll<HTMLAnchorElement>('a')];
  expect(links.length).toBeGreaterThan(0);
  expect(nativ.invoke).not.toHaveBeenCalled();
  for (const link of links) {
    await act(async () => {
      const klick = new MouseEvent('click', { bubbles: true, cancelable: true });
      link.dispatchEvent(klick);
      expect(klick.defaultPrevented).toBe(true);
    });
    expect(nativ.invoke).toHaveBeenLastCalledWith('ueber_link_oeffnen', {
      url: link.getAttribute('href'),
    });
  }
  expect(nativ.invoke).toHaveBeenCalledTimes(links.length);
});

it('zeigt einen Fehler an, wenn das native Öffnen fehlschlägt', async () => {
  nativ.invoke.mockRejectedValueOnce(new Error('Kein Browser'));
  await act(async () => dom.root.render(<UeberLexLata />));
  await act(async () => dom.host.querySelector('a')?.click());
  expect(dom.host.querySelector('[role="alert"]')).not.toBeNull();
  await act(async () => dom.host.querySelector('a')?.click());
  expect(dom.host.querySelector('[role="alert"]')).toBeNull();
});
