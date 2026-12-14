// oeffnenVorschlaege.test.ts
// Start- und Fallbackvorschläge sowie Indexbedarfsvertrag über das öffentliche Interface.
import { assert, expect, it } from 'vitest';
import { gesetzMitNormen, normaleNorm } from '@/test/gesetz/gesetzFabriken';
import {
  alsSuchverzeichniseintrag,
  alsSuchverzeichniseintraege,
  DREISSIG_RANGLISTENREFERENZEN,
} from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { ImportindexSucheEintrag } from '@/lib/domain/importindex/importindexSucheEintrag';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  berechneTreffer,
  berechneVorlaeufigeVorschlaege,
  vervollstaendigeVorschlaege,
  type Suchverzeichniseintrag,
  type SucheTreffer,
} from './oeffnen.index';

const gesetz = (kurztitel: string, normgeber = 'de-bund', norm = '433'): GesetzDarstellung => ({
  kurztitel,
  normgeber,
  langtitel: `${kurztitel} lang`,
  hatGliederungsartikel: false,
  elemente: [
    {
      typ: 'norm',
      data: normaleNorm({ id: norm, xmlId: norm, bezeichnung: `§ ${norm}`, absaetze: [] }),
    },
  ],
});
const nebennorm = (kurztitel: string) =>
  gesetzMitNormen(['§ 99', 'Anlage 777'], { kurztitel, normgeber: 'de-bund', langtitel: 'lang' });
const angebot = (kurztitel: string, extra: Partial<ImportindexSucheEintrag> = {}) => ({
  kurztitel,
  langtitel: `${kurztitel} lang`,
  abrufkennung: kurztitel.toLowerCase(),
  ...extra,
});
// Die ersten zehn Gesetze der Gesetzesrangliste (Bund und EU), dazu ein nicht enthaltenes und
// LBO (in der Rangliste nur für BW).
const BUND = ['BGB', 'GG', 'StGB', 'ZPO', 'VwGO', 'StPO', 'HGB', 'VwVfG'];
const index = {
  'de-bund': [...BUND, 'NichtInRangliste', 'LBO'].map((k) => angebot(k)),
  eu: [angebot('EUV', { normgeber: 'eu' }), angebot('AEUV', { normgeber: 'eu' })],
  'de-bw': [],
};
const zeiten = (eintraege: [GesetzDarstellung, number][]) =>
  new Map(eintraege.map(([g, t]) => [gesetzesreferenzSchluessel(g), t]));
const zeile = (t: SucheTreffer) =>
  t.art === 'installiert' ? `inst:${t.gesetzesreferenz.kurztitel}` : `imp:${t.eintrag.kurztitel}`;
const vorschlaege = (
  q: string,
  eintraege: readonly Suchverzeichniseintrag[],
  idx: Parameters<typeof vervollstaendigeVorschlaege>[1] = index,
  optionen: { zeit?: Map<string, number>; aktiv?: GesetzDarstellung; eu?: boolean } = {},
) => {
  const vorlaeufig = berechneVorlaeufigeVorschlaege(
    q,
    eintraege,
    optionen.aktiv ?? null,
    optionen.zeit,
  );
  return {
    vorlaeufig,
    treffer: vervollstaendigeVorschlaege(vorlaeufig, idx, optionen.eu).map(zeile),
  };
};

it('bietet beim leeren Start die Importangebote der Gesetzesrangliste in Rangfolge an', () => {
  const { vorlaeufig, treffer } = vorschlaege('  ', []);
  expect(vorlaeufig).toMatchObject({ installierteTreffer: [], brauchtImportindex: true });
  expect(treffer).toEqual([
    'imp:BGB',
    'imp:GG',
    'imp:StGB',
    'imp:ZPO',
    'imp:VwGO',
    'imp:StPO',
    'imp:HGB',
    'imp:VwVfG',
    'imp:EUV',
    'imp:AEUV',
    // LBO de-bund steht nicht in der Rangliste (nur LBO de-bw); fehlende übersprungen.
  ]);
});

