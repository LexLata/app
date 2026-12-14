const { mitDatenordner, mitFreierVollLaufSperre } = await vi.hoisted(
  () => import('@/test/plattform/datenordnerAttrappe'),
);
import { gesetzDateistempelAttrappe } from '@/test/plattform/dateiAttrappen';
import { MELDUNGSGRUND_HINWEIS } from '@/lib/domain/app/aktionsMeldung';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// @vitest-environment jsdom
// euErwaegungsgruende.ui.test.tsx
// Tatsächliche UI-Aufrufer, Dispatch, Download, Formex und Persistenz bis zum sichtbaren Hinweis.
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { readFileSync } from 'node:fs';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { alleBannerSchliessen } from '@/lib/banner/banner.index';
import { meldeGezeigteBanner } from '@/test/banner/gezeigteBanner';
import { dateiAttrappen } from '@/test/plattform/dateiAttrappen';
import { importindexFixture, emrkFixture } from '@/test/import/europaImportFixtures';
const io = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  fetch: vi.fn(),
  invoke: vi.fn(),
  vormerken: vi.fn(),
  banner: vi.fn(),
  listener: new Map<string, (event: { payload: unknown }) => void>(),
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitDatenordner(mitFreierVollLaufSperre(io.invoke)),
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (name: string, callback: (event: { payload: unknown }) => void) => {
    io.listener.set(name, callback);
    return () => io.listener.delete(name);
  },
  emitTo: async (_ziel: string, name: string, payload: unknown) => {
    io.listener.get(name)?.({ payload });
  },
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-fs', () =>
  dateiAttrappen(io.dateien, async (pfad) => {
    const inhalt = io.dateien.get(pfad.replace('/daten/LexLata/', ''));
    if (inhalt === undefined) throw new Error('Datei fehlt.');
    return inhalt;
  }),
);
import { registrierePruefpflichtigeAenderung } from '@/lib/persistenz/kern/kern.index';

