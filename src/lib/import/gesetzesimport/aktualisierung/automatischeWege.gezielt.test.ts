// Gezielte Prüfung nach Datei-Import: Auswahl je Weg, Reihenfolge, keine Betriebszeitpunkte.
import { describe, expect, it, vi } from 'vitest';
import { alsSuchverzeichniseintrag } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import {
  fuehreGezieltePruefungAus,
  type AutomatischerWegbericht,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';

const STUNDE = 60 * 60 * 1000;
const JETZT = Date.parse('2026-12-13T12:00:00Z');
const SECHS_STUNDEN = 6 * STUNDE;
const WOECHENTLICH = 7 * 24 * STUNDE; // G = 72 h

function gesetz(
  kurztitel: string,
  { alterStunden, schutz = false }: { alterStunden?: number; schutz?: boolean } = {},
) {
  return alsSuchverzeichniseintrag({
    kurztitel,
    normgeber: 'de-bund',
    langtitel: '',
    elemente: [],
    hatGliederungsartikel: false,
    ...(schutz ? {} : { quellabrufzeitVorhanden: true as const }),
    ...(alterStunden === undefined
      ? {}
      : { quellabrufzeit: new Date(JETZT - alterStunden * STUNDE) }),
  });
}

const namen = (gesetze: LesbarerSuchverzeichniseintrag[]) => gesetze.map((g) => g.kurztitel);

function wege(datenbankBericht: AutomatischerWegbericht = { abschluss: 'erfolg' }) {
  return {
    datenbankweg: vi.fn(async (_gesetze: LesbarerSuchverzeichniseintrag[]) => datenbankBericht),
    direktweg: vi.fn(async (_gesetze: LesbarerSuchverzeichniseintrag[]) => ({
      abschluss: 'erfolg' as const,
    })),
  };
}

function pruefe(
  gesetze: LesbarerSuchverzeichniseintrag[],
  intervalle: { datenbank: number | null; direkt: number | null },
  w: ReturnType<typeof wege>,
) {
  return fuehreGezieltePruefungAus({
    gesetze,
    datenbankintervallMs: intervalle.datenbank,
    direktintervallMs: intervalle.direkt,
    ...w,
    signal: new AbortController().signal,
    jetzt: () => JETZT,
  });
}

describe('fuehreGezieltePruefungAus', () => {
  const bestand = [
    gesetz('Fehlend'),
    gesetz('Alt', { alterStunden: 100 }),
    gesetz('Frisch', { alterStunden: 1 }),
    gesetz('Geschuetzt', { schutz: true }),
  ];

  it('P32-A1: beide Nie -> kein Weg und kein Aufruf', async () => {
    const w = wege();
    expect(await pruefe(bestand, { datenbank: null, direkt: null }, w)).toEqual({});
    expect(w.datenbankweg).not.toHaveBeenCalled();
    expect(w.direktweg).not.toHaveBeenCalled();
  });

  it('P32-A1/A2: Datenbankweg nur für ungeschützte Gesetze mit fehlender oder alter Q', async () => {
    const w = wege();
    await pruefe(bestand, { datenbank: SECHS_STUNDEN, direkt: null }, w);
    expect(namen(w.datenbankweg.mock.calls.at(0)?.[0] ?? [])).toEqual(['Fehlend', 'Alt']);
    expect(w.direktweg).not.toHaveBeenCalled();
  });

  it('P32-A2: Direktweg allein nur für nach G fällige Gesetze', async () => {
    const w = wege();
    const gesetze = [
      ...bestand,
      gesetz('Knapp', { alterStunden: 71 }),
      gesetz('Grenze', { alterStunden: 72 }),
    ];
    await pruefe(gesetze, { datenbank: null, direkt: WOECHENTLICH }, w);
    expect(w.datenbankweg).not.toHaveBeenCalled();
    expect(namen(w.direktweg.mock.calls.at(0)?.[0] ?? [])).toEqual(['Fehlend', 'Alt', 'Grenze']);
  });

  it('P32-A2: Datenbank zuerst; bestätigte Gesetze werden nicht erneut direkt geprüft', async () => {
    const reihenfolge: string[] = [];
    const w = wege();
    w.datenbankweg.mockImplementation(async () => {
      reihenfolge.push('datenbank');
      return {
        abschluss: 'erfolg',
        neueQuellabrufzeiten: [
          {
            gesetz: { normgeber: 'de-bund', kurztitel: 'Alt' },
            quellabrufzeit: new Date(JETZT - STUNDE),
          },
        ],
      };
    });
    w.direktweg.mockImplementation(async () => {
      reihenfolge.push('direkt');
      return { abschluss: 'erfolg' };
    });
    const ergebnis = await pruefe(bestand, { datenbank: SECHS_STUNDEN, direkt: WOECHENTLICH }, w);
    expect(reihenfolge).toEqual(['datenbank', 'direkt']);
    expect(namen(w.direktweg.mock.calls.at(0)?.[0] ?? [])).toEqual(['Fehlend']);
    expect(ergebnis).toEqual({ datenbank: 'erfolg', direkt: 'erfolg' });
  });

  it('P32-A2: DB-Fehler erweitert die Direktauswahl nicht (kein Massenausfall-Fallback)', async () => {
    const w = wege({ abschluss: 'fehlschlag' });
    const gesetze = [gesetz('Mittel', { alterStunden: 10 }), gesetz('Alt', { alterStunden: 100 })];
    await pruefe(gesetze, { datenbank: SECHS_STUNDEN, direkt: WOECHENTLICH }, w);
    expect(namen(w.datenbankweg.mock.calls.at(0)?.[0] ?? [])).toEqual(['Mittel', 'Alt']);
    expect(namen(w.direktweg.mock.calls.at(0)?.[0] ?? [])).toEqual(['Alt']);
  });

  it('P32-A1: frische und geschützte Gesetze lösen keinen Weg aus', async () => {
    const w = wege();
    const gesetze = [gesetz('Frisch', { alterStunden: 1 }), gesetz('Geschuetzt', { schutz: true })];
    expect(await pruefe(gesetze, { datenbank: SECHS_STUNDEN, direkt: WOECHENTLICH }, w)).toEqual(
      {},
    );
    expect(w.datenbankweg).not.toHaveBeenCalled();
    expect(w.direktweg).not.toHaveBeenCalled();
  });

  it('bricht vor einem Weg bei abgebrochenem Signal ab', async () => {
    const w = wege();
    const controller = new AbortController();
    controller.abort();
    await fuehreGezieltePruefungAus({
      gesetze: bestand,
      datenbankintervallMs: SECHS_STUNDEN,
      direktintervallMs: WOECHENTLICH,
      ...w,
      signal: controller.signal,
      jetzt: () => JETZT,
    });
    expect(w.datenbankweg).not.toHaveBeenCalled();
    expect(w.direktweg).not.toHaveBeenCalled();
  });
});
