// @vitest-environment jsdom
// euEinstellungen.test.ts
// Gemeinsame Lese-, Hook- und Exportverträge der EU-Einstellungen.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useEinstellungsbearbeitung } from '@/hooks/einstellungen/useEinstellungsbearbeitung';
import {
  baueEinstellungenXML,
  leseEuFassung,
  wendeEinstellungenXMLAn,
} from '@/lib/einstellungen/einstellungen.index';

const EU_DURCHFUEHRUNGSAKT_SUCHE_KEY = 'lexlata.euDurchfuehrungsaktSuche';
// Externe Dateigrenze: Das Backup läuft echt, schreibt aber nicht in den Datenordner.
vi.mock('@/lib/persistenz/kern/dateizugriff/dateizugriff.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  appDatenSchreiben: async () => {},
  appDatenLoeschen: async () => {},
  appDatenExistiert: async () => false,
  mitDateiSperre: async (_pfad: string, aktion: (token: string) => Promise<unknown>) =>
    aktion('token'),
}));
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
it.each([null, 'falsch', 'original', 'konsolidiert', 'konsolidiert-mit-erwaegungsgruenden'])(
  'Hook und synchrones Lesen stimmen bei %s überein',
  async (roh) => {
    if (roh !== null) localStorage.setItem('lexlata.euFassung', roh);
    let zustand!: ReturnType<typeof useEinstellungsbearbeitung>;
    function Ansicht() {
      zustand = useEinstellungsbearbeitung('sofort');
      return null;
    }
    await act(async () => root.render(createElement(Ansicht)));
    expect(zustand.werte.euFassung).toBe(leseEuFassung());
    expect(zustand.werte.euFassung).toBe(
      roh === 'original' || roh === 'konsolidiert' ? roh : 'konsolidiert-mit-erwaegungsgruenden',
    );
    expect(zustand.werte.euDurchfuehrungsaktSuche).toBe(false);
    await act(async () => {
      zustand.aendere('euFassung', 'konsolidiert-mit-erwaegungsgruenden');
      zustand.aendere('euDurchfuehrungsaktSuche', true);
    });
    expect(localStorage.getItem(EU_DURCHFUEHRUNGSAKT_SUCHE_KEY)).toBe('true');
    const xml = baueEinstellungenXML();
    expect(xml).toContain('<euFassung>konsolidiert-mit-erwaegungsgruenden</euFassung>');
    expect(xml).toContain('<euDurchfuehrungsaktSuche>true</euDurchfuehrungsaktSuche>');
    localStorage.clear();
    await act(async () => wendeEinstellungenXMLAn(xml));
    expect(zustand.werte.euFassung).toBe('konsolidiert-mit-erwaegungsgruenden');
    expect(zustand.werte.euDurchfuehrungsaktSuche).toBe(true);
    expect(leseEuFassung()).toBe('konsolidiert-mit-erwaegungsgruenden');
  },
);
