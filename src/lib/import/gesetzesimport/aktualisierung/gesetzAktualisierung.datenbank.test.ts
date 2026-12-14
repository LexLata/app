// Manuelle Sammelaktualisierung über die LexLata-Datenbank (Phase 26).
// Ersetzt werden Netz- und Plattformgrenzen (Datenbankindexabruf, Originalquellen, Sperre,
// Dateilesen) sowie ausnahmsweise der Datenbankabgleich je Gesetz; dessen Verhalten
// prüft gesetzBestandsfrische.integration.test.ts an seinem eigenen Interface.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Datenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';

const leseGesetz = vi.fn();
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/gesetz/gesetz.index')>()),
  leseGesetz: (referenz: Gesetzesreferenz) => leseGesetz(referenz),
}));
const quellen = vi.hoisted(() => ({ bund: vi.fn(), bw: vi.fn(), eu: vi.fn() }));
vi.mock('@/lib/import/intern/bund/bund.index', () => ({ aktualisierungVomInternet: quellen.bund }));
vi.mock('@/lib/import/intern/eu/eu.index', () => ({ aktualisierungVomInternetEU: quellen.eu }));
vi.mock('@/lib/import/intern/bw/bw.index', () => ({
  aktualisierungGesetzVomInternetBW: quellen.bw,
}));
vi.mock('@/lib/import/gesetzesimport/importvorgang/importvorgang.index', () => ({
  mitManuellerAktualisierung: async (arbeit: () => Promise<unknown>) => ({
    gestartet: true,
    ergebnis: await arbeit(),
  }),
  mitAutomatischemImportVorgang: vi.fn(),
}));
vi.mock('@/lib/plattform/gesetz-vorgangssperre/gesetz-vorgangssperre.index', () => ({
  versucheGesetzSperreZuErhalten: async () => async () => {},
}));
const datenbank = vi.hoisted(() => ({
  indexabruf: vi.fn(),
  abgleich: vi.fn(),
  gespeichert: vi.fn(),
  importindizes: vi.fn(),
}));
vi.mock('@/lib/import/intern/datenbankzugriff/datenbankzugriff.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  rufeDatenbankindexAb: datenbank.indexabruf,
  liesGespeichertenDatenbankindex: datenbank.gespeichert,
}));
vi.mock('@/lib/import/importindex/importindex.index', () => ({
  gleicheImportindizesMitDatenbankAb: datenbank.importindizes,
}));
vi.mock('./gesetzDatenbankabgleich', () => ({ gleicheGesetzMitDatenbankAb: datenbank.abgleich }));

import { mitAutomatischemImportVorgang } from '@/lib/import/gesetzesimport/importvorgang/importvorgang.index';
import { aktualisiereGesetze } from './gesetzAktualisierung';
import { aktualisiereGesetzeUeberDatenbankAutomatisch } from './automatischeAktualisierung';
import { automatischerWegbericht } from './automatischeWege';

// Angebotsdetails wertet nur der ersetzte Abgleich aus; hier zählt die Referenz im Snapshot.
const zeiten = {
  quellabrufzeit: new Date('2026-12-01T00:00:00Z'),
  letzteNeuerung: new Date('2026-12-01T00:00:00Z'),
};
const INDEX: Datenbankindex = {
  verarbeitungszeit: new Date('2026-12-01T00:00:00Z'),
  gesetze: [
    ...['A', 'B', 'C', 'E', 'F'].map((kurztitel) => ({
      normgeber: 'de-bund' as const,
      kurztitel,
      ...zeiten,
    })),
    ...['Blockiert', 'Aelter'].map((kurztitel) => ({
      normgeber: 'eu' as const,
      kurztitel,
      angebote: [{ fassung: 'konsolidiert' as const, stichtag: '2026-11-01', ...zeiten }],
    })),
  ],
  importindizes: [],
};

function gesetz(kurztitel: string, ueberschreibung: Partial<GesetzDarstellung> = {}) {
  return {
    kurztitel,
    langtitel: kurztitel,
    normgeber: 'de-bund',
    hatGliederungsartikel: false,
    quellabrufzeitVorhanden: true,
    elemente: [],
    ...ueberschreibung,
  } satisfies GesetzDarstellung;
}

