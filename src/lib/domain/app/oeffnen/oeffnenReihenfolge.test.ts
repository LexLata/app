import {
  alsSuchverzeichniseintraege,
  suchtrefferKopfangaben,
} from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// oeffnenReihenfolge.test.ts
// Anzeigeordnung über den öffentlichen Suchvertrag.
import { assert, expect, it } from 'vitest';
import { normaleNorm, gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  berechneTreffer,
  bereiteInstallierteOeffnenSuchdatenVor,
  berechneVorlaeufigeVorschlaege,
  brauchtImportindexPruefung,
  vervollstaendigeVorschlaege,
} from './oeffnen.index';
import type { Suchverzeichniseintrag } from './suchbestand/suchverzeichnis';
const gesetz = (kurztitel: string, normgeber = 'de-bund'): GesetzDarstellung => ({
  kurztitel,
  normgeber,
  langtitel: kurztitel === 'ZPO' ? 'Zivilprozessordnung' : kurztitel,
  hatGliederungsartikel: false,
  elemente: [
    {
      typ: 'norm',
      data: normaleNorm({ id: '433', xmlId: '433', bezeichnung: '§ 433', absaetze: [] }),
    },
  ],
});
const gesetze = ['GG', 'GVG', 'GmbHG', 'StGB', 'ZVG', 'ZPO'].map((k) => gesetz(k));
const zeiten = (eintraege: [string, number][]) =>
  new Map(eintraege.map(([k, t]) => [gesetzesreferenzSchluessel(gesetz(k)), t]));
const zeitpunkte = zeiten([
  ['ZVG', 3],
  ['StGB', 2],
  ['GG', 1],
  ['ZPO', 4],
]);
const namen = (
  q: string,
  liste = gesetze,
  aktiv: GesetzDarstellung | null = null,
  zeit = zeitpunkte,
) =>
  berechneTreffer(q, alsSuchverzeichniseintraege(liste), aktiv, null, false, zeit).map((t) =>
    t.art === 'installiert' ? t.gesetzesreferenz.kurztitel : 'Import',
  );
