import { normDarstellung, gesetzDarstellung, gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
// markierungskonflikteAnzeige.test.ts
//
// Unit-Tests für die reinen Funktionen aus markierungskonflikteAnzeige.ts
// (extrahiert aus fuehreVerifikationAus/ladeMarkierungskonflikteFuerAnzeige,
// siehe dortiger Kopfkommentar). Fixture-Stil analog zu
// markierungskonflikteSpeicher.entscheidung.test.ts.
//
// Ergänzung nach Mutation-Testing-Analyse (siehe Chatverlauf): die
// ursprünglichen Fixtures deckten ausschließlich kommentarEintrag() mit
// leeren zielKonflikte und ohne textstelle ab. Die neuen Fälle unten decken
// gezielt die dadurch unbelichteten Zweige ab: nicht-leere zielKonflikte
// (verweisEintrag), gesetzte bezug.textstelle, live.typ === 'verweismarkierung', sowie die
// AND/OR-Unterscheidung bei nichtamtlicheTitelXmlFehlt.

import { normtextPfad, bereichPfad } from '@/test/gesetz/textpfadFabrik';
import { elementstand as testElementstand } from '@/test/markierungen/elementstandFabrik';
import { verweisziel, zielnormTestdaten } from '@/test/markierungen/verweiszielFabrik';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ladeMarkierungskonflikteFuerAnzeige } from './markierungskonflikteAnzeige';
import { baueAnzeigeEintrag } from './markierungskonflikteAufbereitung';
import type {
  MarkierungsEintrag,
  Verweisziel,
} from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import { identitaetsSchluessel } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import type {
  GesetzDarstellung,
  Gesetzesreferenz,
  NormDarstellung,
} from '@/lib/domain/gesetz/gesetzTypes';
import type {
  GeparsterKonfliktEintrag,
  GespeicherteGesetzKonflikte,
} from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import { liesMarkierungskonflikteXML } from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import { bezeichnungAusgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import {
  normAusgangsstelle,
  ueberschriftAusgangsstelle,
} from '@/test/markierungen/ausgangsstelleFabrik';

const {
  gespeicherteGesetzKonflikte,
  geladeneGesetze,
  schreibeGesetzKonflikte,
  ladeEintraege,
  standLaden,
  vollpruefen,
} = vi.hoisted(() => ({
  gespeicherteGesetzKonflikte: new Map<string, GespeicherteGesetzKonflikte>(),
  standLaden: vi.fn(),
  vollpruefen: vi.fn(),
  geladeneGesetze: [] as GesetzDarstellung[],
  schreibeGesetzKonflikte: vi.fn(),
  ladeEintraege: vi.fn(async (): Promise<MarkierungsEintrag[]> => []),
}));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', () => ({
  ladeGesetzeFuerPruefung: async (referenzen: Gesetzesreferenz[]) =>
    geladeneGesetze.filter((g) =>
      referenzen.some(
        (r) =>
          r.normgeber === g.normgeber && r.kurztitel.toLowerCase() === g.kurztitel.toLowerCase(),
      ),
    ),
  existierenNichtamtlicheTitelFuerPruefung: async () => new Set<string>(),
}));
vi.mock(
  '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index')
    >()),
    ladeEintraegeFuerPruefung: ladeEintraege,
  }),
);
vi.mock(
  '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefsteuerung',
  () => ({ pruefeErforderlicheVollpruefung: vollpruefen }),
);
vi.mock(
  '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefdurchlauf',
  () => ({
    istVollpruefungErforderlich: async (_: string, stand: { pruefstatus: string | null }) =>
      stand.pruefstatus === null,
  }),
);
vi.mock(
  '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefkette',
  () => ({
    reiheInPruefungsKetteEin: async (aktion: (token: string) => Promise<unknown>) =>
      aktion('konflikttoken'),
  }),
);
vi.mock(
  '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.dateiZugriff',
  () => ({
    ladePruefstand: standLaden,
    schreibeGesetzKonflikte,
  }),
);
/** Gespeicherte Konflikte aus einem einzelnen Gesetzesblock der Konfliktdatei. */
function gespeichert(roh: string): GespeicherteGesetzKonflikte {
  const [konflikte] = liesMarkierungskonflikteXML(
    `<markierungskonflikte>${roh}</markierungskonflikte>`,
  ).gesetzKonflikte.values();
  if (!konflikte) throw new Error('Gesetzesblock ohne gültige Gesetzesangabe.');
  return konflikte;
}

beforeEach(() => {
  gespeicherteGesetzKonflikte.clear();
  geladeneGesetze.length = 0;
  vi.clearAllMocks();
  standLaden.mockResolvedValue({
    gesetzKonflikte: gespeicherteGesetzKonflikte,
    pruefstatus: 'aktuell',
    vollpruefungErforderlich: false,
    erweiterungen: { attribute: [], kinder: [] },
  });
});

// Konkreter gespeicherter Titelbezug; Grenzen entsprechen seinem Wortlaut.
const nichtamtlicherTitelBezug = {
  textstelle: {
    pfad: bereichPfad('nichtamtlicherTitel' as const),
    zeichenbereichStart: 0,
    zeichenbereichEnde: 'Kauf'.length,
  },
  bezugstext: 'Kauf',
};

