// @vitest-environment jsdom
// ImportindexOverlay.test.tsx
// Die dritte Kategorie verwendet dieselben Verwaltungsaktionen und Sperren.
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
const m = vi.hoisted(() => ({
  aktualisieren: vi.fn().mockResolvedValue({ erfolg: true, anzahl: 1000 }),
  status: vi.fn().mockResolvedValue({ herkunft: 'standard', quellabrufzeit: null }),
}));
vi.mock('@/lib/import/importindex/importindex.index', () => ({
  importindexStatus: m.status,
  istImportindexAktiv: () => false,
  stelleStandardWieder: vi.fn(),
  aktualisiereImportindex: m.aktualisieren,
}));
import { ImportindexOverlay } from './ImportindexOverlay';
const dom = domTestWurzel();
it('zeigt Europarecht als dritte Kategorie und startet dessen Aktualisierung', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  await act(async () => dom.root.render(<ImportindexOverlay onSchliessen={() => undefined} />));
  expect(dom.host.textContent).toContain('Importindex Europarecht');
  const buttons = [...dom.host.querySelectorAll<HTMLButtonElement>('button')].filter(
    (b) => b.textContent === 'Aktualisieren',
  );
  expect(buttons).toHaveLength(3);
  await act(async () => buttons[2]!.click());
  expect(m.aktualisieren).toHaveBeenCalledWith('eu');
  expect(buttons[2]!.disabled).toBe(true);
  expect(dom.host.textContent).toContain('Wird aktualisiert');
  vi.restoreAllMocks();
});

it('zeigt den letzten Prüfzeitpunkt und die jeweilige Herkunft an', async () => {
  const quellabrufzeit = new Date('2026-01-15T12:00:00Z');
  const herkunft = { 'de-bund': 'standard', 'de-bw': 'nutzer', eu: 'datenbank' };
  m.status.mockImplementation(async (kategorie: keyof typeof herkunft) => ({
    quellabrufzeit,
    herkunft: herkunft[kategorie],
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  try {
    await act(async () => dom.root.render(<ImportindexOverlay onSchliessen={() => undefined} />));
    const datum = new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(quellabrufzeit);
    for (const anzeige of ['Standard-Importindex', 'Selbst erstellt', 'LexLata-Datenbank']) {
      expect(dom.host.textContent?.replaceAll('\u00a0', ' ')).toContain(
        `${anzeige} · Zuletzt geprüft am ${datum}`,
      );
    }
  } finally {
    vi.restoreAllMocks();
  }
});
