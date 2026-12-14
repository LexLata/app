// Prüft den Datenbankvertrag über dieselben Funktionen wie die späteren Aufrufer.
import { describe, expect, it } from 'vitest';
import {
  appPruefzeitpunkt,
  datenbankGesetzespfad,
  datenbankImportindexpfad,
  datenbankUrlpfad,
  DatenbankindexVersionFehler,
  leseDatenbankindex,
  leseGrundbestand,
  pruefeDatenbankbestand,
  schreibeDatenbankindex,
  type Datenbankindex,
  vergleicheDatenbankzeiten,
} from './datenbankvertrag.index';

const jetzt = new Date('2026-12-12T12:00:00Z');
const n = '2026-10-10T12:00:00Z';
const q = '2026-11-11T12:00:00Z';
const zeiten = `<letzteNeuerung>${n}</letzteNeuerung><quellabrufzeit>${q}</quellabrufzeit>`;
const bund = `<gesetz><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber>${zeiten}</gesetz>`;
const bw = bund.replace('BGB', 'LBO').replace('de-bund', 'de-bw');
const eu = `<gesetz><kurztitel>2004/38/EG &amp; Ä</kurztitel><normgeber>eu</normgeber>
  <angebot fassung="original">${zeiten}</angebot>
  <angebot fassung="konsolidiert" stichtag="2025-01-01">${zeiten}</angebot>
  <angebot fassung="konsolidiert-mit-erwaegungsgruenden" stichtag="2025-01-01">${zeiten}</angebot>
</gesetz>`;
const importindex = `<importindex><normgeber>de-bund</normgeber>${zeiten}</importindex>`;
const xml = (inhalt: string) => `<datenbankindex version="1">
  <infos><verarbeitungszeit>${q}</verarbeitungszeit></infos><inhalt>${inhalt}</inhalt>
</datenbankindex>`;
const zeitenGelesen = { letzteNeuerung: new Date(n), quellabrufzeit: new Date(q) };

describe('P1-A5: Prüfzeitpunkt', () => {
  const mitQ = (zeit: string) =>
    xml(bund.replace(q, zeit)).replace(`<verarbeitungszeit>${q}`, `<verarbeitungszeit>${zeit}`);
  const minutenNach = (minuten: number) =>
    new Date(jetzt.getTime() + minuten * 60_000).toISOString().replace('.000Z', 'Z');

  it('Cloud (Prüfzeitpunkt = Uhr) weist schon eine Q 1 Minute nach der Uhr ab', () => {
    expect(() => leseDatenbankindex(mitQ(minutenNach(1)), jetzt)).toThrow(/Prüfzeitpunkt/);
  });

  it('App duldet 59 Minuten und weist 61 Minuten nach der Uhr ab', () => {
    const app = appPruefzeitpunkt(jetzt.getTime());
    expect(leseDatenbankindex(mitQ(minutenNach(59)), app).gesetze).toHaveLength(1);
    expect(() => leseDatenbankindex(mitQ(minutenNach(61)), app)).toThrow(/Prüfzeitpunkt/);
    const angebot = { quellabrufzeit: new Date(minutenNach(59)), letzteNeuerung: new Date(n) };
    expect(vergleicheDatenbankzeiten({}, angebot, app.getTime())).toBe('herunterladen');
  });
});

