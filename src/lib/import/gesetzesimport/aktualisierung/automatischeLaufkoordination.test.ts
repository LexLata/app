// @vitest-environment jsdom
// Prüft Fälligkeit, appweite Voll-Lauf-Sperre und Fortschreibung der Betriebszeitpunkte.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fuehreRegulaerenAutomatischenLaufAus,
  type AutomatischerWegbericht,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

type Wegabschluss = AutomatischerWegbericht['abschluss'];
interface AutomatischerWegAuftrag {
  intervallMs: number | null;
  fuehreAus(signal: AbortSignal): Promise<Wegabschluss>;
}
type Wege = Partial<Record<'datenbank' | 'direkt', AutomatischerWegAuftrag>>;

// Ein nie geprüftes Gesetz ist stets Direktkandidat; so erreicht jeder fällige Direktweg seinen Auftrag.
const NIE_GEPRUEFT = alsSuchverzeichniseintraege([
  {
    kurztitel: 'TestG',
    normgeber: 'de-bund',
    langtitel: '',
    elemente: [],
    hatGliederungsartikel: false,
    quellabrufzeitVorhanden: true,
  },
]);
interface NativeSperre {
  halter: { token: string; fenster: string } | null;
  nummer: number;
  fenster: string;
  invoke: ReturnType<typeof vi.fn>;
}

// Nachbildung der nativen Voll-Lauf-Sperre (app_vorgang.rs): ein Halter, Freigabe per Abschluss
// oder Fensterschließung.
const nativ = vi.hoisted(() => {
  const sperre: NativeSperre = { halter: null, nummer: 0, fenster: 'A', invoke: vi.fn() };
  return sperre;
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: nativ.invoke }));

const STUNDE = 3_600_000;
const T0 = Date.parse('2026-12-13T12:00:00Z');
const KEY = 'lexlata.betrieb.automatischeLaeufe';

function zeitpunkte(): unknown {
  return JSON.parse(localStorage.getItem(KEY) ?? '{}');
}

function weg(
  intervallMs: number | null,
  abschluss: Wegabschluss = 'erfolg',
  protokoll?: string[],
  name = '',
) {
  const auftrag: AutomatischerWegAuftrag & { aufrufe: number } = {
    intervallMs,
    aufrufe: 0,
    fuehreAus: async () => {
      auftrag.aufrufe++;
      protokoll?.push(name);
      return abschluss;
    },
  };
  return auftrag;
}

function lauf(wege: Wege, jetzt = T0, signal = new AbortController().signal) {
  const ausfuehrung =
    (auftrag?: AutomatischerWegAuftrag) => async (_: unknown, s: AbortSignal) => ({
      abschluss: auftrag ? await auftrag.fuehreAus(s) : ('erfolg' as const),
    });
  return fuehreRegulaerenAutomatischenLaufAus({
    gesetze: NIE_GEPRUEFT,
    datenbankintervallMs: wege.datenbank?.intervallMs ?? null,
    direktintervallMs: wege.direkt?.intervallMs ?? null,
    datenbankweg: ausfuehrung(wege.datenbank),
    direktweg: ausfuehrung(wege.direkt),
    signal,
    jetzt: () => jetzt,
  });
}

beforeEach(() => {
  localStorage.clear();
  nativ.halter = null;
  nativ.fenster = 'A';
  nativ.invoke.mockReset();
  nativ.invoke.mockImplementation(
    async (befehl: string, argumente: { bereich: string; token?: string }) => {
      expect(argumente.bereich).toBe('voll_lauf');
      if (befehl === 'app_vorgang_beginnen') {
        if (nativ.halter) return { art: 'belegt' };
        nativ.halter = { token: String(++nativ.nummer), fenster: nativ.fenster };
        return { art: 'erworben', token: nativ.halter.token };
      }
      if (befehl === 'app_vorgang_abschliessen') {
        if (nativ.halter?.token !== argumente.token)
          throw new Error('Sperrtoken ist nicht mehr gültig.');
        nativ.halter = null;
        return null;
      }
      throw new Error(`Unerwarteter Befehl: ${befehl}`);
    },
  );
});

describe('Fälligkeit', () => {
  it.each([
    ['fehlend', undefined],
    ['ungültig', 'kaputt'],
    ['kein Text', 42],
    ['in der Zukunft', new Date(T0 + 1).toISOString()],
    ['genau ein Intervall alt', new Date(T0 - 6 * STUNDE).toISOString()],
  ])('ist fällig bei Zeitpunkt %s', async (_, gespeichert) => {
    localStorage.setItem(KEY, JSON.stringify({ datenbank: gespeichert }));
    const datenbank = weg(6 * STUNDE);
    await lauf({ datenbank });
    expect(datenbank.aufrufe).toBe(1);
  });

  it('ist knapp vor Ablauf und bei Nie nicht fällig', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ datenbank: new Date(T0 - 6 * STUNDE + 1).toISOString() }),
    );
    expect(await lauf({ datenbank: weg(6 * STUNDE), direkt: weg(null) })).toEqual({
      art: 'nichtFaellig',
    });
  });
});

