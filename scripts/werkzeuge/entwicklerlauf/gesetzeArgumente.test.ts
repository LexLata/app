// gesetzeArgumente.test.ts
// Aufrufvertrag und Auswahlauflösung von `npm run gesetze` ohne Seiteneffekte.
import { mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gesetzeHilfe, liesGesetzeAufruf } from './gesetzeArgumente';
import { loeseAuswahlAuf } from './gesetzeAuswahl';

const auswahl = (...argumente: string[]) => {
  const aufruf = liesGesetzeAufruf(['kopieren', ...argumente]);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  return aufruf.auswahl;
};

describe('Aufruf lesen', () => {
  it.each([
    [['alle'], { art: 'alle' }],
    [['eu'], { art: 'normgeber', normgeber: 'eu' }],
    [['grundbestand'], { art: 'grundbestand' }],
    [['--liste', 'a b.xml'], { art: 'liste', pfad: 'a b.xml' }],
    [
      ['de-bund:SGB 2', 'eu:DSGVO', 'de-bw:PassG/PAuswG'],
      {
        art: 'gesetze',
        referenzen: [
          { normgeber: 'de-bund', kurztitel: 'SGB 2' },
          { normgeber: 'eu', kurztitel: 'DSGVO' },
          { normgeber: 'de-bw', kurztitel: 'PassG/PAuswG' },
        ],
      },
    ],
    // Komma trennt nicht, nur der erste Doppelpunkt.
    [
      ['de-bund:A, B:C'],
      { art: 'gesetze', referenzen: [{ normgeber: 'de-bund', kurztitel: 'A, B:C' }] },
    ],
  ])('Auswahl %j', (argumente, erwartet) => {
    expect(auswahl(...argumente)).toEqual(erwartet);
  });

  it('Optionen in beliebiger Reihenfolge nach der Aktion', () => {
    expect(
      liesGesetzeAufruf(['kopieren', '--ziel', 'x', 'de-bw', '--vorschau', '--debug']),
    ).toEqual({
      art: 'auftrag',
      aktion: 'kopieren',
      auswahl: { art: 'normgeber', normgeber: 'de-bw' },
      vorschau: true,
      debug: true,
      neu: false,
      ziel: 'x',
    });
  });

  it.each([
    [[], /Aktion fehlt/],
    [['diagnose', 'alle'], /Unbekannte Aktion/],
    [['kopieren', 'alle', '--importindizes', 'arbeitsdaten/x'], /gilt nicht für kopieren/],
    [['praefixdiagnose', 'alle', '--importindizes', 'arbeitsdaten/x'], /gilt nicht für/],
    [['verweisdiagnose', 'alle', '--importindizes'], /braucht einen PFAD/],
    [['verweisdiagnose', 'alle', '--neu'], /--neu gilt nicht für verweisdiagnose/],
    [['praefixdiagnose', 'alle', '--anzahl', '1'], /--anzahl gilt nicht für praefixdiagnose/],
    [['verweisdiagnose', 'europarat:EMRK'], /Nicht unterstützter Normgeber: europarat/],
    [['praefixdiagnose', 'de-by'], /Nicht unterstützter Normgeber: de-by/],
    [['praefixstrukturen', 'alle', '--neu', '--anzahl', '2'], /nicht mit --neu/],
    [['kopieren'], /Auswahl fehlt/],
    [['kopieren', 'alle', 'de-bund'], /Genau eine Auswahl/],
    [['kopieren', 'alle', 'de-bund:GG'], /nicht mischbar/],
    [['kopieren', 'grundbestand', '--liste', 'x.xml'], /nicht mit weiteren Auswahlangaben/],
    [['kopieren', 'de-bund:GG', 'de-bund:gg'], /doppelt/],
    [['kopieren', 'de-bund:'], /Kurztitel fehlt/],
    [['kopieren', 'de-by'], /Nicht unterstützter Normgeber: de-by/],
    [['kopieren', 'europarat:EMRK'], /Nicht unterstützter Normgeber: europarat/],
    [['kopieren', 'Alle'], /Unbekannte Auswahl/],
    [['kopieren', 'alle', '--neu'], /--neu gilt nicht für kopieren/],
    [['kopieren', 'alle', '--vorschau', '--vorschau'], /mehrfach/],
    [['kopieren', 'alle', '--ziel'], /braucht einen PFAD/],
    [['kopieren', 'alle', '--ziel', '--vorschau'], /braucht einen PFAD/],
    [['kopieren', '--liste'], /braucht einen PFAD/],
    [['kopieren', 'alle', '--hilfe'], /--hilfe steht allein/],
    [['--hilfe', 'kopieren'], /--hilfe steht allein/],
  ])('lehnt %j ab', (argumente, meldung) => {
    expect(() => liesGesetzeAufruf(argumente)).toThrow(meldung);
  });

  it('Hilfe allein oder mit Aktion; nennt nur freigeschaltete Aktionen', () => {
    expect(liesGesetzeAufruf(['--hilfe'])).toEqual({ art: 'hilfe' });
    expect(liesGesetzeAufruf(['kopieren', '--hilfe'])).toEqual({
      art: 'hilfe',
      aktion: 'kopieren',
    });
    const hilfe = gesetzeHilfe();
    expect(hilfe).toContain('kopieren');
    expect(hilfe).toContain('--ziel PFAD');
    expect(hilfe).toContain('gesetzesxml');
    expect(hilfe).toContain('--anzahl N');
    expect(hilfe).toContain('quelldateien');
    expect(hilfe).toContain('praefixstrukturen');
    expect(hilfe).toContain('verweisdiagnose');
    expect(hilfe).toContain('praefixdiagnose');
    expect(hilfe).toContain('--importindizes PFAD');
    expect(gesetzeHilfe('praefixdiagnose')).not.toMatch(/--importindizes|--neu|--anzahl|--ziel/);
  });

  it('Diagnosen: Importindexoption nur für die Verweisdiagnose, Auswahl wie bei allen Aktionen', () => {
    expect(
      liesGesetzeAufruf(['verweisdiagnose', '--importindizes', 'arbeitsdaten/i', 'grundbestand']),
    ).toEqual({
      art: 'auftrag',
      aktion: 'verweisdiagnose',
      auswahl: { art: 'grundbestand' },
      vorschau: false,
      debug: false,
      neu: false,
      importindizes: 'arbeitsdaten/i',
    });
    expect(liesGesetzeAufruf(['praefixdiagnose', 'de-bund:GG', 'eu:DSGVO'])).toMatchObject({
      aktion: 'praefixdiagnose',
      auswahl: { art: 'gesetze' },
    });
  });
});

