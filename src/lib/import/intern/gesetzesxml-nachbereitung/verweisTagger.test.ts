// verweisTagger.test.ts
//
// Prüft das Tagging über den XML-Einstieg einschließlich Textstabilität und Idempotenz.

import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { bereiteGesetzesbezeichnungenVor } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { escapeXML } from '@/lib/utils/xmlVerarbeitung';
import { pruefeXmlWohlgeformtheit } from '@/test/plattform/xmlPruefung';
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import {
  entferneBestehendeVerweise,
  type GesetzesreferenzMitLangtitel,
} from './gesetzesxml-nachbereitung.index';
import { taggeVerweise } from './verweisTagger';

describe('taggeVerweise – Grundmuster (§, §§, Artikel)', () => {
  it('schreibt einen Eigenverweis ohne Gesetzesname nur mit norm', () => {
    const xml = taggeVerweise(
      '<text>Siehe § 5 dazu.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Siehe § <verweis norm="§ 5">5</verweis> dazu.</text>');
  });

  it('§§ mit "und"-Qualifizierer wird als Normkette in zwei Tags aufgeteilt (siehe eigener Testblock "Normketten")', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5 und 6.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis> und <verweis norm="§ 6">6</verweis>.</text>',
    );
  });

  it('§§ mit "bis"-Qualifizierer wird ebenso in zwei Tags aufgeteilt', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5 bis 9.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis> bis <verweis norm="§ 9">9</verweis>.</text>',
    );
  });

  it('Artikel allein -> norm="Art. N"', () => {
    const xml = taggeVerweise(
      '<text>Vgl. Artikel 5 EGBGB.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        {
          kurztitel: 'EGBGB',
          langtitel: 'Einführungsgesetz zum Bürgerlichen Gesetzbuche',
          normgeber: 'de-bund',
        },
      ]),
    );
    expect(xml).toBe(
      '<text>Vgl. Artikel <verweis gesetz="EGBGB" normgeber="de-bund" norm="Art. 5">5</verweis> EGBGB.</text>',
    );
  });

  it('taggt Artikel und Binnenparagraph mit eigenen Zielnormen', () => {
    const xml = taggeVerweise(
      '<text>Vgl. Artikel 246a § 1 Absatz 2.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. Artikel <verweis norm="Art. 246a">246a</verweis> § <verweis norm="Art. 246a § 1">1</verweis> Absatz 2.</text>',
    );
  });

  it('taggt Artikel und mehrere Binnenparagraphen mit derselben Gesetzesreferenz', () => {
    expect(
      taggeVerweise(
        '<text>Vgl. Art. 247 §§ 3, 4 EGBGB.</text>',
        { kurztitel: 'BGB', normgeber: 'de-bund' },
        bereiteGesetzesbezeichnungenVor([
          {
            kurztitel: 'EGBGB',
            normgeber: 'de-bund',
            langtitel: 'Einführungsgesetz zum Bürgerlichen Gesetzbuche',
          },
        ]),
      ),
    ).toBe(
      '<text>Vgl. Art. <verweis gesetz="EGBGB" normgeber="de-bund" norm="Art. 247">247</verweis> §§ <verweis gesetz="EGBGB" normgeber="de-bund" norm="Art. 247 § 3">3</verweis>, <verweis gesetz="EGBGB" normgeber="de-bund" norm="Art. 247 § 4">4</verweis> EGBGB.</text>',
    );
  });

  it('flektierte Formen "Artikeln"/"§§" werden erkannt wie "Artikel"/"§"', () => {
    const xml = taggeVerweise(
      '<text>Vgl. Artikeln 5 §§ 1.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. Artikeln <verweis norm="Art. 5">5</verweis> §§ <verweis norm="Art. 5 § 1">1</verweis>.</text>',
    );
  });

  it('Buchstabensuffix an der Normzahl ("246a") wird erfasst', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 246a Absatz 1.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 246a">246a</verweis> Absatz 1.</text>');
  });

  it('zwei durch "und" getrennte EIGENSTÄNDIGE §-Verweise (jeweils eigenes §) -> zwei separate Tags', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 und § 6.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis norm="§ 5">5</verweis> und § <verweis norm="§ 6">6</verweis>.</text>',
    );
  });

  it('§ ohne nachfolgende Zahl erzeugt keinen Treffer', () => {
    const xml = taggeVerweise(
      '<text>Der Paragraph § regelt nichts Konkretes.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Der Paragraph § regelt nichts Konkretes.</text>');
  });
});

describe('taggeVerweise – Qualifizierer (Absatz/Abs./Satz/Nummer)', () => {
  it('lässt Absatz, Satz und Nummer außerhalb des Tags', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Absatz 2 Satz 1 Nummer 3.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis norm="§ 5">5</verweis> Absatz 2 Satz 1 Nummer 3.</text>',
    );
  });

  it('Abkürzung "Abs." wird wie "Absatz" behandelt', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Abs. 2.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> Abs. 2.</text>');
  });

  it('Komma NACH einem Absatz-Qualifizierer wird als weiterer Absatz gelesen, nicht als neue Norm (norm bleibt "§ 5")', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Abs. 3, 4.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> Abs. 3, 4.</text>');
  });
});

