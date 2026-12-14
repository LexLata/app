// grundbestand.test.ts
// Grundbestand: strenges Lesen; Einträge des Bestands aus Importindex und kuratierter Europaliste.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { IMPORTINDEX_KATEGORIEN } from '@/lib/domain/gesetz/normgeber';
import { bestandseintraege } from './grundbestand';
import { leseGrundbestand } from '@/lib/import/entwicklerlauf/entwicklerlauf.index';

const lies = (pfad: string) => readFileSync(new URL(`../../../${pfad}`, import.meta.url), 'utf8');
const mitgelieferteListe = lies('docs/doku/testdaten/grundbestand.xml');

const liste = (inhalt: string, kopf = 'version="1"') =>
  `<grundbestand ${kopf}><infos><geaendert>2026-11-18T12:00:00Z</geaendert></infos>${inhalt}</grundbestand>`;

/** Kleiner gültiger Importindex mit den angegebenen Kurztiteln. */
const testindex = (normgeber: string, ...kurztitel: string[]) =>
  `<importindex version="1"><infos><quellabrufzeit>2026-11-19T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-11-19T00:00:00Z</letzteNeuerung><normgeber>${normgeber}</normgeber><datenquelle name="Test"/></infos><inhalt>${kurztitel
    .map(
      (titel, i) =>
        `<gesetz><langtitel>Gesetz ${i}</langtitel><kurztitel>${titel}</kurztitel><abrufkennung>k${i}</abrufkennung></gesetz>`,
    )
    .join('')}</inhalt></importindex>`;
const europa = (...kurztitel: string[]) =>
  JSON.stringify(
    kurztitel.map((titel, i) => ({
      celex: `3201${i}R0001`,
      kurztitel: titel,
      langtitel: `Verordnung ${i}`,
    })),
  );

describe('Grundbestand lesen', () => {
  it('liest Kurztitel in Dateireihenfolge; ein fehlendes Normgeberelement entfällt', () => {
    expect(
      leseGrundbestand(
        liste('<inhalt><de-bw><gesetz> LBO </gesetz><gesetz>PolG</gesetz></de-bw></inhalt>'),
      ),
    ).toEqual({
      geaendert: new Date('2026-11-18T12:00:00Z'),
      gesetze: { 'de-bw': ['LBO', 'PolG'] },
    });
  });

  it('liest die drei Normgeber und dekodiert Sonderzeichen in Kurztiteln', () => {
    const gelesen = leseGrundbestand(
      liste(`<inhalt>
      <de-bund><gesetz>G &amp; X</gesetz></de-bund>
      <de-bw><gesetz>LÄ. 1</gesetz></de-bw>
      <eu><gesetz>2004/38/EG</gesetz></eu>
    </inhalt>`),
    );
    expect(gelesen.gesetze).toEqual({
      'de-bund': ['G & X'],
      'de-bw': ['LÄ. 1'],
      eu: ['2004/38/EG'],
    });
  });

  it('erhält Zusatzangaben mit Namensraum in den Infos als zulässige Erweiterung', () => {
    const mitZusatz = liste('<inhalt><de-bund><gesetz>BGB</gesetz></de-bund></inhalt>').replace(
      '<infos>',
      '<infos><quelle:auswahl xmlns:quelle="urn:lexlata:test">Beispiel</quelle:auswahl>',
    );
    expect(leseGrundbestand(mitZusatz).gesetze).toEqual({ 'de-bund': ['BGB'] });
  });

  it.each([
    [
      'verkürztes Normgeberelement bund',
      liste('<inhalt><bund><gesetz>BGB</gesetz></bund></inhalt>'),
      /Unbekanntes Normgeberelement <bund>; zulässig: de-bund, de-bw, eu/,
    ],
    [
      'verkürztes Normgeberelement bw',
      liste('<inhalt><bw><gesetz>LBO</gesetz></bw></inhalt>'),
      /Unbekanntes Normgeberelement <bw>; zulässig: de-bund, de-bw, eu/,
    ],
    [
      'unbekanntes Normgeberelement',
      liste('<inhalt><by><gesetz>X</gesetz></by></inhalt>'),
      /Unbekanntes Normgeberelement <by>/,
    ],
    [
      'leeren Kurztitel',
      liste('<inhalt><de-bund><gesetz> </gesetz></de-bund></inhalt>'),
      /Leerer Kurztitel in <de-bund>/,
    ],
    [
      'doppelten Kurztitel',
      liste('<inhalt><de-bund><gesetz>BGB</gesetz><gesetz>BGB</gesetz></de-bund></inhalt>'),
      /Doppelter Kurztitel in <de-bund>: BGB/,
    ],
    [
      'doppelten Kurztitel in anderer Schreibweise',
      liste('<inhalt><eu><gesetz>DSGVO</gesetz><gesetz>dsgvo</gesetz></eu></inhalt>'),
      /Doppelter Kurztitel in <eu>: dsgvo/,
    ],
    ['fehlende Version', liste('<inhalt/>', ''), /Attribut version fehlt/],
    ['falsche Version', liste('<inhalt/>', 'version="2"'), /Version 2 wird nicht unterstützt/],
    ['fehlendes <inhalt>', liste(''), /<inhalt> muss genau einmal/],
    [
      'doppeltes Normgeberelement',
      liste('<inhalt><de-bund/><de-bund/></inhalt>'),
      /<de-bund> steht mehrfach/,
    ],
    ['falsches Wurzelelement', '<gesetzesliste version="1"/>', /Wurzelelement muss <grundbestand>/],
    [
      'fehlendes <geaendert>',
      '<grundbestand version="1"><infos/><inhalt/></grundbestand>',
      /<geaendert> muss genau einmal/,
    ],
    [
      'zonenloses <geaendert>',
      liste('<inhalt/>').replace('12:00:00Z', '12:00:00'),
      /kein UTC-Zeitstempel/,
    ],
    ['nicht wohlgeformtes XML', '<grundbestand', /nicht wohlgeformt/],
  ])('P1-A2: lehnt %s mit eindeutiger Meldung ab', (_fall, xml, meldung) => {
    expect(() => leseGrundbestand(xml)).toThrow(meldung);
  });
});

