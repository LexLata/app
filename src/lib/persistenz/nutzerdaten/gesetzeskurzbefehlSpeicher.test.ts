// gesetzeskurzbefehlSpeicher.test.ts
//
// Erste Testrunde (siehe Chatverlauf) deckte nur die ursprünglich gemeldeten
// 7 Survivors ab. Ein erneuter Mutation-Testing-Lauf zeigte danach 90 NEUE
// Survivors: die Round-Trip-Tests sorgten zwar für Code-COVERAGE (jetzt fast
// überall ausgeführt), prüften die Ergebnisse aber nicht präzise genug, um
// einzelne Feld-Vertauschungen, Grenzfälle der Parsing-Regexe oder die exakte
// XML-Struktur zu bemerken. Diese Fassung schließt gezielt jede der 90
// gemeldeten Lücken (siehe Kommentare je Testgruppe, mit "MUTATIONSTEST:"
// markiert, wo der Bezug zu einem konkreten Survivor nicht aus dem
// Testnamen selbst hervorgeht).

import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { pruefeXmlWohlgeformtheit } from '@/test/plattform/xmlPruefung';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';
import * as kern from '@/lib/persistenz/kern/kern.index';
import { emitTo } from '@tauri-apps/api/event';
import { erzeugeSperreAttrappe } from '@/test/plattform/dateiSperreAttrappe';
const sperreAttrappe = erzeugeSperreAttrappe();
const sperreMock = vi.fn(sperreAttrappe);

const appDatenSpeicher = new Map<string, string>();
const appDatenLesenGeschuetzt =
  vi.fn<(pfad: string, wurzelTag: string, token?: string) => Promise<string | null>>();
let plattform: 'macos' | 'windows' | 'linux' = 'macos';

vi.mock('@/lib/plattform/tauriHelpers', () => ({
  holePlattform: vi.fn(() => Promise.resolve(plattform)),
}));

// Externe Datei- und native Archivierungsgrenzen für den echten Bereinigungsweg.
vi.mock('@/lib/persistenz/kern/dateizugriff/dateizugriff.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  appDatenLesen: async (pfad: string) => appDatenSpeicher.get(pfad) ?? '',
  appDatenExistiert: async (pfad: string) => appDatenSpeicher.has(pfad),
  appDatenLesenOhneHinweis: async (pfad: string) => appDatenSpeicher.get(pfad) ?? '',
  appDatenSchreiben: async (pfad: string, inhalt: string) => {
    appDatenSpeicher.set(pfad, inhalt);
  },
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (befehl: string, args: { relativerPfad: string; erwarteterInhalt: string }) => {
    if (befehl === 'datei_sperre_erwerben') return args.relativerPfad;
    if (befehl === 'datei_sperre_freigeben') return;
    if (befehl !== 'archiviere_beschaedigte_datei') throw new Error(befehl);
    appDatenSpeicher.set(args.relativerPfad + '.bak', args.erwarteterInhalt);
    appDatenSpeicher.delete(args.relativerPfad);
    return { status: 'archiviert', sicherungspfad: args.relativerPfad + '.bak' };
  },
}));
vi.mock('@/lib/persistenz/kern/kern.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/persistenz/kern/kern.index')>()),
  meldePersistenzBefund: vi.fn(),
  mitDateiSperre: (...args: Parameters<typeof sperreAttrappe>) => sperreMock(...args),
  EINSTELLUNGEN_ORDNER: 'einstellungen',
  sicherstelleOrdner: vi.fn(() => Promise.resolve()),
  appDatenLesenGeschuetzt: (...args: [string, string, string?]) => appDatenLesenGeschuetzt(...args),
  appDatenLesenOhneBereinigung: async (pfad: string) => appDatenSpeicher.get(pfad) ?? null,
  appDatenLesenOderNull: vi.fn((pfad: string) =>
    Promise.resolve(appDatenSpeicher.get(pfad) ?? null),
  ),
  nutzerdatenSchreiben: vi.fn((pfad: string, inhalt: string) => {
    appDatenSpeicher.set(pfad, inhalt);
    return Promise.resolve();
  }),
  appDatenLoeschen: vi.fn((pfad: string) => {
    appDatenSpeicher.delete(pfad);
    return Promise.resolve();
  }),
}));

import {
  ladeAlleGesetzeskurzbefehle,
  speichereGesetzeskurzbefehl,
  loescheGesetzeskurzbefehl,
  zusammenfuehrenGesetzeskurzbefehle,
  leseGesetzeskurzbefehleRohtext,
  leseGesetzeskurzbefehleFuerExport,
  pruefeGesetzeskurzbefehleImport,
  ersetzeGesetzeskurzbefehleDatei,
} from './gesetzeskurzbefehlSpeicher';
import type { Gesetzeskurzbefehl } from './gesetzeskurzbefehlSpeicher';

function kurzbefehl(
  overrides: Partial<Gesetzeskurzbefehl> & { taste: string },
): Gesetzeskurzbefehl {
  return { meta: false, ctrl: false, shift: false, alt: false, ...overrides };
}

beforeEach(() => {
  appDatenSpeicher.clear();
  sperreMock.mockClear();
  vi.mocked(kern.appDatenLoeschen).mockClear();
  vi.mocked(kern.nutzerdatenSchreiben).mockClear();
  appDatenLesenGeschuetzt.mockReset();
  appDatenLesenGeschuetzt.mockImplementation((pfad) =>
    Promise.resolve(appDatenSpeicher.get(pfad) ?? null),
  );
  plattform = 'macos';
});

