// @vitest-environment jsdom
// Wegwahl der Sammelaktion über die LexLata-Datenbank; ausschließlich native Zugriffe sind ersetzt.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { alleBannerSchliessen } from '@/lib/banner/banner.index';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { AktualisierenTestansicht } from '@/test/hauptfenster/AktualisierenTestansicht';

const io = vi.hoisted(() => ({
  lesen: vi.fn(),
  invoke: vi.fn(),
  fetch: vi.fn(),
  datenbank: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-fs', () => ({ readTextFile: io.lesen }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitDatenordner((name, ...argumente) => {
    if (name === 'import_aktualisierung_starten')
      return Promise.resolve(argumente[0]?.vorgangskennung);
    if (name === 'app_vorgang_beginnen') return io.datenbank();
    return io.invoke(name, ...argumente);
  }),
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));

const LEERER_DATENBANKINDEX = {
  art: 'index',
  ergebnis: {
    Ok: '<datenbankindex version="1"><infos><verarbeitungszeit>2026-12-01T00:00:00Z</verarbeitungszeit></infos><inhalt/></datenbankindex>',
  },
};
const h = domTestWurzel();
const titel = (anzahl: number) => Array.from({ length: anzahl }, (_, i) => `Gesetz${i + 1}`);
const ungeschuetzt = (kurztitel: string) =>
  gesetzDarstellung({
    kurztitel,
    normgeber: 'de-bund',
    quellabrufzeit: new Date('2026-11-01'),
    quellabrufzeitVorhanden: true,
  });
const geschuetzt = (kurztitel: string) => gesetzDarstellung({ kurztitel, normgeber: 'de-bund' });

function setzeImportindex(kurztitel: string[]) {
  io.lesen.mockResolvedValue(
    importindexFixture(
      'de-bund',
      kurztitel
        .map(
          (t) =>
            `<gesetz><kurztitel>${t}</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>${t}</abrufkennung></gesetz>`,
        )
        .join(''),
    ),
  );
}
async function zeichne(gesetze: GesetzDarstellung[]) {
  const eintraege = alsSuchverzeichniseintraege(gesetze);
  const ansicht = (
    <AktualisierenTestansicht
      onInfoAktualisiert={vi.fn()}
      onSchliessen={vi.fn()}
      gesetze={eintraege}
    />
  );
  await act(async () => h.root.render(ansicht));
}
const haken = () =>
  [...h.host.querySelectorAll('label')]
    .find((label) => label.textContent === 'Wenn möglich über die LexLata-Datenbank aktualisieren')
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]');
const klicke = async (element: HTMLElement | null | undefined) => act(async () => element?.click());
const button = (text: string) =>
  [...h.host.querySelectorAll('button')].find((b) => b.textContent === text);
const enter = async () =>
  act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  });
