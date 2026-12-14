import { describe, expect, it } from 'vitest';
import { erwaegungsgrund } from '@/test/gesetz/gesetzFabriken';
import {
  erstimportFassungsmangel,
  erstimportFassungsmangelMeldung,
  erstimportRangfolge,
  waehleErstimportFassung,
  erfuelltFassungswunsch,
  installierteEuFassung,
  waehleEuFassung,
  type EuFassungsblockade,
  type EuFassungsstand,
} from './euFassungswahl';
import type { EuFassung } from './euFassungsvertrag';

const original: EuFassungsstand = { fassung: 'original' };
const rein = (stichtag: string): EuFassungsstand => ({ fassung: 'konsolidiert', stichtag });
const kombiniert = (stichtag: string): EuFassungsstand => ({
  fassung: 'konsolidiert-mit-erwaegungsgruenden',
  stichtag,
});

describe('waehleEuFassung – gewünschte Fassung installiert', () => {
  it('aktualisiert nur die gewünschte Fassungsart', () => {
    expect(waehleEuFassung(original, 'original', [rein('2025-01-01'), original])).toEqual({
      art: 'gleicheFassung',
      angebot: original,
    });
  });

  it('verschlechtert bei fehlenden Erwägungsgründen nicht auf die reine Konsolidierung', () => {
    expect(
      waehleEuFassung(kombiniert('2025-01-01'), 'konsolidiert-mit-erwaegungsgruenden', [
        rein('2025-01-01'),
        original,
      ]),
    ).toEqual({ art: 'keine', grund: 'keinAngebot' });
  });

  it('meldet eine nachweisbar neuere reine Konsolidierung als Blockade', () => {
    expect(
      waehleEuFassung(kombiniert('2025-01-01'), 'konsolidiert-mit-erwaegungsgruenden', [
        rein('2025-03-01'),
      ]),
    ).toEqual({ art: 'keine', grund: 'keinAngebot', blockade: { stichtag: '2025-03-01' } });
  });

  it('übernimmt ein älteres, aber gegenüber dem lokalen Stand verbesserndes kombiniertes Angebot', () => {
    const angebot = kombiniert('2025-02-01');
    expect(
      waehleEuFassung(kombiniert('2025-01-01'), 'konsolidiert-mit-erwaegungsgruenden', [
        angebot,
        rein('2025-03-01'),
      ]),
    ).toEqual({ art: 'gleicheFassung', angebot, blockade: { stichtag: '2025-03-01' } });
  });

  it('meldet auch bei weiter angebotener alter Kombination die neuere reine Konsolidierung', () => {
    const angebot = kombiniert('2025-01-01');
    expect(
      waehleEuFassung(angebot, 'konsolidiert-mit-erwaegungsgruenden', [
        angebot,
        rein('2025-02-01'),
      ]),
    ).toEqual({ art: 'gleicheFassung', angebot, blockade: { stichtag: '2025-02-01' } });
  });

  it('ohne nachweisbar neueren Stichtag keine Blockade', () => {
    const angebot = kombiniert('2025-02-01');
    expect(
      waehleEuFassung(kombiniert('2025-01-01'), 'konsolidiert-mit-erwaegungsgruenden', [
        angebot,
        rein('2025-02-01'),
      ]),
    ).toEqual({ art: 'gleicheFassung', angebot });
    expect(
      waehleEuFassung(
        { fassung: 'konsolidiert-mit-erwaegungsgruenden' },
        'konsolidiert-mit-erwaegungsgruenden',
        [rein('2025-02-01')],
      ),
    ).toEqual({ art: 'keine', grund: 'keinAngebot' });
  });

  it('übernimmt ohne Fassungswechsel keine ältere Konsolidierung', () => {
    expect(waehleEuFassung(rein('2025-02-01'), 'konsolidiert', [rein('2025-01-01')])).toEqual({
      art: 'keine',
      grund: 'aelterStichtag',
    });
  });
});

