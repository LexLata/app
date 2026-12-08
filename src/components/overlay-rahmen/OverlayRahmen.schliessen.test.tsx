// @vitest-environment jsdom
// OverlayRahmen.schliessen.test.tsx
// Gemeinsames Schließverhalten aller Overlays: Escape und Hintergrundklick schließen,
// Klicks in den Inhalt nicht; Sperre und geschlossener Rahmen schließen nie.
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { OverlayKopfzeile, OverlayRahmen, OVERLAY_BREITE_NORMAL } from './overlay-rahmen.index';

const { setFocus } = vi.hoisted(() => ({ setFocus: vi.fn(async () => {}) }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setFocus }),
}));

const dom = domTestWurzel();

async function zeige(onSchliessen: () => void, kannSchliessen?: boolean) {
  await act(async () =>
    dom.root.render(
      <OverlayRahmen
        onSchliessen={onSchliessen}
        breite={OVERLAY_BREITE_NORMAL}
        kannSchliessen={kannSchliessen}
      >
        <OverlayKopfzeile titel="Titel" />
        <p>Inhalt</p>
      </OverlayRahmen>,
    ),
  );
}
const escape = () =>
  act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
const klick = (element: Element | null) =>
  act(async () => {
    if (!(element instanceof HTMLElement)) throw new Error('Element fehlt');
    element.click();
  });

it('schließt über Escape, Hintergrund und Schließen-Knopf, lässt Inhaltsklicks zu', async () => {
  const schliessen = vi.fn();
  await zeige(schliessen);
  await klick(dom.host.querySelector('p'));
  expect(schliessen).not.toHaveBeenCalled();
  await escape();
  expect(schliessen).toHaveBeenCalledTimes(1);
  await klick(dom.host.querySelector('[data-overlay-aktiv]'));
  expect(schliessen).toHaveBeenCalledTimes(2);
  await klick(dom.host.querySelector('button'));
  expect(schliessen).toHaveBeenCalledTimes(3);
});

it('wendet die Sperre auf alle Schließwege an und gibt sie mit Ende der Aktion frei', async () => {
  const schliessen = vi.fn();
  await zeige(schliessen);
  await zeige(schliessen, false);
  await escape();
  await klick(dom.host.querySelector('[data-overlay-aktiv]'));
  expect(dom.host.querySelector('button')?.disabled).toBe(true);
  await klick(dom.host.querySelector('button'));
  expect(schliessen).not.toHaveBeenCalled();
  await zeige(schliessen, true);
  expect(dom.host.querySelector('button')?.disabled).toBe(false);
  await klick(dom.host.querySelector('button'));
  expect(schliessen).toHaveBeenCalledOnce();
});

it('reagiert nach dem Schließen nicht mehr auf Escape', async () => {
  const schliessen = vi.fn();
  await zeige(schliessen);
  await act(async () => dom.root.render(<></>));
  await escape();
  expect(schliessen).not.toHaveBeenCalled();
});

it('fordert beim Öffnen Fensterfokus über Tauri an', async () => {
  setFocus.mockClear();
  await zeige(vi.fn());
  await vi.waitFor(() => expect(setFocus).toHaveBeenCalledOnce());
  await zeige(vi.fn(), false);
  expect(setFocus).toHaveBeenCalledOnce();
});
