// @vitest-environment jsdom
// P1-A9: Banner zum Importende nennt bei Fehlern deren Anzahl.
// Gemockt sind nur Dateisystem und native Tauri-Grenzen.
const { mitRegistriertemImportvorgang } = await vi.hoisted(
  () => import('@/test/plattform/datenordnerAttrappe'),
);
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';

const dateien = vi.hoisted(() => new Map<string, string>());
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: async (pfad: string) => {
    const inhalt = dateien.get(pfad);
    if (inhalt === undefined) throw new Error('Datei fehlt');
    return inhalt;
  },
  readFile: async () => {
    throw new Error('Archiv fehlt');
  },
  exists: async () => false,
  readDir: async () => [],
  mkdir: async () => {},
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitRegistriertemImportvorgang(
    vi.fn(async (name: string) => (name === 'datei_sperre_erwerben' ? 'token' : undefined)),
  ),
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: vi.fn(async () => {}),
  listen: async () => () => {},
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
}));

import { useDateiImportAktionen } from './dateiaustausch-bedienung.index';
import { leseBannerStand } from '@/lib/banner/banner.index';
import { leseDateiImportZustand, starteDateiImport } from '@/lib/import-export/import-export.index';

const h = domTestWurzel();

function Pruefling() {
  // Ein anderes Overlay ist offen: der Bericht wird per Banner angeboten.
  useDateiImportAktionen(() => 'tastenkuerzel', vi.fn());
  return null;
}

it('P1-A9: Banner zum Importende nennt die Anzahl der Fehler', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  dateien.set('/x/a.xml', '<unbekannt/>');
  dateien.set('/x/b.xml', '<unbekannt/>');
  await act(async () => h.root.render(<Pruefling />));
  await act(async () => {
    expect(starteDateiImport(['/x/a.xml', '/x/b.xml'])).toBe(true);
  });
  await vi.waitFor(() => expect(leseDateiImportZustand().art).toBe('fertig'));
  const banner = leseBannerStand().at(-1);
  expect(banner?.text).toMatch(/\b2\b/);
  expect(banner?.aktion).toBeDefined();
});
