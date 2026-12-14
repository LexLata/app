// @vitest-environment jsdom
// Gezielte Prüfung nach Datei-Import über den gemeinsamen Hintergrund-Hook (Desktop und Mobile).
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { Aktualisierungssteuerung } from './aktualisierung/aktualisierung.index';
import { meldeDateiuebernahmen } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { useHintergrundAktualisierung } from './useHintergrundAktualisierung';

const nativ = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: nativ.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {}, emitTo: async () => {} }));

const dom = domTestWurzel();
const JETZT = new Date('2026-12-13T12:00:00Z');

function gesetz(kurztitel: string, angaben: Partial<GesetzDarstellung> = {}): GesetzDarstellung {
  return {
    kurztitel,
    normgeber: 'de-bund',
    langtitel: '',
    hatGliederungsartikel: false,
    elemente: [],
    quellabrufzeitVorhanden: true,
    quellabrufzeit: new Date(JETZT.getTime() - 60_000), // im Bestand frisch
    ...angaben,
  };
}

const automatischStarten = vi.fn<Aktualisierungssteuerung['automatischStarten']>();
const steuerung: Aktualisierungssteuerung = {
  zeilen: {},
  laeuft: false,
  abschluss: null,
  ansichtGeschlossen: () => {},
  einzelnStarten: () => {},
  gesammeltStarten: () => {},
  automatischStarten,
  automatischenAbschlussAnzeigen: () => {},
};

function Ansicht({
  gesetze,
  abgeschlossen = false,
  mobil = false,
}: {
  gesetze: GesetzDarstellung[];
  abgeschlossen?: boolean;
  mobil?: boolean;
}) {
  useHintergrundAktualisierung({
    startAbgeschlossen: abgeschlossen,
    bestandAbgeglichen: true,
    gesetze: alsSuchverzeichniseintraege(gesetze),
    steuerung,
    mobil,
  });
  return null;
}

async function zeit(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
const aufrufe = () =>
  automatischStarten.mock.calls.map(([weg, gesetze, , optionen]) => ({
    weg,
    gesetze: gesetze.map((g) => g.kurztitel),
    gezielt: optionen?.gezielt,
  }));
const vollLaeufe = () =>
  nativ.invoke.mock.calls.filter(([name]) => name === 'app_vorgang_beginnen').length;

const ALT = new Date('2026-01-01T00:00:00Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(JETZT);
  nativ.invoke.mockReset().mockResolvedValue({ art: 'belegt' });
  automatischStarten.mockReset().mockResolvedValue({ bericht: { abschluss: 'erfolg' } });
  localStorage.setItem('lexlata.datenbankAktualisierungsintervall', 'sechsstuendlich');
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'woechentlich');
});
afterEach(async () => {
  await act(async () => dom.root.render(null));
  vi.useRealTimers();
  localStorage.clear();
});

it.each([false, true])(
  'P32-A1/A2: prüft übernommene alte Gesetze gezielt, Datenbank zuerst (mobil: %s)',
  async (mobil) => {
    await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Alt')]} mobil={mobil} />));
    await act(async () =>
      meldeDateiuebernahmen([
        {
          normgeber: 'de-bund',
          kurztitel: 'Alt',
          quellabrufzeit: ALT,
          quellabrufzeitVorhanden: true,
        },
      ]),
    );
    await zeit(0);
    expect(aufrufe()).toEqual([
      { weg: 'datenbank', gesetze: ['Alt'], gezielt: true },
      { weg: 'direkt', gesetze: ['Alt'], gezielt: true },
    ]);
    expect(vollLaeufe()).toBe(0); // kein Koordinator, keine Betriebszeitpunkte
  },
);

it('P32-A1: übernimmt Gesetze ohne Q nicht, wenn beide Elemente fehlen (Schutz)', async () => {
  await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Geschuetzt')]} />));
  await act(async () => meldeDateiuebernahmen([{ normgeber: 'de-bund', kurztitel: 'Geschuetzt' }]));
  await zeit(0);
  expect(automatischStarten).not.toHaveBeenCalled();
});

it('P32-A1: prüft eine frisch bestätigte Datei nicht', async () => {
  await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Frisch')]} />));
  await act(async () =>
    meldeDateiuebernahmen([
      {
        normgeber: 'de-bund',
        kurztitel: 'Frisch',
        quellabrufzeit: new Date(JETZT.getTime() - 60_000),
        quellabrufzeitVorhanden: true,
      },
    ]),
  );
  await zeit(0);
  expect(automatischStarten).not.toHaveBeenCalled();
});

it('P32-A1: beide Nie -> kein Weg und kein Netz', async () => {
  localStorage.setItem('lexlata.datenbankAktualisierungsintervall', 'nie');
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'nie');
  await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Alt')]} />));
  await act(async () =>
    meldeDateiuebernahmen([
      { normgeber: 'de-bund', kurztitel: 'Alt', letzteNeuerungVorhanden: true },
    ]),
  );
  await zeit(0);
  expect(automatischStarten).not.toHaveBeenCalled();
  expect(nativ.invoke).not.toHaveBeenCalled();
});

it('P32-A2: Datenbank aus -> nur der nach G fällige Direktweg', async () => {
  localStorage.setItem('lexlata.datenbankVerwenden', 'false');
  await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Alt')]} />));
  await act(async () =>
    meldeDateiuebernahmen([
      { normgeber: 'de-bund', kurztitel: 'Alt', letzteNeuerungVorhanden: true },
    ]),
  );
  await zeit(0);
  expect(aufrufe()).toEqual([{ weg: 'direkt', gesetze: ['Alt'], gezielt: true }]);
});

it('wartet, bis das übernommene Gesetz im Bestand steht', async () => {
  await act(async () => dom.root.render(<Ansicht gesetze={[]} />));
  await act(async () =>
    meldeDateiuebernahmen([
      { normgeber: 'de-bund', kurztitel: 'Neu', letzteNeuerungVorhanden: true },
    ]),
  );
  await zeit(0);
  expect(automatischStarten).not.toHaveBeenCalled();
  await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Neu')]} />));
  await zeit(0);
  expect(aufrufe().map(({ weg }) => weg)).toEqual(['datenbank', 'direkt']);
  // Erneute Bestandsänderung prüft nicht doppelt.
  await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Neu'), gesetz('X')]} />));
  await zeit(0);
  expect(automatischStarten).toHaveBeenCalledTimes(2);
});

it('P32-A2: verschiebt den regulären Lauf nicht und holt ihn nach einer laufenden gezielten Prüfung nach', async () => {
  let freigeben: () => void = () => {};
  automatischStarten.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        freigeben = () => resolve({ bericht: { abschluss: 'erfolg' } });
      }),
  );
  await act(async () => dom.root.render(<Ansicht gesetze={[gesetz('Alt')]} abgeschlossen />));
  await act(async () =>
    meldeDateiuebernahmen([
      { normgeber: 'de-bund', kurztitel: 'Alt', letzteNeuerungVorhanden: true },
    ]),
  );
  await zeit(10_000); // reguläre Startprüfung fällt in die laufende gezielte Prüfung
  expect(vollLaeufe()).toBe(0);
  await act(async () => freigeben());
  await zeit(0);
  expect(vollLaeufe()).toBe(1);
});
