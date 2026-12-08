// @vitest-environment jsdom
// MarkierungskonfliktFenster.titel.test.tsx
// Das Desktop-Fenster zeigt die Konfliktanzahl im nativen Fenstertitel; ein Titelfehler
// berührt die geladene Liste nicht. Wann die Ansicht welche Anzahl meldet, prüft
// components/markierungskonfliktansicht/useKonfliktansicht.laden.test.tsx.
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => {
  const zustand: {
    laden: ReturnType<typeof vi.fn>;
    titel: ReturnType<typeof vi.fn>;
    neuLaden?: () => void;
  } = { laden: vi.fn(), titel: vi.fn() };
  return zustand;
});
// Nur der Ladeweg der Anzeige ist gesteuert; alles Übrige bleibt echt.
vi.mock('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index', async (original) => ({
  ...(await original<
    typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index')
  >()),
  ladeMarkierungskonflikteFuerAnzeige: m.laden,
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => null, isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (name: string, callback: () => void) => {
    if (name === 'markierungskonflikte-geaendert') m.neuLaden = callback;
    return () => {};
  },
}));
vi.mock('@tauri-apps/api/window', () => ({
  currentMonitor: async () => null,
  LogicalSize: class {},
  getCurrentWindow: () => ({
    setTitle: m.titel,
    setSize: async () => {},
    center: async () => {},
    show: async () => {},
    close: async () => {},
    onCloseRequested: async () => () => {},
  }),
}));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ label: 'markierungskonflikte', listen: async () => () => {} }),
}));

import Fenster from './MarkierungskonfliktFenster';

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.setItem('lexlata.markierungskonfliktErklaerungGelesen', 'true');
  m.laden.mockReset();
  m.titel.mockReset().mockResolvedValue(undefined);
  m.neuLaden = undefined;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('setzt den Fenstertitel mit der Anzahl aller Konfliktzeilen und aktualisiert ihn beim Nachladen', async () => {
  m.laden
    .mockResolvedValueOnce({
      pruefstatus: 'aktuell',
      gesetze: [
        {
          gesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
          eintraege: [
            {
              schluessel: 'm',
              ausgangsstelle: normAusgangsstelle('§ 1'),
              bezeichnungAnzeige: '§ 1',
              markierungstyp: 'kommentar',
              eigenerKonflikt: 'pauschalerBezugUnpassend',
              zielKonflikte: [],
            },
          ],
        },
        { gesetz: gesetzesreferenz({ kurztitel: 'Fehlt' }), fehlendesGesetz: true, eintraege: [] },
      ],
    })
    .mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  await act(async () => root.render(<Fenster />));
  await vi.waitFor(() => expect(m.titel).toHaveBeenLastCalledWith('Markierungskonflikte (2)'));
  await vi.waitFor(() => expect(m.neuLaden).toBeDefined());
  await act(async () => m.neuLaden?.());
  await vi.waitFor(() => expect(m.titel).toHaveBeenLastCalledWith('Markierungskonflikte (0)'));
});

it('behandelt einen Fehler beim Setzen des Titels unabhängig vom Laden der Konflikte', async () => {
  m.laden.mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  m.titel.mockRejectedValue(new Error('Titel nicht gesetzt'));
  await act(async () => root.render(<Fenster />));
  await vi.waitFor(() => expect(m.titel).toHaveBeenCalled());
  await act(async () => {});
  expect(container.textContent).toContain('Keine Markierungskonflikte vorhanden.');
  expect(container.textContent).not.toContain('konnten nicht geladen werden');
});