describe('P27-A1 Mehrere Fenster', () => {
  it('führt bei gleichzeitiger Prüfung genau einen Lauf aus und prüft nach Sperrerwerb erneut', async () => {
    let fertig!: () => void;
    const datenbank: AutomatischerWegAuftrag & { aufrufe: number } = {
      intervallMs: 6 * STUNDE,
      aufrufe: 0,
      fuehreAus: () => {
        datenbank.aufrufe++;
        return new Promise((r) => (fertig = () => r('erfolg')));
      },
    };
    const a = lauf({ datenbank });
    nativ.fenster = 'B';
    const b = await lauf({ datenbank });
    expect(b).toEqual({ art: 'belegt' });
    await vi.waitFor(() => expect(datenbank.aufrufe).toBe(1));
    fertig();
    expect(await a).toEqual({ art: 'ausgefuehrt', wege: { datenbank: 'erfolg' } });
    expect(nativ.halter).toBeNull();

    // Fenster B hatte vor Sperrerwerb fällig gesehen; der persistente Stand verhindert den Doppellauf.
    localStorage.setItem(KEY, JSON.stringify({}));
    nativ.invoke.mockImplementationOnce(async () => {
      localStorage.setItem(KEY, JSON.stringify({ datenbank: new Date(T0).toISOString() }));
      nativ.halter = { token: '99', fenster: 'B' };
      return { art: 'erworben', token: '99' };
    });
    expect(await lauf({ datenbank }, T0 + STUNDE)).toEqual({ art: 'nichtFaellig' });
    expect(datenbank.aufrufe).toBe(1);
    expect(nativ.halter).toBeNull();
  });

  it('gibt die Sperre bei Fehler frei und schreibt nicht fort', async () => {
    const datenbank: AutomatischerWegAuftrag = {
      intervallMs: STUNDE,
      fuehreAus: () => Promise.reject(new Error('Netz')),
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await lauf({ datenbank })).toEqual({
      art: 'ausgefuehrt',
      wege: { datenbank: 'fehlschlag' },
    });
    expect(nativ.halter).toBeNull();
    expect(zeitpunkte()).toEqual({});
  });

  it('bricht bei Fensterschließung ohne Fortschreibung ab; ein anderes Fenster setzt ohne erneuten Download bestätigter Gesetze fort', async () => {
    const bestaetigt = new Set<string>();
    const downloads: string[] = [];
    const bestand = ['A', 'B', 'C'];
    const fensterA = new AbortController();
    const datenbank: AutomatischerWegAuftrag = {
      intervallMs: 6 * STUNDE,
      fuehreAus: async (signal) => {
        for (const gesetz of bestand) {
          if (signal.aborted) return 'abgebrochen';
          if (bestaetigt.has(gesetz)) continue;
          downloads.push(gesetz);
          bestaetigt.add(gesetz);
          // Fenster A schließt nach der ersten bestätigten Speicherung.
          if (nativ.fenster === 'A') {
            fensterA.abort();
            nativ.halter = null; // Rust: fenster_zerstoert gibt die Sperre frei.
          }
        }
        return 'erfolg';
      },
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await lauf({ datenbank }, T0, fensterA.signal)).toEqual({ art: 'abgebrochen' });
    expect(zeitpunkte()).toEqual({});
    expect(bestaetigt).toEqual(new Set(['A']));

    nativ.fenster = 'B';
    expect(await lauf({ datenbank }, T0 + STUNDE)).toEqual({
      art: 'ausgefuehrt',
      wege: { datenbank: 'erfolg' },
    });
    expect(downloads).toEqual(['A', 'B', 'C']);
    expect(zeitpunkte()).toEqual({ datenbank: new Date(T0 + STUNDE).toISOString() });
    expect(nativ.halter).toBeNull();
  });

  it('startet bei bereits abgebrochenem Signal keinen Lauf', async () => {
    const datenbank = weg(STUNDE);
    const abbruch = new AbortController();
    abbruch.abort();
    expect(await lauf({ datenbank }, T0, abbruch.signal)).toEqual({ art: 'abgebrochen' });
    expect(datenbank.aufrufe).toBe(0);
    expect(nativ.invoke).not.toHaveBeenCalled();
  });
});