let idZaehler = 0;
function naechsteId(): string {
  idZaehler += 1;
  return `id-${idZaehler}`;
}

function norm(
  xmlId: string,
  bezeichnung: string,
  overrides: Partial<NormDarstellung> = {},
): NormDarstellung {
  return normDarstellung({
    id: naechsteId(),
    xmlId,
    bezeichnung,
    absaetze: [],
    ...overrides,
  }) as unknown as NormDarstellung;
}

function gesetz(kurztitel: string, normen: NormDarstellung[] = []): GesetzDarstellung {
  return gesetzDarstellung({
    kurztitel,
    langtitel: kurztitel,
    hatGliederungsartikel: false,
    elemente: normen.map((n) => ({ typ: 'norm' as const, data: n })),
  });
}

// Kommentar-Eintrag OHNE textstelle/elementstand: pruefeEigenenKonflikt liefert
// dann laut markierungskonfliktPruefung.ts ausschließlich "Norm (noch)
// auffindbar? nein -> Konflikt, ja -> kein Konflikt" – bewusst der simpelste
// Fall, um NUR den Verifikations-Wrapper hier zu testen, nicht
// pruefeEigenenKonflikt selbst (bereits eigenständig in
// markierungskonfliktPruefung.test.ts getestet).
function kommentarEintrag(
  bezeichnung: string,
  overrides: Parameters<typeof markierungsEintrag>[0] = {},
): MarkierungsEintrag {
  return markierungsEintrag({
    typ: 'kommentar',
    ausgangsstelle: normAusgangsstelle(['§', bezeichnung].filter(Boolean).join(' ')),
    kommentarText: 'x',
    ...overrides,
  }) as MarkierungsEintrag;
}

// Verweis-Eintrag mit einem oder mehreren Zitat-Zielen – deckt den in den
// bisherigen Fixtures komplett fehlenden live.typ === 'verweismarkierung'-Zweig ab
// (siehe berechneZielKonflikte).
// `ziel.gesetz: undefined` bedeutet Ziel im eigenen Gesetz. verweistext wird
// aus den Ziel-Bezeichnungen zusammengesetzt (Zeichen-Bereiche daraus
// abgeleitet) – für die hiesigen Tests reicht diese Annäherung, da
// berechneZielKonflikte verweistextZeichenbereich selbst nicht auswertet.
function verweisEintrag(
  bezeichnung: string,
  ziele: { gesetz?: Gesetzesreferenz; bezeichnung: string }[],
  overrides: Parameters<typeof markierungsEintrag>[0] = {},
): MarkierungsEintrag {
  const verweistext = ziele.map((z) => z.bezeichnung).join(' ');
  let position = 0;
  const verweisziele: Verweisziel[] = ziele.map((z) => {
    const start = position;
    position += z.bezeichnung.length + 1;
    return verweisziel({
      typ: 'zielnorm',
      gesetz: z.gesetz,
      bezeichnung: z.bezeichnung,
      verweistextZeichenbereich: [start, start + z.bezeichnung.length],
      elementstand: { textlaenge: 1 },
    });
  });
  return markierungsEintrag({
    typ: 'verweismarkierung',
    ausgangsstelle: normAusgangsstelle(['§', bezeichnung].filter(Boolean).join(' ')),
    verweisinhalt: { verweistext, verweisziele },
    ...overrides,
  }) as MarkierungsEintrag;
}

/** Gespeicherte Markierungsangaben eines Konflikteintrags gemäß Konfliktformat. */
function gespeicherteAngaben(
  live: MarkierungsEintrag,
): Omit<GeparsterKonfliktEintrag, 'schluessel' | 'eigenerKonflikt' | 'zielKonflikte'> {
  const bezug = live.bezug;
  return {
    ausgangsstelle: live.ausgangsstelle,
    markierungstyp: live.typ,
    ...(bezug.typ === 'bezugstext'
      ? { textstelle: bezug.textstelle, bezugstext: bezug.bezugstext }
      : live.typ === 'kommentar'
        ? { kommentarText: live.kommentarText }
        : {}),
    ...(live.typ === 'verweismarkierung' ? { verweistext: live.verweisinhalt?.verweistext } : {}),
  };
}

const SCHLUESSEL_433 = 'norm:§ 433|kommentar|t:x';

// ---------------------------------------------------------------------------
// baueAnzeigeEintrag
// ---------------------------------------------------------------------------

