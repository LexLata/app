import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// @vitest-environment jsdom
// Prüft Startfreigabe und Auslöser der Automatik mit echter Laufkoordination.
import { act, StrictMode, useEffect } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { useAktualisierungssteuerung } from './aktualisierung/aktualisierung.index';
import { useHintergrundAktualisierung } from './useHintergrundAktualisierung';

const nativ = vi.hoisted(() => ({ invoke: vi.fn(), listener: new Map<string, () => void>() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: nativ.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (name: string, callback: () => void) => {
    nativ.listener.set(name, callback);
    return () => nativ.listener.delete(name);
  },
}));
const dom = domTestWurzel();
const gesetz: GesetzDarstellung = {
  kurztitel: 'BGB',
  normgeber: 'de-bund',
  langtitel: '',
  hatGliederungsartikel: false,
  elemente: [],
  quellabrufzeitVorhanden: true,
  quellabrufzeit: new Date('2020-01-01'),
};
let ersterDurchlaufBeendet: boolean | undefined;
function Ansicht({
  abgeschlossen,
  gesetze = [gesetz],
  bestandAbgeglichen,
  mobil,
}: {
  abgeschlossen: boolean;
  gesetze?: GesetzDarstellung[];
  bestandAbgeglichen?: boolean;
  mobil?: boolean;
}) {
  const steuerung = useAktualisierungssteuerung({
    istAnsichtSichtbar: () => false,
    onInfoAktualisiert: () => {},
  });
  const beendet = useHintergrundAktualisierung({
    startAbgeschlossen: abgeschlossen,
    bestandAbgeglichen,
    gesetze: alsSuchverzeichniseintraege(gesetze),
    steuerung,
    mobil,
  });
  useEffect(() => {
    ersterDurchlaufBeendet = beendet;
  });
  return null;
}
async function zeit(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
const laeufe = () =>
  nativ.invoke.mock.calls.filter(([name]) => name === 'app_vorgang_beginnen').length;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-04'));
  nativ.invoke.mockReset().mockResolvedValue({ art: 'belegt' }); // Ein anderes Fenster führt den Lauf aus.
  nativ.listener.clear();
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'taeglich');
  // Die Fälle zum Direktweg ohne Datenbankautomatik; Datenbankfälle setzen sie ausdrücklich.
  localStorage.setItem('lexlata.datenbankAktualisierungsintervall', 'nie');
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});
it('wartet auch bei überfälligem Bestand, Ereignis und Stundentimer auf den Start', async () => {
  await act(async () => dom.root.render(<Ansicht abgeschlossen={false} />));
  nativ.listener.get('gesetze-geaendert')?.();
  await zeit(3_600_000);
  expect(laeufe()).toBe(0);
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await zeit(9_999);
  expect(laeufe()).toBe(0);
  await zeit(1);
  expect(laeufe()).toBe(1);
});
it('prüft nach Zurückstellung erst stündlich erneut und reagiert nicht auf Bestandsereignisse', async () => {
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await zeit(10_000);
  expect(laeufe()).toBe(1);
  nativ.listener.get('gesetze-geaendert')?.();
  await act(async () => dom.root.render(<Ansicht abgeschlossen gesetze={[{ ...gesetz }]} />));
  await zeit(1_000);
  expect(laeufe()).toBe(1);
  await zeit(3_589_000);
  expect(laeufe()).toBe(2);
});
it('holt die erste Prüfung nach, wenn der Bestand erst nach der Wartezeit geladen wird', async () => {
  await act(async () => dom.root.render(<Ansicht abgeschlossen gesetze={[]} />));
  await zeit(10_000);
  expect(laeufe()).toBe(0);
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  expect(laeufe()).toBe(1);
});
it('startet bei Einstellung nie auch nach Freigabe und Stundentimer keinen Lauf', async () => {
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'nie');
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await zeit(3_600_000);
  expect(laeufe()).toBe(0);
});
it('räumt den Wartetimer beim Unmount auf', async () => {
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await act(async () => dom.root.render(null));
  await zeit(3_600_000);
  expect(laeufe()).toBe(0);
});
it('startet unter StrictMode nach der Wartezeit genau einmal', async () => {
  await act(async () =>
    dom.root.render(
      <StrictMode>
        <Ansicht abgeschlossen />
      </StrictMode>,
    ),
  );
  expect(laeufe()).toBe(0);
  await zeit(10_000);
  expect(laeufe()).toBe(1);
});

