// @vitest-environment jsdom
// MobileApp.einstellungen.integration.test.tsx
// Echte Mobile-Wurzel: Kategorie „Allgemein“ der mobilen Einstellungen wirkt bis
// zum Abschluss nur im Overlay, danach global und nach Neustart; Cmd/Strg+,
// öffnet dieselbe Einstellungsansicht wie das Menü ohne Doppelöffnung.
import '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { initialisiereFensterFarbschema } from '@/hooks/einstellungen/farbschemaAnwendung';
import {
  drueckeMobileTaste,
  verlasseEingabe,
  mobileAppTestumgebung,
  offeneOverlayArten,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const umgebung = mobileAppTestumgebung(native);
afterEach(() => umgebung.dom.host.remove());

async function starte() {
  await holePlattform();
  await umgebung.starten();
}
const arten = () => offeneOverlayArten(umgebung.dom.host);
const ebene = () => {
  const gefunden = umgebung.dom.host.querySelector<HTMLElement>(
    '[data-overlay-art="einstellungen"]:not([data-overlay-schliessend])',
  );
  assert(gefunden, 'Einstellungen nicht offen');
  return gefunden;
};
const inEbene = <T extends HTMLElement>(selektor: string) => {
  const gefunden = ebene().querySelector<T>(selektor);
  assert(gefunden, selektor);
  return gefunden;
};
async function setze(selektor: string, wert: string) {
  const auswahl = inEbene<HTMLSelectElement>(selektor);
  await act(async () => {
    auswahl.value = wert;
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const kommando = (optionen: KeyboardEventInit = { metaKey: true }) =>
  drueckeMobileTaste(',', optionen);

it('wirkt Farbschema, App-Akzentfarbe und UI-Größe sofort nur im Overlay und nach Abschluss global', async () => {
  const abmelden = await initialisiereFensterFarbschema();
  try {
    await starte();
    const html = document.documentElement;
    expect(await kommando()).toBe(true);
    const bereich = inEbene('[data-farbbereich]');
    const kopfVorher = parseFloat(inEbene('h1').style.fontSize);
    await setze('#farbschema-select', 'dunkel');
    await setze('#app-akzentfarbe-select', 'rot');
    await setze('#ui-groesse-select', 'gross');
    expect(bereich.dataset).toMatchObject({ farbschema: 'dunkel', appAkzent: 'rot' });
    expect(parseFloat(inEbene('h1').style.fontSize)).toBeGreaterThan(kopfVorher);
    // Außerhalb bleiben bestätigte Werte maßgeblich.
    expect(html.dataset).toMatchObject({ farbschema: 'hell', appAkzent: 'blau' });
    expect(einstellungen.uiGroesse.lese()).toBe('normal');

    await act(async () => inEbene<HTMLButtonElement>('[aria-label="Zurück"]').click());
    expect(arten()).toEqual([]);
    expect(html.dataset).toMatchObject({ farbschema: 'dunkel', appAkzent: 'rot' });
    expect(einstellungen.farbschema.lese()).toBe('dunkel');
    expect(einstellungen.uiGroesse.lese()).toBe('gross');

    // Neustart liest die bestätigten Werte.
    await act(async () => umgebung.dom.root.render(<></>));
    await starte();
    await kommando();
    expect(inEbene<HTMLSelectElement>('#farbschema-select').value).toBe('dunkel');
    expect(inEbene<HTMLSelectElement>('#app-akzentfarbe-select').value).toBe('rot');
    expect(inEbene<HTMLSelectElement>('#ui-groesse-select').value).toBe('gross');
  } finally {
    abmelden();
  }
});

it('öffnet per Cmd+, dieselbe Einstellungsansicht wie das Menü, ohne Doppelöffnung oder Fremdeingabe', async () => {
  document.body.append(umgebung.dom.host);
  await starte();
  // Das fokussierte Suchfeld der Hauptansicht behält Cmd+,.
  expect(await kommando()).toBe(false);
  await verlasseEingabe();
  // Auf iOS gilt Command, nicht Strg.
  expect(await kommando({ ctrlKey: true })).toBe(false);
  expect(arten()).toEqual([]);

  expect(await kommando()).toBe(true);
  expect(arten()).toEqual(['einstellungen']);
  expect(inEbene('h1').textContent).toBe('Einstellungen');
  expect(await kommando()).toBe(false);
  expect(arten()).toEqual(['einstellungen']);
  await drueckeMobileTaste('Escape');
  expect(arten()).toEqual([]);

  // Über dem Menü wie dessen Eintrag „Einstellungen“.
  await act(async () =>
    umgebung.dom.host.querySelector<HTMLElement>('[aria-label="Menü"]')?.click(),
  );
  expect(arten()).toEqual(['menue']);
  expect(await kommando()).toBe(true);
  expect(arten()).toEqual(['menue', 'einstellungen']);
  await drueckeMobileTaste('Escape');
  expect(arten()).toEqual(['menue']);
  await drueckeMobileTaste('Escape');
  expect(arten()).toEqual([]);

  // Fokussiertes Eingabefeld behält die Taste.
  const eingabe = umgebung.dom.host.appendChild(document.createElement('input'));
  eingabe.focus();
  expect(await kommando()).toBe(false);
  expect(arten()).toEqual([]);
  eingabe.remove();
});