describe('baueAnzeigeEintrag', () => {
  it('live-Markierung nicht (mehr) vorhanden -> undefined', () => {
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(kommentarEintrag('433')),
      eigenerKonflikt: undefined,
      zielKonflikte: [],
      schluessel: 'x',
    };
    const result = baueAnzeigeEintrag(e, new Map(), undefined, []);
    expect(result).toBeUndefined();
  });

  it('Gesetz vorhanden, Norm auffindbar -> bezeichnungAnzeige aus dem Gesetz aufgelöst', () => {
    const g = gesetz('BGB', [norm('433', '§ 433')]);
    const live = kommentarEintrag('433');
    const liveNachSchluessel = new Map([[SCHLUESSEL_433, live]]);
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      eigenerKonflikt: undefined,
      zielKonflikte: [],
      schluessel: SCHLUESSEL_433,
    };
    const result = baueAnzeigeEintrag(e, liveNachSchluessel, g, [g]);
    expect(result).toMatchObject({
      ausgangsstelle: normAusgangsstelle('§ 433'),
      bezeichnungAnzeige: '§ 433',
      markierungstyp: 'kommentar',
      schluessel: SCHLUESSEL_433,
      zielKonflikte: [],
    });
  });

  it('Gesetz fehlt (gesetzFehlt) -> Fallback auf die rohe Bezeichnung, leere zielKonflikte-Bezeichnungen', () => {
    const live = kommentarEintrag('433');
    const liveNachSchluessel = new Map([[SCHLUESSEL_433, live]]);
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      eigenerKonflikt: undefined,
      zielKonflikte: [
        {
          gesetz: gesetzesreferenz({ kurztitel: 'StGB' }),
          typ: 'zielGesetzFehlt',
          bezeichnungen: [],
        },
      ],
      schluessel: SCHLUESSEL_433,
    };
    const result = baueAnzeigeEintrag(e, liveNachSchluessel, undefined, []);
    expect(result?.bezeichnungAnzeige).toBe('§ 433');
    expect(result?.zielKonflikte).toEqual([
      {
        gesetz: gesetzesreferenz({ kurztitel: 'StGB' }),
        typ: 'zielGesetzFehlt',
        bezeichnungenAnzeige: [],
      },
    ]);
  });

  it('Norm unter der Bezeichnung im Gesetz nicht mehr auffindbar -> Fallback auf die rohe Bezeichnung', () => {
    const g = gesetz('BGB', []); // 433 existiert nicht (mehr)
    const live = kommentarEintrag('433');
    const liveNachSchluessel = new Map([[SCHLUESSEL_433, live]]);
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      eigenerKonflikt: undefined,
      zielKonflikte: [],
      schluessel: SCHLUESSEL_433,
    };
    const result = baueAnzeigeEintrag(e, liveNachSchluessel, g, [g]);
    expect(result?.bezeichnungAnzeige).toBe('§ 433');
    expect(result?.nichtamtlicherTitelGrund).toBeUndefined();
  });

  // Ergänzung nach Mutation-Testing-Analyse (Cluster 2): der einzige bisherige
  // "Norm auffindbar"-Testfall (oben) nutzt norm('433', '§ 433') – die
  // vollständige Bezeichnung fällt dort zufällig mit der rohen Kennung
  // zusammen und verdeckt so den gesamten Auflösungs-Zweig. Ab hier: Gesetz
  // mit MEHREREN Normen (macht die .find-Suche in Z.454 beobachtbar) und
  // vollständiger Bezeichnung ("§ …"), die sich sichtbar von der rohen
  // Kennung unterscheidet.
  it('löst vollständige Normbezeichnung auf und erhält den eigenen Konflikt ohne Titelbereich', () => {
    const g = gesetz('BGB', [
      norm('100', '§ 100', { titel: 'Deckname' }),
      norm('432', '§ 432', { titel: 'Titel432' }),
      norm('433', '§ 433', { titel: 'InoffiziellerTitel', titelIstNichtamtlich: true }),
    ]);
    const live = kommentarEintrag('432');
    const liveNachSchluessel = new Map([['norm:§ 432|kommentar|t:x', live]]);
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      eigenerKonflikt: 'bezugstextFehltOderUnpassend',
      zielKonflikte: [],
      schluessel: 'norm:§ 432|kommentar|t:x',
    };
    const result = baueAnzeigeEintrag(e, liveNachSchluessel, g, [g]);
    expect(result).toMatchObject({
      ausgangsstelle: normAusgangsstelle('§ 432'),
      bezeichnungAnzeige: '§ 432', // NICHT '432' -> beweist, dass wirklich aufgelöst wurde
      eigenerKonflikt: 'bezugstextFehltOderUnpassend',
      nichtamtlicherTitelGrund: undefined,
    });
  });

  it('setzt bei Normtextmarkierung keinen Grund zum nichtamtlichen Titel', () => {
    const g = gesetz('BGB', [
      norm('100', '§ 100', { titel: 'Deckname' }),
      norm('432', '§ 432', { titel: 'Titel432' }),
      norm('433', '§ 433', { titel: 'InoffiziellerTitel', titelIstNichtamtlich: true }),
    ]);
    const live = kommentarEintrag('433');
    const liveNachSchluessel = new Map([[SCHLUESSEL_433, live]]);
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      eigenerKonflikt: undefined,
      zielKonflikte: [],
      schluessel: SCHLUESSEL_433,
    };
    const result = baueAnzeigeEintrag(e, liveNachSchluessel, g, [g]);
    expect(result).toMatchObject({
      ausgangsstelle: normAusgangsstelle('§ 433'),
      bezeichnungAnzeige: '§ 433',
      eigenerKonflikt: undefined,
      nichtamtlicherTitelGrund: undefined,
    });
  });

  it('Gesetz fehlt (gesetzFehlt), Verweis mit Ziel-Konflikt -> bezeichnungenAnzeige bleibt leer, kein Absturz trotz live.typ === "verweismarkierung"', () => {
    const live = verweisEintrag('433', [
      { gesetz: gesetzesreferenz({ kurztitel: 'StGB' }), bezeichnung: '§ 1' },
    ]);
    const schluessel = identitaetsSchluessel(live);
    const liveNachSchluessel = new Map([[schluessel, live]]);
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      eigenerKonflikt: undefined,
      zielKonflikte: [
        {
          gesetz: gesetzesreferenz({ kurztitel: 'StGB' }),
          typ: 'zielGesetzFehlt',
          bezeichnungen: [],
        },
      ],
      schluessel,
    };
    const result = baueAnzeigeEintrag(e, liveNachSchluessel, undefined, []);
    expect(result?.zielKonflikte).toEqual([
      {
        gesetz: gesetzesreferenz({ kurztitel: 'StGB' }),
        typ: 'zielGesetzFehlt',
        bezeichnungenAnzeige: [],
      },
    ]);
  });

  it('Gesetz vorhanden, Verweis mit Ziel-Konflikt -> bezeichnungenAnzeige wird tatsächlich befüllt (Gegenprobe zum vorigen Fall)', () => {
    const g = gesetz('BGB', [norm('433', '§ 433')]);
    const zielgesetz = gesetz('StGB', []); // existiert, aber Norm '1' fehlt -> zielNormFehlt
    const live = verweisEintrag('433', [
      { gesetz: gesetzesreferenz({ kurztitel: 'StGB' }), bezeichnung: '§ 1' },
    ]);
    const schluessel = identitaetsSchluessel(live);
    const liveNachSchluessel = new Map([[schluessel, live]]);
    const e: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      eigenerKonflikt: undefined,
      zielKonflikte: [
        {
          gesetz: gesetzesreferenz({ kurztitel: 'StGB' }),
          typ: 'zielNormFehlt',
          bezeichnungen: [],
        },
      ],
      schluessel,
    };
    const result = baueAnzeigeEintrag(e, liveNachSchluessel, g, [g, zielgesetz]);
    expect(result?.zielKonflikte).toEqual([
      {
        gesetz: gesetzesreferenz({ kurztitel: 'StGB' }),
        typ: 'zielNormFehlt',
        bezeichnungenAnzeige: [{ bezeichnung: '§ 1', befund: 'fehlt' }],
      },
    ]);
  });
});