it('erhält die Titelstufen und ordnet innerhalb jeder Stufe nach Anzeige', () => {
  expect(namen('g')).toEqual(['GG', 'GmbHG', 'GVG', 'ZVG', 'StGB', 'ZPO']);
  expect(
    namen(
      'g',
      gesetze,
      null,
      zeiten([
        ['GVG', 5],
        ['GG', 1],
      ]),
    ),
  ).toEqual(['GVG', 'GG', 'GmbHG', 'StGB', 'ZVG', 'ZPO']);
});
it('ordnet leere Eingabe und Paragraph ohne Zahl mit stabilen unbesuchten Gesetzen', () => {
  for (const q of ['', '§']) expect(namen(q)).toEqual(['ZPO', 'ZVG', 'StGB', 'GG', 'GVG', 'GmbHG']);
});
it.each(['', '   ', '§'])(
  'zeigt bei %j höchstens 30 Gesetze, zuletzt angezeigte zuerst und übrige in Listenreihenfolge',
  (q) => {
    const liste = Array.from({ length: 35 }, (_, i) => gesetz(`G${i + 1}`));
    const zeit = zeiten([
      ['G35', 3],
      ['G33', 2],
      ['G31', 1],
    ]);
    expect(namen(q, liste, liste[29], zeit)).toEqual([
      'G35',
      'G33',
      'G31',
      ...Array.from({ length: 27 }, (_, i) => `G${i + 1}`),
    ]);
  },
);
it('ordnet namensgleiche und exakte Treffer vor Normgebervorrang und jüngeren Teiltreffern', () => {
  const bund = gesetz('StGB');
  const bw = gesetz('StGB', 'de-bw');
  const teil = gesetz('StGBEG');
  const suche = (zeit: Map<string, number>, q = 'stgb') =>
    berechneTreffer(q, alsSuchverzeichniseintraege([bund, bw, teil]), null, null, false, zeit);
  expect(suche(new Map())[0]).toMatchObject(suchtrefferKopfangaben(bund));
  expect(
    suche(
      new Map([
        [gesetzesreferenzSchluessel(bw), 1],
        [gesetzesreferenzSchluessel(teil), 3],
      ]),
    ),
  ).toMatchObject([
    suchtrefferKopfangaben(bw),
    suchtrefferKopfangaben(bund),
    suchtrefferKopfangaben(teil),
  ]);
  expect(
    suche(
      new Map([
        [gesetzesreferenzSchluessel(bw), 1],
        [gesetzesreferenzSchluessel(bund), 2],
      ]),
    )[0],
  ).toMatchObject(suchtrefferKopfangaben(bund));
  expect(suche(new Map([[gesetzesreferenzSchluessel(bw), 1]]), 'st')[0]).toMatchObject({
    ...suchtrefferKopfangaben(bw),
  });
});
it('erhält ohne Zeitpunkte alle bisherigen Ergebnisse und lässt Importangebote unbeeinflusst', () => {
  const index = {
    'de-bund': [{ kurztitel: 'GZ', langtitel: 'Gesetz', abrufkennung: 'gz' }],
    'de-bw': [],
    eu: [],
  };
  for (const q of ['', '§', '433', 'g', 'stgb']) {
    expect(
      berechneTreffer(q, alsSuchverzeichniseintraege(gesetze), null, index, false, new Map()),
    ).toEqual(berechneTreffer(q, alsSuchverzeichniseintraege(gesetze), null, index));
    const unbekannt = zeiten([
      ['GZ', 100],
      ['NichtInstalliert', 101],
    ]);
    expect(
      berechneTreffer(q, alsSuchverzeichniseintraege(gesetze), null, index, false, unbekannt),
    ).toEqual(berechneTreffer(q, alsSuchverzeichniseintraege(gesetze), null, index));
  }
});
it('berücksichtigt die Anzeigeordnung vor der Kürzung auf 30 Treffer', () => {
  const liste = Array.from({ length: 40 }, (_, i) => gesetz(`G${String(i).padStart(2, '0')}`));
  const treffer = namen('g', liste, null, zeiten([['G39', 1]]));
  expect(treffer).toHaveLength(30);
  expect(treffer[0]).toBe('G39');
});

it('erhält Alternativname und Anzeigeordnung für zusammenhängende Gesetzesgruppen', () => {
  const mitNormen = (kurztitel: string) =>
    gesetzMitNormen(['Anlage 1', '§ 1'], { kurztitel, langtitel: kurztitel, normgeber: 'eu' });
  const a = mitNormen('A');
  const b = mitNormen('B');
  const index = {
    'de-bund': [],
    'de-bw': [],
    eu: [a, b].map((g) => ({
      kurztitel: g.kurztitel,
      langtitel: g.langtitel,
      abrufkennung: g.kurztitel,
      alternativen: ['Baunormen'],
    })),
  };
  for (const [zeitA, zeitB, reihenfolge] of [
    [1, 2, ['B', 'A']],
    [2, 1, ['A', 'B']],
    [1, 1, ['A', 'B']],
  ] as const) {
    const zeiten = new Map([
      [gesetzesreferenzSchluessel(a), zeitA],
      [gesetzesreferenzSchluessel(b), zeitB],
    ]);
    const treffer = berechneTreffer(
      '1 Baunormen',
      alsSuchverzeichniseintraege([a, b]),
      null,
      index,
      false,
      zeiten,
    );
    expect(
      treffer.map((t) =>
        t.art === 'installiert'
          ? [t.gesetzesreferenz.kurztitel, t.norm?.bezeichnung, t.gefundenUeber]
          : null,
      ),
    ).toEqual(
      reihenfolge.flatMap((k) => [
        [k, '§ 1', 'Baunormen'],
        [k, 'Anlage 1', 'Baunormen'],
      ]),
    );
  }
  expect(
    berechneTreffer('1 Baunormen', alsSuchverzeichniseintraege([a, b]), null, index).map((t) =>
      t.art === 'installiert' ? t.gesetzesreferenz.kurztitel : null,
    ),
  ).toEqual(['A', 'A', 'B', 'B']);
});