const pruefempfaenger = { vormerken: io.vormerken, abschliessen: async () => {} };
registrierePruefpflichtigeAenderung(pruefempfaenger);
let bannerProtokollEnde: () => void = () => {};
beforeEach(() => {
  bannerProtokollEnde = meldeGezeigteBanner(io.banner);
  io.dateien.clear();
  io.dateien.set(
    'cache/suchverzeichnis.json',
    JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
  );
  const index = importindexFixture(
    'eu',
    '<gesetz><kurztitel>DSGVO</kurztitel><langtitel>Verordnung</langtitel><abrufkennung>32016R0679</abrufkennung></gesetz>' +
      '<gesetz><kurztitel>Weitere DSGVO</kurztitel><langtitel>Weitere Verordnung</langtitel><abrufkennung>32004L0038</abrufkennung></gesetz>',
  );
  io.dateien.set('importindizes/eu.xml', index);
  io.dateien.set('resources/importindizes/eu.xml', index);
  io.dateien.set('resources/europa/europaKuratiert.json', '[]');
  io.dateien.set('resources/europa/EMRK_europarat.xml', emrkFixture);
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('lexlata.nachbereitungBeiImport', 'aus');
  io.listener.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  io.vormerken.mockResolvedValue('vorgang');
  io.invoke.mockImplementation(
    async (
      name: string,
      args: { relativerPfad: string; inhalt: string; vorgangskennung?: string },
    ) => {
      if (
        name === 'import_aktualisierung_starten' ||
        name === 'import_aktualisierung_automatisch_starten'
      )
        return args.vorgangskennung;
      if (name === 'import_aktualisierung_beenden' || name === 'gesetz_vorgangs_sperre_freigeben')
        return;
      if (name === 'gesetz_dateistempel_lesen') return gesetzDateistempelAttrappe(io.dateien);
      if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return true;
      if (name === 'datei_sperre_erwerben') return 'token';
      if (name === 'datei_sperre_freigeben') return;
      if (name === 'importindex_existiert') return io.dateien.has(args.relativerPfad);
      if (name === 'atomar_datei_schreiben' || name === 'aktualisiere_gesetzesmetadaten') {
        io.dateien.set(args.relativerPfad, args.inhalt);
        return;
      }
      throw new Error(`Unerwarteter Aufruf: ${name}`);
    },
  );
});

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach } from 'vitest';
import { useOeffnenLinkSteuerung } from '@/test/suchverzeichnis/oeffnenLinkSteuerung';
import { importangebotsziel } from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';
import { useAktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import { useHintergrundAktualisierung } from '@/hooks/useHintergrundAktualisierung';
import { AktualisierenTestansicht } from '@/test/hauptfenster/AktualisierenTestansicht';
import { parseSuchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { importiereGesetze } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
import * as importAPI from '@/lib/import/gesetzesimport/gesetzesimport.index';
const eintrag = {
  kurztitel: 'DSGVO',
  langtitel: 'Verordnung',
  abrufkennung: '32016R0679',
  normgeber: 'eu',
};
let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement;
afterEach(async () => {
  bannerProtokollEnde();
  alleBannerSchliessen();
  await warteAufSpeicherBatchAbschluss();
  await act(async () => root?.unmount());
  root = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function mockDownload(originalFehler: boolean) {
  io.fetch.mockImplementation(async (url: string) => {
    if (url.includes('/sparql?'))
      return Response.json({
        results: {
          bindings: [{ kons: { value: '02016R0679-20160504' }, datum: { value: '2016-05-04' } }],
        },
      });
    const original = decodeURIComponent(url).endsWith('/32016R0679');
    if (original && originalFehler) throw new TypeError('Failed to fetch');
    const datei = original ? '32016R0679' : '02016R0679-20160504';
    return new Response(
      new Uint8Array(readFileSync(`src/lib/import/intern/eu/testdaten/formex/${datei}.fmx4`)),
      { headers: { 'content-type': 'application/zip' } },
    );
  });
}
async function mount(element: import('react').ReactNode) {
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root!.render(element));
}
async function bestand() {
  mockDownload(false);
  const ergebnis = await importiereGesetze(
    [{ kurztitel: eintrag.kurztitel, abrufkennung: eintrag.abrufkennung }],
    'eu',
  );
  const gesetz = ergebnis.erfolgreiche[0];
  if (!gesetz) throw new Error(JSON.stringify(ergebnis));
  io.dateien.set(
    'markierungen/DSGVO_eu-markierungen.xml',
    '<markierungen version="1"><infos><gesetz normgeber="eu">DSGVO</gesetz><verarbeitungszeit>2026-10-21T00:00:00Z</verarbeitungszeit></infos><inhalt><kommentar><bezeichnung>E1</bezeichnung><kommentartext>Kommentar zu E1</kommentartext></kommentar></inhalt></markierungen>',
  );
  io.dateien.set(
    'markierungskonflikte.xml',
    '<markierungskonflikte version="1" pruefstatus="aktuell"><gesetz kurztitel="DSGVO" normgeber="eu"><kommentar><konflikt typ="bezugstext-fehlt-oder-unpassend"/><bezeichnung>E1</bezeichnung><kommentartext>Kommentar zu E1</kommentartext></kommentar></gesetz></markierungskonflikte>',
  );
  await warteAufSpeicherBatchAbschluss();
  io.vormerken.mockClear();
  io.banner.mockClear();
  mockDownload(true);
  return gesetz;
}
/** Fehlerbanner: DSGVO in der Gruppe „keine Verbindung“ (Erwägungsgründe). */
function dsgvoOhneVerbindung() {
  return expect.objectContaining({
    typ: 'fehler',
    gliederung: expect.objectContaining({
      kategorien: expect.arrayContaining([
        expect.objectContaining({
          gruppen: [
            expect.objectContaining({
              schluessel: 'keineVerbindung',
              namen: [expect.objectContaining({ name: 'DSGVO' })],
            }),
          ],
        }),
      ]),
    }),
    text: expect.stringContaining('Erwägungsgründe konnten nicht geladen werden'),
  });
}
it('zeigt nach erfolgreichem Gesetzimport über das Suchoverlay die Ergänzungswarnung', async () => {
  mockDownload(true);
  let oeffnen!: ReturnType<typeof useOeffnenLinkSteuerung>;
  const angezeigt = vi.fn();
  function Ansicht() {
    oeffnen = useOeffnenLinkSteuerung(angezeigt);
    return null;
  }
  await mount(createElement(Ansicht));
  const ziel = importangebotsziel(
    { art: 'index', quelle: 'eu', eintrag },
    parseSuchanfrage('DSGVO'),
  );
  await act(async () => {
    await oeffnen({ gesetzesreferenz: ziel.gesetzesreferenz }, { suche: ziel.suche });
  });
  expect(angezeigt).toHaveBeenCalledExactlyOnceWith({
    gesetz: expect.objectContaining(gesetzesreferenz({ kurztitel: 'DSGVO', normgeber: 'eu' })),
    xmlId: undefined,
  });
  expect(io.dateien.has('gesetze/DSGVO_eu.xml')).toBe(true);
  expect(io.banner).toHaveBeenCalledWith(
    expect.objectContaining({
      typ: 'warnung',
      gliederung: expect.objectContaining({
        kategorien: [
          expect.objectContaining({
            gruppen: [
              expect.objectContaining({
                namen: [
                  {
                    name: 'DSGVO',
                    hinweise: [MELDUNGSGRUND_HINWEIS.euOhneErwaegungsgruende],
                  },
                ],
              }),
            ],
          }),
        ],
      }),
    }),
  );
});
it('Einzelaktualisierung zeigt Ergänzungsfehler und erhält Gesetz sowie Nutzerdaten bytegleich', async () => {
  const gesetz = await bestand();
  const vorher = new Map(io.dateien);
  await mount(
    createElement(AktualisierenTestansicht, {
      gesetze: alsSuchverzeichniseintraege([gesetz]),
      onSchliessen: vi.fn(),
      onInfoAktualisiert: vi.fn(),
    }),
  );
  const button = Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent === 'Aktualisieren',
  )!;
  await act(async () => {
    button.click();
  });
  expect(container.textContent).toContain('Erwägungsgründe konnten nicht geladen werden');
  expect(container.textContent).toContain('Bestehende Fassung wurde beibehalten');
  expect(io.dateien).toEqual(vorher);
  expect(io.vormerken).not.toHaveBeenCalled();
});
it('P2-A2: Einzelaktualisierung ohne geeignete Fassung endet neutral und zeigt den Blockadehinweis', async () => {
  const gesetz = await bestand();
  // Nur eine neuere reine Konsolidierung; das Original für die Ergänzung fehlt (404).
  io.fetch.mockImplementation(async (url: string) => {
    if (url.includes('/sparql?'))
      return Response.json({
        results: {
          bindings: [{ kons: { value: '02016R0679-20250101' }, datum: { value: '2025-01-01' } }],
        },
      });
    if (decodeURIComponent(url).endsWith('/32016R0679')) return new Response(null, { status: 404 });
    return new Response(
      new Uint8Array(
        readFileSync('src/lib/import/intern/eu/testdaten/formex/02016R0679-20160504.fmx4'),
      ),
      { headers: { 'content-type': 'application/zip' } },
    );
  });
  const vorher = new Map(io.dateien);
  const info = vi.fn();
  await mount(
    createElement(AktualisierenTestansicht, {
      gesetze: alsSuchverzeichniseintraege([gesetz]),
      onSchliessen: vi.fn(),
      onInfoAktualisiert: info,
    }),
  );
  const button = Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent === 'Aktualisieren',
  );
  assert(button);
  await act(async () => {
    button.click();
  });
  await act(async () => {
    await warteAufSpeicherBatchAbschluss();
  });
  expect(container.textContent).toContain('Keine geeignete Aktualisierung verfügbar');
  expect(container.textContent).not.toContain('Bestehende Fassung wurde beibehalten');
  const angezeigt = `${container.textContent} ${JSON.stringify(io.banner.mock.calls)}`;
  expect(angezeigt).toContain(
    'Die neuere konsolidierte Fassung vom 01.01.2025 konnte nicht um Erwägungsgründe ergänzt werden.',
  );
  expect(io.banner).not.toHaveBeenCalledWith(expect.objectContaining({ typ: 'fehler' }));
  expect(io.dateien).toEqual(vorher);
  expect(io.vormerken).not.toHaveBeenCalled();
  expect(info).not.toHaveBeenCalled();
});
function weiteresGesetzVorbereiten() {
  const beispiel = io.dateien.get('gesetze/DSGVO_eu.xml');
  if (!beispiel) throw new Error('Das erste Gesetz fehlt.');
  io.dateien.set(
    'gesetze/Weitere DSGVO_eu.xml',
    beispiel
      .replace('<kurztitel>DSGVO</kurztitel>', '<kurztitel>Weitere DSGVO</kurztitel>')
      .replace(/<fassung [^>]*\/>/, '<fassung art="original"/>'),
  );
  // Zweites Gesetz (im Importindex mit 32004L0038) ist als Originaltext installiert und wird ohne
  // Konsolidierungsangebot regulär als Originaltext geprüft.
  const vorherigerDownload = io.fetch.getMockImplementation()!;
  io.fetch.mockImplementation(async (url: string, ...args: unknown[]) => {
    if (url.includes('/sparql?') && decodeURIComponent(url).includes('32004L0038'))
      return Response.json({ results: { bindings: [] } });
    if (decodeURIComponent(url).endsWith('/32004L0038'))
      return new Response(
        new Uint8Array(
          readFileSync('src/lib/import/intern/eu/testdaten/formex/02004L0038-20110616.fmx4'),
        ),
        { headers: { 'content-type': 'application/zip' } },
      );
    return vorherigerDownload(url, ...args);
  });
}
it('Sammelaktualisierung bündelt benannte Fehler, zählt die Fehlerzeile und führt anderes Gesetz fort', async () => {
  const gesetz = await bestand();
  const anderes = { ...gesetz, kurztitel: 'Weitere DSGVO' };
  const info = vi.fn();
  weiteresGesetzVorbereiten();
  const batch = vi.spyOn(importAPI, 'aktualisiereGesetze');
  await mount(
    createElement(AktualisierenTestansicht, {
      gesetze: alsSuchverzeichniseintraege([gesetz, anderes]),
      onSchliessen: vi.fn(),
      onInfoAktualisiert: info,
    }),
  );
  const button = Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent === 'Alle aktualisieren',
  )!;
  const haken = [...container.querySelectorAll('label')]
    .find((label) => label.textContent?.includes('über die LexLata-Datenbank aktualisieren'))
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  assert(haken);
  await act(async () => {
    haken.click();
  });
  await act(async () => {
    button.click();
  });
  expect(container.textContent).toContain('Bestehende Fassung wurde beibehalten');
  await act(async () => {
    await batch.mock.results[0]?.value;
  });
  expect(container.textContent).toContain('✓ Aktualisiert');
  expect(io.dateien.has('gesetze/Weitere DSGVO_eu.xml')).toBe(true);
  expect(io.banner).not.toHaveBeenCalled();
  expect(info).toHaveBeenCalled();
  expect((await batch.mock.results[0]!.value).fehlgeschlagene).toHaveLength(1);
});
it('Hintergrundaktualisierung zeigt den benannten Fehler nach Abschluss im Banner', async () => {
  const gesetz = await bestand();
  await warteAufSpeicherBatchAbschluss();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });

  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'taeglich');
  const anderes = {
    ...gesetz,
    kurztitel: 'Weitere DSGVO',
    quellabrufzeit: new Date('2020-01-01'),
  };
  weiteresGesetzVorbereiten();
  const automatisch = vi.spyOn(importAPI, 'aktualisiereGesetzeAutomatisch');
  function Ansicht() {
    const steuerung = useAktualisierungssteuerung({
      istAnsichtSichtbar: () => false,
      onInfoAktualisiert: () => {},
    });
    useHintergrundAktualisierung({
      startAbgeschlossen: true,
      gesetze: alsSuchverzeichniseintraege([
        { ...gesetz, quellabrufzeit: new Date('2020-01-01') },
        anderes,
      ]),
      steuerung,
    });
    return null;
  }
  await mount(createElement(Ansicht));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  await vi.waitFor(() => expect(automatisch).toHaveBeenCalled());
  let abgeschlossen = false;
  void automatisch.mock.results[0]?.value.then(async () => {
    await warteAufSpeicherBatchAbschluss();
    abgeschlossen = true;
  });
  await vi.waitFor(() => expect(abgeschlossen).toBe(true));
  vi.useRealTimers();
  await vi.waitFor(() => expect(io.banner).toHaveBeenCalledWith(dsgvoOhneVerbindung()));
  expect(io.dateien.has('gesetze/Weitere DSGVO_eu.xml')).toBe(true);
  const ergebnis = await automatisch.mock.results[0]!.value;
  expect(ergebnis.art).toBe('ausgefuehrt');
  if (ergebnis.art === 'ausgefuehrt') {
    expect(ergebnis.ergebnis.fehlgeschlagene).toHaveLength(1);
    expect(ergebnis.ergebnis.aktualisierteReferenzen).toHaveLength(1);
  }
});