describe('Phase D: fehlendes Gesetz in der Anzeige', () => {
  it('zeigt einen gespeicherten gesetzFehlt-Konflikt ohne Nachladen von Markierungen', async () => {
    gespeicherteGesetzKonflikte.set(
      gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' })),
      gespeichert(
        '<gesetz kurztitel="BGB" normgeber="de-bund"><konflikt typ="gesetz-fehlt"/></gesetz>',
      ),
    );
    expect(await ladeMarkierungskonflikteFuerAnzeige()).toEqual({
      pruefstatus: 'aktuell',
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
      ],
    });
    expect(ladeEintraege).not.toHaveBeenCalled();
    expect(schreibeGesetzKonflikte).not.toHaveBeenCalled();
  });
});

for (const pruefstatus of ['ausstehend', 'fehlgeschlagen'] as const) {
  it(`lädt ${pruefstatus} und Befunde einmal gemeinsam ohne automatische Vollprüfung`, async () => {
    const stand = {
      gesetzKonflikte: gespeicherteGesetzKonflikte,
      pruefstatus,
      vollpruefungErforderlich: true,
      erweiterungen: { attribute: [], kinder: [] },
    };
    standLaden.mockResolvedValue(stand);
    gespeicherteGesetzKonflikte.set(
      gesetzesreferenzSchluessel(gesetzesreferenz({ kurztitel: 'BGB' })),
      gespeichert(
        '<gesetz kurztitel="BGB" normgeber="de-bund"><konflikt typ="gesetz-fehlt"/></gesetz>',
      ),
    );
    expect(await ladeMarkierungskonflikteFuerAnzeige()).toEqual({
      pruefstatus,
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
      ],
    });
    expect(standLaden).toHaveBeenCalledTimes(1);
    expect(vollpruefen).not.toHaveBeenCalled();
    // Wieder vorhandenes Gesetz ändert die gespeicherte Übersicht nicht:
    // keine Verifikation, kein Schreiben allein wegen der Anzeige.
    geladeneGesetze.push(gesetz('BGB'));
    expect((await ladeMarkierungskonflikteFuerAnzeige()).gesetze).toHaveLength(1);
    expect(ladeEintraege).not.toHaveBeenCalled();
    expect(schreibeGesetzKonflikte).not.toHaveBeenCalled();
  });
}
it('baut einen statuslosen Stand vollständig auf und liest anschließend frisch', async () => {
  standLaden.mockResolvedValueOnce({ gesetzKonflikte: new Map(), pruefstatus: null });
  expect(await ladeMarkierungskonflikteFuerAnzeige()).toEqual({
    pruefstatus: 'aktuell',
    gesetze: [],
  });
  expect(vollpruefen).toHaveBeenCalledTimes(1);
  expect(standLaden).toHaveBeenCalledTimes(2);
});
it('gibt Zugriffsfehler weiter und baut beschädigte Stände hier nicht automatisch neu auf', async () => {
  const fehler = new Error('Ungültiges XML');
  standLaden.mockRejectedValueOnce(fehler);
  await expect(ladeMarkierungskonflikteFuerAnzeige()).rejects.toBe(fehler);
  expect(vollpruefen).not.toHaveBeenCalled();
  expect(schreibeGesetzKonflikte).not.toHaveBeenCalled();
});