// ---------------------------------------------------------------------------
// DATEINAME
// ---------------------------------------------------------------------------

const DATEINAME = 'einstellungen/gesetzeskurzbefehle.xml';
vi.mock('@tauri-apps/api/event', () => ({ emitTo: vi.fn(async () => undefined) }));

describe('DATEINAME', () => {
  it('MUTATIONSTEST: schreibt unter dem stabilen Pfad "einstellungen/gesetzeskurzbefehle.xml" (Persistenz-Vertrag)', async () => {
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    expect([...appDatenSpeicher.keys()]).toEqual(['einstellungen/gesetzeskurzbefehle.xml']);
  });
});

// ---------------------------------------------------------------------------
// gesetzeskurzbefehlGleich (mutants 19/21/23/25: meta/ctrl/shift/alt-Vergleich -> true).
// Privat, daher indirekt über die "doppelt"-Erkennung von speichereGesetzeskurzbefehl
// geprüft.
// ---------------------------------------------------------------------------

describe('gesetzeskurzbefehlGleich (via speichereGesetzeskurzbefehl "doppelt"-Erkennung)', () => {
  it('gibt "doppelt" zurück, wenn ein ANDERES Gesetz bereits genau diesen Gesetzeskurzbefehl hat', async () => {
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    const ergebnis = await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'ZPO' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    expect(ergebnis).toBe('doppelt');
  });

  it('erlaubt es, denselben Gesetzeskurzbefehl für DASSELBE Gesetz erneut zu speichern (kein Selbst-Konflikt)', async () => {
    vi.mocked(emitTo).mockClear();
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    const ergebnis = await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    expect(ergebnis).toBe('ok');
    expect(kern.nutzerdatenSchreiben).toHaveBeenCalledOnce();
    expect(emitTo).toHaveBeenCalledOnce();
  });

  it('MUTATIONSTEST: property – weicht GENAU EIN Feld (taste/meta/ctrl/shift/alt) vom Gesetzeskurzbefehl eines ANDEREN Gesetzes ab, ist es NICHT "doppelt"', async () => {
    const bestehend = kurzbefehl({ taste: 'e', meta: true, ctrl: false, shift: true, alt: false });
    await speichereGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'BGB' }), bestehend);

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<'taste' | 'meta' | 'ctrl' | 'shift' | 'alt'>(
          'taste',
          'meta',
          'ctrl',
          'shift',
          'alt',
        ),
        async (feld) => {
          const kandidat: Gesetzeskurzbefehl = {
            ...bestehend,
            [feld]: feld === 'taste' ? 'x' : !bestehend[feld],
          } as Gesetzeskurzbefehl;
          const ergebnis = await speichereGesetzeskurzbefehl(
            gesetzesreferenz({ kurztitel: 'ZPO' }),
            kandidat,
          );
          expect(ergebnis).not.toBe('doppelt');
          if (ergebnis === 'ok')
            await loescheGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'ZPO' }));
        },
      ),
    );
  });
});