describe('taggeVerweise – Normketten werden in einzelne Verweise aufgeteilt', () => {
  // Der Originaltext bleibt dabei IMMER unverändert – jedes Kettenglied
  // erhält ein Tag um seine Normzahl. Trennzeichen bleiben zwischen den Tags.
  it('Normkette mit drei durch Komma getrennten Paragraphen ("§§ 206, 210, 211")', () => {
    const xml = taggeVerweise(
      '<text>Vorschriften der §§ 206, 210, 211 entsprechende Anwendung</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vorschriften der ' +
        '§§ <verweis norm="§ 206">206</verweis>, ' +
        '<verweis norm="§ 210">210</verweis>, ' +
        '<verweis norm="§ 211">211</verweis>' +
        ' entsprechende Anwendung</text>',
    );
  });

  it('Normkette mit einzelnem "§" (nicht "§§") vor der Kommaliste wird ebenso aufgeteilt ("§ 206, 210, 211")', () => {
    const xml = taggeVerweise(
      '<text>Vorschriften der § 206, 210, 211 entsprechende Anwendung</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vorschriften der ' +
        '§ <verweis norm="§ 206">206</verweis>, ' +
        '<verweis norm="§ 210">210</verweis>, ' +
        '<verweis norm="§ 211">211</verweis>' +
        ' entsprechende Anwendung</text>',
    );
  });

  it('Normkette mit zwei durch Komma getrennten Paragraphen ("§§ 260, 261")', () => {
    const xml = taggeVerweise(
      '<text>Die §§ 260, 261 sind entsprechend anzuwenden.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Die ' +
        '§§ <verweis norm="§ 260">260</verweis>, ' +
        '<verweis norm="§ 261">261</verweis>' +
        ' sind entsprechend anzuwenden.</text>',
    );
  });

  it('Normkette mit "und" statt Komma ("§§ 5 und 6")', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5 und 6.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis> und <verweis norm="§ 6">6</verweis>.</text>',
    );
  });

  it('Normkette mit "bis" statt Komma ("§§ 5 bis 9")', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5 bis 9.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis> bis <verweis norm="§ 9">9</verweis>.</text>',
    );
  });

  it('Artikel-Kette ("Artikel 1, 2, 3") wird ebenso aufgeteilt (norm="Art. N")', () => {
    const xml = taggeVerweise(
      '<text>Vgl. Artikel 1, 2, 3.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. ' +
        'Artikel <verweis norm="Art. 1">1</verweis>, ' +
        '<verweis norm="Art. 2">2</verweis>, ' +
        '<verweis norm="Art. 3">3</verweis>' +
        '.</text>',
    );
  });

  it('ein Gesetzesname NACH der gesamten Kette wird auf JEDES Kettenglied als gesetz-Attribut angewandt', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5, 6 BGB.</text>',
      { kurztitel: 'StGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        { kurztitel: 'BGB', langtitel: 'Bürgerliches Gesetzbuch', normgeber: 'de-bund' },
      ]),
    );
    expect(xml).toBe(
      '<text>Vgl. ' +
        '§§ <verweis gesetz="BGB" normgeber="de-bund" norm="§ 5">5</verweis>, ' +
        '<verweis gesetz="BGB" normgeber="de-bund" norm="§ 6">6</verweis>' +
        ' BGB.</text>',
    );
  });

  it('Kette im gleichen Gesetz wie aktuellesGesetz -> nur norm auf den Kettengliedern', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5, 6 BGB.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        { kurztitel: 'BGB', langtitel: 'Bürgerliches Gesetzbuch', normgeber: 'de-bund' },
      ]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis>, <verweis norm="§ 6">6</verweis> BGB.</text>',
    );
  });

  it('Roundtrip-Invariante: Originaltext bleibt beim Entfernen aller <verweis>-Tags exakt erhalten', () => {
    const original = '<text>Vorschriften der §§ 206, 210, 211 entsprechende Anwendung</text>';
    const getaggt = taggeVerweise(
      original,
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(getaggt.replace(/<\/?verweis[^>]*>/g, '')).toBe(original);
  });
});

describe('taggeVerweise – Abgrenzung: keine Kettenaufteilung bei Einzelnorm / Lücke in der Kette', () => {
  it('taggt eine einzelne Norm ohne Kette', () => {
    const xml = taggeVerweise(
      '<text>Siehe § 5 dazu.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Siehe § <verweis norm="§ 5">5</verweis> dazu.</text>');
  });

  it('lässt die mehrdeutige Fortsetzung nach einem Absatz ohne Strukturbeleg ungetaggt', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Abs. 3, 4.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> Abs. 3, 4.</text>');
  });

  it('taggt die Normzahlen einer kombinierten Angabe mit getrennten Zielnormen', () => {
    const xml = taggeVerweise(
      '<text>Vgl. Artikel 246a § 1 Absatz 2.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. Artikel <verweis norm="Art. 246a">246a</verweis> § <verweis norm="Art. 246a § 1">1</verweis> Absatz 2.</text>',
    );
  });

  it('einzelne Norm mit Absatz-Qualifizierer (§§ ohne Kette) bleibt unverändert', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Absatz 2.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> Absatz 2.</text>');
  });

  it('liest bei §§ das letzte Komma-Element zwingend als weitere Norm', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5 Absatz 2, 6.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis> Absatz 2, <verweis norm="§ 6">6</verweis>.</text>',
    );
  });

  it('bevorzugt bei § mit mehrdeutiger Zahl ohne Struktur die Zusatzfortsetzung', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Absatz 2, 6.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> Absatz 2, 6.</text>');
  });
});

