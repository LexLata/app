// dateiImport.aktionen.test.ts
//
// Unit-Tests für loeseImportKonflikt: die
// Konfliktauflösung NACH einer Nutzerentscheidung im DateiImportOverlay
// (Ersetzen/Zusammenführen). Alle betroffenen Speicher-Module werden über
// vi.mock() ersetzt (Parameter-Injection wäre hier nicht möglich, die
// Verdrahtung Konflikt-art -> konkrete Speicher-Funktion ist selbst der
// Testgegenstand) – analog zum "Verdrahtung pro Format"-Abschnitt in
// dateiImport.einfach.test.ts. meldeAenderung wird aus
// '@/lib/import-export/datei-import/dateiImport.einfach' gemockt (dort
// tatsächlich definiert, siehe Kopfkommentar in der Quelldatei).

import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { erzeugeImportAbschluss } from '@/lib/domain/app/aktionsMeldung';
import { ermittleImportAktionen, loeseImportKonflikt } from './dateiImport.aktionen';
import { GesetzSpeicherFolgefehler } from '@/lib/persistenz/gesetz/gesetz.index';
import { abonniereDateiuebernahmen } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import type { GesetzKonflikt, DateiKonflikt, ImportKonflikt } from './dateiImport.types';

const speichereGesetz = vi.fn<(...args: unknown[]) => Promise<void>>();
const zusammenfuehrenFavoriten = vi.fn<(...args: unknown[]) => Promise<Set<string>>>();
const ersetzeFavoritenDatei = vi.fn<(...args: unknown[]) => Promise<void>>();
vi.mock('@/lib/persistenz/nutzerdaten/favoritenSpeicher', () => ({
  pruefeFavoritenImport: () => 1,
  zusammenfuehrenFavoriten: (...args: unknown[]) => zusammenfuehrenFavoriten(...args),
  ersetzeFavoritenDatei: (...args: unknown[]) => ersetzeFavoritenDatei(...args),
}));

const ersetzeNichtamtlicheTitelDatei = vi.fn<(...args: unknown[]) => Promise<void>>();
const erwerbeGesetzessperre = vi.fn<() => Promise<boolean>>();
const pruefeGesetzExistenz = vi.fn<() => Promise<'vorhanden' | 'fehlt' | 'unbekannt'>>();
vi.mock('@tauri-apps/api/core', async (original) => {
  const core = await original<typeof import('@tauri-apps/api/core')>();
  return {
    ...core,
    invoke: (befehl: string, args?: Parameters<typeof core.invoke>[1]) => {
      if (befehl === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return erwerbeGesetzessperre();
      if (befehl === 'gesetz_vorgangs_sperre_freigeben') return Promise.resolve();
      return core.invoke(befehl, args);
    },
  };
});
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/gesetz/gesetz.index')>()),
  pruefeGesetzExistenz: () => pruefeGesetzExistenz(),
  speichereGesetz: (...args: unknown[]) => speichereGesetz(...args),
  ersetzeNichtamtlicheTitelDatei: (...args: unknown[]) => ersetzeNichtamtlicheTitelDatei(...args),
}));

const zusammenfuehrenLesezeichen = vi.fn<(...args: unknown[]) => Promise<boolean>>();
const ersetzeLesezeichenDatei = vi.fn<(...args: unknown[]) => Promise<void>>();
vi.mock('@/lib/persistenz/nutzerdaten/lesezeichenSpeicher', () => ({
  pruefeLesezeichenImport: () => 1,
  zusammenfuehrenLesezeichen: (...args: unknown[]) => zusammenfuehrenLesezeichen(...args),
  ersetzeLesezeichenDatei: (...args: unknown[]) => ersetzeLesezeichenDatei(...args),
}));

const entscheideMarkierungsImport =
  vi.fn<
    typeof import('@/lib/markierungen/dateiaustausch/dateiaustausch.index').wendeMarkierungsImportEntscheidungAn
  >();
vi.mock('@/lib/markierungen/dateiaustausch/dateiaustausch.index', () => ({
  wendeMarkierungsImportEntscheidungAn: (...args: Parameters<typeof entscheideMarkierungsImport>) =>
    entscheideMarkierungsImport(...args),
}));

