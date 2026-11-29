// Vorschauangaben der Konfliktdatei: Rundlauf, Schema, Gleichheit von
// Vollprüfung und selektiven Prüfungen sowie unveränderte Konfliktsignatur.
import { describe, expect, it } from 'vitest';
import { pruefeSchema } from '@/../scripts/pruefungen/fachlogik/schema/schema-hilfe';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, NormDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzKonflikte } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import {
  identitaetsSchluessel,
  pruefeMarkierungenEinesGesetzes,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import { gesetzDarstellung, normDarstellung } from '@/test/gesetz/gesetzFabriken';
import { normtextPfad } from '@/test/gesetz/textpfadFabrik';
import {
  erwaegungsgrundAusgangsstelle,
  normAusgangsstelle,
  ueberschriftAusgangsstelle,
} from '@/test/markierungen/ausgangsstelleFabrik';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { zielnormTestdaten } from '@/test/markierungen/verweiszielFabrik';
import {
  aktualisiereEinzelneMarkierung,
  aktualisiereZielkonflikte,
  baueMarkierungskonflikteXML,
  erstelleGespeicherteGesetzKonflikte,
  liesMarkierungskonflikteXML,
  type GespeicherteGesetzKonflikte,
} from './markierungs-xml.index';

function vorhanden<T>(wert: T | null | undefined): T {
  if (wert === null || wert === undefined) throw new Error('Wert fehlt');
  return wert;
}

const BGB = { kurztitel: 'BGB', normgeber: 'de-bund' };
const POLG_BW = { kurztitel: 'PolG', normgeber: 'de-bw' };
const POLG_BY = { kurztitel: 'PolG', normgeber: 'de-by' };
const STGB = { kurztitel: 'StGB', normgeber: 'de-bund' };

function datei(...bloecke: GespeicherteGesetzKonflikte[]): string {
  return baueMarkierungskonflikteXML({
    gesetzKonflikte: new Map(bloecke.map((b) => [gesetzesreferenzSchluessel(b.gesetz), b])),
    pruefstatus: 'aktuell',
  });
}

const PFLICHTFAELLE = new Set([
  'fehlender Bezugstext',
  'fehlender Verweistext',
  'leerer Normkonflikt',
  'aktuell zusammen mit mehrdeutig',
]);

// ---------------------------------------------------------------------------
// P2-A1: Rundlauf und Schema
// ---------------------------------------------------------------------------

const textstelle = {
  pfad: normtextPfad({ absatz: '(1)' }),
  zeichenbereichStart: 2,
  zeichenbereichEnde: 9,
};

const ALLE_ANGABEN: GesetzKonflikte = {
  gesetz: BGB,
  eintraege: [
    {
      eigenerKonflikt: 'bezugstextFehltOderUnpassend',
      zielKonflikte: [],
      ausgangsstelle: normAusgangsstelle('§6'),
      ausgangsstelleAktuell: '§ 6 „Kauf“ & <neu>',
      markierungstyp: 'unterstreichung',
      textstelle,
      bezugstext: 'Durch den „Kaufvertrag“ & <so> "q" \'a\'',
    },
    {
      eigenerKonflikt: 'bezugstextFehltOderUnpassend',
      zielKonflikte: [],
      ausgangsstelle: normAusgangsstelle('§ 7'),
      ausgangsstelleMehrdeutig: true,
      markierungstyp: 'hervorhebung',
      textstelle,
      bezugstext: 'Text',
    },
    {
      eigenerKonflikt: 'pauschalerBezugUnpassend',
      zielKonflikte: [],
      ausgangsstelle: ueberschriftAusgangsstelle('001002'),
      ausgangsstelleAktuell: 'Allgemeine Vorschriften',
      markierungstyp: 'kommentar',
      kommentarText: 'Voraussetzungen beachten.',
    },
    {
      eigenerKonflikt: 'pauschalerBezugFehlt',
      zielKonflikte: [],
      ausgangsstelle: ueberschriftAusgangsstelle('001003'),
      markierungstyp: 'kommentar',
      kommentarText: 'Nicht aufgelöst',
    },
    {
      eigenerKonflikt: 'pauschalerBezugFehlt',
      zielKonflikte: [],
      ausgangsstelle: ueberschriftAusgangsstelle('001004'),
      ausgangsstelleMehrdeutig: true,
      markierungstyp: 'kommentar',
      kommentarText: 'Mehrdeutig',
    },
    {
      eigenerKonflikt: 'pauschalerBezugFehlt',
      zielKonflikte: [],
      ausgangsstelle: erwaegungsgrundAusgangsstelle('E25'),
      markierungstyp: 'kommentar',
      kommentarText: 'Erwägung',
    },
    {
      eigenerKonflikt: undefined,
      zielKonflikte: [
        {
          gesetz: POLG_BW,
          typ: 'zielNormUnpassend',
          bezeichnungen: [{ bezeichnung: '§ 7', befund: 'unpassend' }],
        },
        {
          gesetz: POLG_BW,
          typ: 'zielNormFehlt',
          bezeichnungen: [
            { bezeichnung: '§ 8', befund: 'fehlt' },
            { bezeichnung: '§ 9', befund: 'nichtEindeutig' },
          ],
        },
        { gesetz: POLG_BY, typ: 'zielGesetzFehlt', bezeichnungen: [] },
      ],
      ausgangsstelle: normAusgangsstelle('Art. 229 § 3'),
      markierungstyp: 'verweismarkierung',
      textstelle: { ...textstelle, zeichenbereichStart: 20, zeichenbereichEnde: 30 },
      bezugstext: '§§ 7, 8, 9 PolG',
      verweistext: '§§ 7, 8, 9 PolG (BW), § 1 PolG (BY)',
    },
  ],
};

const ERWARTETER_BLOCK = [
  '    <gesetz kurztitel="BGB" normgeber="de-bund">',
  '        <kommentar>',
  '            <konflikt typ="pauschaler-bezug-unpassend"/>',
  '            <gliederungskennzahl aktuell="Allgemeine Vorschriften">001002</gliederungskennzahl>',
  '            <kommentartext>Voraussetzungen beachten.</kommentartext>',
  '        </kommentar>',
  '        <kommentar>',
  '            <konflikt typ="pauschaler-bezug-fehlt"/>',
  '            <gliederungskennzahl>001003</gliederungskennzahl>',
  '            <kommentartext>Nicht aufgelöst</kommentartext>',
  '        </kommentar>',
  '        <kommentar>',
  '            <konflikt typ="pauschaler-bezug-fehlt"/>',
  '            <gliederungskennzahl mehrdeutig="true">001004</gliederungskennzahl>',
  '            <kommentartext>Mehrdeutig</kommentartext>',
  '        </kommentar>',
];

describe('P2-A1: Vorschauangaben im Rundlauf', () => {
  const gespeichert = erstelleGespeicherteGesetzKonflikte(ALLE_ANGABEN);
  const xml = datei(gespeichert);

  it('schreibt alle Vorschauangaben in vereinbarter Form und Reihenfolge', () => {
    expect(xml).toContain(ERWARTETER_BLOCK.join('\n'));
    expect(xml).toContain(
      [
        '        <unterstreichung>',
        '            <konflikt typ="bezugstext-fehlt-oder-unpassend"/>',
        '            <bezeichnung aktuell="§ 6 „Kauf“ &amp; &lt;neu&gt;">§6</bezeichnung>',
      ].join('\n'),
    );
    expect(xml).toContain(
      '            <bezugstext>Durch den „Kaufvertrag“ &amp; &lt;so&gt; &quot;q&quot; &apos;a&apos;</bezugstext>\n        </unterstreichung>',
    );
    expect(xml).toContain('<bezeichnung mehrdeutig="true">§ 7</bezeichnung>');
    expect(xml).toContain(
      '<kommentar>\n            <konflikt typ="pauschaler-bezug-fehlt"/>\n            <bezeichnung>E25</bezeichnung>\n            <kommentartext>Erwägung</kommentartext>\n        </kommentar>',
    );
    expect(xml).toContain(
      [
        '        <verweismarkierung>',
        '            <konflikt typ="ziel-norm-unpassend" gesetz="PolG" normgeber="de-bw">',
        '                <bezeichnung>§ 7</bezeichnung>',
        '            </konflikt>',
        '            <konflikt typ="ziel-norm-fehlt" gesetz="PolG" normgeber="de-bw">',
        '                <bezeichnung>§ 8</bezeichnung>',
        '                <bezeichnung mehrdeutig="true">§ 9</bezeichnung>',
        '            </konflikt>',
        '            <konflikt typ="ziel-gesetz-fehlt" gesetz="PolG" normgeber="de-by"/>',
        '            <bezeichnung>Art. 229 § 3</bezeichnung>',
      ].join('\n'),
    );
    expect(xml).toMatch(
      /<\/textstelle>\n\s*<bezugstext>§§ 7, 8, 9 PolG<\/bezugstext>\n\s*<verweistext>§§ 7, 8, 9 PolG \(BW\), § 1 PolG \(BY\)<\/verweistext>\n\s*<\/verweismarkierung>/,
    );
  });

  it('liest alle Angaben verlustfrei zurück, ohne die Identität zu ändern', () => {
    const [gelesen] = liesMarkierungskonflikteXML(xml).gesetzKonflikte.values();
    const ohneSchluessel = vorhanden(gelesen).eintraege.map(
      ({ schluessel: _s, bereich: _b, ...rest }) => rest,
    );
    const erwartet = ALLE_ANGABEN.eintraege.map((e) => ({
      ...e,
      zielKonflikte: e.zielKonflikte.map((z) =>
        z.typ === 'zielGesetzFehlt' ? { ...z, bezeichnungen: [] } : z,
      ),
    }));
    expect(ohneSchluessel).toHaveLength(erwartet.length);
    expect(ohneSchluessel).toEqual(expect.arrayContaining(erwartet));
    // Gleiche Identität wie ohne Vorschauangaben.
    const ohneVorschau = erstelleGespeicherteGesetzKonflikte({
      ...ALLE_ANGABEN,
      eintraege: ALLE_ANGABEN.eintraege.map(
        ({ ausgangsstelleAktuell: _a, ausgangsstelleMehrdeutig: _m, ...e }) => ({
          ...e,
          bezugstext: e.bezugstext === undefined ? undefined : 'anders',
        }),
      ),
    });
    expect(
      vorhanden(gelesen)
        .eintraege.map((e) => e.schluessel)
        .sort(),
    ).toEqual(ohneVorschau.eintraege.map((e) => e.schluessel).sort());
  });

  it('besteht das Relax-NG-Schema', { timeout: 30_000 }, async () => {
    const ergebnis = await pruefeSchema('markierungskonflikte', xml);
    expect(ergebnis.valid, JSON.stringify(ergebnis)).toBe(true);
  });

  it.each([
    ['fehlender Bezugstext', (x: string) => x.replace(/<bezugstext>Text<\/bezugstext>/, '')],
    ['fehlender Verweistext', (x: string) => x.replace(/<verweistext>[^<]*<\/verweistext>/, '')],
    [
      'leerer Normkonflikt',
      (x: string) =>
        x.replace(
          /(<konflikt typ="ziel-norm-unpassend"[^>]*>)\s*<bezeichnung>§ 7<\/bezeichnung>\s*/,
          '$1',
        ),
    ],
    [
      'aktuell zusammen mit mehrdeutig',
      (x: string) =>
        x.replace(
          '<bezeichnung mehrdeutig="true">§ 7',
          '<bezeichnung mehrdeutig="true" aktuell="§ 7">§ 7',
        ),
    ],
    [
      'Bezeichnung im fehlenden Zielgesetz',
      (x: string) =>
        x.replace(
          '<konflikt typ="ziel-gesetz-fehlt" gesetz="PolG" normgeber="de-by"/>',
          '<konflikt typ="ziel-gesetz-fehlt" gesetz="PolG" normgeber="de-by"><bezeichnung>§ 1</bezeichnung></konflikt>',
        ),
    ],
    [
      'mehrdeutig an veränderter Zielnorm',
      (x: string) =>
        x.replace(
          /(<konflikt typ="ziel-norm-unpassend"[^>]*>\s*)<bezeichnung>/,
          '$1<bezeichnung mehrdeutig="true">',
        ),
    ],
    [
      'Kommentartext bei textbezogenem Kommentar',
      (x: string) =>
        x.replace(
          '<bezugstext>Text</bezugstext>',
          '<bezugstext>Text</bezugstext><kommentartext>X</kommentartext>',
        ),
    ],
  ] as const)(
    'Schema und Leser weisen %s zurück',
    { timeout: 30_000 },
    async (_fall, veraendere) => {
      const falsch = veraendere(xml);
      expect(falsch).not.toBe(xml);
      expect((await pruefeSchema('markierungskonflikte', falsch)).valid).toBe(false);
      const [gelesen] = liesMarkierungskonflikteXML(falsch).gesetzKonflikte.values();
      // Fehlende Pflichtangaben und unzulässige Kombinationen verwirft auch der Leser;
      // überzählige Angaben liest er tolerant, das Schema lehnt sie ab.
      if (PFLICHTFAELLE.has(_fall))
        expect(vorhanden(gelesen).eintraege.length).toBeLessThan(ALLE_ANGABEN.eintraege.length);
    },
  );
});

// ---------------------------------------------------------------------------
// P2-A2/A3/A4: Vollprüfung und selektive Prüfungen
// ---------------------------------------------------------------------------

let id = 0;
function norm(bezeichnung: string, laenge = 3, xmlId = `n${++id}`): NormDarstellung {
  return normDarstellung({
    id: `id${++id}`,
    xmlId,
    bezeichnung,
    absaetze: [
      {
        id: `a${id}`,
        bezeichnung: '(1)',
        saetze: [{ id: `s${id}`, zahl: 1, text: 'x'.repeat(laenge), eintraege: [] }],
      },
    ],
  });
}
function gesetz(
  ref: { kurztitel: string; normgeber: string },
  normen: NormDarstellung[],
): GesetzDarstellung {
  return gesetzDarstellung({
    ...ref,
    langtitel: ref.kurztitel,
    hatGliederungsartikel: false,
    elemente: normen.map((data) => ({ typ: 'norm' as const, data })),
  });
}
const ziel = (g: typeof BGB, bezeichnung: string) =>
  zielnormTestdaten({ gesetz: g, bezeichnung, elementstand: { textlaenge: 3 } });

/** Verweis auf PolG (BW) §§ 7–9 und StGB §§ 1, 2 mit textbezogener Ausgangsstelle. */
function verweis(bezugstext = 'Siehe'): MarkierungsEintrag {
  return markierungsEintrag({
    typ: 'verweismarkierung',
    ausgangsstelle: normAusgangsstelle('§ 1'),
    bezug: {
      typ: 'bezugstext',
      textstelle: {
        pfad: normtextPfad({ absatz: '(1)' }),
        zeichenbereichStart: 0,
        zeichenbereichEnde: 3,
      },
      bezugstext,
    },
    verweisinhalt: {
      verweistext: '§§ 7, 8, 9 PolG, §§ 1, 2 StGB',
      verweisziele: [
        ziel(POLG_BW, '§ 7'),
        ziel(POLG_BW, '§ 8'),
        ziel(POLG_BW, '§ 9'),
        ziel(STGB, '§ 1'),
        ziel(STGB, '§ 2'),
      ],
    },
  });
}

const bgb = gesetz(BGB, [norm('§ 1')]);
const vollpruefung = (
  eintraege: MarkierungsEintrag[],
  alle: GesetzDarstellung[],
): GespeicherteGesetzKonflikte =>
  erstelleGespeicherteGesetzKonflikte(
    pruefeMarkierungenEinesGesetzes(BGB, bgb, eintraege, alle, new Set()),
  );

describe('P2-A3: Vollprüfung gleich Folge selektiver Prüfungen', () => {
  // Ausgang: PolG § 7 verändert, § 8 fehlt; StGB § 2 verändert.
  const polg1 = gesetz(POLG_BW, [norm('§ 7', 5), norm('§ 9')]);
  const stgb1 = gesetz(STGB, [norm('§ 1'), norm('§ 2', 5)]);
  // Danach: PolG § 7 passt, § 9 verändert, § 8 fehlt weiter (gleiche Konfliktarten).
  const polg2 = gesetz(POLG_BW, [norm('§ 7'), norm('§ 9', 5)]);
  // Danach: StGB § 1 verändert und § 2 fehlt.
  const stgb2 = gesetz(STGB, [norm('§ 1', 5)]);

  it('liefert nach wiederholten Zieländerungen dieselbe Datei wie eine Vollprüfung', () => {
    const live = [verweis()];
    const start = vollpruefung(live, [bgb, polg1, stgb1]);
    expect(datei(start)).toContain(
      [
        '            <konflikt typ="ziel-norm-unpassend" gesetz="PolG" normgeber="de-bw">',
        '                <bezeichnung>§ 7</bezeichnung>',
        '            </konflikt>',
        '            <konflikt typ="ziel-norm-fehlt" gesetz="PolG" normgeber="de-bw">',
        '                <bezeichnung>§ 8</bezeichnung>',
        '            </konflikt>',
        '            <konflikt typ="ziel-norm-unpassend" gesetz="StGB" normgeber="de-bund">',
        '                <bezeichnung>§ 2</bezeichnung>',
        '            </konflikt>',
      ].join('\n'),
    );

    const nachPolg = vorhanden(
      aktualisiereZielkonflikte(
        start,
        live,
        bgb,
        [bgb, polg2, stgb1],
        new Set([gesetzesreferenzSchluessel(POLG_BW)]),
      ),
    );
    expect(datei(nachPolg)).toBe(datei(vollpruefung(live, [bgb, polg2, stgb1])));
    // Gleiche Konfliktart, andere Zielnorm: in der Vorschau sichtbar.
    expect(datei(nachPolg)).toContain(
      '<konflikt typ="ziel-norm-unpassend" gesetz="PolG" normgeber="de-bw">\n                <bezeichnung>§ 9</bezeichnung>',
    );

    const nachStgb = vorhanden(
      aktualisiereZielkonflikte(
        nachPolg,
        live,
        bgb,
        [bgb, polg2, stgb2],
        new Set([gesetzesreferenzSchluessel(STGB)]),
      ),
    );
    const erwartet = datei(vollpruefung(live, [bgb, polg2, stgb2]));
    expect(datei(nachStgb)).toBe(erwartet);
    // Reihenfolge: Zielgesetze wie im Verweis, je Gesetz veränderte vor fehlenden Normen.
    const typen = [...erwartet.matchAll(/<konflikt typ="([^"]+)" gesetz="([^"]+)"/g)].map(
      ([, typ, g]) => `${g}:${typ}`,
    );
    expect(typen).toEqual([
      'PolG:ziel-norm-unpassend',
      'PolG:ziel-norm-fehlt',
      'StGB:ziel-norm-unpassend',
      'StGB:ziel-norm-fehlt',
    ]);

    // Erneute Änderung am ersten Zielgesetz behält die Reihenfolge.
    const wieder = vorhanden(
      aktualisiereZielkonflikte(
        nachStgb,
        live,
        bgb,
        [bgb, polg1, stgb2],
        new Set([gesetzesreferenzSchluessel(POLG_BW)]),
      ),
    );
    expect(datei(wieder)).toBe(datei(vollpruefung(live, [bgb, polg1, stgb2])));
  });

  it('macht eine geänderte Text- oder Verweisangabe bei gleicher Konfliktart sichtbar', () => {
    const alle = [bgb, polg1, stgb1];
    const vorher = vollpruefung([verweis('Siehe')], alle);
    const geaendert = verweis('Neu');
    expect(identitaetsSchluessel(geaendert)).toBe(identitaetsSchluessel(verweis('Siehe')));
    const nachher = vorhanden(
      aktualisiereEinzelneMarkierung(
        vorher,
        BGB,
        identitaetsSchluessel(geaendert),
        [geaendert],
        bgb,
        alle,
        new Set(),
        false,
      ),
    );
    expect(datei(nachher)).toBe(datei(vollpruefung([geaendert], alle)));
    expect(datei(nachher)).toContain('<bezugstext>Neu</bezugstext>');
  });

  it('übernimmt die Vorschau ungeprüfter Einträge unverändert', () => {
    const anderer = markierungsEintrag({
      typ: 'kommentar',
      ausgangsstelle: normAusgangsstelle('§ 99'),
      kommentarText: 'Bleibt',
      bezug: { typ: 'pauschal', elementstand: { textlaenge: 1 } },
    });
    const alle = [bgb, polg1, stgb1];
    const vorher = vollpruefung([verweis(), anderer], alle);
    const block = (x: string) => vorhanden(x.match(/<kommentar>[\s\S]*?<\/kommentar>/))[0];
    // Das ungeprüfte BGB-Gesetz bekäme jetzt eine abweichende Auflösung;
    // der gespeicherte Eintrag bleibt dennoch wörtlich erhalten.
    const bgbNeu = gesetz(BGB, [norm('§ 1'), norm('§ 99'), norm('§ 99')]);
    const nachher = vorhanden(
      aktualisiereZielkonflikte(
        vorher,
        [verweis(), anderer],
        bgbNeu,
        [bgbNeu, polg2, stgb1],
        new Set([gesetzesreferenzSchluessel(POLG_BW)]),
      ),
    );
    expect(block(datei(nachher))).toBe(block(datei(vorher)));
  });
});

describe('P2-A4: Vorschauänderung bei gleicher Konfliktsignatur', () => {
  it('ergänzt eine neu betroffene Zielnorm im bestehenden Konflikt', () => {
    const live = [verweis()];
    const vorher = vollpruefung(live, [
      bgb,
      gesetz(POLG_BW, [norm('§ 7'), norm('§ 9')]),
      gesetz(STGB, [norm('§ 1'), norm('§ 2')]),
    ]);
    const polgOhne9 = gesetz(POLG_BW, [norm('§ 7')]);
    const nachher = vorhanden(
      aktualisiereZielkonflikte(
        vorher,
        live,
        bgb,
        [bgb, polgOhne9, gesetz(STGB, [norm('§ 1'), norm('§ 2')])],
        new Set([gesetzesreferenzSchluessel(POLG_BW)]),
      ),
    );
    expect(datei(vorher)).toContain('<bezeichnung>§ 8</bezeichnung>\n            </konflikt>');
    expect(datei(nachher)).toContain(
      '<bezeichnung>§ 8</bezeichnung>\n                <bezeichnung>§ 9</bezeichnung>\n            </konflikt>',
    );
    // Konfliktarten und Zielgesetze bleiben gleich (Signatur siehe Entscheidungstest).
    const arten = (x: string) => [...x.matchAll(/<konflikt typ="[^"]+"[^>]*>/g)].map(([k]) => k);
    expect(arten(datei(nachher))).toEqual(arten(datei(vorher)));
  });
});
