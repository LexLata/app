// oeffnenSuchnamen.test.ts
// Namensauflösung über die öffentliche Gesetzes- und Normsuche.
import { expect, it } from 'vitest';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { berechneTreffer } from './oeffnen.index';

const angebot = (kurztitel: string, abrufkennung = kurztitel) => ({
  kurztitel,
  langtitel: 'Langtitel',
  abrufkennung,
});

it.each([
  ['  1GG ', 'GG'],
  ['433 bGB', 'BGB'],
  ['Art. 229 § 3 EGBGB', 'EGBGB'],
  ['§ 1 A\u0308G', 'ÄG'],
  ['e1 dsgvo', 'DSGVO'],
  ['e1', 'e1'],
  [' 2004/38/EG ', '2004/38/EG'],
])('erkennt %j als exakten Importnamen %j', (eingabe, name) => {
  const treffer = berechneTreffer(eingabe, [], null, {
    'de-bund': [angebot(name)],
    'de-bw': [],
    eu: [],
  });
  expect(treffer).toEqual([{ art: 'index', eintrag: angebot(name), quelle: 'de-bund' }]);
});

it.each(['XGG', '3312004/38/EG', 'eXDSGVO'])(
  'behandelt %j ohne zulässige Namensgrenze nicht als exakten Treffer',
  (eingabe) => {
    expect(
      berechneTreffer(eingabe, [], null, {
        'de-bund': [angebot('GG'), angebot('2004/38/EG'), angebot('DSGVO')],
        'de-bw': [],
        eu: [],
      }),
    ).toEqual([]);
  },
);

it('wertet die Originallänge aus und behält bei gleicher Länge den ersten Suchnamen', () => {
  const einzel = { ...angebot('Einzel', 'einzel'), alternativen: ['ÄG', 'A\u0308G', 'a\u0308g'] };
  const gleichnamig = { ...angebot('Gleichnamig', 'gleich'), alternativen: ['a\u0308g'] };
  const index = {
    'de-bund': [angebot('ÄG')],
    'de-bw': [],
    eu: [einzel, gleichnamig],
  };
  expect(berechneTreffer('  ÄG  ', [], null, index)).toEqual([
    { art: 'index', eintrag: einzel, quelle: 'eu', gefundenUeber: 'A\u0308G' },
    { art: 'index', eintrag: gleichnamig, quelle: 'eu', gefundenUeber: 'a\u0308g' },
    { art: 'index', eintrag: angebot('ÄG'), quelle: 'de-bund' },
  ]);
});

it('behält bei gleichem Suchnamen unter anderem den abgeleiteten EU-Kurztitel', () => {
  const eintrag = { ...angebot('DSGVO'), abgeleiteterKurztitel: 'VO 2016/679' };
  const alternativ = { ...angebot('Anderes Gesetz'), alternativen: ['VO 2016/679'] };
  expect(
    berechneTreffer('1 VO 2016/679', [], null, {
      'de-bund': [],
      'de-bw': [],
      eu: [eintrag, alternativ],
    }),
  ).toEqual([
    { art: 'index', eintrag, quelle: 'eu' },
    { art: 'index', eintrag: alternativ, quelle: 'eu', gefundenUeber: 'VO 2016/679' },
  ]);
});

it('berücksichtigt den längeren Namen eines sichtbaren installierten EU-Gesetzes', () => {
  const lang = {
    ...angebot('DSGVO'),
    alternativen: ['2 TAG'],
    typ: 'durchfuehrungsverordnung',
  };
  const kurz = { ...angebot('Kurz'), alternativen: ['TAG'] };
  const index = { 'de-bund': [], 'de-bw': [], eu: [kurz, lang] };
  const installiert = alsSuchverzeichniseintraege([
    gesetzMitNormen(['Art. 1'], { kurztitel: 'DSGVO', normgeber: 'eu' }),
  ]);
  expect(berechneTreffer('1 2 TAG', installiert, null, index)).toEqual([
    { art: 'index', eintrag: kurz, quelle: 'eu', gefundenUeber: 'TAG' },
  ]);
  expect(berechneTreffer('1 2 TAG', installiert, null, index, true)).toEqual([
    expect.objectContaining({ art: 'installiert', gefundenUeber: '2 TAG' }),
  ]);
});