describe('waehleEuFassung – andere Fassung installiert', () => {
  it('bevorzugt die gewünschte Fassung auch mit älterem Stichtag', () => {
    const angebot = kombiniert('2024-01-01');
    expect(
      waehleEuFassung(rein('2025-01-01'), 'konsolidiert-mit-erwaegungsgruenden', [
        rein('2025-06-01'),
        angebot,
      ]),
    ).toEqual({ art: 'wechsel', angebot });
    expect(waehleEuFassung(rein('2025-01-01'), 'original', [original])).toEqual({
      art: 'wechsel',
      angebot: original,
    });
  });

  it('aktualisiert sonst nur eine nicht ältere Fassung der installierten Art', () => {
    const angebot = rein('2025-06-01');
    expect(waehleEuFassung(rein('2025-01-01'), 'original', [angebot])).toEqual({
      art: 'gleicheFassung',
      angebot,
    });
    expect(waehleEuFassung(original, 'konsolidiert', [kombiniert('2025-01-01')])).toEqual({
      art: 'keine',
      grund: 'keinAngebot',
    });
  });

  it('ohne erkennbare installierte Fassung nur die gewünschte übernehmen', () => {
    expect(waehleEuFassung(undefined, 'original', [rein('2025-01-01')])).toEqual({
      art: 'keine',
      grund: 'keinAngebot',
    });
    expect(waehleEuFassung(undefined, 'original', [original])).toEqual({
      art: 'wechsel',
      angebot: original,
    });
  });
});

describe('P1-A3: Konsolidierung mit enthaltenen Erwägungsgründen bei Wunsch „konsolidiert“', () => {
  const installiert = (erwaegungsgruendeErgaenzt?: true) =>
    installierteEuFassung({
      fassung: { art: 'konsolidiert', stichtag: '2025-01-01', erwaegungsgruendeErgaenzt },
      elemente: [{ typ: 'norm', data: erwaegungsgrund() }],
    });
  const angebote = [rein('2025-01-01'), kombiniert('2025-01-01')];

  it('erfüllt den Wunsch: kein Wechsel, Abgleich gegen das Angebot „konsolidiert“', () => {
    const stand = installiert();
    expect(stand && erfuelltFassungswunsch(stand, 'konsolidiert')).toBe(true);
    const wahl = waehleEuFassung(stand, 'konsolidiert', angebote);
    expect(wahl).toEqual({ art: 'gleicheFassung', angebot: rein('2025-01-01') });
    // Wiederholter Abgleich mit unverändertem Bestand führt zur selben Wahl.
    expect(waehleEuFassung(installiert(), 'konsolidiert', angebote)).toEqual(wahl);
  });

  it('wechselt bei ergänzter Kombination weiterhin zur reinen Konsolidierung', () => {
    const stand = installiert(true);
    expect(stand && erfuelltFassungswunsch(stand, 'konsolidiert')).toBe(false);
    expect(waehleEuFassung(stand, 'konsolidiert', angebote)).toEqual({
      art: 'wechsel',
      angebot: rein('2025-01-01'),
    });
  });

  it('Kombination unbekannter Herkunft erfüllt den Wunsch nicht', () => {
    expect(erfuelltFassungswunsch(kombiniert('2025-01-01'), 'konsolidiert')).toBe(false);
  });
});

const KE = 'konsolidiert-mit-erwaegungsgruenden' as const;

