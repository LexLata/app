// @vitest-environment jsdom
// Prüft Exportziel und Lebensdauer der Übersichtsauswahl über Tastatur und natives Menü.
import { nativeAttrappeZuruecksetzen, io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import * as tauriPlattform from '@/lib/plattform/tauriHelpers';
import { act, useCallback, useRef, useState } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { tabFuerTest } from '@/test/tabs/tabFabriken';
import { appOverlayHostFixture } from './appOverlayHostFixture';
import { OverlayHostMitSucheingabe } from '@/test/hauptfenster/OverlayHostMitSucheingabe';
import { useAppAktionen } from '@/desktop/hooks/useAppAktionen';
import { useTastenkuerzel } from '@/desktop/hooks/eingabe/useTastenkuerzel';
import { useMenueEvents } from '@/desktop/hooks/eingabe/useMenueEvents';
import type { AktivesOverlay } from '@/lib/domain/app/appTypes';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import { exportiereGesetz } from '@/desktop/hooks/tabs/gesetzExportieren';
import { save } from '@tauri-apps/plugin-dialog';

const dom = domTestWurzel();
const nichts = () => {};
const gesetzA = gesetzMitNormen(['§ 1'], { kurztitel: 'A' });
const gesetzB = gesetzMitNormen(['§ 1'], { kurztitel: 'B' });
const gesetzC = gesetzMitNormen(['§ 1'], { kurztitel: 'C' });
const gesetze = [gesetzA, gesetzB, gesetzC];
const exportieren = vi.fn<(referenz: ReturnType<typeof referenzVon>) => Promise<void>>(
  async () => {},
);
function Probe() {
  const [overlay, setOverlay] = useState<AktivesOverlay | null>('uebersicht');
  const exportAktionRef = useRef<(() => void) | null>(null);
  const anmelden = useCallback((aktion: (() => void) | null) => {
    exportAktionRef.current = aktion;
  }, []);
  const tabsRef = useRef([tabFuerTest({ id: 'a', gesetz: gesetzA })]);
  const aktiverTabIdRef = useRef<string | null>('a');
  const aktionen = useAppAktionen({
    tabsRef,
    aktiverTabIdRef,
    uebersichtExportAktionRef: exportAktionRef,
    tabSchliessen: nichts,
    tabWiederherstellen: nichts,
    fensterSchliessen: nichts,
    verlaufNavigieren: nichts,
    gesetzesreferenzOeffnen: () => nichts,
    gesetzInfoInTabsPatchen: nichts,
    setAktivesOverlay: setOverlay,
  });
  const eingabe = {
    ...aktionen,
    handleDateiImportAnfrage: async () => {},
    geoeffnetesGesetzAktualisieren: nichts,
    gesetzesschriftVergroessern: nichts,
    gesetzesschriftVerkleinern: nichts,
    gesetzesschriftZuruecksetzen: nichts,
    erstelleLeerenTab: nichts,
    tabWiederherstellen: nichts,
    tabsRef,
    aktiverTabIdRef,
    setAktivesOverlay: setOverlay,
    sucheAufrufen: nichts,
    belegeSucheVor: nichts,
    handleFavoritSpeichern: nichts,
    handleLesezeichenSpeichern: nichts,
    handleAlleLesezeichenEntfernen: nichts,
    handleUnterstreichen: nichts,
    handleHervorheben: nichts,
    handleVerweismarkierungAnfrage: nichts,
    handleKommentarAnfrage: nichts,
    handleMarkierungRueckgaengig: nichts,
    handleMarkierungWiederholen: nichts,
    einfuehrungAktiv: false,
    einfuehrungTeilaktion: 0,
  };
  useMenueEvents({ ...eingabe, einfuehrungNeuStarten: nichts });
  useTastenkuerzel({
    ...eingabe,
    gesetzeskurzbefehle: {},
    gesetze: [],
    lesezeichenEintraege: [],
    gesetzesreferenzOeffnen: () => nichts,
    elementOeffnen: nichts,
    setAktiverTabId: nichts,
    handleLesezeichenOeffnen: nichts,
    handleZuklappen: nichts,
    handleAufklappen: nichts,
  });
  return (
    <>
      <button onClick={() => setOverlay('uebersicht')}>Übersicht öffnen</button>
      <output>{overlay}</output>
      <OverlayHostMitSucheingabe
        {...appOverlayHostFixture({
          gesetze,
          aktiverTab: tabsRef.current[0],
          aktivesOverlay: overlay,
          onSchliessen: () => setOverlay(null),
          onExportieren: exportieren,
          onLoeschen: async () => {},
          onUebersichtExportAktionAnmelden: anmelden,
        })}
      />
    </>
  );
}
beforeEach(async () => {
  nativeAttrappeZuruecksetzen();
  exportieren.mockClear();
  document.body.append(dom.host);
  await act(async () => dom.root.render(<Probe />));
});
async function klick(text: string) {
  const element = Array.from(dom.host.querySelectorAll('button')).find(
    (el) => el.textContent === text,
  );
  assert(element);
  await act(async () => element.click());
}
async function auswaehlen(kurztitel: string) {
  const text = Array.from(dom.host.querySelectorAll('span')).find(
    (el) => el.textContent === kurztitel,
  );
  assert(text);
  await act(async () => text.click());
}
async function exportTaste(modifikator: 'metaKey' | 'ctrlKey' = 'ctrlKey') {
  await act(async () =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'e',
        code: 'KeyE',
        [modifikator]: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
}
it.each(['metaKey', 'ctrlKey'] as const)(
  'exportiert die Übersichtsauswahl über beide Eingabewege genau einmal und hält sie aktuell (%s)',
  async (modifikator) => {
    const plattform = vi
      .spyOn(tauriPlattform, 'plattformFallsBekannt')
      .mockReturnValue(modifikator === 'metaKey' ? 'macos' : 'windows');
    await auswaehlen('B');
    await exportTaste(modifikator);
    expect(exportieren).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetzB));
    expect(dom.host.querySelector('output')?.textContent).toBe('uebersicht');
    exportieren.mockClear();
    await act(async () =>
      io.listener.get('export-oeffnen')?.forEach((fn) => fn({ payload: undefined })),
    );
    expect(exportieren).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetzB));
    await auswaehlen('C');
    exportieren.mockClear();
    await exportTaste(modifikator);
    expect(exportieren).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetzC));
    plattform.mockRestore();
  },
);
it('verwirft die Auswahl beim Abwählen, Filtern und Schließen und öffnet danach das allgemeine Export-Overlay', async () => {
  for (const fall of ['abwaehlen', 'filtern', 'schliessen', 'ohne-auswahl']) {
    if (fall !== 'ohne-auswahl') await auswaehlen('B');
    if (fall === 'abwaehlen')
      await act(async () =>
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })),
      );
    if (fall === 'filtern') {
      const input = dom.host.querySelector('input');
      assert(input);
      const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      assert(setzen);
      await act(async () => {
        setzen.call(input, 'C');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    if (fall === 'schliessen')
      await act(async () =>
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      );
    exportieren.mockClear();
    await exportTaste();
    expect(exportieren).not.toHaveBeenCalled();
    expect(dom.host.querySelector('output')?.textContent).toBe('export');
    expect(dom.host.textContent).toContain('Aktuelles Gesetz (A)');
    await klick('Übersicht öffnen');
  }
});