it('zeigt bei fehlgeschlagener Prüfung die vollständige gespeicherte Vorschau ohne Quelllesen', async () => {
  const { erstelleGespeicherteGesetzKonflikte } =
    await import('@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index');
  const gesetzKonflikte = new Map([
    [
      'de-bund',
      erstelleGespeicherteGesetzKonflikte({
        gesetz: { kurztitel: 'Gleich', normgeber: 'de-bund' },
        eintraege: [
          {
            ausgangsstelle: normAusgangsstelle('§ 2'),
            ausgangsstelleAktuell: '§ 2a',
            markierungstyp: 'verweismarkierung',
            textstelle: {
              pfad: normtextPfad({ absatz: '(1)' }),
              zeichenbereichStart: 0,
              zeichenbereichEnde: 4,
            },
            bezugstext: 'Text',
            verweistext: 'a|b<&',
            eigenerKonflikt: 'bezugstextFehltOderUnpassend',
            zielKonflikte: [
              {
                gesetz: { kurztitel: 'Gleich', normgeber: 'de-bw' },
                typ: 'zielNormFehlt',
                bezeichnungen: [{ bezeichnung: '§ 1', befund: 'fehlt' }],
              },
            ],
          },
        ],
      }),
    ],
    [
      'titel',
      erstelleGespeicherteGesetzKonflikte({
        gesetz: gesetzesreferenz({ kurztitel: 'Titel' }),
        nichtamtlicheTitelXmlFehlt: true,
        eintraege: [],
      }),
    ],
    [
      'fehlt',
      erstelleGespeicherteGesetzKonflikte({
        gesetz: gesetzesreferenz({ kurztitel: 'Fehlt' }),
        fehlendesGesetz: true,
        eintraege: [],
      }),
    ],
  ]);
  standLaden.mockResolvedValue({ gesetzKonflikte, pruefstatus: 'fehlgeschlagen' });
  const ergebnis = await ladeMarkierungskonflikteFuerAnzeige();
  expect(ergebnis.pruefstatus).toBe('fehlgeschlagen');
  expect(ladeEintraege).not.toHaveBeenCalled();
  expect(ergebnis.gesetze).toHaveLength(3);
  expect(ergebnis.gesetze[0]?.eintraege[0]).toMatchObject({
    ausgangsstelle: normAusgangsstelle('§ 2'),
    bezeichnungAnzeige: '§ 2a',
    markierungstyp: 'verweismarkierung',
    bezugstext: 'Text',
    verweistext: 'a|b<&',
    textpfad: normtextPfad({ absatz: '(1)' }),
    eigenerKonflikt: 'bezugstextFehltOderUnpassend',
    zielKonflikte: [
      {
        gesetz: { kurztitel: 'Gleich', normgeber: 'de-bw' },
        typ: 'zielNormFehlt',
        bezeichnungenAnzeige: [{ bezeichnung: '§ 1', befund: 'fehlt' }],
      },
    ],
  });
  expect(ergebnis.gesetze[1]?.nichtamtlicheTitelXmlFehlt).toBe(true);
  expect(ergebnis.gesetze[2]?.fehlendesGesetz).toBe(true);
});

it('erhält Befunde gleicher Kurztitel verschiedener Normgeber und gespeicherte Präfixe', async () => {
  const { erstelleGespeicherteGesetzKonflikte } =
    await import('@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index');
  const gesetzKonflikte = new Map(
    ['de-bund', 'de-bw'].map((normgeber) => [
      normgeber,
      erstelleGespeicherteGesetzKonflikte({
        gesetz: { kurztitel: 'Gleich', normgeber },
        eintraege: [
          {
            ausgangsstelle: normAusgangsstelle('Art. 229 § 2'),

            markierungstyp: 'verweismarkierung',
            verweistext: 'a|b<&',
            eigenerKonflikt: 'bezugstextFehltOderUnpassend',
            zielKonflikte: [
              {
                gesetz: { kurztitel: 'Ziel', normgeber },
                typ: 'zielGesetzFehlt',
                bezeichnungen: [],
              },
            ],
          },
        ],
      }),
    ]),
  );
  standLaden.mockResolvedValue({ gesetzKonflikte, pruefstatus: 'fehlgeschlagen' });
  ladeEintraege.mockRejectedValue(new Error('Quelle unlesbar'));
  geladeneGesetze.push({ kurztitel: 'Gleich', normgeber: 'de-bund' } as GesetzDarstellung);
  const ergebnis = await ladeMarkierungskonflikteFuerAnzeige();
  expect(ergebnis.gesetze.map((g) => g.gesetz)).toEqual([
    { kurztitel: 'Gleich', normgeber: 'de-bund' },
    { kurztitel: 'Gleich', normgeber: 'de-bw' },
  ]);
  for (const gesetz of ergebnis.gesetze)
    expect(gesetz.eintraege).toMatchObject([
      {
        ausgangsstelle: normAusgangsstelle('Art. 229 § 2'),
        bezeichnungAnzeige: 'Art. 229 § 2',
        markierungstyp: 'verweismarkierung',
        schluessel: expect.stringContaining('v:a|b<&'),
        eigenerKonflikt: 'bezugstextFehltOderUnpassend',
        zielKonflikte: [{ typ: 'zielGesetzFehlt', bezeichnungenAnzeige: [] }],
      },
    ]);
});

