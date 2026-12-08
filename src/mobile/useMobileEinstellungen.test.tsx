// @vitest-environment jsdom
// useMobileEinstellungen.test.tsx
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import {
  baueEinstellungenXML,
  einstellungen as einstellungsmodul,
  setzeEinstellungenZurueck,
  wendeEinstellungenXMLAn,
} from '@/lib/einstellungen/einstellungen.index';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useTextDarstellung } from '@/hooks/einstellungen/useTextDarstellung';
import { useMobileEinstellungen } from './useMobileEinstellungen';

vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/api/core', async (original) => ({
  ...(await original<typeof import('@tauri-apps/api/core')>()),
  invoke: vi.fn(async (befehl: string) => {
    if (befehl === 'datei_sperre_erwerben') return 'token';
    if (befehl === 'app_daten_loeschen' || befehl === 'datei_sperre_freigeben') return undefined;
    throw new Error(`Unerwarteter nativer Befehl: ${befehl}`);
  }),
}));

const dom = domTestWurzel();
const GROESSE = 'lexlata.mobile.seitenleistenGroesse';
const LINKS = 'lexlata.mobile.seitenleisteLinks';
const MODUS = 'lexlata.mobile.tastaturModus';
const SCHRIFT = 'lexlata.schriftgroesse';
const RAND = 'lexlata.randbreite';

beforeEach(async () => {
  await holePlattform();
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    addEventListener() {},
    removeEventListener() {},
  }));
});

function Ansicht({ geraet = 'handy' }: { geraet?: 'handy' | 'tablet' }) {
  const einstellungen = useMobileEinstellungen(geraet);
  // Schrift und Rand liest Mobile über den gemeinsamen Hook der Textpräferenzen.
  const text = useTextDarstellung();
  return (
    <button
      type="button"
      data-wunschgroesse={einstellungen.seitenleistenGroesse}
      data-links={einstellungen.seitenleisteLinks}
      data-schriftgroesse={text.schriftgroesse}
      data-randbreite={text.randbreite}
      data-tastatur-modus={einstellungen.tastaturModus}
    />
  );
}

function einstellungen() {
  const knopf = dom.host.querySelector<HTMLButtonElement>('button');
  assert(knopf);
  return knopf;
}

it.each([
  [null, 44],
  ['', 44],
  ['groß', 44],
  ['Infinity', 44],
  ['30', 44],
  ['39', 44],
  ['40', 44],
  ['42', 44],
  ['50', 44],
  ['51', 44],
  ['60', 44],
  ['36', 36],
  ['44', 44],
  ['56', 56],
  [' 56 ', 44],
])('liest die gespeicherte Wunschgröße %s als %s', async (gespeichert, erwartet) => {
  if (gespeichert !== null) localStorage.setItem(GROESSE, gespeichert);
  await act(async () => dom.root.render(<Ansicht />));
  expect(einstellungen().dataset.wunschgroesse).toBe(String(erwartet));
  expect(einstellungen().dataset.links).toBe('false');
  expect(localStorage.getItem(GROESSE)).toBe(gespeichert);
  expect(baueEinstellungenXML().includes('<seitenleistenGroesse>')).toBe(
    gespeichert === '36' || gespeichert === '44' || gespeichert === '56',
  );
});

it('stellt die gespeicherte Wunschgröße und Leistenposition bei neuem Start wieder her', async () => {
  await act(async () => dom.root.render(<Ansicht key="vorher" />));
  await act(async () => {
    einstellungsmodul.seitenleistenGroesse.schreibe(56);
    einstellungsmodul.seitenleisteLinks.schreibe(true);
  });
  expect(einstellungen().dataset).toMatchObject({ wunschgroesse: '56', links: 'true' });
  expect(localStorage.getItem(GROESSE)).toBe('56');
  expect(localStorage.getItem(LINKS)).toBe('true');
  await act(async () => dom.root.render(<Ansicht key="neustart" />));
  expect(einstellungen().dataset.wunschgroesse).toBe('56');
  expect(einstellungen().dataset.links).toBe('true');
});

it('verwendet die mobilen Standards bei fehlenden oder ungültigen aktuellen Werten', async () => {
  const altwerte = {
    'lexlata.mobile.schriftgroesse': '18',
    'lexlata.mobile.randInline': '48',
    'lexlata.mobile.lexlataTastatur': 'true',
  };
  for (const [schluessel, wert] of Object.entries(altwerte)) localStorage.setItem(schluessel, wert);
  const pruefeStandards = () =>
    expect(einstellungen().dataset).toMatchObject({
      schriftgroesse: '13',
      randbreite: 'normal',
      tastaturModus: 'normeingaben',
      links: 'false',
    });

  await act(async () => dom.root.render(<Ansicht />));
  pruefeStandards();
  expect(localStorage.length).toBe(3);
  for (const [schluessel, wert] of [
    [SCHRIFT, '9'],
    [RAND, '16'],
    [MODUS, 'true'],
    [LINKS, '1'],
  ] as const)
    localStorage.setItem(schluessel, wert);
  await act(async () => dom.root.render(<Ansicht key="ungueltig" />));
  pruefeStandards();
  expect(localStorage.length).toBe(7);
  expect(baueEinstellungenXML()).not.toMatch(
    /<(schriftgroesse|randbreite|tastaturModus|seitenleisteLinks)>/,
  );
});

it('beobachtet Export und anschließenden Import der aktuellen Einstellungen ohne Neustart', async () => {
  const gespeicherteWerte = {
    [SCHRIFT]: '10',
    [RAND]: 'breit',
    [GROESSE]: '36',
    [LINKS]: 'true',
    [MODUS]: 'lexlata',
  };
  for (const [schluessel, wert] of Object.entries(gespeicherteWerte))
    localStorage.setItem(schluessel, wert);
  const xml = baueEinstellungenXML();
  localStorage.clear();
  await act(async () => dom.root.render(<Ansicht />));
  expect(einstellungen().dataset).toMatchObject({ schriftgroesse: '13', wunschgroesse: '44' });

  await act(async () => {
    expect((await wendeEinstellungenXMLAn(xml)).aenderungsstand).toBe('vollstaendig');
  });

  expect(einstellungen().dataset).toMatchObject({
    schriftgroesse: '10',
    randbreite: 'breit',
    wunschgroesse: '36',
    links: 'true',
    tastaturModus: 'lexlata',
  });
  for (const [schluessel, wert] of Object.entries(gespeicherteWerte))
    expect(localStorage.getItem(schluessel)).toBe(wert);
});

it.each([
  ['handy', 'normeingaben'],
  ['tablet', 'system'],
] as const)('zeigt nach Reset sofort die Defaults für %s', async (geraet, tastaturModus) => {
  for (const [schluessel, wert] of [
    [SCHRIFT, '10'],
    [RAND, 'breit'],
    [GROESSE, '56'],
    [LINKS, 'true'],
    [MODUS, 'lexlata'],
  ] as const)
    localStorage.setItem(schluessel, wert);
  await act(async () => dom.root.render(<Ansicht geraet={geraet} />));
  expect(einstellungen().dataset.tastaturModus).toBe('lexlata');

  await act(async () => {
    await expect(setzeEinstellungenZurueck()).resolves.toMatchObject({ erfolgreich: true });
  });

  expect(einstellungen().dataset).toMatchObject({
    schriftgroesse: '13',
    randbreite: 'normal',
    wunschgroesse: '44',
    links: 'false',
    tastaturModus,
  });
  expect(localStorage.length).toBe(0);
});
