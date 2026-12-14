// @vitest-environment jsdom
// Gesetzeskurzbefehle von der Oberfläche über Datei-/ZIP-Austausch bis zum Tastenaufruf.
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
const dateien = new Map<string, string>();
let plattform: 'macos' | 'windows';
let gesperrt = false;
const sperrstatusBeimVersand: boolean[] = [];
const emit = vi.fn(async (..._args: unknown[]) => {
  sperrstatusBeimVersand.push(gesperrt);
});
vi.mock('@tauri-apps/api/event', () => ({ emitTo: (...args: unknown[]) => emit(...args) }));
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeBanner: vi.fn(),
}));
vi.mock('@/lib/plattform/tauriHelpers', async (original) => ({
  ...(await original<typeof import('@/lib/plattform/tauriHelpers')>()),
  plattformFallsBekannt: () => plattform,
  holePlattform: async () => plattform,
  nativeDateiSpeichern: async ({ defaultPath }: { defaultPath: string }) =>
    `/export/${defaultPath.split('/').pop()}`,
}));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: async () => () => {} }),
}));
const schreiben = vi.fn(async (pfad: string, inhalt: string) => {
  dateien.set(pfad, inhalt);
});
const lesen = vi.fn(async (pfad: string) => {
  if (!dateien.has(pfad)) throw Error('nicht lesbar');
  return dateien.get(pfad)!;
});
const geschuetztLesen = vi.fn(async (pfad: string) => dateien.get(pfad) ?? null);
const ordnerLesen = vi.fn(async (ordner: string) =>
  [...dateien.keys()]
    .filter((p) => p.startsWith(`${ordner}/`))
    .map((p) => ({ name: p.slice(ordner.length + 1) })),
);
const loeschen = vi.fn(async (pfad: string) => {
  dateien.delete(pfad);
});
async function mitTestSperre(aktion: (token: string) => Promise<unknown>) {
  gesperrt = true;
  try {
    return await aktion('token');
  } finally {
    gesperrt = false;
  }
}
vi.mock('@/lib/persistenz/kern/kern.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/persistenz/kern/kern.index')>()),
  mitDateiSperre: async (_pfad: string, aktion: (token: string) => Promise<unknown>) =>
    mitTestSperre(aktion),
  mitGesetzDateiSperre: async (
    _ref: unknown,
    _ordner: string,
    _suffix: string,
    aktion: (token: string) => Promise<unknown>,
  ) => mitTestSperre(aktion),
  appDatenLesenGeschuetzt: (pfad: string) => geschuetztLesen(pfad),
}));
vi.mock('@/lib/persistenz/kern/dateizugriff/dateizugriff.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  EINSTELLUNGEN_ORDNER: 'einstellungen',
  sicherstelleOrdner: async () => undefined,
  appDatenLesenOderNull: async (pfad: string) => dateien.get(pfad) ?? null,
  appDatenLesen: (pfad: string) => lesen(pfad),
  appDatenLesenOhneHinweis: (pfad: string) => lesen(pfad),
  appDatenOrdnerLesen: (ordner: string) => ordnerLesen(ordner),
  appDatenExistiert: async (pfad: string) => dateien.has(pfad),
  appDatenSchreiben: (...args: [string, string]) => schreiben(...args),
  appDatenLoeschen: (pfad: string) => loeschen(pfad),
}));
import { act, useRef } from 'react';
import { gesetzesreferenz, gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { gesetzesreferenzSchluessel, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { appOverlayHostFixture } from '@/test/hauptfenster/appOverlayHostFixture';
import { OverlayHostMitSucheingabe } from '@/test/hauptfenster/OverlayHostMitSucheingabe';
import { DateiImportOverlay } from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';
import type { Gesetzeskurzbefehl } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import * as l from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import * as k from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
beforeEach(() => {
  dateien.clear();
  plattform = 'macos';
  sperrstatusBeimVersand.length = 0;
  vi.clearAllMocks();
});
afterEach(() => {
  expect(sperrstatusBeimVersand.every((status) => !status)).toBe(true);
});
vi.mock('@/lib/persistenz/gesetz/gesetz.index', () => ({
  speichereGesetz: vi.fn(),
  leseNichtamtlicheTitelRohtext: vi.fn(),
  ersetzeNichtamtlicheTitelDatei: vi.fn(),
}));
vi.mock('@/lib/einstellungen/einstellungen.index', async (original) => ({
  ...(await original<typeof import('@/lib/einstellungen/einstellungen.index')>()),
  vergleicheEinstellungsbestand: vi.fn(),
  wendeEinstellungenXMLAn: vi.fn(),
}));

import {
  exportiere,
  leseDateiImportZustand,
  starteDateiImport,
  verwerfeDateiImportErgebnis,
} from '@/lib/import-export/import-export.index';
import { importierePfade } from '@/test/import/dateiImportTesthilfe';
import { useTastenkuerzel } from '@/desktop/hooks/eingabe/useTastenkuerzel';
const exportText = vi.fn();
const exportZip = vi.fn();
vi.mock('@tauri-apps/plugin-fs', () => ({
  writeTextFile: (...args: unknown[]) => exportText(...args),
  writeFile: (...args: unknown[]) => exportZip(...args),
  readTextFile: async (pfad: string) => dateien.get(pfad) ?? exportText.mock.calls[0]![1],
  readFile: async () => (exportZip.mock.calls[0]![1] as Uint8Array).slice(),
}));

const dom = domTestWurzel();
const nichts = () => {};
beforeEach(() => document.body.append(dom.host));
afterEach(() => dom.host.remove());

function TastenaufrufProbe({
  bestand,
  gesetze,
  oeffnen,
}: {
  bestand: Record<string, Gesetzeskurzbefehl>;
  gesetze: Parameters<typeof useTastenkuerzel>[0]['gesetze'];
  oeffnen: Parameters<typeof useTastenkuerzel>[0]['gesetzesreferenzOeffnen'];
}) {
  useTastenkuerzel({
    aktiverTabIdRef: useRef(null),
    belegeSucheVor: nichts,
    einfuehrungAktiv: false,
    einfuehrungTeilaktion: 0,
    elementOeffnen: nichts,
    erstelleLeerenTab: nichts,
    fensterSchliessen: nichts,
    gesetze,
    gesetzeskurzbefehle: bestand,
    gesetzesreferenzOeffnen: oeffnen,
    gesetzesschriftVergroessern: nichts,
    gesetzesschriftVerkleinern: nichts,
    gesetzesschriftZuruecksetzen: nichts,
    handleAlleLesezeichenEntfernen: nichts,
    handleAufklappen: nichts,
    handleDateiImportAnfrage: nichts,
    handleExportOeffnen: nichts,
    handleFavoritSpeichern: nichts,
    handleHervorheben: nichts,
    handleKommentarAnfrage: nichts,
    handleLesezeichenOeffnen: nichts,
    handleLesezeichenSpeichern: nichts,
    handleMarkierungRueckgaengig: nichts,
    handleMarkierungWiederholen: nichts,
    handleUnterstreichen: nichts,
    handleVerweismarkierungAnfrage: nichts,
    handleZuklappen: nichts,
    lesezeichenEintraege: [],
    setAktiverTabId: nichts,
    setAktivesOverlay: nichts,
    sucheAufrufen: nichts,
    tabOderFensterSchliessen: nichts,
    tabWiederherstellen: nichts,
    tabsRef: useRef([]),
    verlaufSchrittUndOeffnen: nichts,
  });
  return null;
}
vi.mock('@/lib/import/gesetzesimport/gesetzesimport.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/import/gesetzesimport/gesetzesimport.index')>()),
  mitGesetzDateiImport: async (aktion: () => Promise<unknown>) => aktion(),
}));