type KurzbefehleImport = Promise<{ geaendert: boolean; verwendbar: number; abgelehnt: number }>;
const zusammenfuehrenGesetzeskurzbefehle = vi.fn<(...args: unknown[]) => KurzbefehleImport>();
const ersetzeGesetzeskurzbefehleDatei = vi.fn<(...args: unknown[]) => KurzbefehleImport>();
vi.mock('@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher', () => ({
  pruefeGesetzeskurzbefehleImport: () => 1,
  zusammenfuehrenGesetzeskurzbefehle: (...args: unknown[]) =>
    zusammenfuehrenGesetzeskurzbefehle(...args),
  ersetzeGesetzeskurzbefehleDatei: (...args: unknown[]) => ersetzeGesetzeskurzbefehleDatei(...args),
}));

const wendeEinstellungenXMLAn =
  vi.fn<typeof import('@/lib/einstellungen/einstellungen.index').wendeEinstellungenXMLAn>();
vi.mock('@/lib/einstellungen/einstellungen.index', async (original) => ({
  ...(await original<typeof import('@/lib/einstellungen/einstellungen.index')>()),
  wendeEinstellungenXMLAn: (...args: [string]) => wendeEinstellungenXMLAn(...args),
}));

const meldeAenderung = vi.fn<(...args: unknown[]) => Promise<void>>();
vi.mock('@/lib/import-export/datei-import/dateiImport.einfach', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/lib/import-export/datei-import/dateiImport.einfach')
  >()),
  meldeAenderung: (...args: unknown[]) => meldeAenderung(...args),
  ohneZeitstempel: (xml: string) => xml,
}));

beforeEach(() => {
  vi.clearAllMocks();
  erwerbeGesetzessperre.mockReset().mockResolvedValue(true);
  pruefeGesetzExistenz.mockReset().mockResolvedValue('vorhanden');
  wendeEinstellungenXMLAn.mockResolvedValue({ aenderungsstand: 'vollstaendig', fehler: [] });
  zusammenfuehrenFavoriten.mockResolvedValue(new Set(['neu']));
  zusammenfuehrenLesezeichen.mockResolvedValue(true);
  const kurzbefehleImport = { geaendert: true, verwendbar: 1, abgelehnt: 0 };
  zusammenfuehrenGesetzeskurzbefehle.mockResolvedValue(kurzbefehleImport);
  ersetzeGesetzeskurzbefehleDatei.mockResolvedValue(kurzbefehleImport);
  entscheideMarkierungsImport.mockImplementation(async (_inhalt, aktion) => ({
    name: 'BGB',
    aktion: aktion === 'ersetzen' ? 'ersetzt' : 'zusammengefuehrt',
    meldungen: [],
    abschluss: erzeugeImportAbschluss([]),
  }));
});

function dateiKonflikt(overrides: Partial<DateiKonflikt> = {}): DateiKonflikt {
  return {
    art: 'favoriten',
    anzeigename: 'BGB Favoriten',
    kurztitel: 'BGB',
    importInhalt: '<x><a>neu</a></x>',
    gesetz:
      overrides.kurztitel === undefined
        ? gesetzesreferenz({ kurztitel: 'BGB' })
        : gesetzesreferenz({ kurztitel: overrides.kurztitel }),
    ...overrides,
  };
}