describe('Datenbankindex', () => {
  it('bewahrt Gesetze, drei Fassungsangebote und unabhängige Importindizes beim Roundtrip', () => {
    const index = leseDatenbankindex(
      xml(
        bund +
          bw +
          eu +
          importindex +
          importindex.replace('de-bund', 'de-bw') +
          importindex.replace('de-bund', 'eu'),
      ),
      jetzt,
    );
    expect(index).toEqual({
      verarbeitungszeit: new Date(q),
      gesetze: [
        { kurztitel: 'BGB', normgeber: 'de-bund', ...zeitenGelesen },
        { kurztitel: 'LBO', normgeber: 'de-bw', ...zeitenGelesen },
        {
          kurztitel: '2004/38/EG & Ä',
          normgeber: 'eu',
          angebote: [
            { fassung: 'original', ...zeitenGelesen },
            { fassung: 'konsolidiert', stichtag: '2025-01-01', ...zeitenGelesen },
            {
              fassung: 'konsolidiert-mit-erwaegungsgruenden',
              stichtag: '2025-01-01',
              ...zeitenGelesen,
            },
          ],
        },
      ],
      importindizes: [
        { normgeber: 'de-bund', ...zeitenGelesen },
        { normgeber: 'de-bw', ...zeitenGelesen },
        { normgeber: 'eu', ...zeitenGelesen },
      ],
    });
    const geschrieben = schreibeDatenbankindex(index, jetzt);
    expect(geschrieben).toContain('<angebot fassung="original">');
    expect(geschrieben).toContain('<angebot fassung="konsolidiert" stichtag="2025-01-01">');
    expect(geschrieben).toContain('<kurztitel>2004/38/EG &amp; Ä</kurztitel>');
    expect(leseDatenbankindex(geschrieben, jetzt)).toEqual(index);
  });

  it.each([
    ['doppelte Gesetzesreferenz', bund + bund.replace('BGB', 'bgb')],
    ['normalisierte Unicode-Identität', bund.replace('BGB', 'Ä') + bund.replace('BGB', 'Ä')],
    ['doppelten Importindex', importindex + importindex],
    [
      'doppeltes EU-Fassungsangebot',
      eu.replace('konsolidiert-mit-erwaegungsgruenden', 'konsolidiert'),
    ],
    [
      'Original mit Stichtag',
      eu.replace('fassung="original"', 'fassung="original" stichtag="2025-01-01"'),
    ],
    ['Konsolidierung ohne Stichtag', eu.replace(' stichtag="2025-01-01"', '')],
    ['Konsolidierung mit ungültigem Stichtag', eu.replace('2025-01-01', '2025-02-29')],
    ['Konsolidierung mit zukünftigem Stichtag', eu.replace('2025-01-01', '2027-01-01')],
    ['unzulässigen Fassungswert', eu.replace('"original"', '"../original"')],
    ['EU-Gesetz mit Zeiten auf Gesetzesebene', bund.replace('de-bund', 'eu')],
    ['EU-Angebot für Bundesrecht', eu.replace('>eu<', '>de-bund<')],
    ['freie Adresse', bund.replace('<gesetz>', '<gesetz url="https://beispiel.de">')],
    ['unzulässigen Normgeber', importindex.replace('de-bund', 'de-by')],
    ['fehlende Quellabrufzeit', bund.replace(/<quellabrufzeit>.*?<\/quellabrufzeit>/, '')],
    ['doppelte Zeitangabe', bund.replace(zeiten, zeiten + zeiten)],
    ['letzte Neuerung nach Q', bund.replace(q, '2026-10-09T12:00:00Z')],
    ['Zeitangabe in der Zukunft', bund.replace(q, '2027-10-10T12:00:00Z')],
    ['ungültigen Kalendertag', bund.replace(n, '2026-02-30T12:00:00Z')],
    ['Angabe mit Sekundenbruchteilen', bund.replace(n, '2026-10-10T12:00:00.001Z')],
    ['Angabe mit Offset', bund.replace(n, '2026-10-10T12:00:00+00:00')],
  ])('weist %s zurück', (_fall, inhalt) => {
    expect(() => leseDatenbankindex(xml(inhalt), jetzt)).toThrow(/Datenbankindex/);
  });

  it('weist fremde Namensräume und Dokumenttypdeklarationen für den Index zurück', () => {
    expect(() =>
      leseDatenbankindex(
        xml('').replace('<datenbankindex ', '<datenbankindex xmlns="urn:anderes-format" '),
        jetzt,
      ),
    ).toThrow(/Wurzelelement/);
    expect(() => leseDatenbankindex('<!DOCTYPE datenbankindex>' + xml(''), jetzt)).toThrow(
      /unzulässige XML-Deklarationen/,
    );
  });

  it('unterscheidet eine fremde Version von anderen Formatfehlern', () => {
    expect(() => leseDatenbankindex(xml('').replace('version="1"', 'version="2"'), jetzt)).toThrow(
      DatenbankindexVersionFehler,
    );
  });

  it('verweigert auch das Schreiben eines ungültigen Werts', () => {
    const index: Datenbankindex = {
      verarbeitungszeit: new Date(q),
      gesetze: [],
      importindizes: [
        { normgeber: 'eu', letzteNeuerung: new Date(q), quellabrufzeit: new Date(n) },
      ],
    };
    expect(() => schreibeDatenbankindex(index, jetzt)).toThrow(/Neuerung liegt nach/);
  });
});