beforeEach(() => {
  vi.clearAllMocks();
  leseGesetz.mockImplementation(async (referenz: Gesetzesreferenz) => ({
    status: 'geladen',
    gesetz: gesetz(referenz.kurztitel, { normgeber: referenz.normgeber }),
    befunde: [],
  }));
  quellen.bund.mockImplementation(async (bestand: GesetzDarstellung) => ({
    art: 'erfolg',
    gesetz: bestand,
    kategorie: 'aktualisiert',
  }));
  datenbank.indexabruf.mockResolvedValue({ art: 'gueltig', index: INDEX });
});

describe('Sammelaktualisierung über die LexLata-Datenbank', () => {
  it('ruft genau einen Index ab, nutzt geeignete Angebote und prüft nur übrige direkt', async () => {
    const ergebnisse: Record<string, unknown> = {
      A: { art: 'aktualisiert', gesetz: gesetz('A') },
      B: { art: 'bestaetigt', gesetz: gesetz('B') },
      C: { art: 'nichtErforderlich' },
      D: { art: 'nichtVerfuegbar', grund: 'keinAngebot' },
      E: { art: 'fehler', fehler: { grund: 'download', meldung: 'Datei defekt' } },
      F: { art: 'nichtVerfuegbar', grund: 'geschuetzt' },
    };
    datenbank.abgleich.mockImplementation(
      async (referenz: Gesetzesreferenz) => ergebnisse[referenz.kurztitel],
    );
    const fortschritt = vi.fn();

    const ergebnis = await aktualisiereGesetze(
      ['A', 'B', 'C', 'D', 'E', 'F'].map((titel) => gesetz(titel)),
      fortschritt,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );

    expect(datenbank.indexabruf).toHaveBeenCalledTimes(1);
    // D fehlt im Snapshot und wird ohne Abgleich direkt geprüft.
    expect(datenbank.abgleich.mock.calls.map(([referenz]) => referenz.kurztitel)).toEqual([
      'A',
      'B',
      'C',
      'E',
      'F',
    ]);
    expect(datenbank.abgleich.mock.calls.every(([, index]) => index === INDEX)).toBe(true);
    // Nur das Gesetz ohne Angebot läuft direkt; DB-Dateifehler lösen keinen Direktabruf aus.
    expect(quellen.bund.mock.calls.map(([bestand]) => bestand.kurztitel)).toEqual(['D']);
    expect(ergebnis.aktualisierteReferenzen.map((r) => r.kurztitel).sort()).toEqual(['A', 'D']);
    expect(ergebnis.fehlgeschlagene.map((f) => f.gesetz.kurztitel)).toEqual(['E']);
    expect(ergebnis.uebersprungeneReferenzen.map((r) => r.kurztitel)).toEqual(['F']);
    expect(fortschritt).toHaveBeenCalledWith(
      expect.objectContaining({ kurztitel: 'F' }),
      'geschuetzt',
    );
    expect(fortschritt).toHaveBeenCalledWith(expect.objectContaining({ kurztitel: 'C' }), 'ok', {
      kategorie: 'unveraendert',
    });
  });

  it('bricht bei gescheitertem Indexabruf ohne Gesetzesprüfung ab', async () => {
    datenbank.indexabruf.mockResolvedValue({ art: 'fehler', fehler: { art: 'http', status: 503 } });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const ergebnis = await aktualisiereGesetze(
      Array.from({ length: 25 }, (_, i) => gesetz(`G${i}`)),
      undefined,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );

    expect(ergebnis.art).toBe('datenbankindexFehler');
    expect(datenbank.abgleich).not.toHaveBeenCalled();
    expect(quellen.bund).not.toHaveBeenCalled();
    expect(ergebnis.gepruefteReferenzen).toEqual([]);
  });

  it.each([
    [{ art: 'http', status: 503 }, 'nichtErreichbar'],
    [{ art: 'abruf', meldung: 'offline' }, 'nichtErreichbar'],
    [{ art: 'ungueltig', meldung: 'kaputt' }, 'fehlerhaft'],
    [{ art: 'version', meldung: 'Version 2' }, 'fehlerhaft'],
  ])('P1-A6: ordnet den Indexfehler %o der Fehlerart %s zu', async (fehler, indexfehler) => {
    datenbank.indexabruf.mockResolvedValue({ art: 'fehler', fehler });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ergebnis = await aktualisiereGesetze(
      [gesetz('A')],
      undefined,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );
    expect(ergebnis).toMatchObject({ art: 'datenbankindexFehler', indexfehler });
  });

  it('ohne Datenbankwahl kein Indexabruf; geschützte Gesetze werden übersprungen', async () => {
    leseGesetz.mockImplementation(async (referenz: Gesetzesreferenz) => ({
      status: 'geladen',
      gesetz: gesetz(referenz.kurztitel, {
        quellabrufzeitVorhanden: referenz.kurztitel === 'Geschuetzt' ? undefined : true,
      }),
      befunde: [],
    }));
    const fortschritt = vi.fn();

    const ergebnis = await aktualisiereGesetze(
      [gesetz('Frei'), gesetz('Geschuetzt')],
      fortschritt,
      undefined,
      new AbortController().signal,
    );

    expect(datenbank.indexabruf).not.toHaveBeenCalled();
    expect(datenbank.abgleich).not.toHaveBeenCalled();
    expect(quellen.bund.mock.calls.map(([bestand]) => bestand.kurztitel)).toEqual(['Frei']);
    expect(ergebnis.uebersprungeneReferenzen.map((r) => r.kurztitel)).toEqual(['Geschuetzt']);
    expect(fortschritt).toHaveBeenCalledWith(
      expect.objectContaining({ kurztitel: 'Geschuetzt' }),
      'geschuetzt',
    );
  });

  it('P1-A5: gemischter EU-Bestand – nur das im Index fehlende Gesetz direkt, Blockaden je genau ein Hinweis', async () => {
    quellen.eu.mockImplementation(async (bestand: GesetzDarstellung) => ({
      art: 'erfolg',
      gesetz: bestand,
      kategorie: 'aktualisiert',
    }));
    leseGesetz.mockImplementation(async (referenz: Gesetzesreferenz) => ({
      status: 'geladen',
      gesetz: gesetz(referenz.kurztitel, { normgeber: referenz.normgeber }),
      befunde: [],
    }));
    const eu = (kurztitel: string) => gesetz(kurztitel, { normgeber: 'eu' });
    const index: Datenbankindex = {
      ...INDEX,
      gesetze: [
        ...INDEX.gesetze,
        ...['Wunsch', 'Ersatz', 'Ohne', 'Original', 'Kombination'].map((kurztitel) => ({
          normgeber: 'eu' as const,
          kurztitel,
          angebote: [{ fassung: 'konsolidiert' as const, stichtag: '2026-11-01', ...zeiten }],
        })),
      ],
    };
    datenbank.indexabruf.mockResolvedValue({ art: 'gueltig', index });
    // Der Abgleich je Gesetz (Wahl, Ersatz, Blockade) ist am eigenen Interface geprüft.
    const ergebnisse: Record<string, unknown> = {
      Wunsch: { art: 'aktualisiert', gesetz: eu('Wunsch') },
      Ersatz: { art: 'bestaetigt', gesetz: eu('Ersatz') },
      Ohne: { art: 'nichtVerfuegbar', grund: 'keinAngebot' },
      Aelter: { art: 'nichtVerfuegbar', grund: 'fassung' },
      Blockiert: { art: 'blockiert', blockade: { stichtag: '2026-11-01' } },
      Original: {
        art: 'nichtErforderlich',
        blockade: { stichtag: '2026-11-01', originaltext: true },
      },
      Kombination: {
        art: 'aktualisiert',
        gesetz: eu('Kombination'),
        blockade: { stichtag: '2026-11-01' },
      },
    };
    datenbank.abgleich.mockImplementation(
      async (referenz: Gesetzesreferenz) => ergebnisse[referenz.kurztitel],
    );
    const meldungen = vi.fn();
    const fortschritt = vi.fn();

    const ergebnis = await aktualisiereGesetze(
      [eu('Fehlt'), ...Object.keys(ergebnisse).map(eu)],
      fortschritt,
      meldungen,
      new AbortController().signal,
      { ueberDatenbank: true },
    );

    expect(datenbank.indexabruf).toHaveBeenCalledOnce();
    expect(quellen.eu.mock.calls.map(([bestand]) => bestand.kurztitel)).toEqual(['Fehlt']);
    expect(quellen.bund).not.toHaveBeenCalled();
    expect(ergebnis.fehlgeschlagene).toEqual([]);
    expect(ergebnis.aktualisierteReferenzen.map((r) => r.kurztitel).sort()).toEqual([
      'Fehlt',
      'Kombination',
      'Wunsch',
    ]);
    // Ohne Übernahme oder Bestätigung: neutraler Abschluss, keine Q und kein Unverändert-Eintrag.
    for (const kurztitel of ['Ohne', 'Aelter', 'Blockiert'])
      expect(fortschritt).toHaveBeenCalledWith(expect.objectContaining({ kurztitel }), 'ok', {
        keineUebernahme: true,
      });
    expect(fortschritt).toHaveBeenCalledWith(
      expect.objectContaining({ kurztitel: 'Original' }),
      'ok',
      { kategorie: 'unveraendert' },
    );
    const ohneUebernahme = ['Ohne', 'Aelter', 'Blockiert'];
    expect(
      ergebnis.gepruefteReferenzen.filter((r) => ohneUebernahme.includes(r.kurztitel)),
    ).toHaveLength(3);
    expect(
      [
        ...ergebnis.unveraenderteGesetze,
        ...ergebnis.neueQuellabrufzeiten.map((q) => q.gesetz),
      ].filter((r) => ohneUebernahme.includes(r.kurztitel)),
    ).toEqual([]);
    const hinweise = meldungen.mock.calls.map(([m]) => m);
    expect(hinweise.map((m) => m.text.split(' ')[0]).sort()).toEqual([
      'Blockiert',
      'Kombination',
      'Original',
    ]);
    expect(hinweise).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          typ: 'info',
          aenderungsstand: 'keine',
          text: 'Blockiert (eu): Die LexLata-Datenbank bietet die neuere konsolidierte Fassung vom 01.11.2026 nicht mit Erwägungsgründen an. Die installierte Fassung wurde beibehalten. In den Einstellungen unter „Fassung bei Import und Aktualisierung“ kann die Fassung ohne Erwägungsgründe gewählt werden.',
        }),
        expect.objectContaining({
          text: expect.stringMatching(
            /^Original \(eu\): Die LexLata-Datenbank bietet die konsolidierte Fassung vom 01\.11\.2026 nicht mit Erwägungsgründen an\. Der Originaltext wurde beibehalten\./,
          ),
        }),
        expect.objectContaining({
          aenderungsstand: 'vollstaendig',
          text: expect.stringContaining(
            'Stattdessen wurde ein älterer Stand mit Erwägungsgründen übernommen.',
          ),
        }),
      ]),
    );
  });

  it('P1-A5: gleichnamiges Gesetz eines anderen Normgebers gilt nicht als Treffer', async () => {
    quellen.eu.mockImplementation(async (bestand: GesetzDarstellung) => ({
      art: 'erfolg',
      gesetz: bestand,
      kategorie: 'unveraendert',
    }));
    // Index enthält „A“ nur für de-bund.
    await aktualisiereGesetze(
      [gesetz('A', { normgeber: 'eu' })],
      undefined,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );
    expect(datenbank.abgleich).not.toHaveBeenCalled();
    expect(quellen.eu.mock.calls.map(([bestand]) => bestand.normgeber)).toEqual(['eu']);
  });

  it('P1-A6: kein Direktabruf bei Datei-, Speicher- oder Bestandsbefunden und Abbruch', async () => {
    const ergebnisse: Record<string, unknown> = {
      A: { art: 'fehler', fehler: { grund: 'download', meldung: 'Datei defekt' } },
      B: { art: 'fehler', fehler: { grund: 'speichern', meldung: 'nicht schreibbar' } },
      C: { art: 'nichtVerfuegbar', grund: 'fehlt' },
      E: { art: 'nichtVerfuegbar', grund: 'geschuetzt' },
      F: { art: 'abgebrochen' },
    };
    datenbank.abgleich.mockImplementation(
      async (referenz: Gesetzesreferenz) => ergebnisse[referenz.kurztitel],
    );
    const ergebnis = await aktualisiereGesetze(
      Object.keys(ergebnisse).map((titel) => gesetz(titel)),
      undefined,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );
    expect(quellen.bund).not.toHaveBeenCalled();
    expect(datenbank.indexabruf).toHaveBeenCalledOnce();
    expect(ergebnis.fehlgeschlagene.map((f) => f.gesetz.kurztitel)).toEqual(['A', 'B']);
    expect(ergebnis.uebersprungeneReferenzen.map((r) => r.kurztitel)).toEqual(['C', 'E']);
    expect(ergebnis.abgebrocheneReferenzen.map((r) => r.kurztitel)).toEqual(['F']);
  });

  it('P1-A7: ohne Datenbankwahl unabhängig vom Alter der lokalen Q nur Direktweg', async () => {
    const jung = new Date();
    const alt = new Date('2000-01-01T00:00:00Z');
    leseGesetz.mockImplementation(async (referenz: Gesetzesreferenz) => ({
      status: 'geladen',
      gesetz: gesetz(referenz.kurztitel, {
        quellabrufzeit: referenz.kurztitel === 'Jung' ? jung : alt,
      }),
      befunde: [],
    }));
    // Je Aufruf höchstens ein Direktkandidat: weitere würden hier den nicht bereitgestellten
    // Importindex für den Referenzkontext lesen.
    for (const kandidat of [
      gesetz('Jung', { quellabrufzeit: jung }),
      gesetz('Alt', { quellabrufzeit: alt }),
    ])
      await aktualisiereGesetze([kandidat], undefined, undefined, new AbortController().signal);
    expect(datenbank.indexabruf).not.toHaveBeenCalled();
    expect(datenbank.abgleich).not.toHaveBeenCalled();
    expect(quellen.bund.mock.calls.map(([bestand]) => bestand.kurztitel).sort()).toEqual([
      'Alt',
      'Jung',
    ]);
  });

  it('meldet einen Abbruch während des Indexabrufs als abgebrochen', async () => {
    datenbank.indexabruf.mockResolvedValue({ art: 'fehler', fehler: { art: 'abbruch' } });
    const ergebnis = await aktualisiereGesetze(
      [gesetz('A')],
      undefined,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );
    expect(ergebnis.art).toBe('abgebrochen');
    expect(quellen.bund).not.toHaveBeenCalled();
  });
});

