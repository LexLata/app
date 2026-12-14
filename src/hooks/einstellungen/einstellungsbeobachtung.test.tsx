// @vitest-environment jsdom
// einstellungsbeobachtung.test.tsx
// Gleichfenstrige Beobachtung bestätigter Einstellungen über useEinstellung:
// gewöhnliche Änderung, gebündelte Übernahme, Dateiimport und Zurücksetzen
// erreichen mehrere gleichzeitig eingehängte Verbraucher nur mit dem Endstand.
// Fensterübergreifende Beobachtung und sofortiges Speichern bleiben erhalten.
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  baueEinstellungenXML,
  einstellungen,
  setzeEinstellungenZurueck,
  uebernehmeEinstellungen,
  wendeEinstellungenXMLAn,
} from '@/lib/einstellungen/einstellungen.index';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useEinstellung } from './useEinstellung';

const tauri = vi.hoisted(() => {
  const befehle: string[] = [];
  return { befehle };
});
vi.mock('@tauri-apps/api/core', async (original) => ({
  ...(await original<typeof import('@tauri-apps/api/core')>()),
  invoke: vi.fn(async (befehl: string) => {
    tauri.befehle.push(befehl);
    if (befehl === 'datei_sperre_erwerben') return 'token';
    return undefined;
  }),
}));

const dom = domTestWurzel();
let anzeigen: [name: string, kombination: string][] = [];

/** Verbraucher zweier Werte; protokolliert jede gerenderte Kombination. */
function Verbraucher({ name }: { name: string }) {
  const [schrift, setSchrift] = useEinstellung(einstellungen.schriftgroesse);
  const [rand] = useEinstellung(einstellungen.randbreite);
  anzeigen.push([name, `${schrift}/${rand}`]);
  return (
    <button
      type="button"
      data-name={name}
      data-stand={`${schrift}/${rand}`}
      onClick={() => setSchrift(schrift + 1)}
    />
  );
}

const stand = (name: string) =>
  dom.host.querySelector<HTMLElement>(`[data-name="${name}"]`)?.dataset.stand;
const kombinationen = (name: string) =>
  anzeigen.filter(([n]) => n === name).map(([, kombination]) => kombination);

async function rendereZwei() {
  await act(async () =>
    dom.root.render(
      <>
        <Verbraucher name="a" />
        <Verbraucher name="b" />
      </>,
    ),
  );
  anzeigen = [];
}

beforeEach(() => {
  localStorage.clear();
  tauri.befehle = [];
  anzeigen = [];
});

it('meldet eine gewöhnliche Änderung sofort gespeichert an alle gleichfenstrigen Verbraucher', async () => {
  await rendereZwei();
  const knopf = dom.host.querySelector<HTMLButtonElement>('[data-name="a"]');
  for (const erwartet of ['16', '17']) {
    await act(async () => knopf?.click());
    // Desktop-Vertrag: jede Wertänderung sofort gespeichert und wirksam.
    expect(localStorage.getItem('lexlata.schriftgroesse')).toBe(erwartet);
    expect(stand('a')).toBe(`${erwartet}/normal`);
    expect(stand('b')).toBe(`${erwartet}/normal`);
  }
});

it('übernimmt gebündelt und meldet allen Verbrauchern nur den Endstand', async () => {
  await rendereZwei();
  const ergebnis = uebernehmeEinstellungen({ schriftgroesse: 20, randbreite: 'breit' });
  await act(async () => {});
  expect(ergebnis).toEqual({ uebernommen: ['schriftgroesse', 'randbreite'], fehlgeschlagen: [] });
  expect(stand('a')).toBe('20/breit');
  expect(stand('b')).toBe('20/breit');
  expect(kombinationen('a')).not.toContain('20/normal');
  expect(kombinationen('a')).not.toContain('15/breit');
});

it('meldet einem direkten Beobachter je Wert genau einmal den Endstand', () => {
  const schrift = vi.fn();
  const rand = vi.fn();
  const abmelden = [
    einstellungen.schriftgroesse.beobachte(schrift),
    einstellungen.randbreite.beobachte(() => rand(localStorage.getItem('lexlata.schriftgroesse'))),
  ];
  uebernehmeEinstellungen({ randbreite: 'breit', schriftgroesse: 20 });
  // Auch der zuerst gemeldete Beobachter sieht bereits alle neuen Werte.
  expect(rand).toHaveBeenCalledExactlyOnceWith('20');
  expect(schrift).toHaveBeenCalledExactlyOnceWith(20);
  abmelden.forEach((ab) => ab());
});