describe('Lesen, Vergabe und Löschen', () => {
  it('liefert bei null vom geschützten Lader ein leeres Objekt', async () => {
    expect(await ladeAlleGesetzeskurzbefehle()).toEqual({});
    expect(appDatenLesenGeschuetzt).toHaveBeenCalledWith(
      DATEINAME,
      'gesetzeskurzbefehle',
      undefined,
    );
  });

  it('propagiert einen Fehler des geschützten Laders', async () => {
    const fehler = new Error('Datei nicht lesbar');
    appDatenLesenGeschuetzt.mockRejectedValueOnce(fehler);

    await expect(ladeAlleGesetzeskurzbefehle()).rejects.toThrow(fehler);
  });

  it('liest xmlOverride beim Zusammenführen ohne geschützten Lader', async () => {
    await zusammenfuehrenGesetzeskurzbefehle(kurzbefehlDateiRoh('BGB', 'g'));

    expect(appDatenLesenGeschuetzt).toHaveBeenCalledTimes(1);
  });

  it('speichert ⌘G auf macOS und liest es auf Windows/Linux korrekt als Strg+G zurück (primaer/sekundaer-Mapping)', async () => {
    plattform = 'macos';
    const ergebnis = await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    expect(ergebnis).toBe('ok');

    plattform = 'windows';
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(alle[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]).toEqual({
      taste: 'g',
      meta: false,
      ctrl: true,
      shift: false,
      alt: false,
    });
  });

  it('speichert Strg+G auf Windows und liest es auf macOS korrekt als ⌘G zurück', async () => {
    plattform = 'windows';
    const ergebnis = await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', ctrl: true }),
    );
    expect(ergebnis).toBe('ok');

    plattform = 'macos';
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(alle[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]).toEqual({
      taste: 'g',
      meta: true,
      ctrl: false,
      shift: false,
      alt: false,
    });
  });

  it.each([
    [{ taste: 'o', meta: true }, 'app-belegt'],
    [{ taste: 'l', ctrl: true }, 'system-belegt'],
  ] as const)('lehnt %j ohne Hauptfenster und ohne Änderung ab', async (kombination, grund) => {
    const gesetz = gesetzesreferenz({ kurztitel: 'BGB' });
    await speichereGesetzeskurzbefehl(gesetz, kurzbefehl({ taste: 'b', meta: true }));
    const vorher = appDatenSpeicher.get(DATEINAME);
    vi.mocked(kern.nutzerdatenSchreiben).mockClear();
    vi.mocked(emitTo).mockClear();

    expect(await speichereGesetzeskurzbefehl(gesetz, kurzbefehl(kombination))).toBe(grund);
    expect(appDatenSpeicher.get(DATEINAME)).toBe(vorher);
    expect(kern.nutzerdatenSchreiben).not.toHaveBeenCalled();
    expect(emitTo).not.toHaveBeenCalled();
  });

  it('prüft physische Option-Tasten beim Schreiben', async () => {
    const gesetz = gesetzesreferenz({ kurztitel: 'BGB' });
    const kandidat = kurzbefehl({ taste: 'b', meta: true, alt: true, shift: true });
    const ereignis = { key: 'B', code: 'KeyD' };
    expect(await speichereGesetzeskurzbefehl(gesetz, kandidat, ereignis)).toBe('app-belegt');
    expect(kern.nutzerdatenSchreiben).not.toHaveBeenCalled();
    expect(await speichereGesetzeskurzbefehl(gesetz, kandidat, { ...ereignis, code: 'KeyB' })).toBe(
      'ok',
    );
  });

  it('loescheGesetzeskurzbefehl entfernt genau den Eintrag des übergebenen Gesetzes', async () => {
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'ZPO' }),
      kurzbefehl({ taste: 's', meta: true }),
    );
    await loescheGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'BGB' }));
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(Object.keys(alle)).toEqual([
      gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'ZPO' })),
    ]);
  });

  it('MUTATIONSTEST: löscht die Datei (statt leerer XML), wenn der letzte Kurzbefehl entfernt wird', async () => {
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    );
    expect(appDatenSpeicher.has(DATEINAME)).toBe(true);
    await loescheGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'BGB' }));
    expect(appDatenSpeicher.has(DATEINAME)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// baueGesetzeskurzbefehleXML - exakte Roh-XML-Struktur (mutants 182/183/185-193 sowie 1/2 für
// jetzt()/geaendert, da hier miterfasst)
// ---------------------------------------------------------------------------

describe('baueGesetzeskurzbefehleXML (Roh-XML-Struktur, über den nutzerdatenSchreiben-Mock beobachtet)', () => {
  it('MUTATIONSTEST: schreibt die vollständige, exakt erwartete XML-Struktur inkl. Tags, Einrückung und Zeilenumbrüchen', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-19T10:00:00.000Z'));
    try {
      await speichereGesetzeskurzbefehl(
        gesetzesreferenz({ kurztitel: 'BGB' }),
        kurzbefehl({ taste: 'g', meta: true }),
      );
    } finally {
      vi.useRealTimers();
    }
    const geschrieben = appDatenSpeicher.get(DATEINAME);
    expect(geschrieben).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gesetzeskurzbefehle version="1">',
        '    <infos>',
        '        <verarbeitungszeit>2026-05-19T10:00:00Z</verarbeitungszeit>',
        '    </infos>',
        '    <inhalt>',
        '        <gesetzeskurzbefehl>',
        '            <gesetz normgeber="de-bund">BGB</gesetz>',
        '            <taste primaer="true">g</taste>',
        '        </gesetzeskurzbefehl>',
        '    </inhalt>',
        '</gesetzeskurzbefehle>',
      ].join('\n'),
    );
  });

  it('MUTATIONSTEST: trennt ZWEI <gesetzeskurzbefehl>-Blöcke korrekt durch einen Zeilenumbruch (äußerer join zwischen den Einträgen)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-19T10:00:00.000Z'));
    try {
      await speichereGesetzeskurzbefehl(
        gesetzesreferenz({ kurztitel: 'BGB' }),
        kurzbefehl({ taste: 'g', meta: true }),
      );
      await speichereGesetzeskurzbefehl(
        gesetzesreferenz({ kurztitel: 'ZPO' }),
        kurzbefehl({ taste: 's', meta: true }),
      );
    } finally {
      vi.useRealTimers();
    }
    const geschrieben = appDatenSpeicher.get(DATEINAME);
    expect(geschrieben).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gesetzeskurzbefehle version="1">',
        '    <infos>',
        '        <verarbeitungszeit>2026-05-19T10:00:00Z</verarbeitungszeit>',
        '    </infos>',
        '    <inhalt>',
        '        <gesetzeskurzbefehl>',
        '            <gesetz normgeber="de-bund">BGB</gesetz>',
        '            <taste primaer="true">g</taste>',
        '        </gesetzeskurzbefehl>',
        '        <gesetzeskurzbefehl>',
        '            <gesetz normgeber="de-bund">ZPO</gesetz>',
        '            <taste primaer="true">s</taste>',
        '        </gesetzeskurzbefehl>',
        '    </inhalt>',
        '</gesetzeskurzbefehle>',
      ].join('\n'),
    );
  });
});

// ---------------------------------------------------------------------------
// ladeDateiEintraege - Guard (mutants 214-224) + Regex-Quantor (204) +
// trim()/Boolean-Vergleich (226-247). Guard-Tests laufen über
// zusammenfuehrenGesetzeskurzbefehle (nimmt rohes XML direkt entgegen).
// ---------------------------------------------------------------------------

type PflichtFeld = 'gesetz' | 'taste';