describe('P1-A1: Fachmatrix Wahl und Fassungsblockade', () => {
  type Fall = [
    string,
    EuFassungsstand | undefined,
    EuFassung,
    EuFassungsstand[],
    ReturnType<typeof waehleEuFassung>,
  ];
  const originalBlockade = (stichtag: string): EuFassungsblockade => ({
    stichtag,
    originaltext: true,
  });
  // Erwartungen nach der Tabelle der gemeinsamen Grundlagen (Installiert | Gewünscht | Angebot).
  const faelle: Fall[] = [
    [
      'O | O | O und K',
      original,
      'original',
      [original, rein('2026-01-01')],
      { art: 'gleicheFassung', angebot: original },
    ],
    [
      'O | KE | O und K',
      original,
      KE,
      [original, rein('2026-01-01')],
      { art: 'gleicheFassung', angebot: original, blockade: originalBlockade('2026-01-01') },
    ],
    [
      'O | KE | nur K',
      original,
      KE,
      [rein('2026-01-01')],
      { art: 'keine', grund: 'keinAngebot', blockade: originalBlockade('2026-01-01') },
    ],
    ['O | KE | nur O', original, KE, [original], { art: 'gleicheFassung', angebot: original }],
    [
      'O | KE | KE',
      original,
      KE,
      [kombiniert('2024-01-01')],
      { art: 'wechsel', angebot: kombiniert('2024-01-01') },
    ],
    [
      'K 2025 | KE | K 2026',
      rein('2025-01-01'),
      KE,
      [rein('2026-01-01')],
      { art: 'gleicheFassung', angebot: rein('2026-01-01') },
    ],
    [
      'K 2025 | KE | K 2025',
      rein('2025-01-01'),
      KE,
      [rein('2025-01-01')],
      { art: 'gleicheFassung', angebot: rein('2025-01-01') },
    ],
    [
      'KE 2025 | KE | K 2026',
      kombiniert('2025-01-01'),
      KE,
      [rein('2026-01-01')],
      { art: 'keine', grund: 'keinAngebot', blockade: { stichtag: '2026-01-01' } },
    ],
    [
      'KE 2025 | KE | K 2025',
      kombiniert('2025-01-01'),
      KE,
      [rein('2025-01-01')],
      { art: 'keine', grund: 'keinAngebot' },
    ],
    [
      'KE 2025 | KE | K 2024',
      kombiniert('2025-01-01'),
      KE,
      [rein('2024-01-01')],
      { art: 'keine', grund: 'keinAngebot' },
    ],
    [
      'KE 2025 | KE | KE 2024',
      kombiniert('2025-01-01'),
      KE,
      [kombiniert('2024-01-01')],
      { art: 'keine', grund: 'aelterStichtag' },
    ],
    [
      'KE 2025 | KE | KE 2025 und K 2026',
      kombiniert('2025-01-01'),
      KE,
      [kombiniert('2025-01-01'), rein('2026-01-01')],
      {
        art: 'gleicheFassung',
        angebot: kombiniert('2025-01-01'),
        blockade: { stichtag: '2026-01-01' },
      },
    ],
    [
      'KE 2025 | KE | KE 2026 und K 2026',
      kombiniert('2025-01-01'),
      KE,
      [kombiniert('2026-01-01'), rein('2026-01-01')],
      { art: 'gleicheFassung', angebot: kombiniert('2026-01-01') },
    ],
    ['O | KE | kein Angebot', original, KE, [], { art: 'keine', grund: 'keinAngebot' }],
    [
      'KE | KE | kein Angebot',
      kombiniert('2025-01-01'),
      KE,
      [],
      { art: 'keine', grund: 'keinAngebot' },
    ],
    [
      'unbekannt | KE | nur K',
      undefined,
      KE,
      [rein('2026-01-01')],
      { art: 'keine', grund: 'keinAngebot' },
    ],
  ];

  it.each(faelle)('%s', (_fall, installiert, gewuenscht, angebote, erwartet) => {
    expect(waehleEuFassung(installiert, gewuenscht, angebote)).toEqual(erwartet);
  });

  it('kein Hinweis bei Wunsch Originaltext oder reiner Konsolidierung', () => {
    expect(waehleEuFassung(original, 'original', [rein('2026-01-01')])).toEqual({
      art: 'keine',
      grund: 'keinAngebot',
    });
    expect(waehleEuFassung(kombiniert('2025-01-01'), 'konsolidiert', [rein('2026-01-01')])).toEqual(
      { art: 'wechsel', angebot: rein('2026-01-01') },
    );
  });

  it('Originaltext: kein Datumsvergleich, ohne Stichtag der Konsolidierung keine Blockade', () => {
    expect(waehleEuFassung(original, KE, [{ fassung: 'konsolidiert' }])).toEqual({
      art: 'keine',
      grund: 'keinAngebot',
    });
    expect(waehleEuFassung(original, KE, [rein('1990-01-01')])).toMatchObject({
      blockade: originalBlockade('1990-01-01'),
    });
  });

  it('unbekannte Stichtage: kein Vergleich, keine Behauptung einer neueren Fassung', () => {
    expect(waehleEuFassung({ fassung: KE }, KE, [{ fassung: KE }, rein('2026-01-01')])).toEqual({
      art: 'gleicheFassung',
      angebot: { fassung: KE },
    });
    expect(waehleEuFassung(kombiniert('2025-01-01'), KE, [{ fassung: KE }])).toEqual({
      art: 'gleicheFassung',
      angebot: { fassung: KE },
    });
  });

  it('ausdrücklich gewünschter Wechsel zu älterer Fassung ohne Blockade', () => {
    expect(
      waehleEuFassung(rein('2026-01-01'), KE, [kombiniert('2020-01-01'), rein('2026-02-01')]),
    ).toEqual({ art: 'wechsel', angebot: kombiniert('2020-01-01') });
  });

  it('eigene Erwägungsgründe erfüllen „konsolidiert“, ergänzte nicht', () => {
    const eigene = { ...kombiniert('2025-01-01'), erwaegungsgruendeErgaenzt: false };
    const ergaenzte = { ...kombiniert('2025-01-01'), erwaegungsgruendeErgaenzt: true };
    expect(waehleEuFassung(eigene, 'konsolidiert', [rein('2026-01-01')])).toEqual({
      art: 'gleicheFassung',
      angebot: rein('2026-01-01'),
    });
    expect(waehleEuFassung(ergaenzte, 'konsolidiert', [rein('2026-01-01')])).toEqual({
      art: 'wechsel',
      angebot: rein('2026-01-01'),
    });
  });
});