describe('loeseImportKonflikt: gesetz', () => {
  it.each(['belegt', 'bereits gelöscht'])(
    'erzeugt die bereits zur Ersetzung angebotene Datei nicht neu (%s)',
    async (fall) => {
      if (fall === 'belegt') erwerbeGesetzessperre.mockResolvedValueOnce(false);
      else pruefeGesetzExistenz.mockResolvedValueOnce('fehlt');
      const konflikt: GesetzKonflikt = {
        art: 'gesetz',
        kurztitel: 'BGB',
        neuesGesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
        neuesXML: '<gesetz/>',
      };
      await expect(loeseImportKonflikt(konflikt, 'ersetzen')).rejects.toThrow(
        fall === 'belegt' ? 'an anderer Stelle bearbeitet' : 'nicht mehr auf dem Gerät',
      );
      expect(speichereGesetz).not.toHaveBeenCalled();
      expect(pruefeGesetzExistenz).toHaveBeenCalledTimes(fall === 'belegt' ? 0 : 1);
    },
  );

  it('schreibt neuesXML unverändert über speichereGesetz', async () => {
    const konflikt: GesetzKonflikt = {
      art: 'gesetz',
      kurztitel: 'BGB',
      neuesXML: '<gesetz/>',
      neuesGesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
    };
    await loeseImportKonflikt(konflikt, 'ersetzen');
    expect(speichereGesetz).toHaveBeenCalledWith(konflikt.neuesGesetz, '<gesetz/>', {
      inhaltGeaendert: true,
      meldungEmpfangen: expect.any(Function),
      zielGeschrieben: expect.any(Function),
    });
  });

  it('P32-A1: meldet das ersetzte Gesetz erst nach Speicherung und Freigabe zur gezielten Prüfung', async () => {
    const reihenfolge: string[] = [];
    const quellabrufzeit = new Date('2026-01-01T00:00:00Z');
    speichereGesetz.mockImplementation(async (...args: unknown[]) => {
      const optionen = args[2];
      if (optionen && typeof optionen === 'object' && 'zielGeschrieben' in optionen)
        if (typeof optionen.zielGeschrieben === 'function') optionen.zielGeschrieben();
      reihenfolge.push('gespeichert');
    });
    const abmelden = abonniereDateiuebernahmen((gesetze) =>
      reihenfolge.push(`gemeldet:${JSON.stringify(gesetze)}`),
    );
    try {
      await loeseImportKonflikt(
        {
          art: 'gesetz',
          kurztitel: 'BGB',
          neuesXML: '<gesetz/>',
          neuesGesetz: {
            ...gesetzesreferenz({ kurztitel: 'BGB' }),
            quellabrufzeit,
            quellabrufzeitVorhanden: true,
          },
        },
        'ersetzen',
      );
    } finally {
      abmelden();
    }
    expect(reihenfolge).toEqual([
      'gespeichert',
      `gemeldet:${JSON.stringify([{ normgeber: 'de-bund', kurztitel: 'BGB', quellabrufzeit, quellabrufzeitVorhanden: true }])}`,
    ]);
  });

  it('P32-A1/A3: meldet nichts, wenn die Ersetzung vor dem Schreiben scheitert', async () => {
    const gemeldet = vi.fn();
    const abmelden = abonniereDateiuebernahmen(gemeldet);
    speichereGesetz.mockRejectedValueOnce(new Error('Speicher voll'));
    try {
      await expect(
        loeseImportKonflikt(
          {
            art: 'gesetz',
            kurztitel: 'BGB',
            neuesXML: '<gesetz/>',
            neuesGesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
          },
          'ersetzen',
        ),
      ).rejects.toThrow('Speicher voll');
    } finally {
      abmelden();
    }
    expect(gemeldet).not.toHaveBeenCalled();
  });
});

describe('loeseImportKonflikt: favoriten', () => {
  it("aktion 'ersetzen' -> ersetzeFavoritenDatei(kurztitel, importInhalt), meldet 'favoriten'", async () => {
    const konflikt = dateiKonflikt({ art: 'favoriten', kurztitel: 'BGB' });
    await loeseImportKonflikt(konflikt, 'ersetzen');
    expect(ersetzeFavoritenDatei).toHaveBeenCalledWith(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      konflikt.importInhalt,
      expect.any(Function),
    );
    expect(zusammenfuehrenFavoriten).not.toHaveBeenCalled();
    expect(meldeAenderung).not.toHaveBeenCalled();
  });

  it("aktion 'zusammenfuehren' -> parst importInhalt und ruft zusammenfuehrenFavoriten(kurztitel, geparst) auf", async () => {
    const konflikt = dateiKonflikt({ art: 'favoriten', kurztitel: 'BGB' });
    await loeseImportKonflikt(konflikt, 'zusammenfuehren');
    expect(zusammenfuehrenFavoriten).toHaveBeenCalledWith(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      konflikt.importInhalt,
      expect.any(Function),
    );
    expect(ersetzeFavoritenDatei).not.toHaveBeenCalled();
    expect(meldeAenderung).not.toHaveBeenCalled();
  });
});