describe('Repository-Pfade', () => {
  it('kodiert Sonderzeichen bei der Dateibildung und Prozentzeichen erneut bei der URL-Bildung', () => {
    const pfad = datenbankGesetzespfad('eu', '2004/38/EG & Ä', 'konsolidiert');
    expect(pfad).toBe('eu/konsolidiert/2004%2F38%2FEG & Ä.xml');
    expect(datenbankUrlpfad(pfad)).toBe('eu/konsolidiert/2004%252F38%252FEG%20%26%20%C3%84.xml');
    expect(datenbankGesetzespfad('eu', '2004%2F38/EG & Ä', 'konsolidiert')).toBe(
      'eu/konsolidiert/2004%252F38%2FEG & Ä.xml',
    );
    expect(datenbankGesetzespfad('de-bund', '../BGB')).toBe('de-bund/..%2FBGB.xml');
    expect(datenbankGesetzespfad('de-bw', '..')).toBe('de-bw/%2E%2E.xml');
  });

  it('verwendet feste Importindexpfade und weist Fremdpfade beziehungsweise Varianten ab', () => {
    expect(['de-bund', 'de-bw', 'eu'].map(datenbankImportindexpfad)).toEqual([
      'importindizes/de-bund.xml',
      'importindizes/de-bw.xml',
      'importindizes/eu.xml',
    ]);
    expect(() => datenbankImportindexpfad('../eu')).toThrow();
    expect(() => datenbankGesetzespfad('../eu', 'DSGVO')).toThrow();
    expect(() => datenbankGesetzespfad('eu', 'DSGVO')).toThrow();
    expect(() => datenbankGesetzespfad('de-bw', 'LBO', 'original')).toThrow();
    expect(() => datenbankUrlpfad('de-bund/../../BGB.xml')).toThrow();
  });
});

describe('Vorprüfung', () => {
  const grundbestand = leseGrundbestand(
    `<grundbestand version="1"><infos><geaendert>${q}</geaendert></infos><inhalt>
      <de-bund><gesetz>BGB</gesetz><gesetz>GG</gesetz></de-bund>
      <de-bw><gesetz>LBO</gesetz></de-bw>
      <eu><gesetz>2004/38/EG &amp; Ä</gesetz></eu>
    </inhalt></grundbestand>`,
  );
  const index = leseDatenbankindex(xml(bund + importindex), jetzt);
  const gesetzesxml = `<gesetz version="1"><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber><letzteNeuerung>${n}</letzteNeuerung></infos><inhalt/></gesetz>`;
  const bgb = { pfad: 'de-bund/BGB.xml', xml: gesetzesxml };
  const importindexdatei = { pfad: 'importindizes/de-bund.xml' };

  it('erlaubt noch fehlende Soll-Gesetze und ausdrücklich bezeichnete Bootstrap-Importindizes', () => {
    expect(() =>
      pruefeDatenbankbestand(
        grundbestand,
        index,
        [bgb, importindexdatei, { pfad: 'importindizes/eu.xml' }, { pfad: 'README.md' }],
        ['eu'],
      ),
    ).not.toThrow();
  });
  it('weist Indexeinträge außerhalb des Grundbestands ab', () => {
    const falscherIndex = leseDatenbankindex(xml(bund.replace('BGB', 'StGB')), jetzt);
    expect(() => pruefeDatenbankbestand(grundbestand, falscherIndex, [])).toThrow(
      /StGB.*fehlt im Grundbestand/,
    );
  });
  it.each([
    { pfad: 'de-bund/GG.xml', xml: gesetzesxml },
    { pfad: 'eu/alt/DSGVO.xml' },
    { pfad: 'importindizes/eu.xml' },
    { pfad: 'importindizes/de-by.xml' },
  ])('weist verwaiste oder unzulässige Datei $pfad ab', (datei) => {
    expect(() =>
      pruefeDatenbankbestand(grundbestand, index, [bgb, importindexdatei, datei]),
    ).toThrow(/Datei ohne zugehörigen Indexeintrag oder unzulässiger Dateipfad/);
  });
  it('weist fehlende oder kollidierende Dateien ab', () => {
    expect(() => pruefeDatenbankbestand(grundbestand, index, [importindexdatei])).toThrow(
      /de-bund\/BGB.xml.*Indexdatei fehlt/,
    );
    expect(() => pruefeDatenbankbestand(grundbestand, index, [bgb])).toThrow(
      /importindizes\/de-bund.xml.*Indexdatei fehlt/,
    );
    expect(() =>
      pruefeDatenbankbestand(grundbestand, index, [bgb, { pfad: 'de-bund/bgb.xml' }]),
    ).toThrow(/Doppelter Dateipfad/);
  });
  it('prüft Referenz und letzte Neuerung der Gesetzesdatei', () => {
    for (const inhalt of [gesetzesxml.replace('BGB', 'GG'), gesetzesxml.replace(n, q)]) {
      expect(() =>
        pruefeDatenbankbestand(grundbestand, index, [{ ...bgb, xml: inhalt }, importindexdatei]),
      ).toThrow(/stimmt nicht mit dem Index überein/);
    }
  });
  it('jeder angebotene EU-Stichtag und die tatsächliche Beschaffenheit müssen passen', () => {
    const angebot = eu.replace(
      /<angebot fassung="(?:original|konsolidiert)"[^>]*>.*?<\/angebot>/g,
      '',
    );
    const euIndex = leseDatenbankindex(xml(angebot), jetzt);
    const basis = gesetzesxml
      .replace('BGB', '2004/38/EG &amp; Ä')
      .replace('de-bund', 'eu')
      .replace('</infos>', '<fassung art="konsolidiert" stichtag="2025-01-01"/></infos>');
    const pfad = 'eu/konsolidiert-mit-erwaegungsgruenden/2004%2F38%2FEG & Ä.xml';
    const mitGruenden = basis.replace(
      '<inhalt/>',
      '<inhalt><gliederung><bezeichnung>Erwägungsgründe</bezeichnung></gliederung><norm id="e1" typ="erwaegungsgrund"><bezeichnung>E1</bezeichnung><text>Ein Erwägungsgrund.</text></norm></inhalt>',
    );
    expect(() =>
      pruefeDatenbankbestand(grundbestand, euIndex, [{ pfad, xml: mitGruenden }]),
    ).not.toThrow();
    for (const inhalt of [basis, mitGruenden.replace('2025-01-01', '2025-01-02')]) {
      expect(() => pruefeDatenbankbestand(grundbestand, euIndex, [{ pfad, xml: inhalt }])).toThrow(
        /entspricht dem Fassungsangebot/,
      );
    }
    const reineKonsolidierung = leseDatenbankindex(
      xml(angebot.replace('konsolidiert-mit-erwaegungsgruenden', 'konsolidiert')),
      jetzt,
    );
    const reinerPfad = pfad.replace('konsolidiert-mit-erwaegungsgruenden', 'konsolidiert');
    const ergaenzt = mitGruenden.replace('<fassung ', '<fassung erwaegungsgruendeErgaenzt="true" ');
    expect(() =>
      pruefeDatenbankbestand(grundbestand, euIndex, [{ pfad, xml: ergaenzt }]),
    ).not.toThrow();
    expect(() =>
      pruefeDatenbankbestand(grundbestand, reineKonsolidierung, [
        { pfad: reinerPfad, xml: mitGruenden },
      ]),
    ).not.toThrow();
    expect(() =>
      pruefeDatenbankbestand(grundbestand, reineKonsolidierung, [
        { pfad: reinerPfad, xml: ergaenzt },
      ]),
    ).toThrow(/entspricht dem Fassungsangebot/);
  });
});