describe('P27-A2 Fortschreibung der Betriebszeitpunkte', () => {
  it.each(['erfolg', 'teilfehler', 'keineKandidaten'] as const)(
    '%s schreibt den Laufbeginn fort und verhindert einen erneuten Lauf vor Ablauf',
    async (abschluss) => {
      const direkt = weg(7 * 24 * STUNDE, abschluss);
      await lauf({ direkt });
      expect(zeitpunkte()).toEqual({ direkt: new Date(T0).toISOString() });
      expect(await lauf({ direkt }, T0 + STUNDE)).toEqual({ art: 'nichtFaellig' });
      expect(direkt.aufrufe).toBe(1);
    },
  );

  it.each(['fehlschlag', 'abgebrochen'] as const)(
    '%s schreibt nicht fort; die nächste Prüfung läuft erneut',
    async (abschluss) => {
      const datenbank = weg(6 * STUNDE, abschluss);
      await lauf({ datenbank });
      expect(zeitpunkte()).toEqual({});
      await lauf({ datenbank }, T0 + STUNDE);
      expect(datenbank.aufrufe).toBe(2);
    },
  );

  it('respektiert Nie und hält beide Zeitpunkte unabhängig', async () => {
    const datenbank = weg(null);
    const direkt = weg(24 * STUNDE);
    localStorage.setItem(KEY, JSON.stringify({ datenbank: 'alt' }));
    expect(await lauf({ datenbank, direkt })).toEqual({
      art: 'ausgefuehrt',
      wege: { direkt: 'erfolg' },
    });
    expect(datenbank.aufrufe).toBe(0);
    expect(zeitpunkte()).toEqual({ datenbank: 'alt', direkt: new Date(T0).toISOString() });
  });

  it('ohne fälligen Weg keine native Sperre und keine Änderung', async () => {
    localStorage.setItem(KEY, JSON.stringify({ datenbank: new Date(T0).toISOString() }));
    expect(await lauf({ datenbank: weg(STUNDE) }, T0 + 1)).toEqual({ art: 'nichtFaellig' });
    expect(nativ.invoke).not.toHaveBeenCalled();
  });
});

describe('P27-A3 Reihenfolge beider Wege', () => {
  it('führt den Datenbankweg zuerst aus; der Direktweg wertet danach aus', async () => {
    const protokoll: string[] = [];
    const lokaleQ = { gesetz: 'alt' };
    const datenbank: AutomatischerWegAuftrag = {
      intervallMs: 6 * STUNDE,
      fuehreAus: async () => {
        protokoll.push('datenbank');
        lokaleQ.gesetz = 'neu';
        return 'erfolg';
      },
    };
    const direkt: AutomatischerWegAuftrag = {
      intervallMs: 7 * 24 * STUNDE,
      fuehreAus: async () => {
        protokoll.push(`direkt:${lokaleQ.gesetz}`);
        return lokaleQ.gesetz === 'neu' ? 'keineKandidaten' : 'erfolg';
      },
    };
    expect(await lauf({ direkt, datenbank })).toEqual({
      art: 'ausgefuehrt',
      wege: { datenbank: 'erfolg', direkt: 'keineKandidaten' },
    });
    expect(protokoll).toEqual(['datenbank', 'direkt:neu']);
  });

  it('DB-Fehler löst keinen zusätzlichen Direktlauf aus; ein fälliger Direktlauf läuft unabhängig', async () => {
    const protokoll: string[] = [];
    const datenbank = weg(6 * STUNDE, 'fehlschlag', protokoll, 'datenbank');
    const direkt = weg(7 * 24 * STUNDE, 'erfolg', protokoll, 'direkt');
    localStorage.setItem(KEY, JSON.stringify({ direkt: new Date(T0 - STUNDE).toISOString() }));
    await lauf({ datenbank, direkt });
    expect(protokoll).toEqual(['datenbank']);

    localStorage.setItem(KEY, JSON.stringify({}));
    await lauf({ datenbank, direkt });
    expect(protokoll).toEqual(['datenbank', 'datenbank', 'direkt']);
    expect(zeitpunkte()).toEqual({ direkt: new Date(T0).toISOString() });
  });
});