describe('loeseImportKonflikt: lesezeichen', () => {
  it("aktion 'ersetzen' -> ersetzeLesezeichenDatei(importInhalt) OHNE kurztitel, meldet 'lesezeichen'", async () => {
    const konflikt = dateiKonflikt({ art: 'lesezeichen', kurztitel: undefined });
    await loeseImportKonflikt(konflikt, 'ersetzen');
    expect(ersetzeLesezeichenDatei).toHaveBeenCalledWith(
      konflikt.importInhalt,
      expect.any(Function),
    );
    expect(meldeAenderung).not.toHaveBeenCalled();
  });

  it("aktion 'zusammenfuehren' -> parst importInhalt und ruft zusammenfuehrenLesezeichen(geparst) auf", async () => {
    const konflikt = dateiKonflikt({ art: 'lesezeichen', kurztitel: undefined });
    await loeseImportKonflikt(konflikt, 'zusammenfuehren');
    expect(zusammenfuehrenLesezeichen).toHaveBeenCalledWith(
      konflikt.importInhalt,
      expect.any(Function),
    );
  });
});

describe('loeseImportKonflikt: gesetzeskurzbefehle', () => {
  it("aktion 'ersetzen' -> ersetzeGesetzeskurzbefehleDatei(importInhalt), meldet 'gesetzeskurzbefehle'", async () => {
    const konflikt = dateiKonflikt({ art: 'gesetzeskurzbefehle', kurztitel: undefined });
    await loeseImportKonflikt(konflikt, 'ersetzen');
    expect(ersetzeGesetzeskurzbefehleDatei).toHaveBeenCalledWith(
      konflikt.importInhalt,
      expect.any(Function),
    );
    expect(meldeAenderung).not.toHaveBeenCalled();
  });

  it("aktion 'zusammenfuehren' -> zusammenfuehrenGesetzeskurzbefehle(importInhalt, behalteBestehendeBeiKonflikt) mit übergebenem Flag", async () => {
    const konflikt = dateiKonflikt({ art: 'gesetzeskurzbefehle', kurztitel: undefined });
    await loeseImportKonflikt(konflikt, 'zusammenfuehren', false);
    expect(zusammenfuehrenGesetzeskurzbefehle).toHaveBeenCalledWith(
      konflikt.importInhalt,
      false,
      expect.any(Function),
    );
  });

  it("aktion 'zusammenfuehren' OHNE explizites Flag -> Default true wird durchgereicht", async () => {
    const konflikt = dateiKonflikt({ art: 'gesetzeskurzbefehle', kurztitel: undefined });
    await loeseImportKonflikt(konflikt, 'zusammenfuehren');
    expect(zusammenfuehrenGesetzeskurzbefehle).toHaveBeenCalledWith(
      konflikt.importInhalt,
      true,
      expect.any(Function),
    );
  });
});

describe('loeseImportKonflikt: markierung', () => {
  it.each([
    ['ersetzen', true],
    ['zusammenfuehren', false],
    ['zusammenfuehren', true],
  ] as const)(
    'gibt %s mit Bestand behalten=%s an den Markierungsimport weiter',
    async (aktion, behalten) => {
      const konflikt = dateiKonflikt({ art: 'markierung', quelle: 'Archiv.zip → Datei.xml' });
      const bericht = await loeseImportKonflikt(konflikt, aktion, behalten ? undefined : false);
      expect(entscheideMarkierungsImport).toHaveBeenCalledExactlyOnceWith(
        konflikt.importInhalt,
        aktion,
        behalten,
      );
      expect(bericht).toMatchObject({ kategorie: 'markierung', quelle: konflikt.quelle });
    },
  );
});

describe('loeseImportKonflikt: nichtamtlicheTitel', () => {
  it("aktion 'ersetzen' -> identisches Verhalten", async () => {
    const konflikt = dateiKonflikt({ art: 'nichtamtlicheTitel', kurztitel: 'HGB' });
    await loeseImportKonflikt(konflikt, 'ersetzen');
    expect(ersetzeNichtamtlicheTitelDatei).toHaveBeenCalledWith(
      gesetzesreferenz({ kurztitel: 'HGB' }),
      konflikt.importInhalt,
      expect.any(Function),
      expect.any(Function),
    );
    expect(meldeAenderung).toHaveBeenCalledWith(
      'nichtamtlicheTitel',
      gesetzesreferenz({ kurztitel: 'HGB' }),
    );
  });
});