describe('taggeVerweise – Normkette mit nachgestelltem Qualifizierer (nur letztes Glied betroffen)', () => {
  // Absprache: bei "§§ 5, 6 Absatz 2" ist unklar, ob "Absatz 2" für beide
  // Normen oder nur für die letzte gilt – hier festgelegt: NUR für die
  // zuletzt genannte Norm, § 5 wird komplett (ohne Zusatz) zitiert.
  it('"§§ 5, 6 Absatz 2" taggt die beiden Normzahlen', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5, 6 Absatz 2.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis>, <verweis norm="§ 6">6</verweis> Absatz 2.</text>',
    );
  });

  it('lässt eine Nummer nach drei Kettengliedern außerhalb der Tags', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5, 6, 7 Nummer 3.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. ' +
        '§§ <verweis norm="§ 5">5</verweis>, ' +
        '<verweis norm="§ 6">6</verweis>, ' +
        '<verweis norm="§ 7">7</verweis> Nummer 3' +
        '.</text>',
    );
  });

  it('Artikel-Kette + Absatz-Qualifizierer am Ende', () => {
    const xml = taggeVerweise(
      '<text>Vgl. Artikel 1, 2 Absatz 3.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. Artikel <verweis norm="Art. 1">1</verweis>, <verweis norm="Art. 2">2</verweis> Absatz 3.</text>',
    );
  });

  it('Roundtrip-Invariante gilt auch mit nachgestelltem Qualifizierer', () => {
    const original = '<text>Vgl. §§ 5, 6 Absatz 2.</text>';
    const getaggt = taggeVerweise(
      original,
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(getaggt.replace(/<\/?verweis[^>]*>/g, '')).toBe(original);
  });
});

describe('taggeVerweise – "oder" als Kettenkonnektor (analog zu "und"/"bis")', () => {
  it('"§§ 5 oder 6" wird ebenso in zwei Kettenglieder aufgeteilt', () => {
    const xml = taggeVerweise(
      '<text>Vgl. §§ 5 oder 6.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>Vgl. §§ <verweis norm="§ 5">5</verweis> oder <verweis norm="§ 6">6</verweis>.</text>',
    );
  });
});

describe('taggeVerweise – Problem 2: Abkürzung "Nr." und Konnektor "oder"', () => {
  it('lässt "Nr." und "oder" außerhalb der Normzahl-Tags', () => {
    const xml = taggeVerweise(
      '<text>gemäß § 346 Abs. 3 Nr. 1 oder 2 ausgeschlossen</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>gemäß § <verweis norm="§ 346">346</verweis> Abs. 3 Nr. 1 oder 2 ausgeschlossen</text>',
    );
  });

  it('"oder" als Konnektor auch ohne vorherigen Nr.-Qualifizierer (analog zu "und"/"bis")', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Absatz 2 oder 3.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> Absatz 2 oder 3.</text>');
  });
});

describe('taggeVerweise – Gesetzeserkennung: Direkttreffer auf Kurztitel', () => {
  const bgb: GesetzesreferenzMitLangtitel = {
    kurztitel: 'BGB',
    langtitel: 'Bürgerliches Gesetzbuch',
    normgeber: 'de-bund',
  };

  it('Kurztitel direkt nach der Norm (mit abschließendem Punkt) wird erkannt', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 BGB.</text>',
      { kurztitel: 'StGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([bgb]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis gesetz="BGB" normgeber="de-bund" norm="§ 5">5</verweis> BGB.</text>',
    );
  });

  it('Erkennung ist case-insensitiv', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 bgb.</text>',
      { kurztitel: 'StGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([bgb]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis gesetz="BGB" normgeber="de-bund" norm="§ 5">5</verweis> bgb.</text>',
    );
  });

  it('Verweis auf das GLEICHE Gesetz wie aktuellesGesetz trägt nur norm', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 BGB.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([bgb]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> BGB.</text>');
  });
});

describe('taggeVerweise – Gesetzeserkennung: Langtitel-Präfixvergleich', () => {
  it('exakter Präfix-Treffer wählt unter mehreren Kandidaten mit gleichem ersten Wort das passende Gesetz aus', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 des Gesetzes über Abwasserabgaben.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        { kurztitel: 'AbwAG', langtitel: 'Gesetz über Abwasserabgaben', normgeber: 'de-bund' },
        {
          kurztitel: 'AtG',
          langtitel: 'Gesetz über die friedliche Verwendung der Kernenergie',
          normgeber: 'de-bund',
        },
      ]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis gesetz="AbwAG" normgeber="de-bund" norm="§ 5">5</verweis> des Gesetzes über Abwasserabgaben.</text>',
    );
  });

  it('mehrdeutig: zwei Kandidaten mit gleichem ersten Wort, keiner passt exakt als Präfix -> kein Treffer (auch kein Fallback, da >1 Kandidat)', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Gesetz über irgendwas.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        { kurztitel: 'AbwAG', langtitel: 'Gesetz über Abwasserabgaben', normgeber: 'de-bund' },
        {
          kurztitel: 'AtG',
          langtitel: 'Gesetz über die friedliche Verwendung der Kernenergie',
          normgeber: 'de-bund',
        },
      ]),
    );
    expect(xml).toBe('<text>Vgl. § <verweis norm="§ 5">5</verweis> Gesetz über irgendwas.</text>');
  });
});

