// @vitest-environment jsdom
// Nach bestätigter Gesetzeslöschung entfernt die Gesetzverwaltung die Referenz
// aus den Ausgewählten Gesetzen (echte Persistenz über die native Attrappe).
// Scheitert die Bereinigung, bleibt die Löschung bestehen und der Fehler wird
// nach dem Bereinigungs-/Meldungsvertrag gemeldet.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act, createElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';

vi.mock('@/desktop/lib/plattform/menu/menu.index', () => ({ setzeAktiv: vi.fn() }));

import { registrierePruefpflichtigeAenderung } from '@/lib/persistenz/kern/kern.index';
import { useGesetzVerwaltung } from './useGesetzVerwaltung';

const DATEI = 'ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml';
const KURZBEFEHLE = 'gesetzeskurzbefehle/gesetzeskurzbefehle.xml';
const dom = domTestWurzel();

function bestand(...eintraege: [string, string][]) {
  return `<?xml version="1.0" encoding="UTF-8"?><ausgewaehlteGesetze version="1"><infos><verarbeitungszeit>2026-01-01T00:00:00Z</verarbeitungszeit></infos><inhalt>${eintraege
    .map(([k, n]) => `<gesetz normgeber="${n}">${k}</gesetz>`)
    .join('')}</inhalt></ausgewaehlteGesetze>`;
}
async function loesche(kurztitel: string, normgeber: string) {
  let verwaltung: ReturnType<typeof useGesetzVerwaltung> | undefined;
  function Probe() {
    verwaltung = useGesetzVerwaltung({ gesetzeTabsSchliessen: vi.fn() });
    return null;
  }
  await act(async () => dom.root.render(createElement(Probe)));
  await act(async () => verwaltung?.handleLoeschen({ kurztitel, normgeber }));
}

const pruefempfaenger = { vormerken: async () => 'vorgang', abschliessen: async () => {} };
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  registrierePruefpflichtigeAenderung(pruefempfaenger);
  alleBannerSchliessen();
  io.dateien.set(
    'gesetze/BGB_de-bund.xml',
    '<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt/></gesetz>',
  );
  const nativ = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'pruefvorgang_registrieren') return 'loeschvorgang';
    if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
    if (name.startsWith('pruefvorgang_'))
      return { offeneQuellen: 0, offenePruefungen: 0, vollbedarf: false };
    return nativ?.(name, args);
  });
});

it('entfernt nach bestätigter Löschung nur die Referenz des gelöschten Gesetzes', async () => {
  io.dateien.set(DATEI, bestand(['BGB', 'de-bund'], ['BGB', 'de-bw']));
  await loesche('BGB', 'de-bund');
  const xml = io.dateien.get(DATEI) ?? '';
  expect(xml).toContain('<gesetz normgeber="de-bw">BGB</gesetz>');
  expect(xml).not.toContain('normgeber="de-bund"');
  expect(io.dateien.has(KURZBEFEHLE)).toBe(false);
  expect(leseBannerStand()).toEqual([]);
});

it('lässt bei fehlgeschlagener Bereinigung die Löschung bestehen und meldet den Fehler', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  io.dateien.set(DATEI, bestand(['BGB', 'de-bund'], ['ZPO', 'de-bund']));
  const nativ = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben' && args.relativerPfad === DATEI)
      throw new Error('Datenträger voll');
    return nativ?.(name, args);
  });
  await loesche('BGB', 'de-bund');
  expect(io.dateien.has('gesetze/BGB_de-bund.xml')).toBe(false);
  expect(leseBannerStand()).toEqual([
    expect.objectContaining({
      text: expect.stringContaining(
        'Ein möglicherweise verbliebener Eintrag in den Ausgewählten Gesetzen',
      ),
    }),
  ]);
  expect(leseBannerStand()).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({ text: 'Das Gesetz konnte nicht gelöscht werden.' }),
    ]),
  );
});
