import { expect, it } from 'vitest';
import { bereiteIndexVor } from './euImportindexKern';
const zeile = (celex: string, typ = 'REG') => ({
  celex: { value: celex },
  typ: { value: `http://publications.europa.eu/resource/authority/resource-type/${typ}` },
  titel: { value: 'Titel (Text von Bedeutung für den EWR)' },
});
it('dedupliziert, filtert Berichtigungen und markiert beide Kollisionen', () => {
  const result = bereiteIndexVor([
    zeile('32016R0001'),
    zeile('32016R00001'),
    zeile('32016R0001'),
    zeile('32016R0001R(01)'),
    zeile('32004L0038', 'DIR_IMPL'),
  ]);
  expect(result.map((e) => e.kurztitel)).toEqual([
    'DurchfRL 2004/38',
    'VO 2016/1 (32016R00001)',
    'VO 2016/1 (32016R0001)',
  ]);
  expect(result[0]).toMatchObject({ typ: 'durchfuehrungsrichtlinie', langtitel: 'Titel' });
});
