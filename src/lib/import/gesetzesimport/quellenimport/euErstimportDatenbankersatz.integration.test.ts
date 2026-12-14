// @vitest-environment jsdom
// EU-Erstimport über den öffentlichen Importzugang: realer Direktweg (echte Formex-Archive der
// DSGVO) und realer Datenbankersatz einer schlechteren Direktfassung. Ersetzt werden nur Netz,
// nativer Befehlskanal (gespeicherter Datenbankindex), Dateibestand, Sperre/Importvorgang und Uhr.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';

const umgebung = vi.hoisted(() => ({
  gespeichert: new Map<string, string>(),
  speichern: vi.fn(),
  invoke: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: umgebung.invoke }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: umgebung.fetch }));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  leseGesetz: async (referenz: Gesetzesreferenz) =>
    umgebung.gespeichert.has(referenz.kurztitel)
      ? { status: 'geladen', gesetz: { ...referenz, elemente: [] }, befunde: [] }
      : { status: 'fehlt', befunde: [] },
  ladeAlleGesetze: async () => [],
  ladeGesetzesXML: async () => null,
  speichereGesetz: async (gesetz: GesetzDarstellung, xml: string) => {
    umgebung.speichern(gesetz, xml);
    umgebung.gespeichert.set(gesetz.kurztitel, xml);
    return { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber };
  },
}));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  alleImportindexEintraege: async () => [{ kurztitel: 'DSGVO', abrufkennung: '32016R0679' }],
  sucheImImportindex: async () => undefined,
}));
vi.mock('@/lib/import/gesetzesimport/importvorgang/importvorgang.index', () => ({
  mitManuellemImportVorgang: (arbeit: () => Promise<unknown>) => arbeit(),
}));
vi.mock('@/lib/plattform/gesetz-vorgangssperre/gesetz-vorgangssperre.index', () => ({
  versucheGesetzSperreZuErhalten: async () => async () => {},
}));

