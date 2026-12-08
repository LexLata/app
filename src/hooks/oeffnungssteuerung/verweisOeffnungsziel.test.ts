import { expect, it } from 'vitest';
import { verweisOeffnungsziel } from './oeffnungssteuerung.index';

const ausgang = { kurztitel: 'BGB', normgeber: 'de-bund' };
const zielgesetz = { kurztitel: 'EGBGB', normgeber: 'de-bund' };
const ausgangsVerlaufEintrag = { gesetzesreferenz: ausgang, xmlId: 'p433' };

it('öffnet ein ganzes Gesetz ohne Normwunsch und behält die Ausgangsstelle bei', () => {
  expect(
    verweisOeffnungsziel(ausgang, 'p433', {
      typ: 'ganzesGesetz',
      gesetz: zielgesetz,
      verweistextZeichenbereich: [0, 5],
    }),
  ).toStrictEqual({ gesetzesreferenz: zielgesetz, ausgangsVerlaufEintrag });
});

it('übernimmt die vollständige Zielbezeichnung getaggter und gespeicherter Verweise', () => {
  expect(
    verweisOeffnungsziel(ausgang, 'p433', {
      typ: 'getaggterVerweis',
      zielBezeichnung: 'Art. 246b § 1',
      zielgesetz,
    }),
  ).toStrictEqual({
    gesetzesreferenz: zielgesetz,
    bezeichnung: 'Art. 246b § 1',
    ausgangsVerlaufEintrag,
  });
  expect(
    verweisOeffnungsziel(ausgang, 'p433', {
      typ: 'zielnormOhneElementstand',
      gesetz: ausgang,
      bezeichnung: '§ 1',
      verweistextZeichenbereich: [0, 3],
    }),
  ).toStrictEqual({ gesetzesreferenz: ausgang, bezeichnung: '§ 1', ausgangsVerlaufEintrag });
  expect(
    verweisOeffnungsziel(ausgang, 'p433', {
      typ: 'getaggterVerweis',
      zielBezeichnung: '§ 1',
    }),
  ).toStrictEqual({ gesetzesreferenz: ausgang, bezeichnung: '§ 1', ausgangsVerlaufEintrag });
});