function kurzbefehlBlock(gesetzAngabe: string, fehlendesFeld?: PflichtFeld): string {
  const tags: Record<PflichtFeld, string> = {
    gesetz: `<gesetz normgeber="de-bund">${gesetzAngabe}</gesetz>`,
    taste: '<taste primaer="true">s</taste>',
  };
  const inhalt = (Object.keys(tags) as PflichtFeld[])
    .filter((feld) => feld !== fehlendesFeld)
    .map((feld) => tags[feld])
    .join('');
  return `<gesetzeskurzbefehl>${inhalt}</gesetzeskurzbefehl>`;
}

describe('ladeDateiEintraege - Guard: fehlendes Pflicht-Tag darf nachfolgende Blöcke NICHT mit sich reißen', () => {
  const pflichtFelder: PflichtFeld[] = ['gesetz', 'taste'];

  it.each(pflichtFelder)(
    'MUTATIONSTEST: ein Block ohne <%s>-Tag wird übersprungen, ein nachfolgender wohlgeformter Block bleibt erhalten',
    async (fehlendesFeld) => {
      const kaputterBlock = kurzbefehlBlock('MALFORMED', fehlendesFeld);
      const gutBlock = kurzbefehlBlock('ZPO');
      await zusammenfuehrenGesetzeskurzbefehle(
        `<gesetzeskurzbefehle><inhalt>${kaputterBlock + gutBlock}</inhalt></gesetzeskurzbefehle>`,
      );
      expect(appDatenSpeicher.get(DATEINAME)).toContain('ZPO');
      expect(appDatenSpeicher.get(DATEINAME)).not.toContain('MALFORMED');
    },
  );
});

describe('ladeDateiEintraege - Regex-Quantor auf <taste> ([^<]* statt [^<])', () => {
  it('MUTATIONSTEST: rundet auch mehrzeichige taste-Werte (z. B. "delete") korrekt, nicht nur Einzelzeichen', async () => {
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'delete', meta: true }),
    );
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(alle[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]?.taste).toBe(
      'delete',
    );
  });
});

describe('ladeDateiEintraege - trim() und Boolean-Vergleich je Feld', () => {
  it('MUTATIONSTEST: trimmt Whitespace um gesetz und liest alle vier wahren Modifier-Attribute', async () => {
    appDatenSpeicher.set(
      DATEINAME,
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gesetzeskurzbefehle><infos><verarbeitungszeit>2026-01-01T00:00:00Z</verarbeitungszeit></infos><inhalt>',
        '<gesetzeskurzbefehl>',
        '<gesetz normgeber="de-bund"> BGB </gesetz>',
        '<taste primaer="true" sekundaer="true" shift="true" alt="true">e</taste>',
        '</gesetzeskurzbefehl>',
        '</inhalt></gesetzeskurzbefehle>',
      ].join('\n'),
    );
    plattform = 'macos';
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(Object.keys(alle)).toEqual([
      gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' })),
    ]);
    // macOS: meta=primaer, ctrl=sekundaer. Alle vier Felder auf true geprüft,
    // damit keiner der vier "immer false"-Mutanten unbemerkt bleibt.
    expect(alle[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]).toEqual({
      taste: 'e',
      meta: true,
      ctrl: true,
      shift: true,
      alt: true,
    });
  });

  it('MUTATIONSTEST: interpretiert "false" korrekt als false (nicht "immer true", speziell für primaer)', async () => {
    appDatenSpeicher.set(
      DATEINAME,
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gesetzeskurzbefehle><infos><verarbeitungszeit>2026-01-01T00:00:00Z</verarbeitungszeit></infos><inhalt>',
        '<gesetzeskurzbefehl>',
        '<gesetz normgeber="de-bund">ZPO</gesetz>',
        '<taste>z</taste>',
        '</gesetzeskurzbefehl>',
        '</inhalt></gesetzeskurzbefehle>',
      ].join('\n'),
    );
    plattform = 'macos';
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(alle[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'ZPO' }))]).toEqual({
      taste: 'z',
      meta: false,
      ctrl: false,
      shift: false,
      alt: false,
    });
  });
});

// ---------------------------------------------------------------------------
// zusammenfuehrenGesetzeskurzbefehle - Merge-Logik, Default-Parameter, No-Op
// (mutants 279/281/282/284/291; ergänzend leseGesetzeskurzbefehleRohtext/
// ersetzeGesetzeskurzbefehleDatei, bisher ganz ohne Coverage)
// ---------------------------------------------------------------------------

async function schreibeRohXML(gesetzAngabe: string, taste: string) {
  appDatenSpeicher.set(
    DATEINAME,
    `<gesetzeskurzbefehle><inhalt>${kurzbefehlBlockRoh(gesetzAngabe, taste)}</inhalt></gesetzeskurzbefehle>`,
  );
}

function kurzbefehlBlockRoh(gesetzAngabe: string, taste: string): string {
  return [
    '<gesetzeskurzbefehl>',
    `<gesetz normgeber="de-bund">${gesetzAngabe}</gesetz>`,
    `<taste primaer="true">${taste}</taste>`,
    '</gesetzeskurzbefehl>',
  ].join('');
}