it.each(['§', '§ ', ' §  '])('behandelt „%s“ wie eine leere Eingabe', (q) => {
  const gesetze = [gesetz('ZPO'), gesetz('Eigenes'), gesetz('Gelesen')];
  const eintraege = alsSuchverzeichniseintraege(gesetze);
  const zeit = zeiten([[gesetze[2] ?? gesetz('x'), 3]]);
  const leer = vorschlaege('', eintraege, index, { zeit });
  const paragraph = vorschlaege(q, eintraege, index, { zeit });
  expect(paragraph.vorlaeufig.brauchtImportindex).toBe(leer.vorlaeufig.brauchtImportindex);
  expect(paragraph.vorlaeufig.installierteTreffer).toEqual(leer.vorlaeufig.installierteTreffer);
  expect(paragraph.treffer).toEqual(leer.treffer);
  expect(paragraph.treffer.slice(0, 4)).toEqual([
    'inst:Gelesen',
    'inst:ZPO',
    'inst:Eigenes',
    'imp:BGB',
  ]);
  const voll = alsSuchverzeichniseintraege(Array.from({ length: 30 }, (_, i) => gesetz(`H${i}`)));
  expect(vorschlaege(q, voll).vorlaeufig.brauchtImportindex).toBe(false);
});

it('ordnet alle lesbaren installierten Gesetze vor Importangeboten', () => {
  const nichtInRangliste = gesetz('Eigenes');
  const angezeigt = gesetz('Gelesen');
  const bgb = gesetz('BGB');
  const gesetze = [gesetz('ZPO'), nichtInRangliste, gesetz('GG'), angezeigt, bgb];
  const zeit = zeiten([
    [bgb, 1],
    [angezeigt, 5],
    [nichtInRangliste, 0],
  ]);
  const { treffer } = vorschlaege('', alsSuchverzeichniseintraege(gesetze), index, { zeit });
  expect(treffer).toEqual([
    'inst:Gelesen',
    'inst:BGB',
    'inst:GG',
    'inst:ZPO',
    'inst:Eigenes',
    'imp:StGB',
    'imp:VwGO',
    'imp:StPO',
    'imp:HGB',
    'imp:VwVfG',
    'imp:EUV',
    'imp:AEUV',
  ]);
});

it('unterscheidet gleiche Kurztitel verschiedener Normgeber', () => {
  const lboBund = gesetz('LBO', 'de-bund');
  const idx = { 'de-bund': [], eu: [], 'de-bw': [angebot('LBO')] };
  const { treffer } = vorschlaege('', alsSuchverzeichniseintraege([lboBund]), idx);
  expect(treffer).toEqual(['inst:LBO', 'imp:LBO']);
  const lboBw = gesetz('LBO', 'de-bw');
  expect(vorschlaege('', alsSuchverzeichniseintraege([lboBw]), idx).treffer).toEqual(['inst:LBO']);
});

it('verdrängt Importe bei 30 historischen oder 30 installierten Vorschlägen', () => {
  const viele = Array.from({ length: 35 }, (_, i) => gesetz(`H${i}`));
  const zeit = zeiten(viele.map((g, i) => [g, i + 1]));
  const historisch = vorschlaege('', alsSuchverzeichniseintraege(viele), index, { zeit });
  expect(historisch.vorlaeufig.brauchtImportindex).toBe(false);
  expect(historisch.treffer).toHaveLength(30);
  expect(historisch.treffer[0]).toBe('inst:H34');
  expect(historisch.treffer.every((z) => z.startsWith('inst:'))).toBe(true);

  const rangliste = ['BGB', 'GG', 'StGB', 'ZPO', 'VwGO', 'StPO', 'HGB', 'VwVfG', 'GVG', 'FamFG'];
  const gemischt = [
    ...Array.from({ length: 25 }, (_, i) => gesetz(`H${i}`)),
    ...rangliste.map((k) => gesetz(k)),
  ];
  const zeit2 = zeiten(gemischt.slice(0, 25).map((g, i) => [g, i + 1]));
  const voll = vorschlaege('', alsSuchverzeichniseintraege(gemischt), index, { zeit: zeit2 });
  expect(voll.vorlaeufig.brauchtImportindex).toBe(false);
  expect(voll.treffer).toHaveLength(30);
  expect(voll.treffer.slice(25)).toEqual([
    'inst:BGB',
    'inst:GG',
    'inst:StGB',
    'inst:ZPO',
    'inst:VwGO',
  ]);
});

