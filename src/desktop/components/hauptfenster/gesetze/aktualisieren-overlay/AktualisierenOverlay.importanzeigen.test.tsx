const { mitRegistriertemImportvorgang } = await vi.hoisted(
  () => import('@/test/plattform/datenordnerAttrappe'),
);
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// @vitest-environment jsdom
// AktualisierenOverlay.importanzeigen.test.tsx
// Anzeigegrenzen schützen Normangaben in der Kandidatenliste und in Fehlermeldungen.
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { AktualisierenTestansicht } from '@/test/hauptfenster/AktualisierenTestansicht';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));
const io = vi.hoisted(() => ({ lesen: vi.fn(), invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitRegistriertemImportvorgang(io.invoke) }));
vi.mock('@tauri-apps/plugin-fs', () => ({ readTextFile: io.lesen }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
import { importindexFixture } from '@/test/import/europaImportFixtures';
const h = domTestWurzel();
const roh = 'Art. 1 Abs. 1';
const geschuetzt = 'Art.\u00a01 Abs.\u00a01';
function button(text: string) {
  return Array.from(h.host.querySelectorAll('button')).find((el) => el.textContent === text)!;
}
beforeEach(() => {
  vi.clearAllMocks();
  io.invoke.mockImplementation(async (name: string) => {
    if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten')
      throw new Error(`${roh} konnte nicht geprüft werden.`);
  });
  io.lesen.mockResolvedValue(
    importindexFixture(
      'de-bund',
      '<gesetz><kurztitel>Art. 1 Abs. 1</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>test</abrufkennung></gesetz>',
    ),
  );
});

it('schützt Kandidaten und Fehler einschließlich Tooltip; Aktualisierung erhält die Originalreferenz', async () => {
  const gesetz: GesetzDarstellung = {
    normgeber: 'de-bund',
    kurztitel: roh,
    langtitel: roh,
    aenderungsvermerk: `Geändert: ${roh}`,
    elemente: [],
    hatGliederungsartikel: false,
  };
  await act(async () =>
    h.root.render(
      <AktualisierenTestansicht
        gesetze={alsSuchverzeichniseintraege([gesetz])}
        onSchliessen={vi.fn()}
        onInfoAktualisiert={vi.fn()}
      />,
    ),
  );
  expect(h.host.textContent).toContain(geschuetzt);
  expect(h.host.textContent).toContain(`Geändert: ${geschuetzt}`);
  await act(async () => button('Aktualisieren').click());
  expect(io.invoke).toHaveBeenCalledWith('gesetz_vorgangs_sperre_versuchen_zu_erhalten', {
    besitznachweis: expect.any(String),
    gesetzesreferenzSchluessel: JSON.stringify(['de-bund', roh.toLowerCase()]),
  });
  expect(h.host.querySelector('[title]')?.getAttribute('title')).toBe(
    `${geschuetzt} konnte nicht geprüft werden.`,
  );
  expect(h.host.textContent).toContain(`✗ ${geschuetzt} konnte nicht geprüft werden.`);
  expect(gesetz.kurztitel).toBe(roh);
});