describe('Auswahl auflösen', () => {
  let repository: string;
  const liste = (inhalt: string) =>
    `<grundbestand version="1"><infos><geaendert>2026-11-18T12:00:00Z</geaendert></infos><inhalt>${inhalt}</inhalt></grundbestand>`;
  beforeEach(() => {
    repository = realpathSync(mkdtempSync(join(tmpdir(), 'lexlata-gesetze-auswahl-')));
  });
  afterEach(() => rmSync(repository, { recursive: true, force: true }));

  it('Normgeber und alle bleiben breit', () => {
    expect(loeseAuswahlAuf(auswahl('alle'), repository)).toEqual({
      art: 'breit',
      normgeber: ['de-bund', 'de-bw', 'eu'],
    });
    expect(loeseAuswahlAuf(auswahl('de-bw'), repository)).toEqual({
      art: 'breit',
      normgeber: ['de-bw'],
    });
  });

  it('eigene Liste relativ zum Projektverzeichnis, bei jedem Aufruf neu gelesen', () => {
    writeFileSync(join(repository, 'l.xml'), liste('<eu><gesetz>DSGVO</gesetz></eu>'));
    expect(loeseAuswahlAuf(auswahl('--liste', 'l.xml'), repository)).toEqual({
      art: 'explizit',
      referenzen: [{ normgeber: 'eu', kurztitel: 'DSGVO' }],
      liste: { pfad: join(repository, 'l.xml'), sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
    writeFileSync(
      join(repository, 'l.xml'),
      liste('<de-bw><gesetz>LBO</gesetz></de-bw><de-bund><gesetz>GG</gesetz></de-bund>'),
    );
    expect(loeseAuswahlAuf(auswahl('--liste', 'l.xml'), repository)).toEqual({
      art: 'explizit',
      referenzen: [
        { normgeber: 'de-bund', kurztitel: 'GG' },
        { normgeber: 'de-bw', kurztitel: 'LBO' },
      ],
      liste: { pfad: join(repository, 'l.xml'), sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
  });

  it.each([
    ['leere Liste', liste(''), /leer/],
    ['bereits korrigierte Gruppe <bund>', liste('<bund><gesetz>GG</gesetz></bund>'), /<bund>/],
    ['Gruppe <bw>', liste('<bw><gesetz>LBO</gesetz></bw>'), /<bw>/],
    ['fremder Normgeber', liste('<de-by><gesetz>X</gesetz></de-by>'), /<de-by>/],
    ['Dublette', liste('<eu><gesetz>A</gesetz><gesetz>a</gesetz></eu>'), /Doppelt/],
  ])('lehnt Liste ab: %s', (_, inhalt, meldung) => {
    writeFileSync(join(repository, 'l.xml'), inhalt);
    expect(() => loeseAuswahlAuf(auswahl('--liste', 'l.xml'), repository)).toThrow(meldung);
    expect(readdirSync(repository)).toEqual(['l.xml']);
  });

  it('fehlende Liste', () => {
    expect(() => loeseAuswahlAuf(auswahl('--liste', 'fehlt.xml'), repository)).toThrow(
      /nicht lesbar/,
    );
  });

  it('Grundbestand: mitgelieferte Liste mit Gruppen de-bund, de-bw und eu', () => {
    const projekt = realpathSync(new URL('../../../', import.meta.url));
    const aufgeloest = loeseAuswahlAuf(auswahl('grundbestand'), projekt);
    if (aufgeloest.art !== 'explizit') throw new Error('nicht explizit');
    expect(new Set(aufgeloest.referenzen.map((r) => r.normgeber))).toEqual(
      new Set(['de-bund', 'de-bw', 'eu']),
    );
  });
});

describe('Aktion gesetzesxml', () => {
  it('liest --anzahl als positive Höchstzahl', () => {
    expect(liesGesetzeAufruf(['gesetzesxml', 'eu', '--anzahl', '3'])).toMatchObject({
      aktion: 'gesetzesxml',
      anzahl: 3,
    });
    expect(liesGesetzeAufruf(['gesetzesxml', 'alle'])).not.toHaveProperty('anzahl');
  });
  it('liest --neu nur für gesetzesxml', () => {
    expect(liesGesetzeAufruf(['gesetzesxml', '--neu', 'eu'])).toMatchObject({ neu: true });
    expect(liesGesetzeAufruf(['gesetzesxml', 'eu'])).toMatchObject({ neu: false });
  });
  it.each([
    ['gesetzesxml', 'eu', '--anzahl', '0'],
    ['gesetzesxml', 'eu', '--anzahl', '-1'],
    ['gesetzesxml', 'eu', '--anzahl', '1.5'],
    ['gesetzesxml', 'eu', '--anzahl', '9007199254740993'],
    ['gesetzesxml', 'eu', '--anzahl'],
    ['gesetzesxml', 'eu', '--anzahl', '1', '--anzahl', '2'],
    ['kopieren', 'eu', '--anzahl', '1'],
    ['gesetzesxml', 'eu', '--ziel', 'x'],
    ['gesetzesxml', 'eu', '--neu', '--anzahl', '1'],
    ['gesetzesxml', 'eu', '--neu', '--neu'],
  ])('weist %j ab', (...argumente) => {
    expect(() => liesGesetzeAufruf(argumente)).toThrow(/Hilfe: npm run gesetze/);
  });
  it('liest --neu und --anzahl auch für quelldateien', () => {
    expect(liesGesetzeAufruf(['quelldateien', 'de-bw', '--anzahl', '2'])).toMatchObject({
      aktion: 'quelldateien',
      anzahl: 2,
      neu: false,
    });
    expect(liesGesetzeAufruf(['quelldateien', '--neu', 'eu:DSGVO'])).toMatchObject({ neu: true });
    expect(() => liesGesetzeAufruf(['quelldateien', 'eu', '--ziel', 'x'])).toThrow(
      /gilt nicht für quelldateien/,
    );
  });
  it('nennt die Aktion und ihre Optionen in der Hilfe', () => {
    expect(gesetzeHilfe('quelldateien')).toContain('kein GesetzesXML');
    const hilfe = gesetzeHilfe('gesetzesxml');
    expect(hilfe).toContain('--anzahl N');
    expect(hilfe).not.toContain('--ziel');
  });
});