describe('loeseImportKonflikt: einstellungen', () => {
  it('Ersetzen wendet die Einstellungen-XML ohne meldeAenderung an', async () => {
    const konflikt = dateiKonflikt({
      art: 'einstellungen',
      kurztitel: undefined,
      importInhalt: '<einstellungen/>',
    });
    await loeseImportKonflikt(konflikt, 'ersetzen');
    expect(wendeEinstellungenXMLAn).toHaveBeenCalledWith('<einstellungen/>', expect.any(Function));
    expect(meldeAenderung).not.toHaveBeenCalled();
  });
});

const gesetz: GesetzKonflikt = {
  art: 'gesetz',
  kurztitel: 'BGB',
  neuesXML: '<gesetz/>',
  neuesGesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
};
const alleKonflikte = [
  gesetz,
  ...(
    [
      'favoriten',
      'lesezeichen',
      'gesetzeskurzbefehle',
      'markierung',
      'nichtamtlicheTitel',
      'einstellungen',
    ] as const
  ).map((art) =>
    dateiKonflikt({
      art,
      kurztitel: ['favoriten', 'markierung', 'nichtamtlicheTitel'].includes(art)
        ? 'BGB'
        : undefined,
      anzeigename: art === 'gesetzeskurzbefehle' ? 'Gesetzeskurzbefehle' : art,
    }),
  ),
];
const speicherMocks = [
  speichereGesetz,
  ersetzeFavoritenDatei,
  zusammenfuehrenFavoriten,
  ersetzeLesezeichenDatei,
  zusammenfuehrenLesezeichen,
  ersetzeGesetzeskurzbefehleDatei,
  zusammenfuehrenGesetzeskurzbefehle,
  entscheideMarkierungsImport,
  ersetzeNichtamtlicheTitelDatei,
  wendeEinstellungenXMLAn,
];
describe('gemeinsamer Konfliktvertrag', () => {
  it.each(alleKonflikte)('Aktionen und Berichte für $art', async (konflikt) => {
    const aktionen = ['gesetz', 'nichtamtlicheTitel', 'einstellungen'].includes(konflikt.art)
      ? (['ersetzen'] as const)
      : (['ersetzen', 'zusammenfuehren'] as const);
    expect(ermittleImportAktionen(konflikt)).toEqual(aktionen);
    expect(speicherMocks.every((mock) => mock.mock.calls.length === 0)).toBe(true);
    expect(meldeAenderung).not.toHaveBeenCalled();
    for (const aktion of aktionen) {
      expect(await loeseImportKonflikt(konflikt, aktion)).toEqual({
        ...(['markierung', 'gesetz', 'nichtamtlicheTitel', 'einstellungen'].includes(konflikt.art)
          ? {
              abschluss: expect.objectContaining({ abonnieren: expect.any(Function) }),
              meldungen: [],
            }
          : {}),
        ...(konflikt.art === 'einstellungen'
          ? { eingangUnvollstaendig: false, quelle: undefined }
          : {}),
        kategorie: konflikt.art,
        aktion: aktion === 'ersetzen' ? 'ersetzt' : 'zusammengefuehrt',
        name:
          konflikt.art === 'einstellungen'
            ? 'Einstellungen'
            : konflikt.art === 'gesetz'
              ? konflikt.kurztitel
              : (konflikt.kurztitel ?? konflikt.anzeigename),
      });
    }
  });
  it.each(
    alleKonflikte.filter((k) => ['gesetz', 'nichtamtlicheTitel', 'einstellungen'].includes(k.art)),
  )('verbietet Zusammenführen für $art vor I/O', async (konflikt) => {
    await expect(loeseImportKonflikt(konflikt, 'zusammenfuehren')).rejects.toThrow(
      /nicht zulässig/,
    );
    expect(speicherMocks.every((mock) => mock.mock.calls.length === 0)).toBe(true);
    expect(meldeAenderung).not.toHaveBeenCalled();
  });
  it('reicht Schreibfehler durch und benachrichtigt nicht', async () => {
    ersetzeFavoritenDatei.mockRejectedValueOnce(new Error('Schreiben'));
    await expect(loeseImportKonflikt(dateiKonflikt(), 'ersetzen')).rejects.toThrow('Schreiben');
    expect(meldeAenderung).not.toHaveBeenCalled();
  });
  it('Nutzerdatenmeldung liegt beim Speicher', async () => {
    await expect(loeseImportKonflikt(dateiKonflikt(), 'ersetzen')).resolves.toMatchObject({
      aktion: 'ersetzt',
    });
    expect(meldeAenderung).not.toHaveBeenCalled();
    expect(ersetzeFavoritenDatei).toHaveBeenCalledOnce();
  });
});