it('gibt unlesbare Einträge der Rangliste nicht als installiert aus, sondern als Importangebot', () => {
  const gg = alsSuchverzeichniseintrag(gesetz('GG'));
  const unlesbar: Suchverzeichniseintrag = {
    status: 'nicht-lesbar',
    kurztitel: 'BGB',
    normgeber: 'de-bund',
    dateistempel: { groesse: '1', aenderungszeit: '1' },
  };
  const { treffer } = vorschlaege('', [unlesbar, gg]);
  expect(treffer.slice(0, 3)).toEqual(['inst:GG', 'imp:BGB', 'imp:StGB']);
  expect(vorschlaege('777', [unlesbar]).treffer[0]).toBe('imp:BGB');
});

it('wendet den Durchführungsaktfilter auf EU-Referenzen der Rangliste an', () => {
  const idx = {
    ...index,
    'de-bund': [],
    eu: [angebot('DSGVO', { normgeber: 'eu', typ: 'durchfuehrungsverordnung' })],
  };
  expect(vorschlaege('', [], idx).treffer).toEqual([]);
  expect(vorschlaege('', [], idx, { eu: true }).treffer).toEqual(['imp:DSGVO']);
});

it('bietet bei reiner Normeingabe mit installiertem Treffer keine Importe an, auch mit Index', () => {
  for (const g of [gesetz('Eigenes', 'de-bund', '12'), nebennorm('Eigenes')]) {
    const q = g.elemente.length > 1 ? '777' : '12';
    // Nebennormen gelten nur im gemeinten (aktiven) Gesetz als zulässiger Treffer.
    const { vorlaeufig, treffer } = vorschlaege(q, alsSuchverzeichniseintraege([g]), index, {
      aktiv: g,
    });
    expect(vorlaeufig.brauchtImportindex).toBe(false);
    expect(treffer).toEqual(['inst:Eigenes']);
  }
});

it('bietet bei reiner Normeingabe ohne Treffer Importangebote der Rangliste an', () => {
  const eintraege = alsSuchverzeichniseintraege([gesetz('GG'), gesetz('Eigenes')]);
  const { vorlaeufig, treffer } = vorschlaege('99999', eintraege);
  expect(vorlaeufig).toMatchObject({ installierteTreffer: [], brauchtImportindex: true });
  expect(treffer.slice(0, 3)).toEqual(['imp:BGB', 'imp:StGB', 'imp:ZPO']);
  expect(treffer).not.toContain('imp:GG');
  expect(treffer).not.toContain('imp:NichtInRangliste');
  expect(vervollstaendigeVorschlaege(vorlaeufig, null)).toEqual([]);
});

it('liefert bei Gesetzeseingabe passende Importe auch neben installierten Treffern', () => {
  const eintraege = alsSuchverzeichniseintraege([gesetz('GVG')]);
  const { vorlaeufig, treffer } = vorschlaege('433 g', eintraege);
  expect(vorlaeufig.brauchtImportindex).toBe(true);
  expect(vorlaeufig.installierteTreffer.map(zeile)).toEqual(['inst:GVG']);
  expect(treffer[0]).toBe('inst:GVG');
  expect(treffer).toContain('imp:GG');
});