it('lässt ausschließlich alten Bestand unangetastet und legt nur den neuen Bestand an', async () => {
  const altpfad = 'einstellungen/Kurzbefehle.xml';
  const altXML =
    '<kurzbefehle><inhalt><kurzbefehl><gesetz normgeber="de-bund">ALT</gesetz><taste primaer="true">a</taste></kurzbefehl></inhalt></kurzbefehle>';
  dateien.set(altpfad, altXML);
  expect(await k.ladeAlleGesetzeskurzbefehle()).toEqual({});
  expect(await k.leseGesetzeskurzbefehleFuerExport()).toEqual([]);
  expect(lesen).not.toHaveBeenCalledWith(altpfad);
  expect(geschuetztLesen).not.toHaveBeenCalledWith(altpfad);
  const bericht = await importierePfade([altpfad]);
  expect(bericht.berichtEintraege).toEqual([]);
  expect(bericht.konflikte).toEqual([]);
  expect(bericht.fehler).toEqual([{ grund: 'formatUnbekannt', datei: 'Kurzbefehle.xml' }]);
  await expect(k.zusammenfuehrenGesetzeskurzbefehle(altXML)).rejects.toThrow('falsche Wurzel');
  expect(await k.ladeAlleGesetzeskurzbefehle()).toEqual({});
  expect(emit).not.toHaveBeenCalled();
  await k.speichereGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'BGB' }), {
    taste: 'b',
    meta: true,
    ctrl: false,
    shift: false,
    alt: false,
  });
  await k.loescheGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'BGB' }));
  expect(dateien).toEqual(new Map([[altpfad, altXML]]));
  expect(schreiben.mock.calls.every(([pfad]) => pfad !== altpfad)).toBe(true);
  expect(loeschen.mock.calls.every(([pfad]) => pfad !== altpfad)).toBe(true);
});