type Index = Parameters<typeof berechneTreffer>[3];
const angebot = (kurztitel: string, normgeber = 'de-bund') => ({
  kurztitel,
  langtitel: `Titel ${kurztitel}`,
  abrufkennung: kurztitel.toLowerCase(),
  normgeber,
});
const ranglistenIndex = {
  'de-bund': ['GZzz', 'GBO', 'GAbc', 'GewO', 'GVG', 'VGabc'].map((k) => angebot(k)),
  'de-bw': [angebot('LBO', 'de-bw'), angebot('GemO', 'de-bw')],
  eu: [],
};
const mitRangliste = (
  q: string,
  installiert: GesetzDarstellung[] = [],
  index: NonNullable<Index> = ranglistenIndex,
) =>
  berechneTreffer(q, alsSuchverzeichniseintraege(installiert), null, index).map((t) =>
    t.art === 'installiert'
      ? `installiert:${t.gesetzesreferenz.kurztitel}`
      : `${t.eintrag.kurztitel}/${t.eintrag.normgeber ?? t.quelle}`,
  );

it('ordnet Importangebote gleicher Relevanzstufe nach Gesetzesrangliste, übrige danach alphabetisch', () => {
  expect(mitRangliste('g')).toEqual([
    'GVG/de-bund',
    'GemO/de-bw',
    'GewO/de-bund',
    'GBO/de-bund',
    'GAbc/de-bund',
    'GZzz/de-bund',
    'VGabc/de-bund',
  ]);
});

it.each(['g', 'gbo', '433'])(
  'liefert in der gemeinsamen Suche und in den Öffnen-Oberflächen dieselben Treffer für %s',
  (q) => {
    const eintraege = alsSuchverzeichniseintraege(gesetze);
    const aktiv = gesetze[0] ?? null;
    const vorlaeufig = berechneVorlaeufigeVorschlaege(q, eintraege, aktiv, zeitpunkte);
    expect(vervollstaendigeVorschlaege(vorlaeufig, ranglistenIndex)).toEqual(
      berechneTreffer(q, eintraege, aktiv, ranglistenIndex, false, zeitpunkte),
    );
  },
);

it('stellt ein exaktes Importangebot vor höherrangige Angebote', () => {
  expect(mitRangliste('gbo')[0]).toBe('GBO/de-bund');
});

it('lässt eine höhere Relevanzstufe die Gesetzesrangliste schlagen', () => {
  expect(mitRangliste('vg')).toEqual(['VGabc/de-bund', 'GVG/de-bund']);
});

it('ändert die installierte Titelreihenfolge nicht und stellt Installierte vor übrige Angebote', () => {
  const installiert = ['GZzz', 'GBOEG'].map((k) => gesetz(k));
  expect(mitRangliste('g', installiert)).toEqual([
    'installiert:GBOEG',
    'installiert:GZzz',
    'GVG/de-bund',
    'GemO/de-bw',
    'GewO/de-bund',
    'GBO/de-bund',
    'GAbc/de-bund',
    'VGabc/de-bund',
  ]);
});

it('stellt ein exaktes Importangebot vor einen installierten Teiltreffer', () => {
  expect(mitRangliste('gbo', [gesetz('GBOEG')])).toEqual(['GBO/de-bund', 'installiert:GBOEG']);
});

it('behält die exakte Normgeberregel bei namensgleichen Angeboten', () => {
  const index = { ...ranglistenIndex, 'de-bund': [angebot('LBO')] };
  expect(mitRangliste('lbo', [], index)).toEqual(['LBO/de-bund', 'LBO/de-bw']);
});