const gestartet = () =>
  io.invoke.mock.calls.filter(([name]) => name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten');
const WARNUNG = 'vollständig aus den Originalquellen abgerufen und verarbeitet';

beforeEach(() => {
  vi.clearAllMocks();
  alleBannerSchliessen();
  setzeImportindex(['BGB', 'GG']);
  io.datenbank.mockResolvedValue(LEERER_DATENBANKINDEX);
  io.invoke.mockImplementation(async (name: string) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : null,
  );
  io.fetch.mockRejectedValue(new Error('Netz nicht verfügbar'));
});

it('öffnet ohne Netz und Indexabruf mit gesetztem Haken und zeigt die Prüfzeit', async () => {
  await zeichne([ungeschuetzt('BGB'), ungeschuetzt('GG')]);
  expect(haken()?.checked).toBe(true);
  expect(h.host.textContent).toContain('Zuletzt geprüft: 1. November 2026');
  expect(io.datenbank).not.toHaveBeenCalled();
  expect(io.fetch).not.toHaveBeenCalled();
});

it('zeigt bei einer unbekannten Prüfzeit kein Datum', async () => {
  await zeichne([
    ungeschuetzt('BGB'),
    gesetzDarstellung({ kurztitel: 'GG', normgeber: 'de-bund', letzteNeuerungVorhanden: true }),
  ]);
  expect(h.host.textContent).toContain('Zuletzt geprüft: –');
});

it('ruft mit Haken genau einen Datenbankindex ab und prüft Gesetze ohne Angebot direkt', async () => {
  await zeichne([ungeschuetzt('BGB'), ungeschuetzt('GG')]);
  await enter();
  await vi.waitFor(() => expect(button('Alle aktualisieren')?.disabled).toBe(false));
  expect(io.datenbank).toHaveBeenCalledTimes(1);
  expect(gestartet()).toHaveLength(2);
});

it('ruft ohne Haken keinen Datenbankindex ab', async () => {
  await zeichne([ungeschuetzt('BGB'), ungeschuetzt('GG')]);
  await klicke(haken());
  expect(haken()?.checked).toBe(false);
  await klicke(button('Alle aktualisieren'));
  await vi.waitFor(() => expect(button('Alle aktualisieren')?.disabled).toBe(false));
  expect(io.datenbank).not.toHaveBeenCalled();
  expect(gestartet()).toHaveLength(2);
});

it('bricht bei gescheitertem Indexabruf ohne Direktabruf ab und verweist auf den Haken', async () => {
  setzeImportindex(titel(25));
  io.datenbank.mockRejectedValue(new Error('offline'));
  const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
  await zeichne(titel(25).map(ungeschuetzt));
  await klicke(button('Alle aktualisieren'));
  await vi.waitFor(() =>
    expect(h.host.textContent).toContain('Die LexLata-Datenbank ist derzeit nicht erreichbar.'),
  );
  expect(h.host.textContent).toContain('entfernen Sie den Haken');
  expect(gestartet()).toHaveLength(0);
  expect(io.fetch).not.toHaveBeenCalled();
  expect(h.host.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
  fehler.mockRestore();
});

it('warnt ohne Haken erst ab 20 ungeschützten Gesetzen der Sammelaktion, ohne Dialog', async () => {
  setzeImportindex([...titel(20), 'Geschuetzt']);
  await zeichne([...titel(19).map(ungeschuetzt), geschuetzt('Geschuetzt')]);
  await klicke(haken());
  expect(h.host.textContent).not.toContain(WARNUNG);

  await zeichne([...titel(20).map(ungeschuetzt), geschuetzt('Geschuetzt')]);
  await vi.waitFor(() => expect(h.host.textContent).toContain(WARNUNG));
  expect(h.host.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
  expect(button('Alle aktualisieren')?.disabled).toBe(false);

  await klicke(haken());
  expect(h.host.textContent).not.toContain(WARNUNG);
});

it('zählt für die Warnung nur die sichtbaren Treffer der Sammelaktion', async () => {
  setzeImportindex([...titel(20), 'Anderes']);
  await zeichne([...titel(20).map(ungeschuetzt), ungeschuetzt('Anderes')]);
  await klicke(haken());
  await vi.waitFor(() => expect(h.host.textContent).toContain(WARNUNG));
  await act(async () => {
    const input = h.host.querySelector<HTMLInputElement>('input[type="search"], input');
    const setzeWert = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    assert(input && setzeWert);
    setzeWert.call(input, 'Anderes');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(h.host.textContent).not.toContain(WARNUNG);
  await enter();
  await vi.waitFor(() => expect(button('1 Gesetz aktualisieren')?.disabled).toBe(false));
  expect(gestartet().map(([, args]) => args.gesetzesreferenzSchluessel)).toEqual([
    '["de-bund","anderes"]',
  ]);
});

it('P30-A1: blendet bei ausgeschalteter LexLata-Datenbank den Haken aus, warnt ab 20 und ruft keinen Index ab', async () => {
  localStorage.setItem('lexlata.datenbankVerwenden', 'false');
  try {
    setzeImportindex(titel(20));
    await zeichne(titel(19).map(ungeschuetzt));
    expect(haken()).toBeUndefined();
    expect(h.host.textContent).not.toContain(WARNUNG);
    await zeichne(titel(20).map(ungeschuetzt));
    await vi.waitFor(() => expect(h.host.textContent).toContain(WARNUNG));
    expect(h.host.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
    await klicke(button('Alle aktualisieren'));
    await vi.waitFor(() => expect(button('Alle aktualisieren')?.disabled).toBe(false));
    expect(io.datenbank).not.toHaveBeenCalled();
    expect(gestartet()).toHaveLength(20);
  } finally {
    localStorage.removeItem('lexlata.datenbankVerwenden');
  }
});

it('P30-A3: Wiedereinschalten in einem anderen Fenster zeigt den Haken wieder gesetzt', async () => {
  localStorage.setItem('lexlata.datenbankVerwenden', 'false');
  try {
    await zeichne([ungeschuetzt('BGB'), ungeschuetzt('GG')]);
    expect(haken()).toBeUndefined();
    await act(async () => {
      localStorage.setItem('lexlata.datenbankVerwenden', 'true');
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'lexlata.datenbankVerwenden', newValue: 'true' }),
      );
    });
    await vi.waitFor(() => expect(haken()?.checked).toBe(true));
  } finally {
    localStorage.removeItem('lexlata.datenbankVerwenden');
  }
});

it('aktualisiert ein einzelnes Gesetz auch mit Haken direkt ohne Datenbankindex', async () => {
  await zeichne([ungeschuetzt('BGB'), ungeschuetzt('GG')]);
  await klicke(
    [...h.host.querySelectorAll('button')].find((b) => b.textContent === 'Aktualisieren'),
  );
  await vi.waitFor(() => expect(gestartet()).toHaveLength(1));
  expect(io.datenbank).not.toHaveBeenCalled();
});

it('startet bei Enter auf dem Haken keine Sammelaktion', async () => {
  document.body.append(h.host);
  try {
    await zeichne([ungeschuetzt('BGB')]);
    const eingabe = haken();
    assert(eingabe);
    eingabe.focus();
    await act(async () => {
      eingabe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(gestartet()).toHaveLength(0);
    expect(io.datenbank).not.toHaveBeenCalled();
  } finally {
    h.host.remove();
  }
});
