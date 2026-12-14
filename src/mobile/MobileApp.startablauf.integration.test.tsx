// @vitest-environment jsdom
// Echte Mobile-Wurzel: gemeinsamer Startablauf nach der ersten Anzeige (P2-A1) und Vorladen
// ohne Änderung von aktivem Element, Verlauf und Anzeigezeitpunkten (P3-A2).
// Haltegrenze 50: fensterVorladen.integration.test.tsx (51 Nutzeröffnungen über die Oberfläche
// wären unverhältnismäßig).
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { mobileAppTestumgebung, tippe } from '@/test/mobile/mobileAppTestumgebung';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { bereiteSuchverzeichnisVor } from '@/lib/gesetz-laden/gesetz-laden.index';
import { emrkFixture } from '@/test/import/europaImportFixtures';
import { erstelleSpeicherbericht } from '@/lib/utils/speicherMessung';
import MobileApp from './MobileApp';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten } = mobileAppTestumgebung(native);

const relativ = (pfad: string) => pfad.replace('/daten/LexLata/', '');
const schluessel = (kurztitel: string) =>
  gesetzesreferenzSchluessel({ kurztitel, normgeber: 'de-bund' });
const gesetz = (kurztitel: string) =>
  `<gesetz><infos><kurztitel>${kurztitel}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="a1"><bezeichnung>§ 1</bezeichnung><titel>Titel</titel><text>Text ${kurztitel}</text></norm></inhalt></gesetz>`;
const finde = (selektor: string) => dom.host.querySelector<HTMLElement>(selektor);
const aktiv = (xmlId: string) =>
  finde(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`) !== null;
/** Gesetzeszeilen der Suchansicht (ohne Volltextangebot). */
const listenzeilen = () =>
  [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')]
    .map((e) => e.textContent ?? '')
    .filter((zeile) => !zeile.endsWith('im Volltext suchen'));
async function sucheNach(text: string) {
  const eingabe = finde('[data-mobile-hauptansicht] input');
  if (!(eingabe instanceof HTMLInputElement)) throw new Error('Suchfeld fehlt');
  await tippe(eingabe, text);
}

beforeEach(() => {
  document.body.appendChild(dom.host);
  io.dateien.set('gesetze/A_de-bund.xml', gesetz('A'));
  io.dateien.set('resources/europa/europaKuratiert.json', '[]');
  io.dateien.set('resources/europa/EMRK_europarat.xml', emrkFixture);
});
afterEach(() => {
  dom.host.remove();
  io.vorLesen = () => undefined;
});

it('P2-A1: bestätigt nach der ersten Anzeige die Startschritte 0–4 und synchronisiert die Importindizes ohne Wiederholung oder Nachtrag', async () => {
  await starten();
  const bestaetigt = io.invoke.mock.calls
    .filter(([name]) => name === 'startaufgaben_abschliessen')
    .map(([, args]: unknown[]) =>
      typeof args === 'object' && args && 'schritt' in args ? args.schritt : undefined,
    );
  expect(bestaetigt).toEqual([0, 1, 2, 3, 4]);
  expect(io.startschritte()).toBe(5);
  // Vollständig im ersten Versuch: kein Vorbehalt, keine Wiederholung, kein Nachtragen durch den
  // Bedarfspfad der Suchansicht.
  const befehle = io.invoke.mock.calls.map(([name]) => name);
  for (const name of [
    'startaufgaben_fehlschlagen',
    'startaufgaben_wiederholen',
    'startaufgaben_vorbehalt_aufheben',
  ])
    expect(befehle).not.toContain(name);
  expect(await io.invoke('startaufgaben_fortschritt', {})).toEqual({
    schritt: 5,
    fehler: null,
    vorbehalte: [],
  });
});

it('P2-A1: zeigt das gespeicherte Suchverzeichnis in der Suchansicht, bevor der Abgleich abgeschlossen ist', async () => {
  // Gespeichertes Verzeichnis eines früheren Starts; C ist seitdem hinzugekommen.
  expect(await bereiteSuchverzeichnisVor()).toBe(true);
  io.dateien.set('gesetze/C_de-bund.xml', gesetz('C'));
  const abgleich = ausstehendesPromise<void>();
  let abgleichBegonnen = false;
  io.vorLesen = (pfad) => {
    if (relativ(pfad) !== 'gesetze/C_de-bund.xml') return undefined;
    abgleichBegonnen = true;
    return abgleich.promise;
  };
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(abgleichBegonnen).toBe(true));
  await sucheNach('A');
  await vi.waitFor(() => expect(listenzeilen()).toEqual(['A']));
  await sucheNach('C');
  expect(listenzeilen()).toEqual([]);
  expect(io.startaufgabenBeendet()).toBe(false);
  await act(async () => {
    abgleich.resolve();
    await vi.waitFor(() => expect(io.startaufgabenBeendet()).toBe(true));
  });
  expect(io.startschritte()).toBe(5);
  await vi.waitFor(() => expect(listenzeilen()).toEqual(['C']));
});

it('P3-A2: lädt nach dem Start die zehn jüngsten Gesetze vor, ohne aktives Element, Verlauf oder Anzeigezeitpunkte zu ändern', async () => {
  const zeitpunkte: Record<string, number> = { [schluessel('BGB')]: 100 };
  for (let i = 0; i < 12; i++) {
    io.dateien.set(`gesetze/G${i}_de-bund.xml`, gesetz(`G${i}`));
    zeitpunkte[schluessel(`G${i}`)] = 10 + i;
  }
  localStorage.setItem('lexlata.zuletztAngezeigt', JSON.stringify(zeitpunkte));
  localStorage.setItem(
    'lexlata.aktivierung',
    JSON.stringify({ [schluessel('BGB')]: { typ: 'norm', bezeichnung: '§ 433' } }),
  );
  const gespeichert = { ...localStorage };
  await starten();
  await vi.waitFor(() => expect(aktiv('p433')).toBe(true));
  // Die zehn jüngsten: BGB (bereits angezeigt) und G11 bis G3.
  const vorgeladen = () =>
    erstelleSpeicherbericht()
      .fensterbestaende.flatMap((b) => b.gesetze)
      .filter((g) => g.zustand === 'vorgeladen')
      .map((g) => g.gesetz);
  await act(async () => {
    await vi.waitFor(() => expect(vorgeladen()).toHaveLength(9), { timeout: 5000 });
  });
  expect(new Set(vorgeladen())).toEqual(
    new Set([11, 10, 9, 8, 7, 6, 5, 4, 3].map((i) => `G${i} (de-bund)`)),
  );
  expect(aktiv('p433')).toBe(true);
  expect(finde('.mobile-seitenleiste [aria-label="Zurück"]:disabled')).not.toBeNull();
  expect(finde('.mobile-seitenleiste [aria-label="Vorwärts"]:disabled')).not.toBeNull();
  expect(localStorage.getItem('lexlata.zuletztAngezeigt')).toBe(
    gespeichert['lexlata.zuletztAngezeigt'],
  );
  expect(localStorage.getItem('lexlata.aktivierung')).toBe(gespeichert['lexlata.aktivierung']);
});