const normsuche = (
  q: string,
  liste: readonly GesetzDarstellung[],
  aktiv: GesetzDarstellung | null,
  zeit: Map<string, number>,
  eintraege: readonly Suchverzeichniseintrag[] = alsSuchverzeichniseintraege(liste),
  index: Index = null,
) =>
  berechneTreffer(q, eintraege, aktiv, index, false, zeit).map((t) =>
    t.art === 'installiert' ? t.gesetzesreferenz.kurztitel : `Import:${t.eintrag.kurztitel}`,
  );

it('sucht reine Normeingaben im aktiven, dann zuletzt angezeigten, dann übrigen Gesetzen', () => {
  const [, , , stgb, , zpo] = gesetze;
  assert(stgb && zpo);
  const zeit = zeiten([
    ['ZPO', 4],
    ['ZVG', 3],
  ]);
  expect(normsuche('433', gesetze, stgb, zeit)).toEqual([
    'StGB',
    'ZPO',
    'ZVG',
    'GG',
    'GVG',
    'GmbHG',
  ]);
  // Aktives Gesetz mit jüngstem Anzeigezeitpunkt erscheint nur einmal.
  expect(normsuche('433', gesetze, zpo, zeit)).toEqual([
    'ZPO',
    'ZVG',
    'GG',
    'GVG',
    'GmbHG',
    'StGB',
  ]);
  expect(normsuche('433', gesetze, null, zeit)).toEqual([
    'ZPO',
    'ZVG',
    'GG',
    'GVG',
    'GmbHG',
    'StGB',
  ]);
  const leer = { ...gesetz('Leer'), elemente: [] };
  expect(normsuche('433', [leer, ...gesetze], leer, zeit)).toEqual([
    'ZPO',
    'ZVG',
    'GG',
    'GVG',
    'GmbHG',
    'StGB',
  ]);
});

it('überspringt unlesbare Einträge und beendet die reine Normsuche nach 30 priorisierten Treffern', () => {
  const liste = Array.from({ length: 40 }, (_, i) => gesetz(`G${i + 1}`));
  const eintraege = alsSuchverzeichniseintraege(liste);
  const gelesen = new Set<string>();
  const beobachtet: Suchverzeichniseintrag[] = eintraege.map((e, i) =>
    i === 1
      ? {
          status: 'nicht-lesbar',
          kurztitel: e.kurztitel,
          normgeber: e.normgeber,
          dateistempel: e.dateistempel,
        }
      : new Proxy(e, {
          get(ziel, schluessel, empfaenger): unknown {
            if (schluessel === 'normen') gelesen.add(e.kurztitel);
            return Reflect.get(ziel, schluessel, empfaenger);
          },
        }),
  );
  const zeit = zeiten([['G40', 1]]);
  const erwartet = [
    'G5',
    'G40',
    ...Array.from({ length: 31 }, (_, i) => `G${i + 1}`).filter((k) => k !== 'G2' && k !== 'G5'),
  ].slice(0, 30);
  expect(normsuche('433', liste, liste[4] ?? null, zeit, beobachtet)).toEqual(erwartet);
  expect(gelesen.has('G2')).toBe(false);
  expect(gelesen.has('G31')).toBe(false);
});

it('behält bei potentiellem Zahlentitel Indexbedarf und Namensvorrang trotz installiertem Normtreffer', () => {
  const titel = '2004/38/EG';
  const normgesetz: GesetzDarstellung = {
    ...gesetz('GG'),
    elemente: [
      {
        typ: 'norm',
        data: normaleNorm({ id: titel, xmlId: titel, bezeichnung: `§ ${titel}`, absaetze: [] }),
      },
    ],
  };
  const index = {
    'de-bund': [],
    'de-bw': [],
    eu: [{ kurztitel: titel, langtitel: 'Freizügigkeitsrichtlinie', abrufkennung: 'celex' }],
  };
  expect(brauchtImportindexPruefung(titel)).toBe(true);
  const kalt = normsuche(titel, [normgesetz], normgesetz, new Map());
  const warm = normsuche(titel, [normgesetz], normgesetz, new Map(), undefined, index);
  expect(warm[0]).toBe(`Import:${titel}`);
  expect(kalt).not.toContain(`Import:${titel}`);
});