it.each(['Datei', 'ZIP'])(
  'Anlegen → %s-Export → Import → Tastenaufruf nutzt den echten neuen Vertrag',
  async (art) => {
    const gesetz = gesetzMitNormen(['§ 1'], {
      kurztitel: 'BGB',
      langtitel: 'Bürgerliches Gesetzbuch',
    });
    const gesetze = [gesetz];
    const kombination = () =>
      new KeyboardEvent('keydown', {
        key: 'B',
        code: 'KeyB',
        metaKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
    const anzeige = '⇧\u202f⌘\u202fB';
    const zeigeOverlay = (
      aktivesOverlay: 'uebersicht' | 'suche',
      gesetzeskurzbefehle: Record<string, Gesetzeskurzbefehl>,
    ) =>
      act(async () =>
        dom.root.render(
          <OverlayHostMitSucheingabe
            {...appOverlayHostFixture({
              gesetze,
              aktivesOverlay,
              gesetzeskurzbefehle,
              suchvorbelegung: 'BGB',
            })}
          />,
        ),
      );
    await zeigeOverlay('uebersicht', {});
    const chip = dom.host.querySelector<HTMLElement>(
      '[title="Klicken, um Kurzbefehl festzulegen"]',
    );
    expect(chip).not.toBeNull();
    await act(async () => chip?.click());
    expect(document.activeElement?.textContent).toContain(anzeige);
    await act(async () => document.activeElement?.dispatchEvent(kombination()));
    const kurzbefehl = { taste: 'b', meta: true, ctrl: false, shift: true, alt: false };
    expect(await k.ladeAlleGesetzeskurzbefehle()).toEqual({
      [gesetzesreferenzSchluessel(gesetz)]: kurzbefehl,
    });
    if (art === 'ZIP') await l.umschaltenLesezeichen(gesetz, '433');
    expect(
      await exportiere(
        new Set(art === 'ZIP' ? ['gesetzeskurzbefehle', 'lesezeichen'] : ['gesetzeskurzbefehle']),
        {},
      ),
    ).toBe('exportiert');
    if (art === 'ZIP') {
      const { unzipSync } = await import('fflate');
      expect(Object.keys(unzipSync(exportZip.mock.calls[0]![1] as Uint8Array))).toContain(
        'Einstellungen/gesetzeskurzbefehle.xml',
      );
    } else expect(exportText.mock.calls[0]![0]).toBe('/export/gesetzeskurzbefehle.xml');
    expect(dateien.get('einstellungen/gesetzeskurzbefehle.xml')).toContain('<gesetzeskurzbefehl>');
    dateien.clear();
    emit.mockClear();
    const importpfad = (art === 'ZIP' ? exportZip : exportText).mock.calls[0]![0] as string;
    const bericht = await importierePfade([importpfad]);
    expect(bericht.fehler).toEqual([]);
    expect(bericht.konflikte).toEqual([]);
    expect(bericht.berichtEintraege).toContainEqual({
      kategorie: 'gesetzeskurzbefehle',
      aktion: 'neu',
      name: 'Gesetzeskurzbefehle',
      quelle:
        art === 'ZIP'
          ? `${importpfad.split('/').pop()} → Einstellungen/gesetzeskurzbefehle.xml`
          : 'gesetzeskurzbefehle.xml',
    });
    expect(emit).toHaveBeenCalledWith('*', 'gesetzeskurzbefehle-geaendert');
    const geladen = await k.ladeAlleGesetzeskurzbefehle();
    expect(geladen).toEqual({ [gesetzesreferenzSchluessel(gesetz)]: kurzbefehl });
    await zeigeOverlay('uebersicht', geladen);
    expect(dom.host.querySelector('[title^="Klicken, um Kurzbefehl zu ändern"]')?.textContent).toBe(
      anzeige,
    );
    Element.prototype.scrollIntoView = nichts;
    await zeigeOverlay('suche', geladen);
    await vi.waitFor(() =>
      expect(dom.host.querySelector('[data-idx] kbd')?.textContent).toBe(anzeige),
    );

    const oeffnen = vi.fn();
    await act(async () =>
      dom.root.render(
        <TastenaufrufProbe
          bestand={geladen}
          gesetze={alsSuchverzeichniseintraege(gesetze)}
          oeffnen={oeffnen}
        />,
      ),
    );
    const event = kombination();
    await act(async () => window.dispatchEvent(event));
    expect(oeffnen).toHaveBeenCalledExactlyOnceWith(
      { gesetzesreferenz: referenzVon(gesetz), nurInstalliert: true },
      'aktiver-tab',
    );
    expect(event.defaultPrevented).toBe(true);
  },
);

it.each([
  ['windows', 'macos', { taste: 'h', meta: false, ctrl: true, shift: false, alt: false }],
  ['macos', 'windows', { taste: 'l', meta: false, ctrl: true, shift: true, alt: false }],
] as const)(
  'zeigt nach dem Austausch von %s nach %s einen Teilimport an',
  async (quelle, ziel, nurQuelle) => {
    const bgb = gesetzesreferenz({ kurztitel: 'BGB' });
    const gg = gesetzesreferenz({ kurztitel: 'GG' });
    plattform = quelle;
    await k.speichereGesetzeskurzbefehl(bgb, {
      taste: 'b',
      meta: quelle === 'macos',
      ctrl: quelle === 'windows',
      shift: true,
      alt: false,
    });
    await k.speichereGesetzeskurzbefehl(gg, nurQuelle);
    expect(await exportiere(new Set(['gesetzeskurzbefehle']), {})).toBe('exportiert');
    dateien.clear();
    plattform = ziel;

    await act(async () =>
      dom.root.render(<DateiImportOverlay onSchliessen={nichts} onNeuLaden={async () => {}} />),
    );
    try {
      await act(async () => {
        expect(starteDateiImport(['/export/gesetzeskurzbefehle.xml'])).toBe(true);
        await vi.waitFor(() => expect(leseDateiImportZustand().art).toBe('fertig'));
      });
      expect(dom.host.textContent).toContain('1 Gesetzeskurzbefehl konnte nicht übernommen werden');
      expect(await k.ladeAlleGesetzeskurzbefehle()).toEqual({
        [gesetzesreferenzSchluessel(bgb)]: {
          taste: 'b',
          meta: ziel === 'macos',
          ctrl: ziel === 'windows',
          shift: true,
          alt: false,
        },
      });
    } finally {
      await act(async () => verwerfeDateiImportErgebnis());
    }
  },
);
