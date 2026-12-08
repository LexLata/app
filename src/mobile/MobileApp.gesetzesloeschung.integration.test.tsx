// @vitest-environment jsdom
// Mobile Gesetzeslöschung über die Übersicht mit echter Fenster- und Speicherlogik.
import { mobileIosStartAttrappe } from '@/test/mobile/mobileIosStartAttrappe';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { hinzufuegenMarkierung } from '@/lib/markierungen/eintrag/eintrag.index';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import { mitGesetzDateiImport } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
import { ladeFavoriten, umschaltenFavorit } from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';
import {
  ladeLesezeichen,
  umschaltenLesezeichen,
} from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { act } from 'react';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  tippe,
} from '@/test/mobile/mobileAppTestumgebung';

const { dom, starten } = mobileAppTestumgebung(mobileIosStartAttrappe);

const finde = (selektor: string) => dom.host.querySelector<HTMLElement>(selektor);
const stapel = () => offeneOverlayArten(dom.host);
const text = () => dom.host.textContent ?? '';
const datei = 'gesetze/BGB_de-bund.xml';
const zweitesGesetz = 'gesetze/BGB_bund.xml';
const aktionsstapel = ['menue', 'gesetzesuebersicht', 'gesetzesuebersichtsaktionen'];

async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
beforeEach(() => {
  initialisiereMarkierungen();
  const invoke = io.invoke.getMockImplementation();
  assert(invoke);
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'import_aktualisierung_starten') return args?.vorgangskennung;
    if (name === 'import_aktualisierung_beenden' || name === 'datei_sperre_unterbrechen') return;
    if (name === 'datei_sperre_fortsetzen') return true;
    if (name === 'pruefvorgang_registrieren') return 'loeschung';
    if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
    if (name.startsWith('pruefvorgang_'))
      return { offeneQuellen: 0, offenePruefungen: 0, vollbedarf: false };
    return invoke(name, args);
  });
});
afterEach(() => dom.host.remove());

async function oeffneAktionen(aktiv = true) {
  document.body.append(dom.host);
  await starten();
  await klicke(finde('[data-mobile-hauptansicht] [data-idx]'));
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  await klicke(
    [...dom.host.querySelectorAll('[data-overlay-art="menue"] [role="button"]')].find(
      (zeile) => zeile.textContent === 'Gesetzesübersicht',
    ),
  );
  const eingabe = dom.host.querySelector<HTMLInputElement>(
    '[aria-label="Gesetze verwalten"] input',
  );
  assert(eingabe);
  await tippe(eingabe, 'BGB');
  const liste = finde('[aria-label="Gesetze verwalten"] .mobile-suchtreffer-scroll');
  assert(liste);
  liste.scrollTop = 42;
  const aktionen = [...liste.querySelectorAll('[aria-label^="Aktionen für BGB"]')];
  await klicke(
    aktionen.find(
      (knopf) => (knopf.getAttribute('aria-label') === 'Aktionen für BGB (de-bund)') === aktiv,
    ),
  );
  expect(stapel()).toEqual(aktionsstapel);
  return { eingabe, liste };
}

it('löscht das aktive Gesetz auch bei Doppeltap genau einmal und erhält die gefilterte Übersicht', async () => {
  const { eingabe } = await oeffneAktionen();
  const knopf = finde('[aria-label="BGB löschen"]');
  assert(knopf);
  await act(async () => {
    knopf.click();
    knopf.click();
  });
  await vi.waitFor(() => expect(stapel()).toEqual(aktionsstapel.slice(0, 2)));
  expect(io.invoke.mock.calls.filter(([name]) => name === 'app_daten_loeschen')).toHaveLength(1);
  expect(io.dateien.has(datei)).toBe(false);
  expect(io.dateien.has(zweitesGesetz)).toBe(true);
  expect(eingabe.value).toBe('BGB');
  expect(finde('[data-mobile-hauptansicht] [aria-label="Gesetz oder Norm öffnen"]')).not.toBeNull();
  expect(finde('[aria-label="Gesetzestext"]')).toBeNull();
  expect(text()).not.toContain('Das Gesetz wurde gelöscht.');
});

