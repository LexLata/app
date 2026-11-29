import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  grosseOrdnerFinden,
  liesAusnahmen,
  ordnergroesseHinweise,
} from './ordnergroesse-pruefen.mjs';

const skript = fileURLToPath(new URL('./ordnergroesse-pruefen.mjs', import.meta.url));
let wurzel: string;
beforeEach(() => {
  wurzel = mkdtempSync(join(tmpdir(), 'lexlata-ordnergroesse-'));
});
afterEach(() => {
  rmSync(wurzel, { recursive: true, force: true });
});

function dateien(ordner: string, namen: string[]) {
  const pfad = join(wurzel, ordner);
  mkdirSync(pfad, { recursive: true });
  for (const name of namen) writeFileSync(join(pfad, name), '');
}
function nummeriert(anzahl: number, muster: (i: number) => string) {
  return Array.from({ length: anzahl }, (_, i) => muster(i));
}
function ausnahmenAnlegen(inhalt: string) {
  dateien('scripts/pruefungen/codequalitaet/dateistruktur', []);
  writeFileSync(
    join(wurzel, 'scripts/pruefungen/codequalitaet/dateistruktur/ordnergroesse-ausnahmen.json'),
    inhalt,
  );
}
function ausnahme(ordner: string, anzahl: number) {
  return { ordner, anzahl, begruendung: 'Gleichartige Einzeldateien.' };
}
function starten() {
  return spawnSync(process.execPath, [skript], { cwd: wurzel, encoding: 'utf8' });
}