describe('zusammenfuehrenGesetzeskurzbefehle', () => {
  it('MUTATIONSTEST: übernimmt einen im Bestand noch fehlenden Gesetz-Eintrag (bestehende Einträge bleiben dabei erhalten)', async () => {
    await schreibeRohXML('BGB', 'e');
    await zusammenfuehrenGesetzeskurzbefehle(kurzbefehlDateiRoh('ZPO', 'g'));
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(Object.keys(alle).sort()).toEqual([
      gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' })),
      gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'ZPO' })),
    ]);
  });

  it('MUTATIONSTEST: bei Konflikt bleibt standardmäßig (ohne dritten Parameter) der BESTEHENDE Eintrag erhalten (Default von behalteBestehendeBeiKonflikt ist true)', async () => {
    await schreibeRohXML('BGB', 'e');
    await zusammenfuehrenGesetzeskurzbefehle(kurzbefehlDateiRoh('BGB', 'g'));
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(alle[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]?.taste).toBe(
      'e',
    );
  });

  it('bei Konflikt mit behalteBestehendeBeiKonflikt=false gewinnt der IMPORTIERTE Eintrag', async () => {
    await schreibeRohXML('BGB', 'e');
    await zusammenfuehrenGesetzeskurzbefehle(kurzbefehlDateiRoh('BGB', 'g'), false);
    const alle = await ladeAlleGesetzeskurzbefehle();
    expect(alle[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]?.taste).toBe(
      'g',
    );
  });

  it('MUTATIONSTEST: ändert sich nichts (Import bringt nur bereits vorhandene Einträge, die per Default erhalten bleiben), wird NICHT geschrieben', async () => {
    await schreibeRohXML('BGB', 'e');
    const schreibAufrufeVorher = appDatenSpeicher.get(DATEINAME);
    await zusammenfuehrenGesetzeskurzbefehle(kurzbefehlDateiRoh('BGB', 'g')); // Default: bestehende gewinnt -> kein echter Change
    expect(appDatenSpeicher.get(DATEINAME)).toBe(schreibAufrufeVorher);
  });
});

describe('leseGesetzeskurzbefehleRohtext', () => {
  it('gibt den rohen XML-Text zurück, wenn die Datei existiert', async () => {
    appDatenSpeicher.set(DATEINAME, '<gesetzeskurzbefehle>roh</gesetzeskurzbefehle>');
    expect(await leseGesetzeskurzbefehleRohtext()).toBe(
      '<gesetzeskurzbefehle>roh</gesetzeskurzbefehle>',
    );
  });

  it('gibt null zurück, wenn keine Datei existiert', async () => {
    expect(await leseGesetzeskurzbefehleRohtext()).toBeNull();
  });
});

describe('ersetzeGesetzeskurzbefehleDatei', () => {
  it('schreibt ausschließlich gültige Kurzbefehle und lässt bei Kollision den ersten gewinnen', async () => {
    await schreibeRohXML('ALT', 'j');
    const ergebnis = await ersetzeGesetzeskurzbefehleDatei(
      `<gesetzeskurzbefehle><inhalt>${kurzbefehlBlockRoh('BGB', 'g')}${kurzbefehlBlockRoh('ZPO', 'g')}${kurzbefehlBlockRoh('GG', 'h')}</inhalt></gesetzeskurzbefehle>`,
    );
    expect(ergebnis).toEqual({ geaendert: true, verwendbar: 1, abgelehnt: 2 });
    expect(Object.keys(await ladeAlleGesetzeskurzbefehle())).toEqual([
      gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' })),
    ]);
    expect(appDatenSpeicher.get(DATEINAME)).toContain('<gesetzeskurzbefehle version="1">');
  });
});

it('erhält beide gleichzeitig gestarteten Änderungen', async () => {
  appDatenLesenGeschuetzt.mockImplementation(async (pfad) => {
    const stand = appDatenSpeicher.get(pfad) ?? null;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return stand;
  });
  await Promise.all([
    speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'g', meta: true }),
    ),
    speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'ZPO' }),
      kurzbefehl({ taste: 's', meta: true }),
    ),
  ]);
  expect(Object.keys(await ladeAlleGesetzeskurzbefehle()).sort()).toEqual([
    gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' })),
    gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'ZPO' })),
  ]);
});

it.each([
  [
    'speichern',
    () =>
      speichereGesetzeskurzbefehl(
        gesetzesreferenz({ kurztitel: 'BGB' }),
        kurzbefehl({ taste: 'g', meta: true }),
      ),
    true,
  ],
  ['löschen', () => loescheGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'BGB' })), true],
  [
    'zusammenführen',
    () =>
      zusammenfuehrenGesetzeskurzbefehle(
        '<gesetzeskurzbefehle><inhalt><gesetzeskurzbefehl><gesetz normgeber="de-bund">BGB</gesetz><taste primaer="true">g</taste></gesetzeskurzbefehl></inhalt></gesetzeskurzbefehle>',
      ),
    true,
  ],
  ['ersetzen', () => ersetzeGesetzeskurzbefehleDatei(kurzbefehlDateiRoh('BGB', 'g')), true],
] as const)(
  'reicht beim %s den Token an alle Dateioperationen weiter',
  async (_name, aktion, liest) => {
    await aktion();
    expect(sperreMock).toHaveBeenCalledExactlyOnceWith(DATEINAME, expect.any(Function));
    if (liest)
      expect(appDatenLesenGeschuetzt).toHaveBeenCalledWith(
        DATEINAME,
        expect.any(String),
        expect.stringMatching(/^test-token-/),
      );
    for (const aufruf of vi.mocked(kern.nutzerdatenSchreiben).mock.calls)
      expect(aufruf[2]).toMatch(/^test-token-/);
    for (const aufruf of vi.mocked(kern.appDatenLoeschen).mock.calls)
      expect(aufruf[1]).toMatch(/^test-token-/);
  },
);