it('P7b bricht den Formex-Body ohne Gegenfassung und ohne Speicherung ab', async () => {
  const gesetz = await bestand();
  const vorher = new Map(io.dateien);
  const controller = new AbortController();
  const body = vi.fn<(signal: AbortSignal) => Promise<ArrayBuffer>>(
    (signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject('Request cancelled'), { once: true });
      }),
  );
  mockDownload(false);
  const antwort = io.fetch.getMockImplementation();
  if (!antwort) throw new Error('Die HTTP-Attrappe fehlt.');
  io.fetch
    .mockClear()
    .mockImplementation(async (url: string, { signal }: { signal: AbortSignal }) => {
      if (url.includes('/sparql?')) return antwort(url);
      return {
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/zip' }),
        arrayBuffer: () => body(signal),
      };
    });

  const meldungen = vi.fn();
  const lauf = importAPI.aktualisiereGesetz(gesetz, undefined, meldungen, controller.signal);
  await vi.waitFor(() => expect(body).toHaveBeenCalledOnce());
  const aufrufeBeimAbbruch = io.fetch.mock.calls.length;
  controller.abort();
  await expect(lauf).resolves.toEqual({ art: 'abgebrochen' });
  expect(io.fetch).toHaveBeenCalledTimes(aufrufeBeimAbbruch);
  expect(body.mock.calls[0]?.[0].aborted).toBe(true);
  expect(io.dateien).toEqual(vorher);
  expect(meldungen).not.toHaveBeenCalled();
});