describe('P28-A4/P28-A5: automatischer Datenbanklauf', () => {
  const VORHER: Datenbankindex = { ...INDEX, verarbeitungszeit: new Date('2026-11-01T00:00:00Z') };
  beforeEach(() => {
    vi.mocked(mitAutomatischemImportVorgang).mockImplementation(async (arbeit) => ({
      gestartet: true,
      ergebnis: await arbeit(),
    }));
    datenbank.gespeichert.mockResolvedValue({ art: 'gueltig', index: VORHER });
    datenbank.importindizes.mockResolvedValue([
      { art: 'bestaetigt', kategorie: 'de-bund' },
      { art: 'bestaetigt', kategorie: 'de-bw' },
      { art: 'bestaetigt', kategorie: 'eu' },
    ]);
    datenbank.abgleich.mockResolvedValue({ art: 'nichtErforderlich' });
  });

  it('ruft einen Index ab und gleicht Importindizes auch bei leerem Bestand ab', async () => {
    const ergebnis = await aktualisiereGesetzeUeberDatenbankAutomatisch([]);
    expect(datenbank.indexabruf).toHaveBeenCalledTimes(1);
    expect(datenbank.importindizes).toHaveBeenCalledWith(INDEX, undefined);
    expect(ergebnis).toMatchObject({
      art: 'ausgefuehrt',
      importindizes: [{ art: 'bestaetigt' }, { art: 'bestaetigt' }, { art: 'bestaetigt' }],
    });
  });

  it('P32-A2: gezielte Prüfung ohne Importindexabgleich, ein Indexabruf, kein Direktabruf', async () => {
    datenbank.abgleich.mockResolvedValue({ art: 'aktualisiert', gesetz: gesetz('A') });
    const ergebnis = await aktualisiereGesetzeUeberDatenbankAutomatisch(
      alsSuchverzeichniseintraege([gesetz('A')]),
      undefined,
      undefined,
      undefined,
      { importindizes: false },
    );
    expect(datenbank.indexabruf).toHaveBeenCalledTimes(1);
    expect(datenbank.importindizes).not.toHaveBeenCalled();
    expect(datenbank.abgleich).toHaveBeenCalledTimes(1);
    expect(quellen.bund).not.toHaveBeenCalled();
    expect(ergebnis).toMatchObject({
      art: 'ausgefuehrt',
      importindizes: [],
    });
  });

  it('meldet Importindexfehler, ohne die Gesetzesprüfung zu blockieren; kein Direktabruf', async () => {
    datenbank.importindizes.mockResolvedValue([
      { art: 'fehler', kategorie: 'eu', fehler: { grund: 'download', meldung: 'nicht ladbar' } },
      { art: 'bestaetigt', kategorie: 'de-bund' },
      { art: 'bestaetigt', kategorie: 'de-bw' },
    ]);
    const ergebnisse: Record<string, unknown> = {
      A: { art: 'aktualisiert', gesetz: gesetz('A') },
      B: { art: 'nichtVerfuegbar', grund: 'keinAngebot' },
    };
    datenbank.abgleich.mockImplementation(async (r: Gesetzesreferenz) => ergebnisse[r.kurztitel]);
    const meldungen = vi.fn();

    const ergebnis = await aktualisiereGesetzeUeberDatenbankAutomatisch(
      alsSuchverzeichniseintraege([gesetz('A'), gesetz('B'), gesetz('D')]),
      meldungen,
    );

    expect(meldungen).toHaveBeenCalledWith(
      expect.objectContaining({ typ: 'fehler', text: 'Importindex Europarecht: nicht ladbar' }),
    );
    // D fehlt im Index und wird gar nicht erst geprüft.
    expect(datenbank.abgleich.mock.calls.map(([r]) => r.kurztitel)).toEqual(['A', 'B']);
    expect(datenbank.abgleich.mock.calls[0]?.[2]).toMatchObject({ vorherigerIndex: VORHER });
    expect(quellen.bund).not.toHaveBeenCalled();
    expect(ergebnis).toMatchObject({
      art: 'ausgefuehrt',
      importindizes: [{ art: 'fehler' }, { art: 'bestaetigt' }, { art: 'bestaetigt' }],
      ergebnis: { aktualisierteReferenzen: [expect.objectContaining({ kurztitel: 'A' })] },
    });
  });

  it('bleibt bei Indexfehler still und ohne Prüfung', async () => {
    datenbank.indexabruf.mockResolvedValue({ art: 'fehler', fehler: { art: 'http', status: 503 } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const meldungen = vi.fn();
    expect(
      await aktualisiereGesetzeUeberDatenbankAutomatisch(
        alsSuchverzeichniseintraege([gesetz('A')]),
        meldungen,
      ),
    ).toEqual({ art: 'datenbankindexFehler' });
    expect(meldungen).not.toHaveBeenCalled();
    expect(datenbank.importindizes).not.toHaveBeenCalled();
    expect(datenbank.abgleich).not.toHaveBeenCalled();
  });

  it('meldet nur neue EU-Blockaden und prüft blockierte Gesetze nicht direkt', async () => {
    leseGesetz.mockImplementation(async (referenz: Gesetzesreferenz) => ({
      status: 'geladen',
      gesetz: gesetz(referenz.kurztitel, { normgeber: 'eu' }),
      befunde: [],
    }));
    datenbank.abgleich.mockImplementation(async (r: Gesetzesreferenz) => ({
      art: 'blockiert',
      blockade: {
        stichtag: '2026-11-01',
        ...(r.kurztitel === 'Aelter' && { bereitsErkennbar: true }),
      },
    }));
    const meldungen = vi.fn();
    await aktualisiereGesetzeUeberDatenbankAutomatisch(
      alsSuchverzeichniseintraege([
        gesetz('Blockiert', { normgeber: 'eu' }),
        gesetz('Aelter', { normgeber: 'eu' }),
      ]),
      meldungen,
    );
    const texte: string[] = meldungen.mock.calls.map(([m]) => m.text);
    expect(texte.some((t) => t.startsWith('Blockiert'))).toBe(true);
    expect(texte.some((t) => t.startsWith('Aelter'))).toBe(false);
    expect(quellen.eu).not.toHaveBeenCalled();
  });

  it('ist zurückgestellt, wenn der Vorgang nicht startet', async () => {
    vi.mocked(mitAutomatischemImportVorgang).mockResolvedValue({
      gestartet: false,
      grund: 'beschaeftigt',
    });
    expect(
      await aktualisiereGesetzeUeberDatenbankAutomatisch(
        alsSuchverzeichniseintraege([gesetz('A')]),
      ),
    ).toEqual({
      art: 'zurueckgestellt',
    });
    expect(datenbank.indexabruf).not.toHaveBeenCalled();
  });
});

describe('P29-A2: ausgeschaltete LexLata-Datenbank', () => {
  // Einstellungsablage der WebView: nur die Datenbankfreigabe ist ausgeschaltet.
  beforeEach(() =>
    vi.stubGlobal('localStorage', {
      getItem: (schluessel: string) =>
        schluessel === 'lexlata.datenbankVerwenden' ? 'false' : null,
    }),
  );
  afterEach(() => vi.unstubAllGlobals());

  it('prüft die Sammelaktualisierung trotz Datenbankwahl ohne Index direkt', async () => {
    const ergebnis = await aktualisiereGesetze(
      [gesetz('A')],
      undefined,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );
    expect(datenbank.indexabruf).not.toHaveBeenCalled();
    expect(datenbank.abgleich).not.toHaveBeenCalled();
    // A hat ein Datenbankangebot und wird dennoch direkt geprüft.
    expect(quellen.bund.mock.calls.map(([bestand]) => bestand.kurztitel)).toEqual(['A']);
    expect(ergebnis.aktualisierteReferenzen.map((r) => r.kurztitel)).toEqual(['A']);
  });

  it('beginnt keinen automatischen Datenbanklauf und schreibt ihn nicht als ausgeführt fort', async () => {
    const ergebnis = await aktualisiereGesetzeUeberDatenbankAutomatisch(
      alsSuchverzeichniseintraege([gesetz('A')]),
    );
    expect(ergebnis).toEqual({ art: 'abgebrochen' });
    expect(mitAutomatischemImportVorgang).not.toHaveBeenCalled();
    expect(datenbank.gespeichert).not.toHaveBeenCalled();
    expect(datenbank.indexabruf).not.toHaveBeenCalled();
    expect(datenbank.importindizes).not.toHaveBeenCalled();
  });
});

describe('P1-A2: Abschalten der Datenbank nach dem Indexabruf', () => {
  let freigegeben = true;
  beforeEach(() => {
    freigegeben = true;
    vi.stubGlobal('localStorage', {
      getItem: (schluessel: string) =>
        schluessel === 'lexlata.datenbankVerwenden' ? String(freigegeben) : null,
    });
    datenbank.indexabruf.mockImplementation(async () => {
      freigegeben = false;
      return { art: 'gueltig', index: INDEX };
    });
    // Der echte Abgleich bricht bei entfallener Freigabe je Gesetz ab.
    datenbank.abgleich.mockResolvedValue({ art: 'abgebrochen' });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('automatischer Lauf endet als abgebrochen und schreibt keinen Betriebszeitpunkt fort', async () => {
    vi.mocked(mitAutomatischemImportVorgang).mockImplementation(async (arbeit) => ({
      gestartet: true,
      ergebnis: await arbeit(),
    }));
    datenbank.gespeichert.mockResolvedValue({ art: 'gueltig', index: INDEX });
    datenbank.importindizes.mockResolvedValue([
      { art: 'abgebrochen', kategorie: 'de-bund' },
      { art: 'abgebrochen', kategorie: 'de-bw' },
      { art: 'abgebrochen', kategorie: 'eu' },
    ]);
    const ergebnis = await aktualisiereGesetzeUeberDatenbankAutomatisch(
      alsSuchverzeichniseintraege([gesetz('A')]),
    );
    expect(automatischerWegbericht(ergebnis).abschluss).toBe('abgebrochen');
  });

  it('manuelle Sammelaktualisierung endet als abgebrochen ohne Wechsel auf den Direktweg', async () => {
    const ergebnis = await aktualisiereGesetze(
      // A hat ein Datenbankangebot, D nicht.
      [gesetz('A'), gesetz('D')],
      undefined,
      undefined,
      new AbortController().signal,
      { ueberDatenbank: true },
    );
    expect(ergebnis.art).toBe('abgebrochen');
    expect(quellen.bund).not.toHaveBeenCalled();
    expect(ergebnis.aktualisierteReferenzen).toEqual([]);
  });
});