it.each(['unlesbar', 'ungültiger Status', 'leerer Fehlerstand'])(
  'erfindet nach Quellfehler keine Befunde: %s',
  async (fall) => {
    // Erster Leseversuch scheitert; der Rückfall liest den gespeicherten Fehlerstand.
    standLaden.mockRejectedValueOnce(new Error('Quelle unlesbar'));
    if (fall === 'unlesbar') standLaden.mockRejectedValue(new Error('Konfliktdatei unlesbar'));
    else
      standLaden.mockResolvedValue({
        gesetzKonflikte: new Map(),
        pruefstatus: fall === 'ungültiger Status' ? null : 'fehlgeschlagen',
      });
    geladeneGesetze.push(gesetzesreferenz({ kurztitel: 'Quelle' }) as GesetzDarstellung);
    ladeEintraege.mockRejectedValue(new Error('Quelle unlesbar'));
    if (fall === 'leerer Fehlerstand')
      await expect(ladeMarkierungskonflikteFuerAnzeige()).resolves.toEqual({
        pruefstatus: 'fehlgeschlagen',
        gesetze: [],
      });
    else
      await expect(ladeMarkierungskonflikteFuerAnzeige()).rejects.toThrow(
        fall === 'unlesbar' ? 'Konfliktdatei unlesbar' : 'Quelle unlesbar',
      );
  },
);

it('reicht den gespeicherten Live-Präfix unverändert an die Ausgangsnavigation durch', () => {
  const g = gesetz('Test', [norm('p', '§ 1'), norm('a', 'Anhang 1')]);
  const live = kommentarEintrag('1', { ausgangsstelle: normAusgangsstelle('Anhang 1') });
  const schluessel = identitaetsSchluessel(live);
  const alt: GeparsterKonfliktEintrag = {
    ...gespeicherteAngaben(live),
    eigenerKonflikt: 'bezugstextFehltOderUnpassend',
    zielKonflikte: [],
    schluessel,
  };
  expect(baueAnzeigeEintrag(alt, new Map([[schluessel, live]]), g, [g])).toMatchObject({
    ausgangsstelle: normAusgangsstelle('Anhang 1'),
  });
});

it.each([false, true])(
  'erklärt eigene Mehrdeutigkeit frisch bei Textbezug %s und unterscheidet unpassende Präfixe',
  (mitTextbezug) => {
    const g = gesetz('BGB', [norm('p', '§ 1'), norm('p2', '§ 1')]);
    const live = kommentarEintrag('1', {
      ausgangsstelle: normAusgangsstelle('§ 1'),
      ...(mitTextbezug
        ? {
            bezug: {
              typ: 'bezugstext' as const,
              textstelle: {
                pfad: bereichPfad('bezeichnung' as const),
                zeichenbereichStart: 0,
                zeichenbereichEnde: 1,
              },
              bezugstext: '§',
            },
          }
        : {}),
    });
    const schluessel = identitaetsSchluessel(live);
    const alt: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      schluessel,
      eigenerKonflikt: mitTextbezug ? 'bezugstextFehltOderUnpassend' : 'pauschalerBezugFehlt',
      zielKonflikte: [],
    };
    expect(
      baueAnzeigeEintrag(alt, new Map([[schluessel, live]]), g, [g])?.ausgangsstelleMehrdeutig,
    ).toBe(true);
    const unpassend = markierungsEintrag({
      ...live,
      ausgangsstelle: normAusgangsstelle(
        ['Art.', bezeichnungAusgangsstelle(live.ausgangsstelle).replace(/^\S+\s+/, '')]
          .filter(Boolean)
          .join(' '),
      ),
    });
    const unpassenderSchluessel = identitaetsSchluessel(unpassend);
    expect(
      baueAnzeigeEintrag(
        { ...alt, schluessel: unpassenderSchluessel },
        new Map([[unpassenderSchluessel, unpassend]]),
        g,
        [g],
      )?.ausgangsstelleMehrdeutig,
    ).toBeUndefined();
    expect(
      baueAnzeigeEintrag(
        alt,
        new Map([[schluessel, live]]),
        gesetz('BGB', [norm('90', '§ 90')]),
        [],
      )?.ausgangsstelleMehrdeutig,
    ).toBeUndefined();
  },
);