describe('Zeitmatrix des Datenbankabgleichs', () => {
  const alt = new Date('2026-01-01');
  const vorher = new Date('2026-01-02');
  const neu = new Date('2026-01-03');
  const zukunft = new Date('2026-01-05');
  const ungueltig = new Date(NaN);
  const jetzt = new Date('2026-01-04').getTime();

  it.each([
    ['ältere DB-Q', neu, vorher, vorher, alt, 'keineUebernahme'],
    ['gleiche DB-Q', neu, alt, neu, vorher, 'keineUebernahme'],
    ['ältere DB-Q ohne lokale N', neu, undefined, vorher, alt, 'keineUebernahme'],
    ['gleiche DB-Q mit ungültiger N', neu, ungueltig, neu, alt, 'keineUebernahme'],
    ['neuere DB-Q, gleiche N', vorher, alt, neu, alt, 'bestaetigen'],
    ['neuere DB-Q, ältere N', vorher, vorher, neu, alt, 'herunterladen'],
    ['neuere DB-Q, fehlende N', vorher, undefined, neu, alt, 'herunterladen'],
    ['neuere DB-Q, ungültige N', vorher, ungueltig, neu, alt, 'herunterladen'],
    ['neuere DB-Q, zukünftige N', vorher, zukunft, neu, alt, 'herunterladen'],
    ['fehlende lokale Q bei gleicher N', undefined, alt, neu, alt, 'herunterladen'],
    ['ungültige lokale Q bei gleicher N', ungueltig, alt, neu, alt, 'herunterladen'],
    ['zukünftige lokale Q bei gleicher N', zukunft, alt, neu, alt, 'herunterladen'],
    ['zukünftige DB-Q', undefined, alt, zukunft, alt, 'ungueltigesAngebot'],
    ['ungültige DB-N', vorher, alt, neu, ungueltig, 'ungueltigesAngebot'],
    ['DB-N nach DB-Q', vorher, alt, alt, vorher, 'ungueltigesAngebot'],
  ])('%s', (_fall, lokaleQ, lokaleN, dbQ, dbN, erwartet) => {
    expect(
      vergleicheDatenbankzeiten(
        { quellabrufzeit: lokaleQ, letzteNeuerung: lokaleN },
        { quellabrufzeit: dbQ, letzteNeuerung: dbN },
        jetzt,
      ),
    ).toBe(erwartet);
  });
});