it('behält den Indexbedarf möglicher Zahlentitel trotz installiertem Normtreffer', () => {
  const g = { ...gesetz('Eigenes'), elemente: [] };
  const richtlinie = angebot('2004/38/EG', { normgeber: 'eu' });
  const idx = { ...index, eu: [richtlinie] };
  const { vorlaeufig, treffer } = vorschlaege('2004/38/EG', alsSuchverzeichniseintraege([g]), idx);
  expect(vorlaeufig.brauchtImportindex).toBe(true);
  expect(treffer[0]).toBe('imp:2004/38/EG');
});

it('verwendet das installierte Zwischenresultat beim Eintreffen des Index wieder', () => {
  const eintraege = alsSuchverzeichniseintraege([gesetz('GG')]);
  const leer = berechneVorlaeufigeVorschlaege('', eintraege, null);
  const ohne = vervollstaendigeVorschlaege(leer, null);
  const mit = vervollstaendigeVorschlaege(leer, index);
  expect(ohne[0]).toBe(leer.installierteTreffer[0]);
  expect(mit[0]).toBe(leer.installierteTreffer[0]);
  const norm = berechneVorlaeufigeVorschlaege('433', eintraege, null);
  expect(vervollstaendigeVorschlaege(norm, index)[0]).toBe(norm.installierteTreffer[0]);
});

it('liefert ergänzende Vorschläge nur über den Vorschlagsvertrag', () => {
  const eintraege = alsSuchverzeichniseintraege([gesetz('Eigenes')]);
  expect(berechneTreffer('', eintraege, null, index).map(zeile)).toEqual(['inst:Eigenes']);
  expect(berechneTreffer('99999', eintraege, null, index)).toEqual([]);
});

it('ordnet einen längeren Zahlentitel aus dem Index vor dem vorläufigen Normtreffer', () => {
  const gvg = gesetz('GVG');
  const vorlaeufig = berechneVorlaeufigeVorschlaege(
    '433 GVG',
    alsSuchverzeichniseintraege([gvg]),
    null,
  );
  const zahlentitel = angebot('433 GVG');
  const idx = { 'de-bund': [zahlentitel], 'de-bw': [], eu: [] };

  const vorher = vervollstaendigeVorschlaege(vorlaeufig, null);
  const nachher = vervollstaendigeVorschlaege(vorlaeufig, idx);
  expect(vorher.map(zeile)).toEqual(['inst:GVG']);
  expect(nachher).toEqual([{ art: 'index', eintrag: zahlentitel, quelle: 'de-bund' }, ...vorher]);
  expect(vervollstaendigeVorschlaege(vorlaeufig, null)).toEqual(vorher);
});

it('lässt nach installierten und ausgeblendeten Angeboten die besten 30 sichtbaren nachrücken', () => {
  const installiert = Array.from({ length: 31 }, (_, i) => gesetz(`A${i}`));
  const verdeckt = Array.from({ length: 31 }, (_, i) =>
    angebot(`A EU ${i}`, { typ: 'durchfuehrungsverordnung', langtitel: 'A Stichwort' }),
  );
  const mehrfache = [
    angebot('M', { abrufkennung: 'm2', langtitel: 'M Stichwort' }),
    angebot('M', { abrufkennung: 'm1', langtitel: 'M Stichwort' }),
  ];
  const bw = angebot('M', { langtitel: 'M Stichwort' });
  const folgende = Array.from({ length: 29 }, (_, i) => {
    const k = `Z ${String(i).padStart(2, '0')}`;
    return angebot(k, { langtitel: `${k} Stichwort` });
  });
  const idx = {
    'de-bund': [
      ...folgende.slice().reverse(),
      ...installiert.map((g) => angebot(g.kurztitel, { langtitel: 'A Stichwort' })),
      ...mehrfache,
    ],
    'de-bw': [bw],
    eu: verdeckt,
  };
  const vorlaeufig = berechneVorlaeufigeVorschlaege(
    'stichwort',
    alsSuchverzeichniseintraege(installiert),
    null,
  );
  expect(vervollstaendigeVorschlaege(vorlaeufig, idx)).toEqual([
    ...mehrfache.map((eintrag) => ({ art: 'index', quelle: 'de-bund', eintrag })),
    { art: 'index', quelle: 'de-bw', eintrag: bw },
    ...folgende.slice(0, 27).map((eintrag) => ({ art: 'index', quelle: 'de-bund', eintrag })),
  ]);
});

