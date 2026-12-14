// gesetzeKopieren.test.ts
// Aktion kopieren in einem temporären Projektverzeichnis: Auswahl, Bestand, Ziel und Pfadgrenzen.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { liesGesetzeAufruf } from './gesetzeArgumente';
import { loeseAuswahlAuf } from './gesetzeAuswahl';
import { kopiereGesetze } from './gesetzeKopieren';

vi.mock('node:child_process', () => ({
  spawn: () => {
    throw new Error('kein Appstart');
  },
}));

let repository: string;
let ausserhalb: string;
let zeilen: string[];
const ziel = () => join(repository, 'arbeitsdaten/grundbestand');
const xml = (normgeber: string, datei: string, inhalt = `${normgeber}/${datei}`) => {
  mkdirSync(join(repository, 'arbeitsdaten/gesetzesxml', normgeber), { recursive: true });
  writeFileSync(join(repository, 'arbeitsdaten/gesetzesxml', normgeber, datei), inhalt);
};
const kopiere = (...argumente: string[]) => {
  const aufruf = liesGesetzeAufruf(['kopieren', ...argumente]);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  zeilen = [];
  return kopiereGesetze(
    { ...aufruf, repository, auswahl: loeseAuswahlAuf(aufruf.auswahl, repository) },
    (z) => zeilen.push(z),
  );
};
const kopien = () => readdirSync(ziel()).sort();
/** Name, Inhalt und Änderungszeit aller Dateien unter dem Ordner. */
const schnappschuss = (ordner: string): unknown =>
  readdirSync(ordner, { recursive: true, encoding: 'utf8' })
    .sort()
    .map((n) => {
      const pfad = join(ordner, n);
      const s = statSync(pfad);
      return [n, s.isFile() ? readFileSync(pfad, 'utf8') : 'ordner', s.mtimeMs];
    });

beforeEach(() => {
  repository = realpathSync(mkdtempSync(join(tmpdir(), 'lexlata-gesetze-kopieren-')));
  ausserhalb = realpathSync(mkdtempSync(join(tmpdir(), 'lexlata-gesetze-aussen-')));
  xml('de-bund', 'GG.xml');
  xml('de-bund', 'SGB 2.xml');
  xml('de-bw', 'PassG%2FPAuswG.xml');
  xml('eu', 'DSGVO.xml');
  // Fremder Normgeber im lokalen Bestand bleibt unberührt.
  xml('de-by', 'BayBO.xml');
});
afterEach(() => {
  rmSync(repository, { recursive: true, force: true });
  rmSync(ausserhalb, { recursive: true, force: true });
});