describe('taggeVerweise – Gesetzeserkennung: unvollständige Langtitel', () => {
  it('erkennt den Anfang des Langtitels auch bei einem einzigen Kandidaten nicht', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 Grundgesetzes für Sonderfälle.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        {
          kurztitel: 'GG',
          langtitel: 'Grundgesetz für die Bundesrepublik Deutschland',
          normgeber: 'de-bund',
        },
      ]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis norm="§ 5">5</verweis> Grundgesetzes für Sonderfälle.</text>',
    );
  });

  it('genau ein Kandidat, aber generisches erstes Wort ("Verordnung") UND kein exakter Präfix-Treffer -> kein Treffer', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 5 der Verordnung über besondere Sonderfälle.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        { kurztitel: 'SonderVO', langtitel: 'Verordnung über Sonderfälle', normgeber: 'de-bund' },
      ]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis norm="§ 5">5</verweis> der Verordnung über besondere Sonderfälle.</text>',
    );
  });
});

describe('taggeVerweise – Gesetzeserkennung: vollständige lange Bezeichnungen', () => {
  it('prüft bei einem Langtitel auch das abweichende neunte Wort', () => {
    const xml = taggeVerweise(
      '<text>Vgl. § 1 des Eins Zwei Drei Vier Fuenf Sechs Sieben Acht Zehn.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        {
          kurztitel: 'XYZ',
          langtitel: 'Eins Zwei Drei Vier Fuenf Sechs Sieben Acht Neun',
          normgeber: 'de-bund',
        },
      ]),
    );
    expect(xml).toBe(
      '<text>Vgl. § <verweis norm="§ 1">1</verweis> des Eins Zwei Drei Vier Fuenf Sechs Sieben Acht Zehn.</text>',
    );
  });
});

describe('taggeVerweise – XML-Traversal: nur innerhalb von <text>', () => {
  it('Text außerhalb von <text> bleibt unverändert, auch bei norm-ähnlichem Inhalt', () => {
    const xml = taggeVerweise(
      '<gesetz><titel>§ 5 sollte nicht getaggt werden</titel><text>§ 5 hier schon</text></gesetz>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<gesetz><titel>§ 5 sollte nicht getaggt werden</titel><text>§ <verweis norm="§ 5">5</verweis> hier schon</text></gesetz>',
    );
  });

  it('kein <text>-Tag im Dokument -> gesamtes Dokument bleibt unverändert', () => {
    const xml = taggeVerweise(
      '<gesetz><titel>§ 5</titel></gesetz>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<gesetz><titel>§ 5</titel></gesetz>');
  });

  it('Tag-Name <TEXT> in Großschreibung wird ebenfalls als inhalt-Bereich erkannt', () => {
    const xml = taggeVerweise(
      '<TEXT>§ 5 hier</TEXT>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<TEXT>§ <verweis norm="§ 5">5</verweis> hier</TEXT>');
  });

  it('verschachtelte <text>-Elemente: Tiefenzählung bleibt über beide Ebenen hinweg aktiv', () => {
    const xml = taggeVerweise(
      '<text>außen § 1 <text>innen § 2</text> außen weiter</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text>außen § <verweis norm="§ 1">1</verweis> <text>innen § <verweis norm="§ 2">2</verweis></text> außen weiter</text>',
    );
  });

  it('selbstschließendes <text/> erhöht die Tiefe NICHT -> nachfolgender Text bleibt unangetastet', () => {
    const xml = taggeVerweise(
      '<text/><p>§ 5 draußen</p>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text/><p>§ 5 draußen</p>');
  });

  it('nur Whitespace im Textknoten wird nicht verarbeitet (kein Absturz, keine Änderung)', () => {
    const xml = taggeVerweise(
      '<text>   </text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>   </text>');
  });
});

describe('taggeVerweise – XML-Traversal: Kommentare, PIs, Attribute', () => {
  it('XML-Kommentare werden unverändert übernommen, ihr Inhalt wird NICHT durchsucht', () => {
    const xml = taggeVerweise(
      '<text><!-- § 5 im Kommentar --> § 6 im Text</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text><!-- § 5 im Kommentar --> § <verweis norm="§ 6">6</verweis> im Text</text>',
    );
  });

  it('Processing Instructions vor dem Root-Element werden unverändert übernommen', () => {
    const xml = taggeVerweise(
      '<?xml-stylesheet href="x"?><text>§ 5</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<?xml-stylesheet href="x"?><text>§ <verweis norm="§ 5">5</verweis></text>');
  });

  it('Attributwerte (auch mit §-Zeichen) werden nicht durchsucht, da sie keine Textknoten sind', () => {
    const xml = taggeVerweise(
      '<text><fussnote text="siehe § 5">Text ohne Verweis</fussnote></text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text><fussnote text="siehe § 5">Text ohne Verweis</fussnote></text>');
  });
});