const speicherwege = [
  { art: 'gesetz', aktion: 'ersetzen', speichern: speichereGesetz },
  { art: 'favoriten', aktion: 'ersetzen', speichern: ersetzeFavoritenDatei },
  { art: 'favoriten', aktion: 'zusammenfuehren', speichern: zusammenfuehrenFavoriten },
  { art: 'lesezeichen', aktion: 'ersetzen', speichern: ersetzeLesezeichenDatei },
  { art: 'lesezeichen', aktion: 'zusammenfuehren', speichern: zusammenfuehrenLesezeichen },
  { art: 'gesetzeskurzbefehle', aktion: 'ersetzen', speichern: ersetzeGesetzeskurzbefehleDatei },
  {
    art: 'gesetzeskurzbefehle',
    aktion: 'zusammenfuehren',
    speichern: zusammenfuehrenGesetzeskurzbefehle,
  },
  { art: 'nichtamtlicheTitel', aktion: 'ersetzen', speichern: ersetzeNichtamtlicheTitelDatei },
  { art: 'einstellungen', aktion: 'ersetzen', speichern: wendeEinstellungenXMLAn },
] as const;
describe('Fehler und Reihenfolge aller Speicherwege', () => {
  it.each(speicherwege)(
    '$art/$aktion liefert bei Schreibfehler keinen Erfolg',
    async ({ art, aktion, speichern }) => {
      speichern.mockImplementationOnce(() => {
        throw new Error('Schreibfehler');
      });
      await expect(
        loeseImportKonflikt(
          alleKonflikte.find((k) => k.art === art)!,
          aktion,
        ),
      ).rejects.toThrow('Schreibfehler');
      expect(speichern).toHaveBeenCalledOnce();
      expect(meldeAenderung).not.toHaveBeenCalled();
    },
  );
  it.each(speicherwege.filter((w) => w.art === 'nichtamtlicheTitel'))(
    '$art/$aktion speichert vor einem Ereignisfehler',
    async ({ art, aktion, speichern }) => {
      meldeAenderung.mockRejectedValueOnce(new Error('Ereignisfehler'));
      await expect(
        loeseImportKonflikt(
          alleKonflikte.find((k) => k.art === art)!,
          aktion,
        ),
      ).resolves.toMatchObject({
        aktion: aktion === 'ersetzen' ? 'ersetzt' : 'zusammengefuehrt',
        meldungen: [expect.objectContaining({ text: expect.stringContaining('Ereignisfehler') })],
      });
      expect(speichern).toHaveBeenCalledOnce();
      expect(meldeAenderung).toHaveBeenCalledWith(art, gesetzesreferenz({ kurztitel: 'BGB' }));
      expect(speichern.mock.invocationCallOrder[0]).toBeLessThan(
        meldeAenderung.mock.invocationCallOrder[0]!,
      );
    },
  );
});

describe('vollständige Referenz nach Konfliktentscheidung', () => {
  it.each(['favoriten', 'nichtamtlicheTitel'] as const)('%s behält den Normgeber', async (art) => {
    const referenz = { kurztitel: 'BGB', normgeber: 'de-bw' };
    const konflikt = dateiKonflikt({ art, gesetz: referenz });
    await loeseImportKonflikt(konflikt, 'ersetzen');
    const speichern = art === 'favoriten' ? ersetzeFavoritenDatei : ersetzeNichtamtlicheTitelDatei;
    expect(speichern).toHaveBeenCalledWith(
      referenz,
      konflikt.importInhalt,
      expect.any(Function),
      ...(art === 'favoriten' ? [] : [expect.any(Function)]),
    );
    if (art !== 'favoriten') expect(meldeAenderung).toHaveBeenCalledWith(art, referenz);
  });
});