describe('kopieren', () => {
  it('alle: lokaler Bestand der drei Normgeber mit Normgeberzusatz, Originale unverändert', () => {
    const vorher = schnappschuss(join(repository, 'arbeitsdaten/gesetzesxml'));
    const fetch = vi.spyOn(globalThis, 'fetch');
    expect(kopiere('alle')).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(kopien()).toEqual([
      'DSGVO_eu.xml',
      'GG_de-bund.xml',
      'PassG%2FPAuswG_de-bw.xml',
      'SGB 2_de-bund.xml',
    ]);
    expect(readFileSync(join(ziel(), 'GG_de-bund.xml'), 'utf8')).toBe('de-bund/GG.xml');
    expect(schnappschuss(join(repository, 'arbeitsdaten/gesetzesxml'))).toEqual(vorher);
  });

  it('Normgeber, Einzelgesetze, Grundbestandsformat; nicht mehr gewählte Kopien entfallen', () => {
    expect(kopiere('alle')).toBe(0);
    expect(kopiere('de-bund')).toBe(0);
    expect(kopien()).toEqual(['GG_de-bund.xml', 'SGB 2_de-bund.xml']);
    expect(kopiere('de-bw:passg/pauswg', 'eu:DSGVO')).toBe(0);
    expect(kopien()).toEqual(['DSGVO_eu.xml', 'PassG%2FPAuswG_de-bw.xml']);
    writeFileSync(
      join(repository, 'liste.xml'),
      '<grundbestand version="1"><infos><geaendert>2026-11-18T12:00:00Z</geaendert></infos><inhalt><de-bund><gesetz>gg</gesetz></de-bund></inhalt></grundbestand>',
    );
    expect(kopiere('--liste', 'liste.xml')).toBe(0);
    expect(kopien()).toEqual(['GG_de-bund.xml']);
  });

  it('erneute Kopie ersetzt veraltete Inhalte und entfernt Kopien fehlender Gesetze', () => {
    expect(kopiere('de-bund')).toBe(0);
    xml('de-bund', 'GG.xml', 'neu');
    rmSync(join(repository, 'arbeitsdaten/gesetzesxml/de-bund/SGB 2.xml'));
    expect(kopiere('de-bund')).toBe(0);
    expect(kopien()).toEqual(['GG_de-bund.xml']);
    expect(readFileSync(join(ziel(), 'GG_de-bund.xml'), 'utf8')).toBe('neu');
  });

  it('fehlende explizite Eingabe: Exit 1, übrige Auswahl wird kopiert', () => {
    expect(kopiere('de-bund:GG', 'de-bund:Fehlt', 'de-bw:LBO')).toBe(1);
    expect(kopien()).toEqual(['GG_de-bund.xml']);
    expect(zeilen).toContain('  nicht kopiert: de-bund:Fehlt: kein GesetzesXML vorhanden');
  });

  it('Grundbestand gegen leeren Bestand meldet fehlende Eingaben', () => {
    mkdirSync(join(repository, 'docs/doku/testdaten'), { recursive: true });
    writeFileSync(
      join(repository, 'docs/doku/testdaten/grundbestand.xml'),
      '<grundbestand version="1"><infos><geaendert>2026-11-18T12:00:00Z</geaendert></infos><inhalt><eu><gesetz>DSGVO</gesetz><gesetz>AI Act</gesetz></eu></inhalt></grundbestand>',
    );
    expect(kopiere('grundbestand')).toBe(1);
    expect(kopien()).toEqual(['DSGVO_eu.xml']);
  });

  it('breiter leerer Bestand ist ein leerer erfolgreicher Lauf', () => {
    rmSync(join(repository, 'arbeitsdaten/gesetzesxml/eu'), { recursive: true });
    expect(kopiere('eu')).toBe(0);
    expect(kopien()).toEqual([]);
  });

  it.runIf(process.platform === 'linux')(
    'Kollision nach Kleinschreibung und Unicode-Form ist mehrdeutig, nicht kopiert',
    () => {
      xml('de-bund', 'gg.xml');
      xml('de-bund', 'A\u0308ndG.xml');
      xml('de-bund', '\u00C4ndG.xml');
      expect(kopiere('de-bund')).toBe(1);
      expect(kopien()).toEqual(['SGB 2_de-bund.xml']);
      expect(zeilen.join('\n')).toMatch(/de-bund:GG: mehrdeutiges GesetzesXML/i);
    },
  );

  it('Kopie in anderer Schreibweise wird ersetzt, nicht verdoppelt', () => {
    mkdirSync(ziel(), { recursive: true });
    writeFileSync(join(ziel(), 'gg_de-bund.xml'), 'alt');
    expect(kopiere('de-bund:GG')).toBe(0);
    expect(kopien()).toEqual(['GG_de-bund.xml']);
    expect(readFileSync(join(ziel(), 'GG_de-bund.xml'), 'utf8')).toBe('de-bund/GG.xml');
  });

  it('ungeeignete Dateinamen im Bestand sind Eingabefehler', () => {
    xml('de-bund', 'a%2fb.xml');
    expect(kopiere('de-bund')).toBe(1);
    expect(kopien()).toEqual(['GG_de-bund.xml', 'SGB 2_de-bund.xml']);
    expect(zeilen.join('\n')).toMatch(/a%2fb\.xml: Dateiname nicht im Kodierungsformat/);
  });
});