describe('taggeVerweise – Robustheit', () => {
  it('leerer String liefert leeren String', () => {
    expect(
      taggeVerweise(
        '',
        { kurztitel: 'BGB', normgeber: 'de-bund' },
        bereiteGesetzesbezeichnungenVor([]),
      ),
    ).toBe('');
  });

  it('unabgeschlossenes Tag am Ende des Dokuments wird unverändert angehängt statt zu werfen', () => {
    const xml = taggeVerweise(
      '<text>Text</text><verweis norm',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Text</text><verweis norm');
  });
});

describe('taggeVerweise – Idempotenz (unterstützter Aufrufpfad)', () => {
  it('erneuter Lauf auf bereits getaggtem XML liefert exakt dasselbe Ergebnis wie der erste Lauf', () => {
    const original = '<text>Siehe § 2 dazu.</text>';
    const einmal = taggeVerweise(
      original,
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    const zweimal = taggeVerweise(
      einmal,
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(zweimal).toBe(einmal);
    expect(zweimal).toBe('<text>Siehe § <verweis norm="§ 2">2</verweis> dazu.</text>');
  });

  it('erneuter Lauf auf bereits getaggter Normkette bleibt stabil (Idempotenz gilt auch für Kettenaufteilung)', () => {
    const original = '<text>Vorschriften der §§ 206, 210, 211 entsprechende Anwendung</text>';
    const einmal = taggeVerweise(
      original,
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    const zweimal = taggeVerweise(
      einmal,
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(zweimal).toBe(einmal);
  });

  it('bereits pathologisch verschachtelte <verweis>-Tags (z.B. aus einem früheren Doppel-Tagging-Lauf) werden beim nächsten Aufruf vollständig aufgelöst', () => {
    const xml = taggeVerweise(
      '<text>Siehe <verweis gesetz="BGB" normgeber="de-bund" norm="§ 2"><verweis gesetz="BGB" normgeber="de-bund" norm="§ 2">§ 2</verweis></verweis>.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe('<text>Siehe § <verweis norm="§ 2">2</verweis>.</text>');
  });

  it('erhält den vollständigen Inhalt von Kommentaren auch beim Neutagging', () => {
    const xml = taggeVerweise(
      '<text><!-- <verweis gesetz="BGB" normgeber="de-bund" norm="§ 9">Alt</verweis> --> § 6</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    );
    expect(xml).toBe(
      '<text><!-- <verweis gesetz="BGB" normgeber="de-bund" norm="§ 9">Alt</verweis> --> § <verweis norm="§ 6">6</verweis></text>',
    );
  });
});

it('maskiert das Zielgesetz und erhält bereits maskierten Nutztext', () => {
  const gesetz = `&<>"' &amp; &lt;`;
  const eingabe = '<text>&amp; &lt; &gt; &quot; &apos; &amp;amp; § 5 Sondergesetz</text>';
  const xml = taggeVerweise(
    eingabe,
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    bereiteGesetzesbezeichnungenVor([
      { kurztitel: gesetz, langtitel: 'Sondergesetz', normgeber: 'de-bund' },
    ]),
  );
  expect(() => pruefeXmlWohlgeformtheit(xml)).not.toThrow();
  expect(xml).toContain(`gesetz="${escapeXML(gesetz)}"`);
  expect(xml).toContain('&amp; &lt; &gt; &quot; &apos; &amp;amp;');
  expect(
    taggeVerweise(
      xml,
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([
        { kurztitel: gesetz, langtitel: 'Sondergesetz', normgeber: 'de-bund' },
      ]),
    ),
  ).toBe(xml);
});

it('bevorzugt den BW-Treffer für einen gemeinsamen Kurztitel im BW-Kontext', () => {
  const xml = taggeVerweise(
    '<text>§ 1 X. § 2 Landesgesetz.</text>',
    { kurztitel: 'Eigen', normgeber: 'de-bw' },
    bereiteGesetzesbezeichnungenVor([
      { kurztitel: 'X', langtitel: 'Landesgesetz', normgeber: 'de-bw' },
      { kurztitel: 'X', langtitel: 'Bundesgesetz', normgeber: 'de-bund' },
    ]),
  );
  expect(xml).toBe(
    '<text>§ <verweis gesetz="X" normgeber="de-bw" norm="§ 1">1</verweis> X. § <verweis gesetz="X" normgeber="de-bw" norm="§ 2">2</verweis> Landesgesetz.</text>',
  );
});

it('erkennt eine EU-Norm ausschließlich am Langtitel mit vollständiger Normbezeichnung', () => {
  expect(
    taggeVerweise(
      '<text>Siehe Artikel 5 des Vertrags über die Arbeitsweise der Europäischen Union.</text>',
      { kurztitel: 'EUV', normgeber: 'eu' },
      bereiteGesetzesbezeichnungenVor([
        {
          kurztitel: 'AEUV',
          langtitel: 'Vertrag über die Arbeitsweise der Europäischen Union',
          normgeber: 'eu',
        },
      ]),
    ),
  ).toBe(
    '<text>Siehe Artikel <verweis gesetz="AEUV" normgeber="eu" norm="Art. 5">5</verweis> des Vertrags über die Arbeitsweise der Europäischen Union.</text>',
  );
});

describe('Canon-Profil', () => {
  const referenz = gesetzesreferenz({ kurztitel: 'CIC' });
  const profil = { normpraefix: 'canon' as const };
  function taggen(text: string) {
    return taggeVerweise(
      `<text>${text}</text>`,
      referenz,
      bereiteGesetzesbezeichnungenVor([]),
      profil,
    );
  }
  it.each([
    ['can. 9 § 2', '9'],
    ['Can. 9 § 1, § 2', '9'],
    ['Can.9, §§ 2, 3, nn. 4', '9'],
  ])('taggt nur die Canon-Normzahl in %s', (text, zahl) => {
    const zahlStart = text.indexOf(zahl);
    expect(taggen(text)).toBe(
      `<text>${text.slice(0, zahlStart)}<verweis norm="Can. ${zahl}">${zahl}</verweis>${text.slice(zahlStart + zahl.length)}</text>`,
    );
  });
  it('liest bei Canons das letzte Komma-Element zwingend als weitere Norm', () => {
    expect(taggen('Canons 2265, § 2, 2275, n. 3, and 2283')).toBe(
      '<text>Canons <verweis norm="Can. 2265">2265</verweis>, § 2, 2275, n. 3, and <verweis norm="Can. 2283">2283</verweis></text>',
    );
  });
  it.each(['can.', 'canon', 'c.', 'Kan.', 'Kanon', 'cann.', 'canons', 'canones', 'cc.', 'Kanones'])(
    'erkennt %s unabhängig von Großschreibung',
    (alias) => {
      expect(taggen(`${alias.toUpperCase()} 12`)).toContain('norm="Can. 12"');
    },
  );
  it.each(['und', 'bis', 'oder', 'and', 'or', 'to', 'et'])(
    'teilt reine Ketten mit %s und erhält Text und Idempotenz',
    (wort) => {
      const text = `cann. 5, 6, ${wort} 7`;
      const xml = taggen(text);
      expect([...xml.matchAll(/norm="([^"]+)"/g)].map((m) => m[1])).toEqual([
        'Can. 5',
        'Can. 6',
        'Can. 7',
      ]);
      expect(xml.replace(/<\/?verweis\b[^>]*>/g, '')).toBe(`<text>${text}</text>`);
      expect(taggeVerweise(xml, referenz, bereiteGesetzesbezeichnungenVor([]), profil)).toBe(xml);
    },
  );
  it.each([
    'siehe § 2',
    'siehe §§ 2 und 3',
    'can 12',
    'abc. 12',
    'c. ohne Zahl',
    'lit. c.',
    'lit. n',
  ])('lässt %s unverändert', (text) => {
    expect(taggen(text)).toBe(`<text>${text}</text>`);
  });
  it('erhält lit. n und begrenzt n.-Qualifizierer', () => {
    expect(taggen('Can. 9 lit. n. 3')).toBe(
      '<text>Can. <verweis norm="Can. 9">9</verweis> lit. n. 3</text>',
    );
  });
  it.each([undefined, 'paragraph' as const, 'artikel' as const])(
    'erhält bisherige Muster ohne Canon-Profil %s',
    (normpraefix) => {
      expect(
        taggeVerweise(
          '<text>can. 12; can. 9 § 2</text>',
          referenz,
          bereiteGesetzesbezeichnungenVor([]),
          { normpraefix },
        ),
      ).toBe('<text>can. 12; can. 9 § <verweis norm="§ 2">2</verweis></text>');
    },
  );
  it('erhält bekannte externe Paragraphen nur mit vorbereiteten Bezeichnungen', () => {
    const gesetze = [
      { kurztitel: 'BGB', langtitel: 'Bürgerliches Gesetzbuch', normgeber: 'de-bund' },
    ];
    const eingabe = '<text>§ 2 BGB; § 3 Unbekannt</text>';
    expect(
      taggeVerweise(
        eingabe,
        { kurztitel: 'CIC', normgeber: 'de-bund' },
        bereiteGesetzesbezeichnungenVor(gesetze),
        profil,
      ),
    ).toBe(
      '<text>§ <verweis gesetz="BGB" normgeber="de-bund" norm="§ 2">2</verweis> BGB; § 3 Unbekannt</text>',
    );
    expect(
      taggeVerweise(
        eingabe,
        { kurztitel: 'CIC', normgeber: 'unbekannt' },
        bereiteGesetzesbezeichnungenVor([]),
        profil,
      ),
    ).toBe(eingabe);
  });
});

it('erhält Canon-Zahlenketten für beliebigen Leerraum und bleibt idempotent', () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 1, max: 9999 }), { minLength: 2, maxLength: 8 }),
      fc.constantFrom(' ', '\t', '\u00a0', '\n'),
      fc.constantFrom(',', ' und ', ', and ', ' et ', ' to '),
      (zahlen, leerraum, trenner) => {
        const original = `<text>cann.${leerraum}${zahlen.join(trenner)}</text>`;
        const referenz = gesetzesreferenz({ kurztitel: 'CIC' });
        const profil = { normpraefix: 'canon' as const };
        const xml = taggeVerweise(original, referenz, bereiteGesetzesbezeichnungenVor([]), profil);
        expect([...xml.matchAll(/norm="([^"]+)"/g)].map((m) => m[1])).toEqual(
          zahlen.map((zahl) => `Can. ${zahl}`),
        );
        expect(xml.replace(/<\/?verweis\b[^>]*>/g, '')).toBe(original);
        expect(taggeVerweise(xml, referenz, bereiteGesetzesbezeichnungenVor([]), profil)).toBe(xml);
      },
    ),
  );
});

