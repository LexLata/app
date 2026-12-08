// speicherbarkeit.test.ts
// Bewertung des aktiven Elements für Lesezeichen und Favoriten über die öffentliche Grenze.
import { afterEach, expect, it } from 'vitest';
import {
  gesetzDarstellung,
  gesetzMitNormen,
  gliederungsartikel,
  normaleNorm,
} from '@/test/gesetz/gesetzFabriken';
import {
  liesAktivesElement,
  pruefeSpeicherbarkeit,
  schreibeSpeicherbareNorm,
} from './aktives-element.index';

afterEach(() => schreibeSpeicherbareNorm(null));

const gesetz = gesetzDarstellung({
  elemente: [
    { typ: 'norm', data: normaleNorm({ id: 'n', xmlId: 'a1', bezeichnung: 'Art. 1' }) },
    {
      typ: 'ueberschrift',
      data: {
        id: 'u',
        xmlId: 'ueberschrift:001',
        gliederungskennzahl: '001',
        ebene: 1,
        bezeichnung: 'Teil 1',
      },
    },
    { typ: 'norm', data: normaleNorm({ id: 'a', xmlId: 'anhang', bezeichnung: 'Anhang 1' }) },
  ],
});
const referenz = { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber };
const element = (g: typeof gesetz, id: string) => {
  const el = g.elemente.find((e) => e.data.id === id);
  if (!el) throw new Error(`Element ${id} fehlt in der Fixture.`);
  return el;
};

it('bewertet eine eindeutige Norm als speicherbar mit voller Bezeichnung', () => {
  expect(pruefeSpeicherbarkeit(gesetz, element(gesetz, 'n'))).toEqual({
    speicherbar: true,
    gesetz: referenz,
    bezeichnung: 'Art. 1',
  });
});

it('weist Überschriften und kollidierende Kurzformen mit Grund ab', () => {
  expect(pruefeSpeicherbarkeit(gesetz, element(gesetz, 'u'))).toEqual({
    speicherbar: false,
    gesetz: referenz,
    grund: 'ueberschrift',
  });
  expect(pruefeSpeicherbarkeit(gesetz, element(gesetz, 'a'))).toEqual({
    speicherbar: false,
    gesetz: referenz,
    grund: 'kurzform',
    bezeichnung: 'Anhang 1',
    pruefung: {
      ok: false,
      grund: 'anderes-element',
      bezeichnung: '1',
      zielBezeichnung: 'Art. 1',
    },
  });
});

it('bevorzugt §§ vor gleich nummerierten Anlagen und benennt echte Mehrdeutigkeit', () => {
  const g = gesetzMitNormen(['§ 1', '§ 2', 'Anlage 1', 'Anlage 2']);
  expect(pruefeSpeicherbarkeit(g, element(g, '0'))).toMatchObject({ bezeichnung: '§ 1' });
  expect(pruefeSpeicherbarkeit(g, element(g, '1'))).toMatchObject({ bezeichnung: '§ 2' });
  const mehrdeutig = {
    ...g,
    elemente: [
      ...g.elemente,
      {
        typ: 'norm' as const,
        data: gliederungsartikel({ id: 'artikel', xmlId: 'artikel', bezeichnung: 'Art. 1' }),
      },
    ],
  };
  expect(pruefeSpeicherbarkeit(mehrdeutig, element(mehrdeutig, '0'))).toMatchObject({
    speicherbar: false,
    grund: 'kurzform',
    bezeichnung: '§ 1',
    pruefung: { grund: 'mehrdeutig', bezeichnung: '1' },
  });
});

it('übernimmt Gliederungsartikel und Schreibweise der Quelle in die volle Bezeichnung', () => {
  const g = gesetzDarstellung({
    hatGliederungsartikel: true,
    elemente: [
      {
        typ: 'norm',
        data: gliederungsartikel({
          id: 'artikel',
          xmlId: 'art229',
          bezeichnung: 'Art. 229',
          gliederungsEbene: 1,
          ueberschriftartig: true,
        }),
      },
      { typ: 'norm', data: normaleNorm({ id: 'n', xmlId: 'p3', bezeichnung: '§3' }) },
    ],
  });
  expect(pruefeSpeicherbarkeit(g, element(g, 'n'))).toMatchObject({
    speicherbar: true,
    bezeichnung: 'Art. 229 §3',
  });
});

it('liefert das aktive Element des angezeigten Gesetzes aus dem Stand, auch wenn es nicht speicherbar ist', () => {
  const anderes = { kurztitel: 'ZPO', normgeber: 'de-bund' };
  expect(liesAktivesElement(gesetz)).toBeNull();
  schreibeSpeicherbareNorm({ gesetz, bezeichnung: 'Art. 1', istFavorit: true });
  expect(liesAktivesElement(gesetz)).toEqual({
    speicherbar: true,
    gesetz: referenz,
    bezeichnung: 'Art. 1',
  });
  expect(liesAktivesElement(anderes)).toBeNull();
  const ueberschrift = pruefeSpeicherbarkeit(gesetz, element(gesetz, 'u'));
  if (!ueberschrift || ueberschrift.speicherbar) throw new Error('Überschrift erwartet');
  schreibeSpeicherbareNorm(null, ueberschrift);
  expect(liesAktivesElement(gesetz)).toMatchObject({ speicherbar: false, grund: 'ueberschrift' });
  expect(liesAktivesElement(anderes)).toBeNull();
  schreibeSpeicherbareNorm(null);
  expect(liesAktivesElement(gesetz)).toBeNull();
});
