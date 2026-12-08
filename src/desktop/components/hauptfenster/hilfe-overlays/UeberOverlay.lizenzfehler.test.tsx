// @vitest-environment jsdom
import { act } from 'react';
import { assert, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { UeberOverlay } from './UeberOverlay';

const importiereLizenzen = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '9.9.9' }));
vi.mock('@/../THIRD-PARTY-LICENSES?raw', () => importiereLizenzen());

const dom = domTestWurzel();

it('lädt Lizenzen erst beim Aufklappen und zeigt den Importfehler im offenen Abschnitt', async () => {
  importiereLizenzen.mockRejectedValue(new Error('Datei fehlt'));
  await act(async () => dom.root.render(<UeberOverlay onSchliessen={vi.fn()} />));
  expect(importiereLizenzen).not.toHaveBeenCalled();
  const knopf = dom.host.querySelector<HTMLButtonElement>('button[aria-expanded]');
  assert(knopf);
  await act(async () => knopf.click());
  await vi.waitFor(() =>
    expect(dom.host.querySelector('pre')?.textContent).toBe(
      'Drittlizenzen konnten nicht geladen werden.',
    ),
  );
  expect(importiereLizenzen).toHaveBeenCalledTimes(1);
  await act(async () => knopf.click());
  expect(dom.host.querySelector('pre')).toBeNull();
});