it('lässt einen längeren Namen auch bei unterdrücktem Importangebot die Namensauflösung bestimmen', () => {
  const lang = {
    ...angebot('EMRK'),
    normgeber: 'europarat',
    alternativen: ['2 TAG'],
  };
  const kurz = { ...angebot('Kurz'), alternativen: ['TAG'] };
  const index = { 'de-bund': [], 'de-bw': [], eu: [kurz, lang] };
  const installiert = alsSuchverzeichniseintraege([
    gesetzMitNormen(['Art. 1'], { kurztitel: 'EMRK', normgeber: 'europarat' }),
  ]);
  expect(berechneTreffer('1 2 TAG', [], null, index)).toEqual([
    { art: 'index', eintrag: lang, quelle: 'eu', gefundenUeber: '2 TAG' },
  ]);
  expect(berechneTreffer('1 2 TAG', installiert, null, index)).toEqual([]);
});

it('behält den kürzeren Originalnamen eines über den Langtitel zulässigen Importangebots', () => {
  const laengererName = { ...angebot('Lang'), alternativen: ['2 TAG'] };
  const teiltreffer = {
    ...angebot('Kurz'),
    langtitel: 'Verordnung TAG',
    alternativen: ['TAG'],
  };
  const index = { 'de-bund': [], 'de-bw': [], eu: [teiltreffer, laengererName] };
  expect(berechneTreffer('1 2 TAG', [], null, index)).toEqual([
    { art: 'index', eintrag: laengererName, quelle: 'eu', gefundenUeber: '2 TAG' },
    { art: 'index', eintrag: teiltreffer, quelle: 'eu', gefundenUeber: 'TAG' },
  ]);
});

it('behält den kürzeren Originalnamen eines installierten EG-Treffers ohne eigenen Anzeigehinweis', () => {
  const laengererName = { ...angebot('Lang'), alternativen: ['2 TAGeg'] };
  const egTreffer = { ...angebot('EG2 TAG'), alternativen: ['TAGeg'] };
  const index = { 'de-bund': [], 'de-bw': [], eu: [egTreffer, laengererName] };
  const installiert = alsSuchverzeichniseintraege([
    gesetzMitNormen(['Art. 1', 'Art. 2'], { kurztitel: 'EG2 TAG', normgeber: 'eu' }),
  ]);
  expect(berechneTreffer('1 2 TAGeg', installiert, null, index)).toEqual([
    { art: 'index', eintrag: laengererName, quelle: 'eu', gefundenUeber: '2 TAGeg' },
    expect.objectContaining({
      art: 'installiert',
      gefundenUeber: 'TAGeg',
      norm: expect.objectContaining({ bezeichnung: 'Art. 1' }),
    }),
  ]);
});

it.each(['EGBGB', 'BGBEG'])(
  'ordnet den tatsächlich exakten Namen vor der installierten EG-Variante und Teiltreffern ein (%s)',
  (eingabe) => {
    const andererName = eingabe === 'EGBGB' ? 'BGBEG' : 'EGBGB';
    const exakt = angebot(eingabe);
    const installiert = alsSuchverzeichniseintraege([
      gesetzMitNormen(['§ 3'], { kurztitel: andererName, normgeber: 'de-bund' }),
    ]);
    const teiltreffer = angebot(eingabe + ' Zusatz');
    const index = { 'de-bund': [teiltreffer, exakt, angebot(andererName)], 'de-bw': [], eu: [] };
    const treffer = berechneTreffer(eingabe.toLowerCase(), installiert, null, index);
    expect(treffer).toEqual([
      { art: 'index', eintrag: exakt, quelle: 'de-bund' },
      expect.objectContaining({
        art: 'installiert',
        gesetzesreferenz: { kurztitel: andererName, normgeber: 'de-bund' },
      }),
      { art: 'index', eintrag: teiltreffer, quelle: 'de-bund' },
    ]);
  },
);