describe('Grundbestand gegen Bestand', () => {
  // Die mitgelieferte Liste ist frei pflegbar; geprüft werden nur Lesbarkeit und eindeutige
  // Zuordnung, keine Anzahlen. Schemagültigkeit derselben Datei: schema-kopf-formate.test.ts.
  it('P1-A3: jeder Eintrag der mitgelieferten Liste steht eindeutig im Bestand', () => {
    const { gesetze } = leseGrundbestand(mitgelieferteListe);
    const quellen = {
      importindexBund: lies('src-tauri/resources/importindizes/de-bund.xml'),
      importindexBW: lies('src-tauri/resources/importindizes/de-bw.xml'),
      europaKuratiert: lies('src-tauri/resources/europa/europaKuratiert.json'),
    };
    const nichtEindeutig = IMPORTINDEX_KATEGORIEN.flatMap((normgeber) => {
      const bestand = bestandseintraege(normgeber, quellen).map((e) =>
        kurztitelVergleichsform(e.kurztitel),
      );
      return (gesetze[normgeber] ?? []).filter(
        (titel) => bestand.filter((b) => b === kurztitelVergleichsform(titel)).length !== 1,
      );
    });
    expect(nichtEindeutig).toEqual([]);
  });

  it('liefert Bund/BW aus dem Importindex und EU aus der kuratierten Liste (CELEX)', () => {
    const quellen = {
      importindexBund: testindex('de-bund', 'BGB'),
      importindexBW: testindex('de-bw', 'LBO'),
      europaKuratiert: europa('DSGVO'),
    };
    expect(bestandseintraege('de-bw', quellen)).toEqual([
      { kurztitel: 'LBO', langtitel: 'Gesetz 0', abrufkennung: 'k0' },
    ]);
    expect(bestandseintraege('eu', quellen)).toEqual([
      { kurztitel: 'DSGVO', langtitel: 'Verordnung 0', abrufkennung: '32010R0001' },
    ]);
  });

  it('weist einen Importindex des falschen Normgebers zurück', () => {
    expect(() =>
      bestandseintraege('de-bund', {
        importindexBund: testindex('de-bw', 'BGB'),
        importindexBW: testindex('de-bw'),
        europaKuratiert: europa(),
      }),
    ).toThrow(/Ungültiges Importindex-XML/);
  });
});