it('bewahrt deutsche Kollation und stabile Gleichstände', () => {
  const index = {
    'de-bund': [
      { ...angebot('EUVz'), abrufkennung: 'z' },
      { ...angebot('EUVä\u00AD'), abrufkennung: 'erst' },
      { ...angebot('EUVä'), abrufkennung: 'zweit' },
    ],
    'de-bw': [angebot('EUVä', 'de-bw')],
    eu: [angebot('EUVä', 'eu')],
  };
  expect(mitRangliste('euv', [], index)).toEqual([
    'EUVä/eu',
    'EUVä\u00AD/de-bund',
    'EUVä/de-bund',
    'EUVä/de-bw',
    'EUVz/de-bund',
  ]);
});

it('verwendet in einem großen Suchverzeichnis statische Titel und dynamische Anzeigeprioritäten', () => {
  const bund = gesetz('BGB');
  const land = gesetz('BGB', 'de-bw');
  const bgh = { ...gesetz('BGH'), langtitel: 'Besonderer Gerichts-Hof' };
  const weitere = Array.from({ length: 1_997 }, (_, i) =>
    gesetzMitNormen(['§ 1'], { kurztitel: `G${i + 1}`, langtitel: 'Allgemeines Recht' }),
  );
  const eintraege = alsSuchverzeichniseintraege([bund, land, bgh, ...weitere]);
  const letzter = eintraege.at(-1);
  assert(letzter?.status === 'in-ordnung');
  let titelzugriffe = 0;
  Object.defineProperty(letzter, 'langtitel', {
    get: () => {
      titelzugriffe++;
      return 'Allgemeines Recht';
    },
  });
  bereiteInstallierteOeffnenSuchdatenVor(eintraege);
  const baurecht = { kurztitel: 'BauGB', langtitel: 'Baugesetzbuch', abrufkennung: 'baugb' };
  const doppeltesAngebot = {
    kurztitel: 'BGB',
    langtitel: 'Bürgerliches Gesetzbuch',
    abrufkennung: 'bgb',
  };
  const index = { 'de-bund': [doppeltesAngebot, baurecht], 'de-bw': [], eu: [] };
  const suche = (text: string, aktiv: GesetzDarstellung | null, neu?: GesetzDarstellung) =>
    berechneTreffer(
      text,
      eintraege,
      aktiv,
      index,
      false,
      neu ? new Map([[gesetzesreferenzSchluessel(neu), 5]]) : undefined,
    ).map((t) =>
      t.art === 'installiert'
        ? [t.gesetzesreferenz.kurztitel, t.gesetzesreferenz.normgeber, t.norm?.xmlId]
        : [t.eintrag.kurztitel, t.quelle, 'Importangebot'],
    );
  expect(suche('b', null)).toEqual([
    ['BGB', 'de-bund', undefined],
    ['BGB', 'de-bw', undefined],
    ['BGH', 'de-bund', undefined],
    ['BauGB', 'de-bund', 'Importangebot'],
  ]);
  expect(suche('433 bgb', null, land)).toEqual([
    ['BGB', 'de-bw', '433'],
    ['BGB', 'de-bund', '433'],
  ]);
  expect(suche('433', land, bgh)).toEqual([
    ['BGB', 'de-bw', '433'],
    ['BGH', 'de-bund', '433'],
    ['BGB', 'de-bund', '433'],
  ]);
  expect(suche('gerichts-hof', null)).toEqual([['BGH', 'de-bund', undefined]]);
  expect(suche('zzzxxyynirgends', null)).toEqual([]);
  expect(titelzugriffe).toBe(1);
  bereiteInstallierteOeffnenSuchdatenVor(eintraege.slice(1));
  expect(titelzugriffe).toBe(2);
});
