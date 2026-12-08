// @vitest-environment jsdom
// Prüft die Plattformart des UiGroesseProvider: mobile Rohwerte für alle
// Stil-Hooks, Desktop als Standard und Umschalten der UI-Größe ohne Remount.
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import type { Plattformart } from '@/lib/plattform/plattformart';
import { useIconGroessen, useTextRollen } from './useTextRollen';
import { useAbstandRollen } from './useAbstandRollen';
import { useRadiusRollen } from './useRadiusRollen';
import { useButtonRollen } from './useButtonRollen';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const montiert = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  montiert.mockClear();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

function Probe() {
  const text = useTextRollen();
  const icons = useIconGroessen();
  const abstand = useAbstandRollen();
  const radius = useRadiusRollen();
  const buttons = useButtonRollen();
  useEffect(() => montiert(), []);
  return (
    <button onClick={() => einstellungen.uiGroesse.schreibe('gross')}>
      {JSON.stringify({
        text: text.standardtext.fontSize,
        icon: icons.iconButton,
        abstand: abstand.standard,
        radius: radius.standard,
        button: buttons.primaer().fontSize,
      })}
    </button>
  );
}

async function rendere(plattformart?: Plattformart, ohneProvider = false) {
  await act(async () =>
    root.render(
      ohneProvider ? (
        <Probe />
      ) : (
        <UiGroesseProvider plattformart={plattformart}>
          <Probe />
        </UiGroesseProvider>
      ),
    ),
  );
  return () => JSON.parse(host.textContent ?? '');
}

it('liefert im mobilen Baum mobile Rohwerte und propagiert Groß ohne Remount', async () => {
  const werte = await rendere('mobile');
  expect(werte()).toEqual({ text: 15, icon: 22, abstand: 8, radius: 6, button: 15 });
  await act(async () => host.querySelector('button')?.click());
  expect(werte()).toEqual({ text: 17, icon: 25, abstand: 9, radius: 7, button: 17 });
  expect(montiert).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('lexlata.uiGroesse')).toBe('gross');
});

it('verwendet mit Provider ohne Angabe Desktop-Rohwerte und die gespeicherte UI-Größe', async () => {
  localStorage.setItem('lexlata.uiGroesse', 'klein');
  const werte = await rendere();
  expect(werte()).toEqual({ text: 12, icon: 16, abstand: 7, radius: 5, button: 12 });
});

it('fällt ohne Provider auf Desktop und Faktor 1 zurück', async () => {
  localStorage.setItem('lexlata.uiGroesse', 'gross');
  const werte = await rendere(undefined, true);
  expect(werte()).toEqual({ text: 13, icon: 18, abstand: 8, radius: 6, button: 13 });
});
