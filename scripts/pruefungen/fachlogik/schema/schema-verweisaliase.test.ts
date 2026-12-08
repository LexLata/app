// schema-verweisaliase.test.ts
// Schema-Vertrag des redaktionellen Verweisaliasbestands; Schema und Leser urteilen gleich.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bereiteGesetzesbezeichnungenVor } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { pruefeSchema } from './schema-hilfe';

const aliase = (inhalt: string, version = '1') =>
  `<verweisaliase version="${version}">${inhalt}</verweisaliase>`;
const kwg = '<gesetz kurztitel="KWG" normgeber="de-bund"><alias>Kreditwesengesetz</alias></gesetz>';

async function schemaGueltig(xml: string) {
  return (await pruefeSchema('verweisaliase', xml)).valid;
}

function leserMeldungen(xml: string) {
  const meldungen: string[] = [];
  bereiteGesetzesbezeichnungenVor([], xml, (meldung) => meldungen.push(meldung));
  return meldungen;
}

describe('RelaxNG: Verweisaliase', () => {
  it('validiert den mitgelieferten Bestand', async () => {
    const xml = readFileSync(
      new URL('../../../../src/lib/domain/verweiserkennung/verweisaliase.xml', import.meta.url),
      'utf8',
    );
    expect(await schemaGueltig(xml)).toBe(true);
    expect(leserMeldungen(xml)).toEqual([]);
  });

  it.each([
    ['leerer Bestand', aliase('')],
    [
      'mehrere Aliase',
      aliase(
        '<gesetz kurztitel="SGB 8" normgeber="de-bund"><alias>SGB VIII</alias><alias>Achtes Buch Sozialgesetzbuch</alias></gesetz>',
      ),
    ],
    [
      'EU-Referenz',
      aliase(
        '<gesetz kurztitel="DSGVO" normgeber="eu"><alias>Verordnung (EU) 2016/679</alias></gesetz>',
      ),
    ],
  ])('akzeptiert %s in Schema und Leser', async (_fall, xml) => {
    expect(await schemaGueltig(xml)).toBe(true);
    expect(leserMeldungen(xml)).toEqual([]);
  });

  it.each([
    ['andere Version', aliase(kwg, '2')],
    ['Gesetz ohne Alias', aliase('<gesetz kurztitel="KWG" normgeber="de-bund"/>')],
    [
      'leerer Alias',
      aliase('<gesetz kurztitel="KWG" normgeber="de-bund"><alias> </alias></gesetz>'),
    ],
    [
      'Kurztitel mit äußerem Leerraum',
      aliase('<gesetz kurztitel=" KWG" normgeber="de-bund"><alias>K</alias></gesetz>'),
    ],
    ['fehlender Normgeber', aliase('<gesetz kurztitel="KWG"><alias>K</alias></gesetz>')],
    [
      'ungültiger Normgeber',
      aliase('<gesetz kurztitel="KWG" normgeber="Bund"><alias>K</alias></gesetz>'), // normgeber-negativ: alter Wert zur Ablehnungsprüfung.
    ],
    [
      'zusätzliches Attribut',
      aliase('<gesetz kurztitel="KWG" normgeber="de-bund" neu="ja"><alias>K</alias></gesetz>'),
    ],
    ['unbekanntes Element', aliase(`${kwg}<hinweis>x</hinweis>`)],
    ['Text außerhalb eines Alias', aliase(`Text${kwg}`)],
  ])('weist %s in Schema und Leser zurück', async (_fall, xml) => {
    expect(await schemaGueltig(xml)).toBe(false);
    expect(leserMeldungen(xml)).not.toEqual([]);
  });
});