it('meldet den ersten Durchlauf erst nach dessen Ende als beendet', async () => {
  let freigeben: (wert: { art: 'belegt' }) => void = () => {};
  nativ.invoke.mockImplementation(
    (name: string) =>
      new Promise((resolve) => {
        if (name === 'app_vorgang_beginnen') freigeben = resolve;
        else resolve(null);
      }),
  );
  await act(async () => dom.root.render(<Ansicht abgeschlossen={false} />));
  await zeit(3_600_000);
  expect(ersterDurchlaufBeendet).toBe(false);
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await zeit(10_000);
  expect(laeufe()).toBe(1);
  expect(ersterDurchlaufBeendet).toBe(false);
  await act(async () => freigeben({ art: 'belegt' }));
  await zeit(0);
  expect(ersterDurchlaufBeendet).toBe(true);
});
it('meldet den ersten Durchlauf als nicht fällig bei abgeschalteter Einstellung', async () => {
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'nie');
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await zeit(10_000);
  expect(ersterDurchlaufBeendet).toBe(true);
  expect(laeufe()).toBe(0);
});
it('P28-A3: beendet bei leerem Bestand den ersten Durchlauf erst nach dem Suchverzeichnisabgleich', async () => {
  await act(async () => dom.root.render(<Ansicht abgeschlossen gesetze={[]} />));
  await zeit(10_000);
  expect(ersterDurchlaufBeendet).toBe(false);
  await act(async () => dom.root.render(<Ansicht abgeschlossen gesetze={[]} bestandAbgeglichen />));
  expect(ersterDurchlaufBeendet).toBe(true);
  expect(laeufe()).toBe(1); // Der fällige Direktweg prüft auch ohne Gesetze seine Kandidaten.
});

it('prüft mobil erst nach Bestandsbereitschaft und erneut bei tatsächlicher Vordergrundrückkehr', async () => {
  const sichtbarkeit = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  async function sichtbarkeitMelden(zustand: DocumentVisibilityState) {
    sichtbarkeit.mockReturnValue(zustand);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  }
  try {
    await act(async () => dom.root.render(<Ansicht abgeschlossen mobil />));
    await sichtbarkeitMelden('hidden');
    await zeit(3_600_000);
    await sichtbarkeitMelden('visible');
    expect(laeufe()).toBe(0);
    await act(async () => dom.root.render(<Ansicht abgeschlossen mobil bestandAbgeglichen />));
    expect(laeufe()).toBe(1);
    await sichtbarkeitMelden('visible');
    expect(laeufe()).toBe(1);
    await zeit(1);
    await sichtbarkeitMelden('hidden');
    await sichtbarkeitMelden('visible');
    expect(laeufe()).toBe(2);
    await zeit(3_599_999);
    expect(laeufe()).toBe(3);
  } finally {
    sichtbarkeit.mockRestore();
  }
});

it.each([
  // [LexLata-Datenbank verwenden, Datenbankintervall, Direktintervall, Lauf erwartet]
  ['true', 'nie', 'nie', false],
  ['true', 'sechsstuendlich', 'nie', true],
  ['true', 'nie', 'woechentlich', true],
  ['true', 'stuendlich', 'zweiwoechentlich', true],
  ['false', 'stuendlich', 'nie', false],
  ['false', 'stuendlich', 'taeglich', true],
] as const)(
  'P29-A1/A2: Datenbank %s, Datenbankintervall %s, Direktintervall %s -> Lauf %s',
  async (verwenden, datenbank, direkt, erwartet) => {
    localStorage.setItem('lexlata.datenbankVerwenden', verwenden);
    localStorage.setItem('lexlata.datenbankAktualisierungsintervall', datenbank);
    localStorage.setItem('lexlata.direktAktualisierungsintervall', direkt);
    await act(async () => dom.root.render(<Ansicht abgeschlossen />));
    await zeit(3_600_000);
    expect(laeufe() > 0).toBe(erwartet);
  },
);
it('P29-A1: Standardwerte (Datenbank an, 6 h, wöchentlich) ergeben einen fälligen Lauf', async () => {
  localStorage.clear();
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await zeit(10_000);
  expect(laeufe()).toBe(1);
});
it('P29-A2: liest Abschaltung und Reaktivierung aus anderen Fenstern bei der nächsten Prüfung', async () => {
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'nie');
  localStorage.setItem('lexlata.datenbankAktualisierungsintervall', 'stuendlich');
  localStorage.setItem('lexlata.datenbankVerwenden', 'false');
  await act(async () => dom.root.render(<Ansicht abgeschlossen />));
  await zeit(10_000);
  expect(laeufe()).toBe(0);
  localStorage.setItem('lexlata.datenbankVerwenden', 'true');
  await zeit(3_600_000);
  expect(laeufe()).toBe(1);
  expect(localStorage.getItem('lexlata.datenbankAktualisierungsintervall')).toBe('stuendlich');
});