it('lässt eine leere Normkette ohne Zahl unverändert', () => {
  expect(
    taggeVerweise(
      '<text>§§ </text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor([]),
    ),
  ).toBe('<text>§§ </text>');
});

it.each([
  ['de-bund', 'de-bund'],
  ['de-bw', 'de-bw'],
  ['eu', 'eu'],
])(
  'wählt für %s aus gleichnamigen Kandidaten %s in beiden Listenreihenfolgen',
  (normgeber, ziel) => {
    const kandidaten = ['de-bw', 'de-bund', 'eu'].map((normgeber) => ({
      kurztitel: 'X',
      langtitel: 'Ein Sondergesetz',
      normgeber,
    }));
    for (const reihenfolge of [kandidaten, [...kandidaten].reverse()]) {
      const xml = taggeVerweise(
        '<text>§ 5 X und § 6 Ein Sondergesetz</text>',
        { kurztitel: 'A', normgeber },
        bereiteGesetzesbezeichnungenVor(reihenfolge),
      );
      expect(xml).toContain(`gesetz="X" normgeber="${ziel}" norm="§ 5"`);
      expect(xml).toContain(`gesetz="X" normgeber="${ziel}" norm="§ 6"`);
    }
  },
);

it('schreibt bei gleichem Kurztitel den abweichenden Normgeber und schützt die eingebettete Norm', () => {
  const xml = taggeVerweise(
    '<text>§ 1 VO zu § 18 LHO. § 2.</text>',
    { kurztitel: 'VO zu § 18 LHO', normgeber: 'de-bw' },
    bereiteGesetzesbezeichnungenVor([
      { kurztitel: 'VO zu § 18 LHO', normgeber: 'de-bund', langtitel: 'Bundesverordnung' },
    ]),
  );
  expect(xml).toBe(
    '<text>§ <verweis gesetz="VO zu § 18 LHO" normgeber="de-bund" norm="§ 1">1</verweis> VO zu § 18 LHO. § <verweis norm="§ 2">2</verweis>.</text>',
  );
});