it('trennt bei Teilfortschritt übernommene von fehlgeschlagenen Werten und meldet nur übernommene', () => {
  const setItem = Storage.prototype.setItem;
  const spion = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    schluessel: string,
    wert: string,
  ) {
    if (schluessel === 'lexlata.randbreite') throw new Error('voll');
    setItem.call(this, schluessel, wert);
  });
  const rand = vi.fn();
  const schrift = vi.fn();
  const abmelden = [
    einstellungen.randbreite.beobachte(rand),
    einstellungen.schriftgroesse.beobachte(schrift),
  ];
  expect(uebernehmeEinstellungen({ schriftgroesse: 20, randbreite: 'breit' })).toEqual({
    uebernommen: ['schriftgroesse'],
    fehlgeschlagen: ['randbreite'],
  });
  expect(schrift).toHaveBeenCalledExactlyOnceWith(20);
  expect(rand).not.toHaveBeenCalled();
  expect(einstellungen.randbreite.lese()).toBe('normal');
  spion.mockRestore();
  abmelden.forEach((ab) => ab());
});

it('meldet Dateiimport und Zurücksetzen ohne Zwischenstand an alle Verbraucher', async () => {
  localStorage.setItem('lexlata.schriftgroesse', '18');
  await rendereZwei();
  const xml = baueEinstellungenXML()
    .replace('<schriftgroesse>18</schriftgroesse>', '<schriftgroesse>21</schriftgroesse>')
    .replace('</einstellungen>', '<randbreite>schmal</randbreite></einstellungen>');
  const schrift = vi.fn();
  const abmelden = einstellungen.schriftgroesse.beobachte(schrift);
  await act(async () => void (await wendeEinstellungenXMLAn(xml)));
  expect(stand('a')).toBe('21/schmal');
  expect(stand('b')).toBe('21/schmal');
  // Das vorherige Leeren erscheint weder beim Beobachter noch in einer Darstellung.
  expect(schrift).toHaveBeenCalledExactlyOnceWith(21);
  expect(kombinationen('a').some((k) => k.startsWith('15/'))).toBe(false);

  anzeigen = [];
  await act(async () => void (await setzeEinstellungenZurueck()));
  expect(stand('a')).toBe('15/normal');
  expect(stand('b')).toBe('15/normal');
  expect(kombinationen('b')).not.toContain('15/schmal');
  abmelden();
});

it('beobachtet Änderungen aus anderen Fenstern unverändert', async () => {
  await rendereZwei();
  await act(async () => {
    localStorage.setItem('lexlata.randbreite', 'breit');
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lexlata.randbreite', newValue: 'breit' }),
    );
  });
  expect(stand('a')).toBe('15/breit');
  expect(stand('b')).toBe('15/breit');
});

it('stößt das Backup nur für übernommene Werte an', async () => {
  vi.useFakeTimers();
  try {
    uebernehmeEinstellungen({});
    await vi.advanceTimersByTimeAsync(1500);
    expect(tauri.befehle).not.toContain('atomar_datei_schreiben');
    uebernehmeEinstellungen({ schriftgroesse: 20, randbreite: 'breit' });
    await vi.advanceTimersByTimeAsync(1500);
    expect(tauri.befehle.filter((b) => b === 'atomar_datei_schreiben')).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

it('P29-A1/A3: liefert Standards der Aktualisierungswerte und meldet Änderungen fensterübergreifend', () => {
  localStorage.clear();
  expect(einstellungen.datenbankVerwenden.lese()).toBe(true);
  expect(einstellungen.datenbankAktualisierungsintervall.lese()).toBe('sechsstuendlich');
  expect(einstellungen.direktAktualisierungsintervall.lese()).toBe('woechentlich');
  const empfangen: unknown[] = [];
  const abmelden = [
    einstellungen.datenbankVerwenden.beobachte((wert) => empfangen.push(wert)),
    einstellungen.datenbankAktualisierungsintervall.beobachte((wert) => empfangen.push(wert)),
  ];
  // Anderes Fenster schaltet aus und wählt ein Intervall; dieses Fenster schaltet wieder an.
  for (const [key, newValue] of [
    ['lexlata.datenbankVerwenden', 'false'],
    ['lexlata.datenbankAktualisierungsintervall', 'stuendlich'],
  ] as const) {
    localStorage.setItem(key, newValue);
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
  }
  expect(einstellungen.datenbankVerwenden.schreibe(true)).toBe(true);
  expect(empfangen).toEqual([false, 'stuendlich', true]);
  expect(einstellungen.datenbankAktualisierungsintervall.lese()).toBe('stuendlich');
  for (const ab of abmelden) ab();
});