describe('kopieren: Pfadgrenzen und Vorschau', () => {
  it('Vorschau plant ohne Änderungen und ohne Ordnererstellung', () => {
    expect(kopiere('alle', '--vorschau')).toBe(0);
    expect(existsSync(ziel())).toBe(false);
    mkdirSync(ziel());
    writeFileSync(join(ziel(), 'Alt_eu.xml'), 'alt');
    const vorher = schnappschuss(repository);
    expect(kopiere('de-bund:GG', 'de-bund:Fehlt', '--vorschau')).toBe(1);
    expect(schnappschuss(repository)).toEqual(vorher);
    expect(zeilen).toEqual(
      expect.arrayContaining([
        '  geplant: de-bund:GG → GG_de-bund.xml',
        '  wird entfernt: Alt_eu.xml',
      ]),
    );
  });

  it.each([
    ['fremde Datei', () => writeFileSync(join(ziel(), 'notiz.txt'), 'x')],
    ['fremder Unterordner', () => mkdirSync(join(ziel(), 'unter'))],
    ['Kopie eines fremden Normgebers', () => writeFileSync(join(ziel(), 'X_de-by.xml'), 'x')],
    ['Verknüpfung', () => symlinkSync(join(ausserhalb), join(ziel(), 'GG_de-bund.xml'))],
    [
      'mehrdeutige Kopien',
      () => {
        writeFileSync(join(ziel(), 'GG_de-bund.xml'), 'x');
        writeFileSync(join(ziel(), 'G%47_de-bund.xml'), 'x');
      },
    ],
  ])('Ziel mit fremdem Inhalt (%s) wird vor jeder Änderung abgelehnt', (_, anlegen) => {
    mkdirSync(ziel(), { recursive: true });
    anlegen();
    const vorher = schnappschuss(ziel());
    expect(() => kopiere('alle')).toThrow(/fremden Inhalt|mehrdeutige Kopien/);
    expect(schnappschuss(ziel())).toEqual(vorher);
  });

  it.each([
    ['arbeitsdaten/gesetzesxml/de-bund'],
    ['arbeitsdaten/quelldateien'],
    ['arbeitsdaten/berichte/x'],
    ['ARBEITSDATEN/Gesetzesxml'],
    ['arbeitsdaten'],
    ['src-tauri/resources/x'],
    ['docs/daten/praefixstrukturen'],
    ['.'],
    ['..'],
  ])('Überlappung mit geschütztem Bestand: %s', (zielangabe) => {
    const vorher = schnappschuss(repository);
    expect(() => kopiere('alle', '--ziel', zielangabe)).toThrow(/Ausgabeordner/);
    expect(schnappschuss(repository)).toEqual(vorher);
  });

  it('Ziel über eine Verknüpfung im Pfad oder als Verknüpfung wird abgelehnt', () => {
    symlinkSync(ausserhalb, join(repository, 'verweis'));
    expect(() => kopiere('alle', '--ziel', 'verweis/kopie')).toThrow(/Verknüpfung/);
    expect(() => kopiere('alle', '--ziel', 'verweis')).toThrow(/Verknüpfung/);
    expect(readdirSync(ausserhalb)).toEqual([]);
  });

  it('Ziel als Datei wird abgelehnt; absolutes Ziel außerhalb und Unterordner im Repository zulässig', () => {
    writeFileSync(join(repository, 'datei'), 'x');
    expect(() => kopiere('alle', '--ziel', 'datei')).toThrow(/Kein echtes Verzeichnis/);
    expect(kopiere('eu', '--ziel', join(ausserhalb, 'neu'))).toBe(0);
    expect(readdirSync(join(ausserhalb, 'neu'))).toEqual(['DSGVO_eu.xml']);
    expect(kopiere('eu', '--ziel', 'eigene/kopie')).toBe(0);
    expect(readdirSync(join(repository, 'eigene/kopie'))).toEqual(['DSGVO_eu.xml']);
  });

  it('verlinkter GesetzesXML-Ordner wird nicht gelesen', () => {
    rmSync(join(repository, 'arbeitsdaten/gesetzesxml/eu'), { recursive: true });
    mkdirSync(join(ausserhalb, 'eu'));
    writeFileSync(join(ausserhalb, 'eu/X.xml'), 'x');
    symlinkSync(join(ausserhalb, 'eu'), join(repository, 'arbeitsdaten/gesetzesxml/eu'));
    expect(() => kopiere('eu')).toThrow(/Verknüpfung/);
    expect(existsSync(ziel())).toBe(false);
  });
});