describe('P28-A1/P28-A2: Direktkandidaten', () => {
  const TAG = 24 * STUNDE;
  function gesetz(
    kurztitel: string,
    quellabrufzeit?: Date,
    zusatz: { normgeber?: 'de-bund' | 'eu' | 'sonstige'; geschuetzt?: boolean } = {},
  ): GesetzDarstellung {
    return {
      kurztitel,
      normgeber: zusatz.normgeber ?? 'de-bund',
      langtitel: '',
      elemente: [],
      hatGliederungsartikel: false,
      ...(!zusatz.geschuetzt && { quellabrufzeitVorhanden: true }),
      ...(quellabrufzeit && { quellabrufzeit }),
    };
  }
  async function direktauswahl(
    gesetze: GesetzDarstellung[],
    direktintervallMs: number,
    datenbank?: { kurztitel: string; quellabrufzeit: Date }[],
  ) {
    const ausgewaehlt: string[][] = [];
    await fuehreRegulaerenAutomatischenLaufAus({
      gesetze: alsSuchverzeichniseintraege(gesetze),
      datenbankintervallMs: datenbank ? 6 * STUNDE : null,
      direktintervallMs,
      datenbankweg: async () => ({
        abschluss: 'erfolg',
        neueQuellabrufzeiten: (datenbank ?? []).map(({ kurztitel, quellabrufzeit }) => ({
          gesetz: { kurztitel, normgeber: 'de-bund' },
          quellabrufzeit,
        })),
      }),
      direktweg: async (auswahl) => {
        ausgewaehlt.push(auswahl.map((g) => g.kurztitel));
        return { abschluss: 'erfolg' };
      },
      signal: new AbortController().signal,
      jetzt: () => T0,
    });
    return ausgewaehlt;
  }

  it.each([
    ['täglich', TAG, 12 * STUNDE],
    ['wöchentlich', 7 * TAG, 72 * STUNDE],
    ['zweiwöchentlich', 14 * TAG, 72 * STUNDE],
  ])('%s: G gilt einschließlich Gleichheit', async (_, intervall, grenze) => {
    expect(
      await direktauswahl(
        [gesetz('Genau', new Date(T0 - grenze)), gesetz('Jung', new Date(T0 - grenze + 1))],
        intervall,
      ),
    ).toEqual([['Genau']]);
  });

  it('wählt fehlende, ungültige und künftige Q, nicht geschützte oder nicht unterstützte Gesetze', async () => {
    expect(
      await direktauswahl(
        [
          gesetz('OhneQ'),
          gesetz('Ungueltig', new Date(Number.NaN)),
          gesetz('Kuenftig', new Date(T0 + STUNDE)),
          gesetz('Geschuetzt', undefined, { geschuetzt: true }),
          gesetz('Sonstig', undefined, { normgeber: 'sonstige' }),
        ],
        TAG,
      ),
    ).toEqual([['OhneQ', 'Ungueltig', 'Kuenftig']]);
    expect(nativ.invoke).not.toHaveBeenCalledWith('lies_datenbankindex', expect.anything());
  });

  it('ohne Kandidaten kein Direktauftrag, Zeitpunkt dennoch fortgeschrieben', async () => {
    expect(await direktauswahl([gesetz('Jung', new Date(T0))], TAG)).toEqual([]);
    expect(zeitpunkte()).toEqual({ direkt: new Date(T0).toISOString() });
  });

  it('P1-A8: durch die Datenbank bestätigter Originaltext trotz unerfülltem Fassungswunsch kein Direktkandidat; alte Q bleibt Kandidat', async () => {
    const ausgewaehlt: string[][] = [];
    const alt = new Date(T0 - 2 * TAG);
    await fuehreRegulaerenAutomatischenLaufAus({
      gesetze: alsSuchverzeichniseintraege([
        gesetz('Bestaetigt', alt, { normgeber: 'eu' }),
        gesetz('Unbestaetigt', alt, { normgeber: 'eu' }),
      ]),
      datenbankintervallMs: 6 * STUNDE,
      direktintervallMs: TAG,
      datenbankweg: async () => ({
        abschluss: 'erfolg',
        neueQuellabrufzeiten: [
          { gesetz: { kurztitel: 'Bestaetigt', normgeber: 'eu' }, quellabrufzeit: new Date(T0) },
        ],
      }),
      direktweg: async (auswahl) => {
        ausgewaehlt.push(auswahl.map((g) => g.kurztitel));
        return { abschluss: 'erfolg' };
      },
      signal: new AbortController().signal,
      jetzt: () => T0,
    });
    expect(ausgewaehlt).toEqual([['Unbestaetigt']]);
    expect(zeitpunkte()).toEqual({
      datenbank: new Date(T0).toISOString(),
      direkt: new Date(T0).toISOString(),
    });
  });

  it('neue Q aus dem vorausgehenden Datenbankweg nehmen Gesetze aus der Direktauswahl', async () => {
    expect(
      await direktauswahl(
        [gesetz('Alt', new Date(T0 - 2 * TAG)), gesetz('Neu', new Date(T0 - 2 * TAG))],
        TAG,
        [{ kurztitel: 'Neu', quellabrufzeit: new Date(T0) }],
      ),
    ).toEqual([['Alt']]);
  });
});