it('erhält bei der EG-Zuordnung zulässige Namensgrenzen und Nebennormen', () => {
  const g = gesetzMitNormen(['§ 3', 'Anlage 3'], { kurztitel: 'EGBGB', normgeber: 'de-bund' });
  const installiert = alsSuchverzeichniseintraege([g]);
  const normbezeichnungen = (text: string) =>
    berechneTreffer(text, installiert, null, null).map((t) =>
      t.art === 'installiert' ? t.norm?.bezeichnung : undefined,
    );
  expect(normbezeichnungen('3BGBEG')).toEqual(['§ 3', 'Anlage 3']);
  expect(normbezeichnungen('3BGBEGX')).toEqual([]);
  expect(normbezeichnungen('3 XBGBEG')).toEqual([]);
});

it('behält innerhalb der EG-Varianten die Originallänge und die Reihenfolge der Suchnamen', () => {
  const kurz = angebot('EGÄG');
  const eu = {
    ...angebot('Anderes Gesetz'),
    alternativen: ['EGÄG', 'EGA\u0308G', 'egA\u0308G'],
  };
  const index = { 'de-bund': [kurz], 'de-bw': [], eu: [eu] };
  expect(berechneTreffer('ÄGEG', [], null, index)).toEqual([
    expect.objectContaining({ art: 'index', eintrag: eu, gefundenUeber: 'EGA\u0308G' }),
    expect.objectContaining({ art: 'index', eintrag: kurz }),
  ]);
});

it('behandelt EG als gewöhnlichen Namen und erweitert die EU-Sichtbarkeit nicht', () => {
  const eu = { ...angebot('EGBGB'), typ: 'durchfuehrungsverordnung' };
  const index = { 'de-bund': [angebot('EG')], 'de-bw': [], eu: [eu] };
  expect(berechneTreffer('eg', [], null, index)).toEqual([
    { art: 'index', eintrag: angebot('EG'), quelle: 'de-bund' },
  ]);
  expect(berechneTreffer('bGbEg', [], null, index)).toEqual([]);
  expect(berechneTreffer('EGBGB', [], null, index)).toEqual([
    { art: 'index', eintrag: eu, quelle: 'eu' },
  ]);
  expect(berechneTreffer('bGbEg', [], null, index, true)).toEqual([
    expect.objectContaining({ art: 'index', eintrag: eu }),
  ]);
});

it.each(['EGBGB', 'BGBEG'])(
  'findet beide Schreibweisen für den einzigen Hauptkurztitel %s',
  (name) => {
    const eintrag = angebot(name, 'bgbeg');
    const index = { 'de-bund': [eintrag], 'de-bw': [], eu: [] };
    const installiert = alsSuchverzeichniseintraege([
      gesetzMitNormen(['§ 3'], { kurztitel: name, normgeber: 'de-bund' }),
    ]);
    for (const eingabe of ['egbgb', 'BgBeG']) {
      expect(berechneTreffer(eingabe, [], null, index)).toEqual([
        expect.objectContaining({ art: 'index', eintrag }),
      ]);
      expect(berechneTreffer(eingabe, installiert, null, index)).toEqual([
        expect.objectContaining({
          art: 'installiert',
          gesetzesreferenz: { kurztitel: name, normgeber: 'de-bund' },
        }),
      ]);
    }
  },
);

it('liefert ein Importangebot nur einmal, wenn Originalname und EG-Variante passen', () => {
  const eintrag = { ...angebot('EGBGB'), alternativen: ['BGBEG'] };
  const index = { 'de-bund': [], 'de-bw': [], eu: [eintrag] };
  expect(berechneTreffer('BGBEG', [], null, index)).toEqual([
    { art: 'index', eintrag, quelle: 'eu', gefundenUeber: 'BGBEG' },
  ]);
  expect(berechneTreffer('EGBGB', [], null, index)).toEqual([
    { art: 'index', eintrag, quelle: 'eu' },
  ]);
});