it('reicht Fehler einer tokengebundenen Löschung durch', async () => {
  await speichereGesetzeskurzbefehl(
    gesetzesreferenz({ kurztitel: 'BGB' }),
    kurzbefehl({ taste: 'g', meta: true }),
  );
  const fehler = new Error('Token ungültig');
  vi.mocked(kern.appDatenLoeschen).mockRejectedValueOnce(fehler);
  await expect(loescheGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: 'BGB' }))).rejects.toBe(
    fehler,
  );
});

it('schreibt wohlgeformtes XML mit UTC-Verarbeitungszeit ohne Millisekunden', async () => {
  await speichereGesetzeskurzbefehl(
    gesetzesreferenz({ kurztitel: 'BGB' }),
    kurzbefehl({ taste: 'g', meta: true }),
  );
  const xml = appDatenSpeicher.get(DATEINAME)!;
  pruefeXmlWohlgeformtheit(xml);
  expect(xml).toMatch(
    /<verarbeitungszeit>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z<\/verarbeitungszeit>/,
  );
  expect(xml).not.toContain('<geaendert>');
});

it('erhält Sonderzeichen und wörtliche Entities beim Schreiben und Laden', async () => {
  const text = `&<>"' &amp; &lt;`;
  const wert = kurzbefehl({ taste: text, meta: true });
  expect(await speichereGesetzeskurzbefehl(gesetzesreferenz({ kurztitel: text }), wert)).toBe('ok');
  expect(() => pruefeXmlWohlgeformtheit(appDatenSpeicher.get(DATEINAME)!)).not.toThrow();
  expect(await ladeAlleGesetzeskurzbefehle()).toEqual({
    [gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: text }))]: wert,
  });
});

it('liest nur direkte Einträge trotz Erweiterungen und Kommentaren', async () => {
  appDatenSpeicher.set(
    'einstellungen/gesetzeskurzbefehle.xml',
    '<gesetzeskurzbefehle version="1"><inhalt><gesetzeskurzbefehl extra="ja"><gesetz x="y" normgeber="de-bund">BGB</gesetz><taste x="y" primaer="true">b</taste><neu/></gesetzeskurzbefehl><neu><gesetzeskurzbefehl><gesetz normgeber="de-bund">X</gesetz><taste primaer="true">x</taste></gesetzeskurzbefehl></neu><!-- <gesetzeskurzbefehl/> --></inhalt></gesetzeskurzbefehle>',
  );
  expect(await ladeAlleGesetzeskurzbefehle()).toEqual({
    [gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]: {
      taste: 'b',
      meta: true,
      ctrl: false,
      shift: false,
      alt: false,
    },
  });
});

function kurzbefehlDateiRoh(gesetzAngabe: string, taste: string) {
  return `<gesetzeskurzbefehle><inhalt>${kurzbefehlBlockRoh(gesetzAngabe, taste)}</inhalt></gesetzeskurzbefehle>`;
}

it('lehnt beschädigte XML vor dem Schreiben ab', async () => {
  await expect(
    zusammenfuehrenGesetzeskurzbefehle('<gesetzeskurzbefehle><inhalt></gesetzeskurzbefehle>'),
  ).rejects.toThrow('Datei ungültig');
  expect(kern.nutzerdatenSchreiben).not.toHaveBeenCalled();
});

it('verwendet vollständige normalisierte Gesetzesschlüssel beim Laden', async () => {
  await speichereGesetzeskurzbefehl(
    gesetzesreferenz({ kurztitel: 'BGB' }),
    kurzbefehl({ taste: 'g', meta: true }),
  );
  expect(
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'bgb' }),
      kurzbefehl({ taste: 'g', meta: true }),
    ),
  ).toBe('ok');
  expect(Object.keys(await ladeAlleGesetzeskurzbefehle())).toEqual([
    gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'bgb' })),
  ]);
});

it('erhält namensgleiche Gesetzeskurzbefehle verschiedener Normgeber im XML-Rundlauf', async () => {
  await speichereGesetzeskurzbefehl(
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    kurzbefehl({ taste: 'g', meta: true }),
  );
  await speichereGesetzeskurzbefehl(
    { kurztitel: 'BGB', normgeber: 'de-bw' },
    kurzbefehl({ taste: 's', meta: true }),
  );
  expect(Object.keys(await ladeAlleGesetzeskurzbefehle())).toHaveLength(2);
  expect(appDatenSpeicher.get('einstellungen/gesetzeskurzbefehle.xml')).toContain(
    '<gesetz normgeber="de-bund">BGB</gesetz>',
  );
});

it('liest Kurzbefehlreferenzen mit Erweiterungen und sichert ungültige Normgeber', async () => {
  await speichereGesetzeskurzbefehl(
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    kurzbefehl({ taste: 'g', meta: true }),
  );
  const pfad = 'einstellungen/gesetzeskurzbefehle.xml';
  appDatenSpeicher.set(
    pfad,
    appDatenSpeicher
      .get(pfad)!
      .replace(
        '<gesetz normgeber="de-bund">BGB',
        '<gesetz extra="ja" normgeber="de-bund"><!--neu-->BGB',
      ),
  );
  expect(Object.keys(await ladeAlleGesetzeskurzbefehle())).toEqual([
    gesetzesreferenzSchluessel({ kurztitel: 'BGB', normgeber: 'de-bund' }),
  ]);
  appDatenSpeicher.set(
    pfad,
    appDatenSpeicher.get(pfad)!.replace('normgeber="de-bund"', 'normgeber="A_B"'),
  );
  expect(await ladeAlleGesetzeskurzbefehle()).toEqual({});
  expect(appDatenSpeicher.get(pfad + '.bak')).toContain('A_B');
});