it.each([undefined, ['§'], ['Art.']])(
  'zeigt Mehrdeutigkeit einzelner Ziele nur für mehrere tatsächlich passende Kandidaten (%j)',
  (praefix) => {
    const g = gesetz('BGB', [norm('p', '§ 1'), norm('p2', '§ 1')]);
    const ziel: Verweisziel = verweisziel({
      typ: 'zielnorm',
      bezeichnung: praefix ? `${praefix[0]} 1` : '1',

      elementstand: testElementstand(),
      verweistextZeichenbereich: [0, 1],
    });
    const live: MarkierungsEintrag = markierungsEintrag({
      bezug: { typ: 'pauschal' as const, elementstand: testElementstand() },
      typ: 'verweismarkierung',
      ausgangsstelle: normAusgangsstelle('§ 2'),
      verweisinhalt: { verweistext: '1', verweisziele: [ziel] },
    });
    const schluessel = identitaetsSchluessel(live);
    const alt: GeparsterKonfliktEintrag = {
      ...gespeicherteAngaben(live),
      schluessel,
      eigenerKonflikt: undefined,
      zielKonflikte: [{ gesetz: g, typ: 'zielNormFehlt', bezeichnungen: [] }],
    };
    const anzeige = baueAnzeigeEintrag(alt, new Map([[schluessel, live]]), g, [g]);
    expect(anzeige?.zielKonflikte[0]?.bezeichnungenAnzeige[0]?.befund).toBe(
      praefix?.[0] === 'Art.' ? 'fehlt' : 'nichtEindeutig',
    );
  },
);

it('gliedert eigene, Selbst- und Fremdzielkonflikte mit frischen Details; gleichnamige Normgeber bleiben getrennt', () => {
  const eigen = {
    ...gesetz('Test', [norm('p', '§ 1', { titel: 'Neu' }), norm('q', '§ 2')]),
    normgeber: 'de-bund',
  };
  const fremd = { ...gesetz('Test', [norm('p', '§ 1', { titel: 'Land' })]), normgeber: 'de-bw' };
  const z = (
    bezeichnung: string,
    extra: Partial<Extract<Verweisziel, { typ: 'zielnorm' }>> = {},
  ): Verweisziel =>
    zielnormTestdaten({
      bezeichnung: '§ ' + bezeichnung,

      verweistextZeichenbereich: [0, 1],
      elementstand: { textlaenge: 9 },
      ...extra,
    });
  const live: MarkierungsEintrag = markierungsEintrag({
    typ: 'verweismarkierung',
    ausgangsstelle: normAusgangsstelle('§ 1'),

    bezug: { typ: 'pauschal' as const, elementstand: { textlaenge: 9 } },
    verweisinhalt: {
      verweistext: 'Ziele',
      verweisziele: [
        z('1'),
        z('9'),
        z('2', { elementstand: testElementstand() }),
        z('2', { elementstand: undefined }),
        z('1', { gesetz: { kurztitel: 'Test', normgeber: 'de-bw' } }),
      ],
    },
  });
  const schluessel = identitaetsSchluessel(live);
  const bekannt: GeparsterKonfliktEintrag = {
    ...gespeicherteAngaben(live),
    schluessel,
    eigenerKonflikt: 'pauschalerBezugUnpassend',
    zielKonflikte: [
      { gesetz: eigen, typ: 'zielNormFehlt', bezeichnungen: [] },
      { gesetz: fremd, typ: 'zielNormUnpassend', bezeichnungen: [] },
    ],
  };
  const eintrag = baueAnzeigeEintrag(bekannt, new Map([[schluessel, live]]), eigen, [eigen, fremd]);
  expect(eintrag?.eigenerKonflikt).toBe('pauschalerBezugUnpassend');
  expect(eintrag?.zielKonflikte).toHaveLength(2);

  expect(eintrag?.zielKonflikte[0]?.bezeichnungenAnzeige).toEqual([
    { bezeichnung: '§ 9', befund: 'fehlt' },
  ]);
});

it.each([
  ['weggefallen', 'Resttext', 'normWeggefallen'],
  [undefined, 'Amtlicher Titel', 'normHatAmtlichenTitel'],
] as const)(
  'erklärt nichtamtliche Titel fachlich nach Normstatus (%s)',
  (status, titel, erwartet) => {
    const n = norm('p5', '§ 5', {
      status,
      titel,
      absaetze: [{ inhalt: 'Resttext' }] as unknown as NormDarstellung['absaetze'],
    });
    const g = gesetz('BGB', [n]);
    const live = kommentarEintrag('5', {
      ausgangsstelle: normAusgangsstelle('§ 5'),
      ...nichtamtlicherTitelBezug,
    });
    const key = identitaetsSchluessel(live);
    const e = {
      ...gespeicherteAngaben(live),
      schluessel: key,
      eigenerKonflikt: 'bezugstextFehltOderUnpassend' as const,
      zielKonflikte: [],
    };
    expect(baueAnzeigeEintrag(e, new Map([[key, live]]), g, [g])).toMatchObject({
      bezeichnungAnzeige: '§ 5',
      nichtamtlicherTitelGrund: erwartet,
      textpfad: bereichPfad('nichtamtlicherTitel'),
    });
  },
);