it('meldet den unveränderten Text nach Schließen einmal und übernimmt weiter sein Prüfdatum', async () => {
  const gesetz = await bestand();
  mockDownload(false);
  let gibRegistrierungFrei!: () => void;
  const freigabe = new Promise<void>((resolve) => {
    gibRegistrierungFrei = resolve;
  });
  const invoke = io.invoke.getMockImplementation();
  const nativeFreigabe = vi.fn(() => freigabe);
  io.invoke.mockImplementation((name: string, ...argumente: unknown[]) =>
    name === 'import_aktualisierung_beenden' ? nativeFreigabe() : invoke?.(name, ...argumente),
  );
  const info = vi.fn();
  const ansicht = (sichtbar: boolean) =>
    createElement(AktualisierenTestansicht, {
      sichtbar,
      gesetze: alsSuchverzeichniseintraege([gesetz]),
      onSchliessen: () => root?.render(ansicht(false)),
      onInfoAktualisiert: info,
    });
  await mount(ansicht(true));
  const buttons = () => [...container.querySelectorAll('button')];
  const starten = buttons().find((button) => button.textContent === 'Aktualisieren');
  assert(starten);
  await act(async () => starten.click());
  await vi.waitFor(() => expect(nativeFreigabe).toHaveBeenCalledOnce());
  const [schliessen] = buttons();
  assert(schliessen);
  await act(async () => schliessen.click());
  expect(container.textContent).toBe('');
  await act(async () => gibRegistrierungFrei());

  expect(io.banner).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ art: 'erfolg', text: 'Keine Neuerungen.' }),
  );
  expect(info).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ kurztitel: 'DSGVO', quellabrufzeit: expect.any(Date) }),
  ]);
  expect(io.vormerken).not.toHaveBeenCalled();
  expect(container.textContent).toBe('');
  await act(async () => root?.render(ansicht(true)));
  expect(container.textContent).toContain('Keine Neuerungen');
}, 10_000);
