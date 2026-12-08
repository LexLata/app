// @vitest-environment jsdom
// useSystemZurueck.test.tsx
// System-Zurück über die Overlay-Steuerung (Plan Mobile 1, Phase 2, P2-A2):
// interne Zurück-Aktion, Sperre, unbedienbare Ebene, Vorrang der Tastatur und
// Anmeldung nur bei konsumierbarem Zustand; außerhalb von Android keine Anmeldung.
import { act, useLayoutEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import {
  useOverlaySteuerung,
  type OverlaySteuerung,
} from '@/mobile/overlay/stapel/useOverlaySteuerung';
import { systemZurueckAktion, useSystemZurueck } from './useSystemZurueck';

const os = vi.hoisted(() => ({ plattform: 'android', handler: new Set<() => void>() }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => os.plattform }));
vi.mock('@tauri-apps/api/app', () => ({
  onBackButtonPress: async (handler: () => void) => {
    os.handler.add(handler);
    return { unregister: async () => void os.handler.delete(handler) };
  },
}));

const DARSTELLUNG = { a: 'vollbild', b: 'vollbild' } as const;
const dom = domTestWurzel();
let steuerung: OverlaySteuerung<'a' | 'b'>;
let tastatur: (() => void) | null = null;
let bedienbar = true;
let auswahl: (() => void) | null = null;

function Pruefling() {
  const eigene = useOverlaySteuerung(DARSTELLUNG);
  useLayoutEffect(() => {
    steuerung = eigene;
  });
  useSystemZurueck(
    systemZurueckAktion({
      tastaturSchliessen: tastatur,
      auswahlAbbrechen: auswahl,
      overlayOffen: eigene.stapel.length > 0,
      bedienbar,
      overlayZurueck: () => void eigene.zurueck(),
    }),
  );
  return null;
}
const rendere = () => act(async () => dom.root.render(<Pruefling />));
async function druecke() {
  await act(async () => [...os.handler].forEach((h) => h()));
}
const arten = () => steuerung.stapel.map((e) => e.art);

beforeEach(async () => {
  os.handler.clear();
  tastatur = null;
  auswahl = null;
  bedienbar = true;
  await rendere();
});

it('nutzt zuerst die interne Zurück-Aktion der obersten Ebene, danach schließt es sie', async () => {
  await act(async () => void steuerung.oeffne('a'));
  await act(async () => void steuerung.oeffne('b'));
  let unteransicht = true;
  const id = steuerung.stapel.at(-1)?.id ?? 0;
  steuerung.meldeVertrag(id, {
    zurueck: () => {
      if (!unteransicht) return false;
      unteransicht = false;
      return true;
    },
  });
  await vi.waitFor(() => expect(os.handler.size).toBe(1));
  await druecke();
  expect(unteransicht).toBe(false);
  expect(arten()).toEqual(['a', 'b']);
  await druecke();
  expect(arten()).toEqual(['a']);
  await druecke();
  expect(arten()).toEqual([]);
  await vi.waitFor(() => expect(os.handler.size).toBe(0));
});

it('beachtet die Sperre: beansprucht, schließt aber nichts', async () => {
  await act(async () => void steuerung.oeffne('a'));
  const zurueck = vi.fn(() => true);
  steuerung.meldeVertrag(steuerung.stapel[0]?.id ?? 0, { gesperrt: true, zurueck });
  await vi.waitFor(() => expect(os.handler.size).toBe(1));
  await druecke();
  expect(arten()).toEqual(['a']);
  expect(zurueck).not.toHaveBeenCalled();
});

it('wirkt bei unbedienbarer oberster Ebene nicht, gibt die Taste aber auch nicht frei', async () => {
  await act(async () => void steuerung.oeffne('a'));
  bedienbar = false;
  await rendere();
  await vi.waitFor(() => expect(os.handler.size).toBe(1));
  await druecke();
  expect(arten()).toEqual(['a']);
});

it('schließt eine sichtbare Tastatur vor dem Overlay', async () => {
  await act(async () => void steuerung.oeffne('a'));
  tastatur = vi.fn();
  await rendere();
  await druecke();
  expect(tastatur).toHaveBeenCalledTimes(1);
  expect(arten()).toEqual(['a']);
});

it('beendet eine aktive Textauswahl nach der Tastatur und vor dem Overlay', async () => {
  await act(async () => void steuerung.oeffne('a'));
  tastatur = vi.fn(() => {
    tastatur = null;
  });
  auswahl = vi.fn(() => {
    auswahl = null;
  });
  await rendere();
  await druecke();
  expect(tastatur).toBeNull();
  await rendere();
  await druecke();
  expect(auswahl).toBeNull();
  expect(arten()).toEqual(['a']);
});

it('beansprucht Zurück für eine aktive Auswahl ohne Overlay genau einmal und gibt es danach frei', async () => {
  const abbrechen = vi.fn(() => {
    auswahl = null;
  });
  auswahl = abbrechen;
  await rendere();
  await vi.waitFor(() => expect(os.handler.size).toBe(1));
  await druecke();
  expect(abbrechen).toHaveBeenCalledTimes(1);
  await rendere();
  await vi.waitFor(() => expect(os.handler.size).toBe(0));
});

it('meldet sich außerhalb von Android nie an', async () => {
  // Plattform wird je Fenster einmal ermittelt; hier über ein frisches Modul.
  vi.resetModules();
  os.plattform = 'ios';
  const { uebernimmSystemZurueck } = await import('@/lib/plattform/tauriHelpers');
  const abmelden = await uebernimmSystemZurueck(() => {});
  expect(os.handler.size).toBe(0);
  await abmelden();
  os.plattform = 'android';
});

it('berücksichtigt die fachliche Schließentscheidung nach der Tastatur', async () => {
  await act(async () => void steuerung.oeffne('a'));
  const entscheideSchliessen = vi.fn(async () => false);
  steuerung.meldeVertrag(steuerung.stapel[0]?.id ?? 0, { entscheideSchliessen });

  tastatur = vi.fn();
  await rendere();
  await vi.waitFor(() => expect(os.handler.size).toBe(1));
  await druecke();
  expect(tastatur).toHaveBeenCalledOnce();
  expect(entscheideSchliessen).not.toHaveBeenCalled();

  tastatur = null;
  await rendere();
  await druecke();
  expect(entscheideSchliessen).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['a']);
  entscheideSchliessen.mockResolvedValueOnce(true);
  await druecke();
  expect(arten()).toEqual([]);
});