it.each(['belegt', 'Dateifehler', 'Freigabefehler', 'Suchverzeichnisfehler'])(
  'hält Löschbefund und Nachfehler auseinander (%s)',
  async (fall) => {
    const { eingabe, liste } = await oeffneAktionen();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const invoke = io.invoke.getMockImplementation();
    assert(invoke);
    io.invoke.mockImplementation(async (name, args) => {
      if (fall === 'belegt' && name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten')
        return false;
      if (fall === 'Dateifehler' && name === 'app_daten_loeschen') throw new Error('Dateifehler');
      if (
        fall === 'Suchverzeichnisfehler' &&
        name === 'atomar_datei_schreiben' &&
        args.relativerPfad === 'cache/suchverzeichnis.json'
      )
        throw new Error('Suchverzeichnisfehler');
      if (fall === 'Freigabefehler' && name === 'gesetz_vorgangs_sperre_freigeben')
        throw new Error('Freigabefehler');
      return invoke(name, args);
    });
    await klicke(finde('[aria-label="BGB löschen"]'));
    const bestaetigt = fall === 'Freigabefehler' || fall === 'Suchverzeichnisfehler';
    if (bestaetigt) {
      await vi.waitFor(() => expect(text()).toContain('Das Gesetz wurde gelöscht.'));
      expect(stapel()).toEqual(aktionsstapel.slice(0, 2));
      expect(liste.querySelectorAll('[data-idx]')).toHaveLength(1);
      expect(text()).not.toContain('Das Gesetz konnte nicht gelöscht werden.');
    } else {
      await vi.waitFor(() =>
        expect(text()).toContain(
          fall === 'belegt'
            ? 'gerade an anderer Stelle bearbeitet'
            : 'Das Gesetz konnte nicht gelöscht werden.',
        ),
      );
      expect(stapel()).toEqual(aktionsstapel);
      expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull();
      expect(liste.scrollTop).toBe(42);
    }
    expect(io.dateien.has(datei)).toBe(!bestaetigt);
    expect(eingabe.value).toBe('BGB');
  },
);

it('erhält bei Löschung des inaktiven Gesetzes den Lesekontext und hält die Sperre bis zum Ende der Nachbereinigung', async () => {
  const { eingabe, liste } = await oeffneAktionen(false);
  const ausgewaehlt = 'ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml';
  io.dateien.set(
    ausgewaehlt,
    '<ausgewaehlteGesetze version="1"><infos><verarbeitungszeit>2026-01-01T00:00:00Z</verarbeitungszeit></infos><inhalt><gesetz normgeber="de-bund">BGB</gesetz><gesetz normgeber="bund">BGB</gesetz></inhalt></ausgewaehlteGesetze>',
  );
  let weiter!: () => void;
  const nachbereinigung = new Promise<void>((freigeben) => (weiter = freigeben));
  const invoke = io.invoke.getMockImplementation();
  assert(invoke);
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben' && args.relativerPfad === ausgewaehlt)
      await nachbereinigung;
    return invoke(name, args);
  });
  const befehle = () => io.invoke.mock.calls.map(([name]) => name);
  try {
    await klicke(finde('[aria-label="BGB löschen"]'));
    await vi.waitFor(() =>
      expect(io.invoke.mock.calls).toContainEqual([
        'atomar_datei_schreiben',
        expect.objectContaining({ relativerPfad: ausgewaehlt }),
      ]),
    );
    expect(befehle()).not.toContain('gesetz_vorgangs_sperre_freigeben');
    expect(stapel()).toEqual(aktionsstapel.slice(0, 2));
    expect(io.dateien.has(zweitesGesetz)).toBe(false);
    expect(io.dateien.has(datei)).toBe(true);
    expect(finde('[aria-label="Gesetzestext"]')?.textContent).toContain('Ziel de-bund');
    expect(eingabe.value).toBe('BGB');
    expect(liste.scrollTop).toBe(42);
  } finally {
    await act(async () => weiter());
  }
  await vi.waitFor(() => expect(befehle()).toContain('gesetz_vorgangs_sperre_freigeben'));
  expect(io.dateien.get(ausgewaehlt)).toContain('normgeber="de-bund"');
  expect(io.dateien.get(ausgewaehlt)).not.toContain('normgeber="bund"');
});

it('erhält Sammlungen und Markierungsdateien und prüft nach Löschung und erneutem Speichern', async () => {
  const bund = { kurztitel: 'BGB', normgeber: 'de-bund' };
  const gleichnamig = { kurztitel: 'BGB', normgeber: 'bund' };
  const xml = io.dateien.get(datei);
  assert(xml);
  const markierungsdateien = [
    'markierungen/BGB_de-bund-markierungen.xml',
    'markierungen/BGB_bund-markierungen.xml',
  ];
  const { liste } = await oeffneAktionen();
  await act(async () => {
    await umschaltenFavorit(bund, '§ 1');
    await umschaltenLesezeichen(bund, '§ 433');
    await hinzufuegenMarkierung(
      bund,
      markierungsEintrag({
        typ: 'kommentar',
        kommentarText: 'Bleibt erhalten',
      }),
      () => {},
    );
    await hinzufuegenMarkierung(
      gleichnamig,
      markierungsEintrag({
        typ: 'verweismarkierung',
        verweisinhalt: {
          verweistext: '§ 433 BGB',
          verweisziele: [
            verweisziel({
              typ: 'zielnorm',
              gesetz: bund,
              bezeichnung: '§ 433',
              elementstand: { textlaenge: 12 },
              verweistextZeichenbereich: [0, 9],
            }),
          ],
        },
      }),
      () => {},
    );
  });
  const vorLoeschung = markierungsdateien.map((pfad) => io.dateien.get(pfad));
  expect(vorLoeschung.every(Boolean)).toBe(true);
  await klicke(finde('[aria-label="BGB löschen"]'));
  await vi.waitFor(() =>
    expect(io.invoke.mock.calls.some(([name]) => name === 'gesetz_vorgangs_sperre_freigeben')).toBe(
      true,
    ),
  );
  expect(liste.querySelectorAll('[data-idx]')).toHaveLength(1);
  expect(markierungsdateien.map((pfad) => io.dateien.get(pfad))).toEqual(vorLoeschung);
  expect(io.dateien.get('markierungskonflikte.xml')).toContain('typ="gesetz-fehlt"');
  expect(io.dateien.get('markierungskonflikte.xml')).toContain('typ="ziel-gesetz-fehlt"');

  await act(async () => {
    const ergebnis = await mitGesetzDateiImport((importiereDatei) =>
      importiereDatei('kanonisch-xml', xml),
    );
    expect(ergebnis).toMatchObject({ art: 'neu', kurztitel: 'BGB' });
    await warteAufSpeicherBatchAbschluss();
  });
  expect(await ladeFavoriten(bund)).toEqual(['§ 1']);
  expect(await ladeLesezeichen()).toEqual([
    expect.objectContaining({ gesetz: bund, bezeichnung: '§ 433' }),
  ]);
  expect(io.dateien.get('markierungskonflikte.xml')).not.toContain('typ="gesetz-fehlt"');
  expect(io.dateien.get('markierungskonflikte.xml')).not.toContain('typ="ziel-gesetz-fehlt"');
});