describe('P1-A1: Wahl nach technisch nicht beschaffbarem Angebot', () => {
  it('prüft ersatzweise die installierte Art, nie eine dritte', () => {
    const angebote = [kombiniert('2026-01-01'), rein('2026-01-01'), original];
    expect(waehleEuFassung(original, KE, angebote, [KE])).toEqual({
      art: 'gleicheFassung',
      angebot: original,
    });
    expect(waehleEuFassung(rein('2025-01-01'), KE, angebote, [KE])).toEqual({
      art: 'gleicheFassung',
      angebot: rein('2026-01-01'),
    });
    expect(waehleEuFassung(undefined, KE, angebote, [KE])).toEqual({
      art: 'keine',
      grund: 'keinAngebot',
    });
  });

  it('ein angebotener, nicht beschaffbarer kombinierter Stand ist keine Blockade', () => {
    expect(
      waehleEuFassung(original, KE, [kombiniert('2026-01-01'), rein('2026-01-01')], [KE]),
    ).toEqual({ art: 'keine', grund: 'keinAngebot' });
  });

  it('erfüllter Wunsch: ersatzweise das Angebot der installierten Art', () => {
    const eigene = { ...kombiniert('2025-01-01'), erwaegungsgruendeErgaenzt: false };
    expect(
      waehleEuFassung(
        eigene,
        'konsolidiert',
        [rein('2026-01-01'), kombiniert('2026-01-01')],
        ['konsolidiert'],
      ),
    ).toEqual({ art: 'gleicheFassung', angebot: kombiniert('2026-01-01') });
  });

  it('bezieht die Blockade nur auf den tatsächlich prüfbaren Stand', () => {
    expect(
      waehleEuFassung(
        kombiniert('2025-01-01'),
        KE,
        [kombiniert('2026-01-01'), rein('2026-01-01')],
        [KE],
      ),
    ).toEqual({ art: 'keine', grund: 'keinAngebot', blockade: { stichtag: '2026-01-01' } });
  });
});