import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { importiereGesetze } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { schreibeDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';

const JETZT = new Date('2026-12-13T12:00:00Z');
const TAG = 24 * 60 * 60 * 1000;
/** Q des Datenbankangebots: älter als sieben Tage, daher zuerst der Direktweg. */
const Q = new Date(JETZT.getTime() - 8 * TAG);
const N = new Date('2026-11-01T00:00:00Z');
const DB_BASIS = 'https://raw.githubusercontent.com/lexlata/gesetze/main/';
const KONSOLIDIERUNG = '02016R0679-20160504';
const RUECKFALL = 'Originalquelle ist fehlgeschlagen';

const konsolidierungsarchiv = new Uint8Array(
  readFileSync(`src/lib/import/intern/eu/testdaten/formex/${KONSOLIDIERUNG}.fmx4`),
);

const DB_ORIGINAL = `<gesetz version="1"><infos><langtitel>Datenschutz-Grundverordnung</langtitel><kurztitel>DSGVO</kurztitel><normgeber>eu</normgeber><fassung art="original"/><letzteNeuerung>2026-11-01T00:00:00Z</letzteNeuerung></infos><inhalt><norm id="1"><bezeichnung>Art. 1</bezeichnung><text><absatz>Datenbank-Originaltext.</absatz></text></norm></inhalt></gesetz>`;

let datenbankdatei = DB_ORIGINAL;

/** EUR-Lex: Originaltext nicht verfügbar (404), Konsolidierung verfügbar; Datenbank liefert die
 * eingestellte Datei. Unbekannte Abrufe scheitern als HTTP 404. */
function netz(url: string): Response {
  if (url.startsWith(DB_BASIS)) return new Response(datenbankdatei);
  if (url.includes('/webapi/rdf/sparql'))
    return Response.json({
      results: { bindings: [{ kons: { value: KONSOLIDIERUNG }, datum: { value: '2016-05-04' } }] },
    });
  if (url.endsWith(`/resource/celex/${KONSOLIDIERUNG}`))
    return new Response(konsolidierungsarchiv, {
      headers: { 'content-type': 'application/zip' },
    });
  return new Response(null, { status: 404 });
}

const datenbankabrufe = () =>
  umgebung.fetch.mock.calls.filter(([url]) => String(url).startsWith(DB_BASIS)).length;

async function importiereDsgvo() {
  const meldungen: AktionsMeldung[] = [];
  const ergebnis = await importiereGesetze(
    [{ kurztitel: 'DSGVO', abrufkennung: '32016R0679' }],
    'eu',
    undefined,
    (m) => meldungen.push(m),
  );
  const xml = umgebung.speichern.mock.calls.map(([, inhalt]) => String(inhalt));
  return { ergebnis, meldungen, xml };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(JETZT);
  vi.resetAllMocks();
  localStorage.clear();
  umgebung.gespeichert.clear();
  datenbankdatei = DB_ORIGINAL;
  einstellungen.euFassung.schreibe('original');
  const index = schreibeDatenbankindex(
    {
      verarbeitungszeit: Q,
      gesetze: [
        {
          normgeber: 'eu',
          kurztitel: 'DSGVO',
          angebote: [{ fassung: 'original', quellabrufzeit: Q, letzteNeuerung: N }],
        },
      ],
      importindizes: [],
    },
    JETZT,
  );
  umgebung.invoke.mockImplementation(async (befehl: string) => {
    if (befehl === 'datenbankindex_lesen') return index;
    throw new Error(`Unerwarteter Befehl: ${befehl}`);
  });
  umgebung.fetch.mockImplementation(async (url: string) => netz(String(url)));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('EU-Erstimport: schlechtere Direktfassung und besseres Datenbankangebot', () => {
  it('Wunsch Originaltext, EUR-Lex ohne Originaltext -> Datenbank-Originaltext ersetzt die Konsolidierung', async () => {
    const { ergebnis, meldungen, xml } = await importiereDsgvo();

    // Der Direktweg lief zuerst und beschaffte die Konsolidierung.
    expect(umgebung.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/resource/celex/${KONSOLIDIERUNG}`),
      expect.anything(),
    );
    expect(datenbankabrufe()).toBe(1);
    expect(xml).toHaveLength(1);
    expect(xml[0]).toContain('<absatz>Datenbank-Originaltext.</absatz>');
    expect(xml[0]).toContain('<fassung art="original"/>');
    expect(xml[0]).toContain('<importweg>datenbank</importweg>');
    expect(xml[0]).toContain('<quellabrufzeit>2026-12-05T12:00:00Z</quellabrufzeit>');
    expect(xml[0]).toContain('<letzteNeuerung>2026-11-01T00:00:00Z</letzteNeuerung>');
    expect(ergebnis.fehlgeschlagene).toEqual([]);
    expect(ergebnis.erfolgreiche[0]).toMatchObject({
      kurztitel: 'DSGVO',
      normgeber: 'eu',
      importweg: 'datenbank',
      quellabrufzeit: Q,
      letzteNeuerung: N,
    });
    expect(meldungen).toEqual([]);
  });

  it('ungültige Datenbankdatei -> Konsolidierung der Originalquelle bleibt, mit Fassungshinweis', async () => {
    datenbankdatei = '<gesetz>kaputt';
    const { ergebnis, meldungen, xml } = await importiereDsgvo();

    expect(datenbankabrufe()).toBe(1);
    expect(xml).toHaveLength(1);
    expect(xml[0]).not.toContain('Datenbank-Originaltext');
    expect(xml[0]).not.toContain('<importweg>datenbank</importweg>');
    expect(xml[0]).toContain(`CELEX:${KONSOLIDIERUNG}`);
    expect(xml[0]).toMatch(/<fassung art="konsolidiert" stichtag="2016-05-04"/);
    expect(ergebnis.erfolgreiche).toHaveLength(1);
    expect(ergebnis.erfolgreiche[0]?.importweg).not.toBe('datenbank');
    // Nur Fassungshinweise (EU-Gründe); die Verweiserkennung meldet hier unabhängig davon.
    const fassungshinweise = meldungen.filter((m) => m.grund?.startsWith('eu'));
    expect(fassungshinweise.map((m) => m.grund)).toEqual(['euOriginaltextNichtGeladen']);
    expect(meldungen.filter((m) => m.text.includes(RUECKFALL))).toEqual([]);
  });
});