it('nutzt bei gleichrangiger Kollision oder einem bloßen Wortanfang den Eigenverweis', () => {
  const kandidaten = [
    {
      kurztitel: 'BinnenschUO',
      normgeber: 'de-bund',
      langtitel: 'Für die Binnenschifffahrt geltende Untersuchungsordnung',
    },
    { kurztitel: 'A', normgeber: 'de-sn', langtitel: 'Sonderstraßenordnung' },
    { kurztitel: 'B', normgeber: 'de-he', langtitel: 'Sonderstrassenordnung' },
  ];
  for (const reihenfolge of [kandidaten, [...kandidaten].reverse()]) {
    const xml = taggeVerweise(
      '<text>§ 1 für den Verkehr, § 2 Sonderstraßenordnung, § 3 BinnenschUOAlt.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor(reihenfolge),
    );
    expect(xml).toBe(
      '<text>§ <verweis norm="§ 1">1</verweis> für den Verkehr, § <verweis norm="§ 2">2</verweis> Sonderstraßenordnung, § <verweis norm="§ 3">3</verweis> BinnenschUOAlt.</text>',
    );
  }
});

it('bevorzugt die längste vollständige Gesetzesbezeichnung auch vor einem höherrangigen Kurztitel', () => {
  const kandidaten = [
    { kurztitel: 'Sondergesetz', normgeber: 'de-bund', langtitel: 'Kurzer Titel' },
    { kurztitel: 'SGW', normgeber: 'de-bw', langtitel: 'Sondergesetz für die Wasserwirtschaft' },
  ];
  for (const reihenfolge of [kandidaten, [...kandidaten].reverse()]) {
    const xml = taggeVerweise(
      '<text>§ 1 Sondergesetz für die Wasserwirtschaft gilt fort.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bereiteGesetzesbezeichnungenVor(reihenfolge),
    );
    expect(xml).toBe(
      '<text>§ <verweis gesetz="SGW" normgeber="de-bw" norm="§ 1">1</verweis> Sondergesetz für die Wasserwirtschaft gilt fort.</text>',
    );
  }
});

it('verwendet bei einem längeren Alias mit fehlendem Ziel keinen kürzeren Fremdtreffer', () => {
  const melden = vi.fn();
  const bestand = bereiteGesetzesbezeichnungenVor(
    [{ kurztitel: 'SG', normgeber: 'de-bund', langtitel: 'Sondergesetz' }],
    '<verweisaliase version="1"><gesetz kurztitel="SGW" normgeber="de-bund"><alias>Sondergesetz für § 18 LHO</alias></gesetz></verweisaliase>',
    melden,
  );
  expect(
    taggeVerweise(
      '<text>§ 1 des Sondergesetzes für § 18 LHO.</text>',
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      bestand,
    ),
  ).toBe('<text>§ <verweis norm="§ 1">1</verweis> des Sondergesetzes für § 18 LHO.</text>');
  expect(melden).toHaveBeenCalledWith(expect.stringContaining('SGW'), 'de-bund');
});

it.each([
  ['§§ 280 Abs. 1, 281 Abs. 2 BGB', ['§ 280', '§ 281']],
  ['§§ 280 bis 283 BGB', ['§ 280', '§ 283']],
  ['§ 433a BGB', ['§ 433a']],
  [
    'Artikels 3 sowie 4 bzw. 5 i.V.m. 6/7–9',
    ['Art. 3', 'Art. 4', 'Art. 5', 'Art. 6', 'Art. 7', 'Art. 9'],
  ],
  ['Artt. 1, 2 und Art 3', ['Art. 1', 'Art. 2', 'Art. 3']],
  ['42 Teilnehmer, 5 Euro im Jahr 2026; Abs. 3, 4', []],
])('taggt in %s genau die Normziele', (text, erwarteteNormen) => {
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund', langtitel: 'Bürgerliches Gesetzbuch' };
  const vorher = `<text>${text}</text>`;
  const xml = taggeVerweise(vorher, bgb, bereiteGesetzesbezeichnungenVor([bgb]));
  expect([...xml.matchAll(/norm="([^"]+)"/g)].map((treffer) => treffer[1])).toEqual(
    erwarteteNormen,
  );
  expect(xml.replace(/<\/?verweis\b[^>]*>/g, '')).toBe(vorher);
});