it('schreibt Modifier ausschließlich als wahre Attribute an taste', async () => {
  await speichereGesetzeskurzbefehl(
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    kurzbefehl({ taste: 'b', meta: true, shift: true }),
  );
  const xml = appDatenSpeicher.get(DATEINAME)!;
  expect(xml).toContain('<taste primaer="true" shift="true">');
  expect(xml).not.toMatch(/<(primaer|sekundaer|shift|alt)>|="false"/);
});

it('liest Attribute und ignoriert alte Modifier-Tags sowie verschachtelte Einträge', async () => {
  appDatenSpeicher.set(
    DATEINAME,
    '<gesetzeskurzbefehle><inhalt><gesetzeskurzbefehl extra="x"><gesetz normgeber="de-sn">BGB</gesetz><taste primaer="true" alt="true" extra="x">e</taste><sekundaer>true</sekundaer><shift>true</shift></gesetzeskurzbefehl><neu><gesetzeskurzbefehl><gesetz normgeber="de-bund">X</gesetz><taste primaer="true">x</taste></gesetzeskurzbefehl></neu></inhalt></gesetzeskurzbefehle>',
  );
  expect(await ladeAlleGesetzeskurzbefehle()).toEqual({
    [gesetzesreferenzSchluessel({ kurztitel: 'BGB', normgeber: 'de-sn' })]: kurzbefehl({
      taste: 'e',
      meta: true,
      alt: true,
    }),
  });
});

it.each(['primaer', 'sekundaer', 'shift', 'alt'] as const)(
  'liest nur den exakten Attributwert true für %s',
  async (modifier) => {
    for (const wert of ['false', 'TRUE', ' true ', '1', '']) {
      appDatenSpeicher.set(
        DATEINAME,
        `<gesetzeskurzbefehle><inhalt><gesetzeskurzbefehl><gesetz normgeber="de-bund">BGB</gesetz><taste ${modifier}="${wert}">e</taste></gesetzeskurzbefehl></inhalt></gesetzeskurzbefehle>`,
      );
      expect(await ladeAlleGesetzeskurzbefehle()).toEqual({
        [gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]: kurzbefehl({
          taste: 'e',
        }),
      });
    }
  },
);

it('lädt einen reservierten Bestandskurzbefehl unverändert', async () => {
  await schreibeRohXML('BGB', 'd');
  const vorher = appDatenSpeicher.get(DATEINAME);
  expect(Object.values(await ladeAlleGesetzeskurzbefehle())).toEqual([
    kurzbefehl({ taste: 'd', meta: true }),
  ]);
  expect(appDatenSpeicher.get(DATEINAME)).toBe(vorher);
  expect(kern.nutzerdatenSchreiben).not.toHaveBeenCalled();
});

it('entscheidet konkurrierende Vergaben für gleichnamige Gesetze in der Dateisperre', async () => {
  const bund = { kurztitel: 'BGB', normgeber: 'de-bund' };
  const land = { kurztitel: 'BGB', normgeber: 'de-bw' };
  const k = kurzbefehl({ taste: 'l', ctrl: true, shift: true });
  vi.mocked(emitTo).mockClear();
  const ergebnisse = await Promise.all([
    speichereGesetzeskurzbefehl(bund, k),
    speichereGesetzeskurzbefehl(land, k),
  ]);
  expect(ergebnisse).toEqual(['ok', 'doppelt']);
  expect(await ladeAlleGesetzeskurzbefehle()).toEqual({ [gesetzesreferenzSchluessel(bund)]: k });
  expect(kern.nutzerdatenSchreiben).toHaveBeenCalledOnce();
  expect(emitTo).toHaveBeenCalledOnce();
});

it('bereinigt Gesetzeskurzbefehle ohne Normgeber nach Vollsicherung', async () => {
  await speichereGesetzeskurzbefehl(
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    kurzbefehl({ taste: 'b', meta: true }),
  );
  await speichereGesetzeskurzbefehl(
    { kurztitel: 'GG', normgeber: 'de-bund' },
    kurzbefehl({ taste: 'g', meta: true }),
  );
  const xml = appDatenSpeicher
    .get(DATEINAME)!
    .replace('<gesetz normgeber="de-bund">BGB', '<gesetz>BGB');
  appDatenSpeicher.set(DATEINAME, xml);
  const melden = vi.spyOn(kern, 'meldePersistenzBefund');
  expect(Object.keys(await ladeAlleGesetzeskurzbefehle())).toEqual([
    gesetzesreferenzSchluessel({ kurztitel: 'GG', normgeber: 'de-bund' }),
  ]);
  expect(appDatenSpeicher.get(DATEINAME + '.bak')).toBe(xml);
  expect(appDatenSpeicher.get(DATEINAME)).not.toBe(xml);
  expect(appDatenSpeicher.get(DATEINAME + '.bak')).toBe(xml);
  melden.mockRestore();
});