it.each(['Gesetzesübersicht', 'allgemeines Export-Overlay'])(
  'behält %s bei Dialogabbruch offen und schreibt beim nächsten Versuch die gewählte Datei',
  async (weg) => {
    const inhaltA = '<gesetz><kurztitel>A</kurztitel></gesetz>';
    const inhaltB = '<gesetz><kurztitel>B</kurztitel></gesetz>';
    io.dateien.set('gesetze/A_de-bund.xml', inhaltA);
    io.dateien.set('gesetze/B_de-bund.xml', inhaltB);
    const ausUebersicht = weg === 'Gesetzesübersicht';
    if (ausUebersicht) {
      await auswaehlen('B');
      exportieren.mockImplementationOnce(exportiereGesetz).mockImplementationOnce(exportiereGesetz);
    } else {
      await exportTaste();
    }

    const starten = ausUebersicht ? exportTaste : () => klick('Exportieren');
    vi.mocked(save).mockResolvedValueOnce(null).mockResolvedValueOnce('/daten/Export.xml');

    await starten();
    await vi.waitFor(() => expect(io.save).toHaveBeenCalledTimes(1));
    expect(io.dateien.has('/daten/Export.xml')).toBe(false);
    expect(dom.host.querySelector('output')?.textContent).toBe(
      ausUebersicht ? 'uebersicht' : 'export',
    );

    await starten();
    await vi.waitFor(() =>
      expect(io.dateien.get('/daten/Export.xml')).toBe(ausUebersicht ? inhaltB : inhaltA),
    );
    expect(dom.host.querySelector('output')?.textContent).toBe(ausUebersicht ? 'uebersicht' : '');
  },
);

it('meldet beim Export aus der Gesetzesübersicht fehlende Daten, ohne einen Dateidialog zu öffnen', async () => {
  const { leseBannerStand, alleBannerSchliessen } = await import('@/lib/banner/banner.index');
  alleBannerSchliessen();
  await auswaehlen('C');
  exportieren.mockImplementationOnce(exportiereGesetz);
  await exportTaste();
  await vi.waitFor(() =>
    expect(leseBannerStand().map((banner) => banner.text)).toContain(
      'Für dieses Gesetz liegen keine Daten vor.',
    ),
  );
  expect(io.save).not.toHaveBeenCalled();
  expect(dom.host.querySelector('output')?.textContent).toBe('uebersicht');
});