it('lässt vollständige Zusatzangaben vor der nächsten Kette unverändert', () => {
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund', langtitel: 'Bürgerliches Gesetzbuch' };
  const text =
    '<text>§ 5 II Unterabsatz 1 Satz 2 Nr. 3 lit. a 1. Halbsatz BGB sowie § 6 Alternative 1.</text>';
  expect(taggeVerweise(text, bgb, bereiteGesetzesbezeichnungenVor([bgb]))).toBe(
    '<text>§ <verweis norm="§ 5">5</verweis> II Unterabsatz 1 Satz 2 Nr. 3 lit. a 1. Halbsatz BGB sowie § <verweis norm="§ 6">6</verweis> Alternative 1.</text>',
  );
});

it('trennt eine neue Gesetzesangabe und ein neues Präfix von der vorigen Kette', () => {
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund', langtitel: 'Bürgerliches Gesetzbuch' };
  const gg = { kurztitel: 'GG', normgeber: 'de-bund', langtitel: 'Grundgesetz' };
  expect(
    taggeVerweise(
      '<text>§§ 1, 2 und Art. 3 GG; Art. 4 GG oder 12 Jahre.</text>',
      bgb,
      bereiteGesetzesbezeichnungenVor([gg]),
    ),
  ).toBe(
    '<text>§§ <verweis norm="§ 1">1</verweis>, <verweis norm="§ 2">2</verweis> und Art. <verweis gesetz="GG" normgeber="de-bund" norm="Art. 3">3</verweis> GG; Art. <verweis gesetz="GG" normgeber="de-bund" norm="Art. 4">4</verweis> GG oder 12 Jahre.</text>',
  );
});

it('behandelt einen sicher fremden Paragraphen im Canon-Kontext als eigene Norm', () => {
  const cic = { kurztitel: 'CIC', normgeber: 'de-bund' };
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund', langtitel: 'Bürgerliches Gesetzbuch' };
  expect(
    taggeVerweise(
      '<text>Can. 9 § 2 BGB; Can. 10 § 3.</text>',
      cic,
      bereiteGesetzesbezeichnungenVor([bgb]),
      {
        normpraefix: 'canon',
      },
    ),
  ).toBe(
    '<text>Can. <verweis norm="Can. 9">9</verweis> § <verweis gesetz="BGB" normgeber="de-bund" norm="§ 2">2</verweis> BGB; Can. <verweis norm="Can. 10">10</verweis> § 3.</text>',
  );
});

it.each([
  ['§&#160;43&#51;a BGB', '§&#160;<verweis norm="§ 433a">43&#51;a</verweis> BGB'],
  ['😀&#x1F50E; Ä\u0301 §\n433a', '😀&#x1F50E; Ä\u0301 §\n<verweis norm="§ 433a">433a</verweis>'],
  [
    '<i title="a>b">§</i> <b>433a</b>',
    '<i title="a>b">§</i> <b><verweis norm="§ 433a">433a</verweis></b>',
  ],
  ['§ <i>43</i>3a', '§ <verweis norm="§ 433a"><i>43</i>3a</verweis>'],
  ['§ <i>43</i><b>3a</b>', '§ <verweis norm="§ 433a"><i>43</i><b>3a</b></verweis>'],
  ['<i>§ 43</i>3a', '<i>§ 43</i>3a'],
  ['§ 4<![CDATA[verborgen]]>33a', '§ 4<![CDATA[verborgen]]>33a'],
  [
    '<i><nummer>§</nummer> 433a</i>',
    '<i><nummer>§</nummer> <verweis norm="§ 433a">433a</verweis></i>',
  ],
  ['§ <zeilenumbruch/>433a', '§ <zeilenumbruch/><verweis norm="§ 433a">433a</verweis>'],
  ['<satz>§ </satz><satz>433a</satz>', '<satz>§ </satz><satz>433a</satz>'],
  ['<absatz>§ </absatz><absatz>433a</absatz>', '<absatz>§ </absatz><absatz>433a</absatz>'],
  [
    '<absatz>§ <nummer zahl="1">433a</nummer>433a</absatz>',
    '<absatz>§ <nummer zahl="1">433a</nummer>433a</absatz>',
  ],
  [
    '§ 4<!-- <verweis norm="§ 2">alt</verweis> -->33a',
    '§ <verweis norm="§ 433a">4<!-- <verweis norm="§ 2">alt</verweis> -->33a</verweis>',
  ],
])('bewahrt Rohtext und XML-Struktur bei %s', (roh, erwartet) => {
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund', langtitel: 'Bürgerliches Gesetzbuch' };
  const vorher = `<text>${roh}</text>`;
  const danach = taggeVerweise(vorher, bgb, bereiteGesetzesbezeichnungenVor([bgb]));
  expect(danach).toBe(`<text>${erwartet}</text>`);
  expect(() => pruefeXmlWohlgeformtheit(danach)).not.toThrow();
  expect(entferneBestehendeVerweise(danach)).toBe(vorher);
  expect(taggeVerweise(danach, bgb, bereiteGesetzesbezeichnungenVor([bgb]))).toBe(danach);
});