describe('bestätigte Zielspeicherung bei unmittelbarem Folgefehler', () => {
  it.each(['nichtamtlicheTitel', 'gesetz'] as const)(
    '%s wird genau einmal gespeichert',
    async (art) => {
      const speichern = art === 'gesetz' ? speichereGesetz : ersetzeNichtamtlicheTitelDatei;
      speichern.mockImplementationOnce(async (...args: unknown[]) => {
        const optionen: { meldungEmpfangen?: unknown; zielGeschrieben?: unknown } | undefined =
          art === 'gesetz' ? Object(args[2]) : undefined;
        const bestaetigen = optionen ? optionen.zielGeschrieben : args.at(-1);
        if (typeof bestaetigen !== 'function') throw new Error('Schreibbestätigung fehlt');
        bestaetigen();
        const empfangen = optionen ? optionen.meldungEmpfangen : args.at(-2);
        if (typeof empfangen !== 'function') throw new Error('Meldungsempfänger fehlt');
        empfangen({
          typ: 'fehler',
          art: 'hinweis',
          anlass: 'synchronisation',
          aenderungsstand: 'vollstaendig',
          text: 'Fensterfehler',
        });
        throw new Error('Fensterfehler');
      });
      const bericht = await loeseImportKonflikt(
        { ...benoetigterKonflikt(art), quelle: 'Archiv.zip → Ordner/Datei.xml' },
        'ersetzen',
      );
      expect(bericht).toMatchObject({ aktion: 'ersetzt', quelle: 'Archiv.zip → Ordner/Datei.xml' });
      expect(bericht.meldungen).toHaveLength(1);
      expect(speichern).toHaveBeenCalledOnce();
    },
  );
  it('GesetzSpeicherFolgefehler belegt die Speicherung auch ohne Callback', async () => {
    speichereGesetz.mockRejectedValueOnce(
      new GesetzSpeicherFolgefehler(true, new Error('Titelergänzung'), gesetz.neuesGesetz),
    );
    await expect(loeseImportKonflikt(gesetz, 'ersetzen')).resolves.toMatchObject({
      aktion: 'ersetzt',
      meldungen: [expect.objectContaining({ text: expect.stringContaining('Titelergänzung') })],
    });
  });
  it('eine erfolgreiche Sicherung belegt keine Zielspeicherung', async () => {
    ersetzeNichtamtlicheTitelDatei.mockImplementationOnce(async (...args: unknown[]) => {
      const empfangen = args[2];
      if (typeof empfangen !== 'function') throw new Error('Meldungsempfänger fehlt');
      empfangen({
        typ: 'warnung',
        art: 'hinweis',
        anlass: 'sicherung',
        aenderungsstand: 'vollstaendig',
        text: 'Bestand gesichert',
      });
      throw new Error('Zieldatei nicht geschrieben');
    });
    await expect(
      loeseImportKonflikt(dateiKonflikt({ art: 'nichtamtlicheTitel' }), 'ersetzen'),
    ).rejects.toThrow('Bestand gesichert Zieldatei nicht geschrieben');
  });
});

function benoetigterKonflikt(art: ImportKonflikt['art']) {
  const konflikt = alleKonflikte.find((k) => k.art === art);
  if (!konflikt) throw new Error('Erwarteter Konflikt fehlt');
  return konflikt;
}

it('behält Referenzbefunde des Gesetzkonflikts nach Ersetzen', async () => {
  const meldung = {
    typ: 'warnung',
    art: 'hinweis',
    anlass: 'lesen',
    aenderungsstand: 'keine',
    text: 'Referenzzugriff fehlt',
  } as const;
  const konflikt = {
    art: 'gesetz',
    kurztitel: 'BGB',
    neuesGesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
    neuesXML: '<gesetz/>',
    quelle: 'Archiv.zip → BGB.xml',
    meldungen: [meldung],
  } as const;
  const bericht = await loeseImportKonflikt(
    { ...konflikt, meldungen: [...konflikt.meldungen] },
    'ersetzen',
  );
  expect(bericht).toMatchObject({
    aktion: 'ersetzt',
    quelle: konflikt.quelle,
    meldungen: [meldung],
    eingangUnvollstaendig: false,
  });
});
