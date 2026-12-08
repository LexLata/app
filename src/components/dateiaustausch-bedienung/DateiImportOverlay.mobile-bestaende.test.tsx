// @vitest-environment jsdom
// Mobiler Datei-Import bis zur gemeinsamen Konfliktentscheidung mit nativer Attrappe.
import { gemischterZipNativ, vorbereiten } from '@/test/import/gemischterZipNativeAttrappe';
import { act } from 'react';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { importierePfade } from '@/test/import/dateiImportTesthilfe';
import {
  ermittleImportAktionen,
  loeseImportKonflikt,
} from '@/lib/import-export/import-export.index';
import { DateiImportOverlayInhalt } from './DateiImportOverlayInhalt';

const DATEI = 'ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml';
const KURZBEFEHLE = 'einstellungen/gesetzeskurzbefehle.xml';
const AUSGEWAEHLT =
  '<ausgewaehlteGesetze version="1"><infos/><inhalt><gesetz normgeber="de-bw">BGB</gesetz></inhalt></ausgewaehlteGesetze>';
const ALT = AUSGEWAEHLT.replace('de-bw', 'de-bund');
const KURZBEFEHLE_XML = '<gesetzeskurzbefehle version="1"><inhalt/></gesetzeskurzbefehle>';
const dom = domTestWurzel();

beforeEach(() => {
  vorbereiten();
  gemischterZipNativ.plattform = 'android';
});

it('weist eine fremde Rohdatei und einen gleichnamigen ZIP-Eintrag zurück und importiert unterstützte Dateien', async () => {
  const einstellungen =
    '<einstellungen version="1" plattform="desktop"><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit><schriftgroesse>22</schriftgroesse><seitenleistenTastenkuerzel>true</seitenleistenTastenkuerzel><farbschema>hell</farbschema></einstellungen>';
  const dateien = gemischterZipNativ.dateien;
  dateien.set('Kurzbefehle.xml', KURZBEFEHLE_XML);
  localStorage.setItem('lexlata.schriftgroesse', '14');
  localStorage.setItem('lexlata.mobile.seitenleisteLinks', 'true');
  gemischterZipNativ.archive.set(
    '/import/Sammlung.zip',
    zipSync({
      'Einstellungen/Kurzbefehle.xml': strToU8(KURZBEFEHLE_XML),
      'Andere/Referenzen.xml': strToU8(AUSGEWAEHLT),
      'Einstellungen/Einstellungen.xml': strToU8(einstellungen),
    }),
  );

  const ergebnis = await importierePfade(['Kurzbefehle.xml', '/import/Sammlung.zip']);
  expect(ergebnis.fehler).toEqual([
    { grund: 'plattformNichtUnterstuetzt', datei: 'Kurzbefehle.xml' },
    { grund: 'plattformNichtUnterstuetzt', datei: 'Sammlung.zip → Einstellungen/Kurzbefehle.xml' },
  ]);
  expect(ergebnis.berichtEintraege.map((e) => e.kategorie)).toEqual([
    'ausgewaehlteGesetze',
    'einstellungen',
  ]);
  expect(dateien.get(DATEI)).toContain('<gesetz normgeber="de-bw">BGB</gesetz>');
  expect(dateien.has(KURZBEFEHLE)).toBe(false);
  expect(localStorage.getItem('lexlata.farbschema')).toBe('hell');
  expect(localStorage.getItem('lexlata.schriftgroesse')).toBe('14');
  expect(localStorage.getItem('lexlata.mobile.seitenleisteLinks')).toBe('true');
  expect(localStorage.getItem('lexlata.seitenleistenTastenkuerzel')).toBeNull();

  const fremd = {
    art: 'gesetzeskurzbefehle',
    anzeigename: 'Gesetzeskurzbefehle',
    importInhalt: KURZBEFEHLE_XML,
  } as const;
  expect(ermittleImportAktionen(fremd)).toEqual([]);
  await expect(loeseImportKonflikt(fremd, 'ersetzen')).rejects.toThrow('nicht zulässig');
  expect(
    gemischterZipNativ.invoke.mock.calls.some(([, args]) => args?.relativerPfad === KURZBEFEHLE),
  ).toBe(false);
});

it.each(['Ersetzen', 'Zusammenführen', 'Verwerfen'] as const)(
  'verarbeitet die bestätigte Auswahl %s über die gemeinsame Konfliktansicht',
  async (aktion) => {
    const dateien = gemischterZipNativ.dateien;
    dateien.set(DATEI, ALT);
    dateien.set('Import.xml', AUSGEWAEHLT);
    const ergebnis = await importierePfade(['Import.xml']);
    expect(ergebnis.konflikte).toHaveLength(1);
    expect(ergebnis.berichtEintraege).toEqual([]);
    const schliessen = vi.fn();
    await act(async () =>
      dom.root.render(
        <DateiImportOverlayInhalt
          zustand={{ art: 'fertig', ergebnis }}
          onSchliessen={schliessen}
          onNeuLaden={async () => {}}
        />,
      ),
    );
    if (aktion === 'Verwerfen') {
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(schliessen).toHaveBeenCalledOnce();
      expect(dateien.get(DATEI)).toBe(ALT);
      expect(dateien.has(DATEI + '.bak')).toBe(false);
      return;
    }
    const button = [...dom.host.querySelectorAll('button')].find((b) => b.textContent === aktion);
    assert(button);
    await act(async () => button.click());
    await vi.waitFor(() => expect(dateien.get(DATEI)).toContain('normgeber="de-bw"'));
    expect(dateien.get(DATEI)?.includes('normgeber="de-bund"')).toBe(aktion === 'Zusammenführen');
    expect(dateien.get(DATEI + '.bak')).toBe(ALT);
  },
);
