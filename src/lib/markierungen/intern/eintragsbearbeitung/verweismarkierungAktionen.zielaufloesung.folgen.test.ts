// Verhaltenstests für spätere Gesetzesangaben und Folgenummern unter Gliederungsartikeln.
import { gliederungsartikel, gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { describe, expect, it } from 'vitest';
import { analysiereVerweistext } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import {
  verweisZuXmlId,
  vollstaendigeBezeichnung,
  pruefeZusatzangabe,
  pruefeZusatzangabeMitKette,
} from '@/lib/domain/norm/norm.index';
import {
  gesetzNormen,
  berechneElementstand,
} from '@/lib/domain/gesetz/darstellung/gesetzDarstellungAuswertung';
import { gesetz, normMitXmlId } from '@/test/markierungen/verweismarkierungAktionenTestAufbau';
import {
  loeseAmbiguitaeten,
  loeseVerweiszieleAuf,
} from './verweismarkierungAktionen.zielaufloesung';
import type { GesetzDarstellung, DarstellungsElement } from '@/lib/domain/gesetz/gesetzTypes';

const fns = {
  verweisZuXmlId,

  vollstaendigeBezeichnung,
  pruefeZusatzangabe,
  pruefeZusatzangabeMitKette,
  gesetzNormen,
  berechneElementstand,
};

function artikel(zahl: string, gliederung = false): DarstellungsElement {
  return {
    typ: 'norm',
    data: gliederung
      ? gliederungsartikel({
          ...normMitXmlId(zahl),
          art: 'gliederungsartikel',
          bezeichnung: `Art. ${zahl}`,
          gliederungsEbene: 0,
        })
      : { ...normMitXmlId(zahl), bezeichnung: `Art. ${zahl}` },
  };
}

function egbgb(binnen: string[] = ['3', '4'], mitArtikel4 = true): GesetzDarstellung {
  return {
    ...gesetz('EGBGB', [
      ...(mitArtikel4 ? [artikel('4')] : []),
      artikel('229', true),
      ...binnen.map((zahl): DarstellungsElement => ({
        typ: 'norm',
        data: { ...normMitXmlId(`229-${zahl}`), bezeichnung: `§ ${zahl}` },
      })),
    ]),
    hatGliederungsartikel: true,
  };
}

function aufloesen(text: string, alle = [gesetz('BGB'), egbgb()]) {
  const { abschnitte, ambiguitaeten } = analysiereVerweistext(text);
  const ausgang = gesetzesreferenz({ kurztitel: 'BGB' });
  const aufgeloest = loeseAmbiguitaeten(abschnitte, ambiguitaeten, alle, ausgang, fns);
  return loeseVerweiszieleAuf(aufgeloest, alle, ausgang, false, new Map(), fns);
}

describe('Folgen unter Gliederungsartikeln', () => {
  it('speichert verfügbare Binnenparagraphen auch ohne Elementstand mit vollständiger Bezeichnung', () => {
    const { abschnitte } = analysiereVerweistext('Art 229 § 3, 4 EGBGB');
    const ergebnis = loeseVerweiszieleAuf(
      abschnitte,
      [gesetz('BGB'), egbgb()],
      gesetzesreferenz({ kurztitel: 'BGB' }),
      true,
      new Map(),
      fns,
    );
    expect(ergebnis.verweisziele[2]).toMatchObject({
      bezeichnung: 'Art. 229 § 4',
    });
    expect(ergebnis.verweisziele[2]?.elementstand).toBeUndefined();
  });

  it('erhält ein erfolgreich bestimmtes späteres Gesetz auch beim Speichern ohne Elementstand', () => {
    const { abschnitte } = analysiereVerweistext('Art 229 § 3, Art 229 § 4 EGBGB');
    const alle = [gesetz('BGB'), egbgb()];
    const ausgang = gesetzesreferenz({ kurztitel: 'BGB' });
    const auswahl = { kandidaten: alle, gewaehlt: new Map() };
    loeseVerweiszieleAuf(abschnitte, alle, ausgang, false, new Map(), fns, auswahl);
    const ergebnis = loeseVerweiszieleAuf(abschnitte, alle, ausgang, true, new Map(), fns, auswahl);
    expect(ergebnis.verweisziele[0]?.gesetz).toEqual(gesetzesreferenz({ kurztitel: 'EGBGB' }));
  });

  it('deutet eine bereits bestimmte spätere Gesetzesreferenz bei fehlender Datei nicht um', () => {
    const { abschnitte } = analysiereVerweistext('Art 229 § 3, Art 229 § 4 EGBGB');
    const ziel = gesetzesreferenz({ kurztitel: 'EGBGB' });
    const alle = [gesetz('BGB')];
    const auswahl = {
      kandidaten: [ziel],
      gewaehlt: new Map([
        ['0', ziel],
        ['8', ziel],
      ]),
    };
    const ergebnis = loeseVerweiszieleAuf(
      abschnitte,
      alle,
      gesetzesreferenz({ kurztitel: 'BGB' }),
      false,
      new Map(),
      fns,
      auswahl,
    );
    expect(ergebnis.fehlerListe).toMatchObject([{ art: 'gesetz', gesetz: ziel }]);
  });
  it.each([
    [
      'Art 229 § 3, Art 229 § 4 EGBGB',
      ['Art. 229', 'Art. 229 § 3', 'Art. 229', 'Art. 229 § 4'],
      [0, 8, 13, 21],
    ],
    ['Art 229 § 3, 4 EGBGB', ['Art. 229', 'Art. 229 § 3', 'Art. 229 § 4'], [0, 8, 13]],
    ['Art. 229 §§ 3, 4 EGBGB', ['Art. 229', 'Art. 229 § 3', 'Art. 229 § 4'], [0, 9, 15]],
  ])(
    'löst %s zu getrennten Artikel- und Binnenparagraphenzielen auf',
    (text, bezeichnungen, starts) => {
      const ergebnis = aufloesen(text);
      expect(ergebnis.fehlerListe).toEqual([]);
      expect(ergebnis.verweisziele).toMatchObject(
        bezeichnungen.map((bezeichnung) => ({
          gesetz: gesetzesreferenz({ kurztitel: 'EGBGB' }),
          bezeichnung,
        })),
      );
      expect(ergebnis.verweisziele.map((ziel) => ziel.verweistextZeichenbereich)).toEqual(
        starts.map((start, index) => [start, starts[index + 1] ?? text.length]),
      );
    },
  );

  it('lässt eine führende Semikolongrenze vor beiden Normen zu', () => {
    const ergebnis = aufloesen('; Art 229 § 3, Art 229 § 4 EGBGB');
    expect(ergebnis.fehlerListe).toEqual([]);
    expect(ergebnis.verweisziele.map((ziel) => ziel.bezeichnung)).toEqual([
      'Art. 229',
      'Art. 229 § 3',
      'Art. 229',
      'Art. 229 § 4',
    ]);
  });

  it('nimmt Art. 4, wenn der Binnenparagraph fehlt', () => {
    const ergebnis = aufloesen('Art 229 § 3, 4 EGBGB', [gesetz('BGB'), egbgb(['3'])]);
    expect(ergebnis.fehlerListe).toEqual([]);
    expect(ergebnis.verweisziele[2]).toMatchObject({ bezeichnung: 'Art. 4' });
  });

  it('meldet einen Fehler, wenn beide Deutungen fehlen', () => {
    expect(
      aufloesen('Art 229 § 3, 4 EGBGB', [gesetz('BGB'), egbgb(['3'], false)]).fehlerListe,
    ).toMatchObject([{ art: 'norm', text: 'Art. 229 § 4 existiert nicht in EGBGB.' }]);
  });

  it('behält den Gliederungsartikel für weitere bloße Folgenummern', () => {
    const ergebnis = aufloesen('Art 229 § 3, 4, 5 EGBGB', [gesetz('BGB'), egbgb(['3', '4', '5'])]);
    expect(ergebnis.fehlerListe).toEqual([]);
    expect(ergebnis.verweisziele.map((ziel) => ziel.bezeichnung)).toEqual([
      'Art. 229',
      'Art. 229 § 3',
      'Art. 229 § 4',
      'Art. 229 § 5',
    ]);
  });

  it('beachtet ein ausdrücklich genanntes Artikelpräfix', () => {
    const ergebnis = aufloesen('Art 229 § 3 EGBGB, Art 4 EGBGB');
    expect(ergebnis.fehlerListe).toEqual([]);
    expect(ergebnis.verweisziele[2]).toMatchObject({ bezeichnung: 'Art. 4' });
  });

  it('beachtet ein ausdrücklich genanntes Paragraphenpräfix', () => {
    expect(aufloesen('Art 229 § 3 EGBGB, § 4 EGBGB').fehlerListe).toMatchObject([
      { art: 'norm', text: '§ 4 existiert nicht in EGBGB.' },
    ]);
  });

  it.each(['Art 229 § 3; Art 229 § 4 EGBGB', 'Art 229 § 3 BGB, Art 229 § 4 EGBGB'])(
    'überbrückt weder Semikolon noch ausdrückliches Gesetz: %s',
    (text) => {
      expect(aufloesen(text).fehlerListe).toMatchObject([
        { art: 'norm', gesetz: gesetzesreferenz({ kurztitel: 'BGB' }) },
        { art: 'norm', gesetz: gesetzesreferenz({ kurztitel: 'BGB' }) },
      ]);
    },
  );

  it('behält eine vorhandene Norm des Ausgangsgesetzes', () => {
    const ausgang = { ...egbgb(), kurztitel: 'BGB' };
    const ergebnis = aufloesen('Art 229 § 3, Art 229 § 4 EGBGB', [ausgang, egbgb()]);
    expect(ergebnis.fehlerListe).toEqual([]);
    expect(ergebnis.verweisziele[0]?.gesetz).toBeUndefined();
  });

  it('sucht ausschließlich im nächsten ausdrücklich genannten Gesetz', () => {
    expect(
      aufloesen('Art 229 § 3, Art 9 GG, Art 229 § 4 EGBGB', [gesetz('BGB'), gesetz('GG'), egbgb()])
        .fehlerListe,
    ).toHaveLength(3);
  });

  it('prüft Absatzfortsetzungen am im späteren Gesetz gefundenen Binnenparagraphen', () => {
    const g = egbgb();
    g.elemente[2]!.data = {
      ...normMitXmlId('229-3', [
        { id: 'a1', bezeichnung: '1', saetze: [] },
        { id: 'a2', bezeichnung: '2', saetze: [] },
      ]),
      bezeichnung: '§ 3',
    };
    const ergebnis = aufloesen('Art 229 § 3 Abs 1, 2, Art 229 § 4 EGBGB', [gesetz('BGB'), g]);
    expect(ergebnis.fehlerListe).toEqual([]);
    expect(ergebnis.verweisziele.map((ziel) => ziel.bezeichnung)).toEqual([
      'Art. 229',
      'Art. 229 § 3',
      'Art. 229',
      'Art. 229 § 4',
    ]);
  });
});