describe('Phase 1 P1-A1: Erstimport-Fassungsrangfolge', () => {
  const O: EuFassungsstand = { fassung: 'original' };
  const K: EuFassungsstand = { fassung: 'konsolidiert', stichtag: '2025-01-01' };
  const ergaenzt: EuFassungsstand = {
    fassung: KE,
    stichtag: '2025-01-01',
    erwaegungsgruendeErgaenzt: true,
  };
  const natuerlich: EuFassungsstand = {
    fassung: KE,
    stichtag: '2025-01-01',
    erwaegungsgruendeErgaenzt: false,
  };
  const unbekannt: EuFassungsstand = { fassung: KE, stichtag: '2025-01-01' };

  it.each<[EuFassung, EuFassung[]]>([
    [KE, [KE, 'konsolidiert', 'original']],
    ['konsolidiert', ['konsolidiert', KE, 'original']],
    ['original', ['original', KE, 'konsolidiert']],
  ])('Wunsch %s: Rangfolge %j', (wunsch, rangfolge) => {
    expect(erstimportRangfolge(wunsch)).toEqual(rangfolge);
  });

  it.each<[EuFassung, EuFassungsstand[], EuFassungsstand | undefined]>([
    // Wunsch mit Erwägungsgründen: KE (ergänzt oder natürlich) vor K vor Original.
    [KE, [O, K, ergaenzt], ergaenzt],
    [KE, [O, K], K],
    [KE, [O], O],
    // Wunsch konsolidiert: K vor KE vor Original.
    ['konsolidiert', [O, ergaenzt, K], K],
    ['konsolidiert', [O, ergaenzt], ergaenzt],
    ['konsolidiert', [O], O],
    // Wunsch Original: Original vor KE vor K.
    ['original', [K, ergaenzt, O], O],
    ['original', [K, ergaenzt], ergaenzt],
    ['original', [K], K],
    [KE, [], undefined],
  ])('Wunsch %s wählt aus %j die Fassung %j', (wunsch, angebote, erwartet) => {
    expect(waehleErstimportFassung(wunsch, angebote)).toBe(erwartet);
  });

  it('behandelt nachweislich eigene Erwägungsgründe beim Wunsch „konsolidiert“ als gleichrangig', () => {
    // Bei Gleichrangigkeit gilt die zuerst genannte (bereits beschaffte) Fassung.
    expect(waehleErstimportFassung('konsolidiert', [natuerlich, K])).toBe(natuerlich);
    expect(waehleErstimportFassung('konsolidiert', [K, natuerlich])).toBe(K);
    expect(waehleErstimportFassung('konsolidiert', [O, natuerlich])).toBe(natuerlich);
  });

  it('wertet unbekannte Herkunft der Erwägungsgründe nicht als Äquivalenz zu „konsolidiert“', () => {
    expect(waehleErstimportFassung('konsolidiert', [unbekannt, K])).toBe(K);
    expect(waehleErstimportFassung('konsolidiert', [ergaenzt, K])).toBe(K);
  });

  it('wählt bei Gleichrangigkeit die zuerst genannte Fassung', () => {
    expect(waehleErstimportFassung(KE, [natuerlich, ergaenzt])).toBe(natuerlich);
    expect(waehleErstimportFassung('original', [ergaenzt, unbekannt])).toBe(ergaenzt);
  });
});

describe('Fassungsmangel im Erstimport (Phase 3)', () => {
  const KE = 'konsolidiert-mit-erwaegungsgruenden' as const;
  const o = { fassung: 'original' } as const;
  const k = { fassung: 'konsolidiert' } as const;
  const ke = { fassung: KE } as const;
  const keNatuerlich = { fassung: KE, erwaegungsgruendeErgaenzt: false } as const;

  it.each([
    ['Abweichung ohne Beleg', KE, o, [], undefined],
    ['Beleg nur für gleich- oder schlechtere Fassung', KE, k, [o], undefined],
    ['nicht ladbare Konsolidierung, Original übernommen', 'konsolidiert', o, [k], 'konsolidierung'],
    ['nicht ladbare Kombination, Original übernommen', KE, o, [ke], 'konsolidierung'],
    [
      'nicht ladbare Kombination, reine Konsolidierung übernommen',
      KE,
      k,
      [ke],
      'erwaegungsgruende',
    ],
    [
      'nicht ladbarer Originaltext, Konsolidierung übernommen',
      'original',
      k,
      [o, ke],
      'originaltext',
    ],
    ['nicht ladbarer Originaltext, Kombination übernommen', 'original', ke, [o], 'originaltext'],
    ['Kombination statt nicht ladbarer reiner Konsolidierung', 'konsolidiert', ke, [k], undefined],
    [
      'eigene Erwägungsgründe erfüllen „konsolidiert“',
      'konsolidiert',
      keNatuerlich,
      [k],
      undefined,
    ],
  ] as const)('%s', (_fall, wunsch, uebernommen, belege, mangel) => {
    expect(erstimportFassungsmangel(wunsch, uebernommen, belege)?.mangel).toBe(mangel);
  });

  it('nennt die Ursache des besten Belegs und bildet genau eine Meldung', () => {
    const befund = erstimportFassungsmangel(KE, k, [{ fassung: KE, ursache: 'HTTP 500' }]);
    expect(befund).toEqual({ mangel: 'erwaegungsgruende', ursache: 'HTTP 500' });
    if (!befund) throw new Error('Befund erwartet');
    expect(erstimportFassungsmangelMeldung('DSGVO', befund)).toMatchObject({
      typ: 'warnung',
      grund: 'euOhneErwaegungsgruende',
      betroffen: 'DSGVO',
      text: 'DSGVO: Erwägungsgründe konnten nicht geladen werden: HTTP 500',
    });
  });
});