// Gezielter Negativfall: alter Normgeberwert im gespeicherten Dokument.
it('sichert und entfernt den alten Normgeber Bund in Gesetzeskurzbefehlen', async () => {
  await speichereGesetzeskurzbefehl(
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    kurzbefehl({ taste: 'b', meta: true }),
  );
  const gespeichert = appDatenSpeicher.get(DATEINAME);
  expect(gespeichert).toBeDefined();
  if (gespeichert === undefined) throw new Error('Testdatei fehlt');
  const xml = gespeichert.replace('normgeber="de-bund"', 'normgeber="Bund"'); // normgeber-negativ: gezielte Ablehnung des alten Codeformats.
  appDatenSpeicher.set(DATEINAME, xml);
  expect(await ladeAlleGesetzeskurzbefehle()).toEqual({});
  expect(appDatenSpeicher.get(DATEINAME)).not.toBe(xml);
  expect(appDatenSpeicher.get(DATEINAME + '.bak')).toBe(xml);
});

describe('plattformspezifischer Austausch', () => {
  it('übernimmt aus Windows unter macOS Umschalt+B und lehnt das reservierte Command+H ab', async () => {
    plattform = 'windows';
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'GG' }),
      kurzbefehl({ taste: 'h', ctrl: true }),
    );
    await speichereGesetzeskurzbefehl(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      kurzbefehl({ taste: 'b', ctrl: true, shift: true }),
    );
    const [datei] = await leseGesetzeskurzbefehleFuerExport();
    if (!datei) throw new Error('Export fehlt');
    const { inhalt } = datei;
    expect(inhalt).toContain('<taste primaer="true" shift="true">b</taste>');
    plattform = 'macos';
    appDatenSpeicher.clear();
    vi.mocked(kern.nutzerdatenSchreiben).mockClear();
    await expect(pruefeGesetzeskurzbefehleImport(inhalt, () => undefined)).resolves.toBe(2);
    expect(kern.nutzerdatenSchreiben).not.toHaveBeenCalled();
    expect(await zusammenfuehrenGesetzeskurzbefehle(inhalt)).toEqual({
      geaendert: true,
      verwendbar: 1,
      abgelehnt: 1,
    });
    expect(Object.values(await ladeAlleGesetzeskurzbefehle())).toEqual([
      kurzbefehl({ taste: 'b', meta: true, shift: true }),
    ]);
  });

  it.each(['macos', 'windows', 'linux'] as const)(
    'prüft einen macOS-Export auf der Zielplattform %s',
    async (zielplattform) => {
      await speichereGesetzeskurzbefehl(
        gesetzesreferenz({ kurztitel: 'BGB' }),
        kurzbefehl({ taste: 'g', meta: true }),
      );
      await speichereGesetzeskurzbefehl(
        gesetzesreferenz({ kurztitel: 'GG' }),
        kurzbefehl({ taste: 'l', ctrl: true, shift: true }),
      );
      await speichereGesetzeskurzbefehl(
        gesetzesreferenz({ kurztitel: 'ZPO' }),
        kurzbefehl({ taste: 'm', meta: true, alt: true }),
      );
      const [datei] = await leseGesetzeskurzbefehleFuerExport();
      if (!datei) throw new Error('Export fehlt');
      const { inhalt } = datei;
      const mac = zielplattform === 'macos';
      expect(inhalt).toContain('<taste sekundaer="true" shift="true">l</taste>');
      plattform = zielplattform;
      appDatenSpeicher.clear();
      expect(await ersetzeGesetzeskurzbefehleDatei(inhalt)).toEqual({
        geaendert: true,
        verwendbar: mac ? 3 : 1,
        abgelehnt: mac ? 0 : 2,
      });
      const bestand = await ladeAlleGesetzeskurzbefehle();
      expect(bestand[gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' }))]).toEqual(
        kurzbefehl({ taste: 'g', meta: mac, ctrl: !mac }),
      );
    },
  );

  it('berücksichtigt eine zwischenzeitliche Vergabe unter der Dateisperre', async () => {
    const referenzGG = gesetzesreferenz({ kurztitel: 'GG' });
    const kandidat = kurzbefehl({ taste: 'g', meta: true });
    const [vergabe, importiert] = await Promise.all([
      speichereGesetzeskurzbefehl(referenzGG, kandidat),
      zusammenfuehrenGesetzeskurzbefehle(kurzbefehlDateiRoh('BGB', 'g'), false),
    ]);
    expect(vergabe).toBe('ok');
    expect(importiert).toEqual({ geaendert: false, verwendbar: 0, abgelehnt: 1 });
    expect(await ladeAlleGesetzeskurzbefehle()).toEqual({
      [gesetzesreferenzSchluessel(referenzGG)]: kandidat,
    });
  });

  it.each([zusammenfuehrenGesetzeskurzbefehle, ersetzeGesetzeskurzbefehleDatei])(
    '%s lässt bei einem leeren oder vollständig abgelehnten Import sogar einen beschädigten Bestand unberührt',
    async (importiere) => {
      appDatenSpeicher.set(DATEINAME, 'beschädigter Bestand');
      vi.mocked(emitTo).mockClear();
      expect(await importiere('<gesetzeskurzbefehle/>')).toEqual({
        geaendert: false,
        verwendbar: 0,
        abgelehnt: 0,
      });
      expect(await importiere(kurzbefehlDateiRoh('BGB', 'h'))).toEqual({
        geaendert: false,
        verwendbar: 0,
        abgelehnt: 1,
      });
      expect(appDatenSpeicher.get(DATEINAME)).toBe('beschädigter Bestand');
      expect(kern.nutzerdatenSchreiben).not.toHaveBeenCalled();
      expect(kern.appDatenLoeschen).not.toHaveBeenCalled();
      expect(appDatenLesenGeschuetzt).not.toHaveBeenCalled();
      expect(emitTo).not.toHaveBeenCalled();
    },
  );
});