it.each(['', '§', '99999'])('ordnet frühere Anzeigen in den Ranglistenangeboten für %j', (q) => {
  const aktiv = gesetz('ZPO');
  const bestand = alsSuchverzeichniseintraege([aktiv, aktiv]);
  const zeit = zeiten([
    [gesetz('VwVfG'), 5],
    [gesetz('StGB'), 2],
    [gesetz('HGB'), 2],
  ]);
  const { treffer } = vorschlaege(q, bestand, index, { zeit });
  expect(treffer).toEqual([
    ...(q === '99999' ? [] : ['inst:ZPO']),
    'imp:VwVfG',
    'imp:StGB',
    'imp:HGB',
    'imp:BGB',
    'imp:GG',
    'imp:VwGO',
    'imp:StPO',
    'imp:EUV',
    'imp:AEUV',
  ]);
});

it('liefert für BGB auf dem Gerät das genaue StGB-Angebot, sobald dessen Index vorliegt', () => {
  const bgb = { ...gesetz('BGB'), langtitel: 'Bürgerliches Gesetzbuch' };
  const { vorlaeufig, treffer } = vorschlaege('stgb', alsSuchverzeichniseintraege([bgb]));
  expect(vorlaeufig.brauchtImportindex).toBe(true);
  expect(vorlaeufig.installierteTreffer).toEqual([]);
  expect(treffer).toEqual(['imp:StGB']);
});

it.each(['stgb', '433 stgb'])('priorisiert bei %j vor der gemeinsamen Trefferobergrenze', (q) => {
  const gesetze = Array.from({ length: 31 }, (_, i) =>
    gesetz(`StGB ${String(i).padStart(2, '0')}`),
  );
  const eintraege = alsSuchverzeichniseintraege(gesetze);
  const zuletztAngezeigt = gesetze[30];
  assert(zuletztAngezeigt);
  const zeit = zeiten([[zuletztAngezeigt, 1]]);
  const { vorlaeufig, treffer } = vorschlaege(q, eintraege, index, { zeit });
  expect(vorlaeufig.installierteTreffer.map(zeile)).toEqual([
    'inst:StGB 30',
    ...gesetze.slice(0, 29).map((g) => `inst:${g.kurztitel}`),
  ]);
  expect(treffer).toEqual([
    'imp:StGB',
    'inst:StGB 30',
    ...gesetze.slice(0, 28).map((g) => `inst:${g.kurztitel}`),
  ]);
  expect(treffer).toEqual(berechneTreffer(q, eintraege, null, index, false, zeit).map(zeile));
});

it.each(['', '99999'])(
  'wendet bei %j die Ranglistenobergrenze nach der Anzeigepriorität an',
  (q) => {
    const referenzen = [...DREISSIG_RANGLISTENREFERENZEN, gesetz('StVG')];
    const idx = {
      'de-bund': referenzen
        .filter((r) => r.normgeber === 'de-bund')
        .map((r) => angebot(r.kurztitel)),
      'de-bw': referenzen.filter((r) => r.normgeber === 'de-bw').map((r) => angebot(r.kurztitel)),
      eu: referenzen.filter((r) => r.normgeber === 'eu').map((r) => angebot(r.kurztitel)),
    };
    const { treffer } = vorschlaege(q, [], idx, { zeit: zeiten([[gesetz('StVG'), 2]]) });
    expect(treffer).toHaveLength(30);
    expect(treffer[0]).toBe('imp:StVG');
    expect(treffer).not.toContain('imp:FamFG');
  },
);
