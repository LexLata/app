// @vitest-environment jsdom
// useAuswahlkuerzel.test.tsx
// Hardwarekürzel der Auswahlleiste: wirken nur bei sichtbarer Leiste genau wie
// das Leistensymbol (gleicher Handler, Leiste danach ausgeblendet); ohne Leiste,
// ohne Freigabe oder ohne angebundene Aktion bleibt das Ereignis unberührt.
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useAuswahlkuerzel } from './auswahl.index';

const dom = domTestWurzel();
let unterstreichen = vi.fn();
let hervorheben = vi.fn();
let ausgefuehrt = vi.fn();

beforeEach(() => {
  unterstreichen = vi.fn();
  hervorheben = vi.fn();
  ausgefuehrt = vi.fn();
});

// Freigabe wie mobil: Cmd+U unterstreicht, Cmd+Shift+U hebt hervor.
function erkenne(e: KeyboardEvent): 'unterstreichung' | 'hervorhebung' | null {
  if (!e.metaKey || e.key.toLowerCase() !== 'u') return null;
  return e.shiftKey ? 'hervorhebung' : 'unterstreichung';
}

function Ansicht({
  leisteSichtbar,
  mitFreigabe = true,
  nurUnterstreichen = false,
}: {
  leisteSichtbar: boolean;
  mitFreigabe?: boolean;
  nurUnterstreichen?: boolean;
}) {
  useAuswahlkuerzel({
    leisteSichtbar,
    erkenne: mitFreigabe ? erkenne : undefined,
    aktionen: {
      unterstreichung: unterstreichen,
      hervorhebung: nurUnterstreichen ? undefined : hervorheben,
    },
    onAusgefuehrt: ausgefuehrt,
  });
  return null;
}

function druecke(key: string, optionen: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...optionen });
  act(() => void window.dispatchEvent(event));
  return event.defaultPrevented;
}

it('löst bei sichtbarer Leiste genau die Aktion des Symbols aus und blendet die Leiste aus', async () => {
  await act(async () => dom.root.render(<Ansicht leisteSichtbar />));
  expect(druecke('u', { metaKey: true })).toBe(true);
  expect(unterstreichen).toHaveBeenCalledOnce();
  expect(hervorheben).not.toHaveBeenCalled();
  expect(ausgefuehrt).toHaveBeenCalledOnce();
  expect(druecke('U', { metaKey: true, shiftKey: true })).toBe(true);
  expect(hervorheben).toHaveBeenCalledOnce();
  expect(ausgefuehrt).toHaveBeenCalledTimes(2);
});

it('beansprucht gehaltene Tasten, ohne die Aktion zu wiederholen', async () => {
  await act(async () => dom.root.render(<Ansicht leisteSichtbar />));
  expect(druecke('u', { metaKey: true, repeat: true })).toBe(true);
  expect(unterstreichen).not.toHaveBeenCalled();
  expect(ausgefuehrt).not.toHaveBeenCalled();
});

it('lässt das Ereignis ohne sichtbare Leiste (fehlende Auswahl) unberührt', async () => {
  await act(async () => dom.root.render(<Ansicht leisteSichtbar={false} />));
  expect(druecke('u', { metaKey: true })).toBe(false);
  expect(druecke('U', { metaKey: true, shiftKey: true })).toBe(false);
  expect(unterstreichen).not.toHaveBeenCalled();
  expect(hervorheben).not.toHaveBeenCalled();
});

it('lässt nicht freigegebene Tasten, fehlende Freigabe und nicht angebundene Aktionen unberührt', async () => {
  await act(async () => dom.root.render(<Ansicht leisteSichtbar nurUnterstreichen />));
  expect(druecke('u')).toBe(false);
  expect(druecke('U', { metaKey: true, shiftKey: true })).toBe(false);
  await act(async () => dom.root.render(<Ansicht leisteSichtbar mitFreigabe={false} />));
  expect(druecke('u', { metaKey: true })).toBe(false);
  expect(unterstreichen).not.toHaveBeenCalled();
  expect(hervorheben).not.toHaveBeenCalled();
  expect(ausgefuehrt).not.toHaveBeenCalled();
});