describe('Ordnergrößenprüfung', () => {
  it('meldet erst ab 21 Dateien und zählt Tests nicht mit', () => {
    dateien(
      'src/genau',
      nummeriert(20, (i) => `d${i}.ts`),
    );
    dateien('src/mit-tests', [
      ...nummeriert(20, (i) => `d${i}.ts`),
      ...nummeriert(6, (i) => `d${i}.test.ts`),
      'e.integration.test.tsx',
      'test_auswertung.py',
    ]);
    dateien(
      'src/mehr',
      nummeriert(21, (i) => `d${i}.ts`),
    );
    expect(grosseOrdnerFinden(wurzel)).toEqual([{ pfad: 'src/mehr', anzahl: 21 }]);
  });

  it('zählt Unterordner getrennt', () => {
    dateien(
      'src/a',
      nummeriert(12, (i) => `d${i}.tsx`),
    );
    dateien(
      'src/a/b',
      nummeriert(12, (i) => `d${i}.ts`),
    );
    expect(grosseOrdnerFinden(wurzel)).toEqual([]);
  });

  it('zählt Skripte, Konfiguration und JSON, aber keine Ressourcen und generierten Dateien', () => {
    dateien('scripts/x', [
      ...nummeriert(12, (i) => `s${i}.mjs`),
      'a.cjs',
      'b.js',
      'c.py',
      'd.sh',
      'e.rs',
      'f.css',
      'about.toml',
      'baseline.json',
      'tsconfig.json',
      ...nummeriert(8, (i) => `t${i}.test.ts`),
    ]);
    dateien('src/y', [
      ...nummeriert(19, (i) => `d${i}.ts`),
      'daten.json',
      'gesetzesrangliste.json',
      'muster.xml',
      'akt.fmx4',
      'text.md',
      'schrift.woff2',
      'bild.svg',
      'x.pyc',
      '.DS_Store',
    ]);
    dateien(
      'src/y/__snapshots__',
      nummeriert(25, (i) => `d${i}.test.ts.snap`),
    );
    dateien(
      'src/y/testdaten',
      nummeriert(25, (i) => `d${i}.ts`),
    );
    dateien(
      'src/y/node_modules',
      nummeriert(25, (i) => `d${i}.js`),
    );
    dateien(
      'scripts/__pycache__',
      nummeriert(25, (i) => `d${i}.py`),
    );
    expect(grosseOrdnerFinden(wurzel)).toEqual([
      { pfad: 'scripts/x', anzahl: 21 },
      { pfad: 'src/y', anzahl: 21 },
    ]);
  });

  it('meldet mehrere Funde sortiert, je Ordner einmal, mit Exit 0', () => {
    for (const ordner of ['src/z', 'scripts/b', 'src/a']) {
      dateien(
        ordner,
        nummeriert(22, (i) => `d${i}.ts`),
      );
    }
    const ergebnis = starten();
    expect(ergebnis.status).toBe(0);
    expect(ergebnis.stderr).toBe('');
    expect(ergebnis.stdout.trim().split('\n')).toEqual(
      ['scripts/b', 'src/a', 'src/z'].map(
        (pfad) =>
          `WARNUNG: Ordner ${pfad} enthält 22 Dateien (Richtwert 20). ` +
          'Eine Umstrukturierung ist vor der Umsetzung mit dem Nutzer abzustimmen. ' +
          'Keine künstliche Aufteilung allein zur Einhaltung des Richtwerts.',
      ),
    );
  });

  it.skipIf(process.platform === 'win32')('folgt keinen symbolischen Verweisen', () => {
    dateien(
      'ziel',
      nummeriert(25, (i) => `d${i}.ts`),
    );
    dateien(
      'src/a',
      nummeriert(20, (i) => `d${i}.ts`),
    );
    symlinkSync(join(wurzel, 'ziel'), join(wurzel, 'src/verweis'));
    symlinkSync(join(wurzel, 'ziel/d0.ts'), join(wurzel, 'src/a/verweis.ts'));
    expect(grosseOrdnerFinden(wurzel)).toEqual([]);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'beendet bei Lesefehlern erfolglos',
    () => {
      dateien('src/gesperrt', ['a.ts']);
      chmodSync(join(wurzel, 'src/gesperrt'), 0o000);
      try {
        const ergebnis = starten();
        expect(ergebnis.status).not.toBe(0);
        expect(ergebnis.stderr).toContain('src/gesperrt');
      } finally {
        chmodSync(join(wurzel, 'src/gesperrt'), 0o755);
      }
    },
  );

  describe('Ausnahmen', () => {
    it('unterdrückt den Hinweis bei exakt erlaubter Anzahl', () => {
      dateien(
        'src/gross',
        nummeriert(23, (i) => `d${i}.ts`),
      );
      expect(ordnergroesseHinweise(wurzel, [ausnahme('src/gross', 23)])).toEqual([]);
    });

    it('meldet jede Abweichung von der erlaubten Anzahl, auch nach unten', () => {
      dateien(
        'src/mehr',
        nummeriert(24, (i) => `d${i}.ts`),
      );
      dateien(
        'src/weniger',
        nummeriert(22, (i) => `d${i}.ts`),
      );
      const hinweise = ordnergroesseHinweise(wurzel, [
        ausnahme('src/weniger', 23),
        ausnahme('src/mehr', 23),
      ]);
      expect(hinweise).toHaveLength(2);
      expect(hinweise[0]).toMatch(
        /^WARNUNG: Ordner src\/mehr enthält jetzt 24 Dateien, die Ausnahme erlaubt genau 23/,
      );
      expect(hinweise[1]).toMatch(
        /^WARNUNG: Ordner src\/weniger enthält jetzt 22 Dateien, die Ausnahme erlaubt genau 23/,
      );
      expect(hinweise[0]).toContain('mit dem Nutzer abzustimmen');
    });

    it('verlangt das Streichen, wenn der Ordner den Richtwert einhält oder fehlt', () => {
      dateien(
        'src/klein',
        nummeriert(20, (i) => `d${i}.ts`),
      );
      const hinweise = ordnergroesseHinweise(wurzel, [
        ausnahme('src/klein', 23),
        ausnahme('src/weg', 23),
      ]);
      expect(hinweise).toHaveLength(2);
      expect(hinweise[0]).toMatch(
        /^WARNUNG: Ordner src\/klein hält mit 20 Dateien den Richtwert 20 ein/,
      );
      expect(hinweise[0]).toContain('Ausnahme streichen');
      expect(hinweise[1]).toMatch(
        /^WARNUNG: Die Ausnahme für src\/weg verweist auf keinen geprüften Ordner/,
      );
    });

    it('meldet Ordner ohne Ausnahme weiterhin', () => {
      dateien(
        'src/gross',
        nummeriert(21, (i) => `d${i}.ts`),
      );
      expect(ordnergroesseHinweise(wurzel, [])).toEqual([
        expect.stringMatching(/^WARNUNG: Ordner src\/gross enthält 21 Dateien \(Richtwert 20\)/),
      ]);
    });

    it('weist ungültige Ausnahmelisten zurück', () => {
      expect(() => liesAusnahmen('kein json')).toThrow(/kein gültiges JSON/);
      expect(() => liesAusnahmen('{}')).toThrow(/"ausnahmen"/);
      const liste = (eintraege: unknown[]) => JSON.stringify({ ausnahmen: eintraege });
      expect(() => liesAusnahmen(liste([{ ordner: 'src/a', anzahl: 23 }]))).toThrow(/Begründung/);
      expect(() => liesAusnahmen(liste([ausnahme('src/a', 20)]))).toThrow(/über 20/);
      expect(() => liesAusnahmen(liste([ausnahme('src/a', 22.5)]))).toThrow(/ganze Zahl/);
      expect(() => liesAusnahmen(liste([{ ...ausnahme('', 23) }]))).toThrow(/Ordner/);
      expect(() => liesAusnahmen(liste([ausnahme('src/a', 23), ausnahme('src/a', 24)]))).toThrow(
        /doppelt/,
      );
      expect(liesAusnahmen(liste([ausnahme('src/a', 23)]))).toEqual([ausnahme('src/a', 23)]);
    });

    it('liest die Ausnahmeliste des Projekts und beendet bei ungültiger Liste erfolglos', () => {
      dateien(
        'src/gross',
        nummeriert(23, (i) => `d${i}.ts`),
      );
      ausnahmenAnlegen(JSON.stringify({ ausnahmen: [ausnahme('src/gross', 23)] }));
      const erfolgreich = starten();
      expect(erfolgreich.status).toBe(0);
      expect(erfolgreich.stdout).toBe('');

      ausnahmenAnlegen('{"ausnahmen": [{"ordner": "src/gross", "anzahl": 23}]}');
      const ungueltig = starten();
      expect(ungueltig.status).not.toBe(0);
      expect(ungueltig.stderr).toContain('Begründung');
    });
  });
});