it('liefert gespeicherte Präfixe, keine falschen Titelgründe bei Mehrdeutigkeit und keine Gliederungskennzahl', () => {
  for (const doppelt of [false, true]) {
    const g = gesetz('BGB', doppelt ? [norm('p5', '§ 5'), norm('p5b', '§ 5')] : []);
    const live = kommentarEintrag('5', {
      ausgangsstelle: normAusgangsstelle('§ 5'),
      ...nichtamtlicherTitelBezug,
    });
    const key = identitaetsSchluessel(live);
    const e = {
      ...gespeicherteAngaben(live),
      schluessel: key,
      eigenerKonflikt: 'bezugstextFehltOderUnpassend' as const,
      zielKonflikte: [],
    };
    expect(baueAnzeigeEintrag(e, new Map([[key, live]]), g, [g])).toMatchObject({
      bezeichnungAnzeige: '§ 5',
      nichtamtlicherTitelGrund: doppelt ? undefined : 'normNichtImGesetz',
    });
  }
  for (const titel of [undefined, 'Allgemeine Vorschriften'])
    for (const anzahl of [0, 1, 2]) {
      const g = gesetz('BGB');
      for (let i = 0; i < anzahl; i++)
        g.elemente.push({
          typ: 'ueberschrift',
          data: {
            id: `u${i}`,
            xmlId: `u${i}`,
            gliederungskennzahl: '010',
            bezeichnung: 'Erster Teil',
            titel,
            ebene: 1,
          },
        });
      const live = kommentarEintrag('010', { ausgangsstelle: ueberschriftAusgangsstelle('010') });
      const key = identitaetsSchluessel(live);
      const e = {
        ...gespeicherteAngaben(live),
        schluessel: key,
        eigenerKonflikt: 'pauschalerBezugFehlt' as const,
        zielKonflikte: [],
      };
      expect(baueAnzeigeEintrag(e, new Map([[key, live]]), g, [g])?.bezeichnungAnzeige).toBe(
        anzahl === 1 ? (titel ?? 'Erster Teil') : 'Überschrift',
      );
    }
});

it('zeigt Überschriften im gespeicherten Fehlerstand ohne Gliederungskennzahl, mit gespeicherten Angaben', async () => {
  const { erstelleGespeicherteGesetzKonflikte } =
    await import('@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index');
  const gesetzKonflikte = new Map([
    [
      'BGB',
      erstelleGespeicherteGesetzKonflikte({
        gesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
        eintraege: [
          {
            ausgangsstelle: ueberschriftAusgangsstelle('010'),

            markierungstyp: 'kommentar',
            kommentarText: 'Notiz',
            textstelle: {
              pfad: bereichPfad('amtlicherTitel'),
              zeichenbereichStart: 0,
              zeichenbereichEnde: 5,
            },
            bezugstext: 'Titel',
            eigenerKonflikt: 'bezugstextFehltOderUnpassend',
            zielKonflikte: [],
          },
        ],
      }),
    ],
  ]);
  standLaden.mockResolvedValue({ gesetzKonflikte, pruefstatus: 'fehlgeschlagen' });
  ladeEintraege.mockRejectedValue(new Error('Quelle unlesbar'));
  geladeneGesetze.push(gesetz('BGB'));
  const ergebnis = await ladeMarkierungskonflikteFuerAnzeige();
  const e = ergebnis.gesetze[0]!.eintraege[0]!;
  expect(e).toMatchObject({
    ausgangsstelle: ueberschriftAusgangsstelle('010'),
    bezeichnungAnzeige: 'Überschrift',
    bezugstext: 'Titel',
    textpfad: bereichPfad('amtlicherTitel'),
  });
  expect(e.verweistext).toBeUndefined();
  expect(e.nichtamtlicherTitelGrund).toBeUndefined();
});

it.each(['eindeutig', 'umbenannt', 'mehrdeutig', 'doppelte XML-ID'])(
  'ordnet Präambelkonflikt über denselben Auflösungseinstieg zu: %s',
  (fall) => {
    const live = markierungsEintrag({
      typ: 'kommentar',
      ausgangsstelle: { typ: 'norm', bezeichnung: 'Präambel' },
      bezug: { typ: 'pauschal', elementstand: { textlaenge: 999 } },
    });
    const schluessel = identitaetsSchluessel(live);
    const normen = [norm('p', fall === 'umbenannt' ? 'Präambel neu' : 'Präambel')];
    if (fall === 'mehrdeutig' || fall === 'doppelte XML-ID')
      normen.push(
        norm(fall === 'doppelte XML-ID' ? 'p' : 'q', fall === 'mehrdeutig' ? 'Präambel' : '§ 1'),
      );
    const g = gesetz('BGB', normen);
    const angezeigt = baueAnzeigeEintrag(
      {
        ...gespeicherteAngaben(live),
        schluessel,
        eigenerKonflikt: 'pauschalerBezugFehlt',
        zielKonflikte: [],
      },
      new Map([[schluessel, live]]),
      g,
      [g],
    );
    expect(angezeigt?.bezeichnungAnzeige).toBe('Präambel');
    expect(angezeigt?.ausgangsstelleMehrdeutig).toBe(
      fall === 'mehrdeutig' || fall === 'doppelte XML-ID' ? true : undefined,
    );
  },
);
