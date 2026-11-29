import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shellAufrufe, skriptstrukturPruefen } from './skriptstruktur-pruefen.mjs';

const skript = fileURLToPath(new URL('./skriptstruktur-pruefen.mjs', import.meta.url));
let wurzel: string;
beforeEach(() => {
  wurzel = mkdtempSync(join(tmpdir(), 'lexlata-skriptstruktur-'));
});
afterEach(() => {
  rmSync(wurzel, { recursive: true, force: true });
});

function datei(pfad: string, inhalt = '') {
  mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
  writeFileSync(join(wurzel, pfad), inhalt);
}
function paket(scripts: Record<string, string>, lintStaged: Record<string, string[]> = {}) {
  datei('package.json', JSON.stringify({ scripts, 'lint-staged': lintStaged }));
}
function pfadeUndErwartung() {
  return skriptstrukturPruefen(wurzel).map((v: { pfad: string; erwartet: string }) => [
    v.pfad,
    v.erwartet,
  ]);
}

describe('Skriptstruktur: Ablage der Einstiege', () => {
  it('akzeptiert korrekt abgelegte Einstiege, Tests und Konfigurationen', () => {
    paket({
      'pruefen:a': 'node scripts/pruefungen/a.mjs',
      audit: 'bash scripts/audit/audit.sh',
      werkzeug: 'node scripts/werkzeuge/w.mjs --option wert',
      version: 'node scripts/pruefungen/a.mjs --nachziehen',
    });
    datei('scripts/pruefungen/a.mjs', "import './hilfe.mjs';");
    datei('scripts/pruefungen/hilfe.mjs');
    datei('scripts/audit/audit.sh', 'node scripts/audit/b.mjs\n');
    datei('scripts/audit/b.mjs');
    datei('scripts/werkzeuge/w.mjs');
    datei('scripts/werkzeuge/stryker.config.mjs', "import '../pruefungen/hilfe.mjs';");
    datei('scripts/pruefungen/a.test.ts', "import '../werkzeuge/w.mjs';");
    datei('scripts/audit/test_x.py', 'from w import x\n');
    datei('scripts/tsconfig.json', '{}');
    expect(skriptstrukturPruefen(wurzel)).toEqual([]);
  });

  it('meldet falsch abgelegte Prüf-, Audit- und Werkzeugeinstiege', () => {
    paket({
      'pruefen:a': 'node scripts/werkzeuge/a.mjs',
      'vollpruefen:b': 'node scripts/audit/b.mjs',
      audit: 'bash scripts/werkzeuge/audit.sh',
      werkzeug: 'node scripts/audit/w.mjs',
      anderes: 'node scripts/pruefungen/nur-werkzeug.mjs',
    });
    for (const pfad of [
      'scripts/werkzeuge/a.mjs',
      'scripts/audit/b.mjs',
      'scripts/werkzeuge/audit.sh',
      'scripts/audit/w.mjs',
      'scripts/pruefungen/nur-werkzeug.mjs',
    ]) {
      datei(pfad);
    }
    expect(pfadeUndErwartung()).toEqual([
      ['scripts/audit/b.mjs', 'scripts/pruefungen'],
      ['scripts/audit/w.mjs', 'scripts/werkzeuge'],
      ['scripts/pruefungen/nur-werkzeug.mjs', 'scripts/werkzeuge'],
      ['scripts/werkzeuge/a.mjs', 'scripts/pruefungen'],
      ['scripts/werkzeuge/audit.sh', 'scripts/audit'],
    ]);
  });

  it('meldet audit-eigene Aufrufe unter pruefungen, nicht aber wiederverwendete Prüfungen', () => {
    paket({ audit: 'bash scripts/audit/audit.sh', 'pruefen:x': 'node scripts/pruefungen/x.mjs' });
    datei(
      'scripts/audit/audit.sh',
      [
        'node scripts/pruefungen/x.mjs',
        'node scripts/pruefungen/baseline.mjs',
        'node scripts/pruefungen/nur-audit.mjs',
      ].join('\n'),
    );
    datei('scripts/pruefungen/x.mjs', "import { b } from './baseline.mjs';");
    datei('scripts/pruefungen/baseline.mjs');
    datei('scripts/pruefungen/nur-audit.mjs');
    expect(pfadeUndErwartung()).toEqual([['scripts/pruefungen/nur-audit.mjs', 'scripts/audit']]);
  });

  it('erfasst Einstiege aus lint-staged und Git-Hooks', () => {
    paket({}, { '*.ts': ['eslint --fix', 'node scripts/werkzeuge/lint.mjs vitest related'] });
    datei('.husky/pre-commit', 'pruefe_still "x" node scripts/audit/hook.mjs --staged\n');
    datei('scripts/werkzeuge/lint.mjs');
    datei('scripts/audit/hook.mjs');
    expect(skriptstrukturPruefen(wurzel)).toEqual([
      {
        pfad: 'scripts/audit/hook.mjs',
        quelle: '.husky/pre-commit',
        erwartet: 'scripts/pruefungen',
      },
      {
        pfad: 'scripts/werkzeuge/lint.mjs',
        quelle: 'package.json lint-staged["*.ts"]',
        erwartet: 'scripts/pruefungen',
      },
    ]);
  });
});

describe('Skriptstruktur: direkte Abhängigkeiten', () => {
  beforeEach(() => paket({}));

  it('verbietet Abhängigkeiten regulärer Prüfungen nach Audit und Werkzeugen', () => {
    datei(
      'scripts/pruefungen/p.mjs',
      "import { a } from '../audit/a.mjs';\nconst w = require('../werkzeuge/w.cjs');",
    );
    datei('scripts/audit/a.mjs');
    datei('scripts/werkzeuge/w.cjs');
    expect(skriptstrukturPruefen(wurzel).map((v: { pfad: string }) => v.pfad)).toEqual([
      'scripts/audit/a.mjs',
      'scripts/werkzeuge/w.cjs',
    ]);
  });

  it('erlaubt Audit und Werkzeugen die Wiederverwendung von Prüfungen und gemeinsamen Hilfen', () => {
    datei('scripts/audit/a.mjs', "import '../pruefungen/p.mjs';\nimport '../gemeinsam/g.ts';");
    datei('scripts/werkzeuge/w.ts', "export * from '../pruefungen/p.mjs';");
    datei('scripts/pruefungen/p.mjs', "import '../gemeinsam/g.ts';");
    datei('scripts/gemeinsam/g.ts', "import './h.ts';");
    datei('scripts/gemeinsam/h.ts');
    expect(skriptstrukturPruefen(wurzel)).toEqual([]);
  });

  it('verbietet Abhängigkeiten zwischen Audit und Werkzeugen in beiden Richtungen', () => {
    datei('scripts/audit/a.mjs', "const m = await import('../werkzeuge/w.mjs');");
    datei('scripts/werkzeuge/w.mjs', "import { a } from '../audit/a.mjs';");
    expect(skriptstrukturPruefen(wurzel)).toEqual([
      {
        pfad: 'scripts/audit/a.mjs',
        quelle: 'scripts/werkzeuge/w.mjs',
        erwartet:
          'Abhängigkeit von scripts/werkzeuge nur nach scripts/pruefungen, scripts/werkzeuge, scripts/gemeinsam',
      },
      {
        pfad: 'scripts/werkzeuge/w.mjs',
        quelle: 'scripts/audit/a.mjs',
        erwartet:
          'Abhängigkeit von scripts/audit nur nach scripts/pruefungen, scripts/audit, scripts/gemeinsam',
      },
    ]);
  });

  it('verbietet Rückabhängigkeiten gemeinsamer Hilfen', () => {
    datei(
      'scripts/gemeinsam/g.mjs',
      "import '../pruefungen/p.mjs';\nconst x = createRequire(import.meta.url)('../audit/a.cjs');",
    );
    datei('scripts/pruefungen/p.mjs');
    datei('scripts/audit/a.cjs');
    expect(skriptstrukturPruefen(wurzel).map((v: { pfad: string }) => v.pfad)).toEqual([
      'scripts/audit/a.cjs',
      'scripts/pruefungen/p.mjs',
    ]);
  });

  it('erkennt Python-Hilfen über sys.path.insert und Shellaufrufe in Skripten', () => {
    datei('scripts/gemeinsam/_hilfe.py');
    datei(
      'scripts/audit/analyse.py',
      'import sys\nsys.path.insert(0, str(Path(__file__).parent.parent / "gemeinsam"))\nfrom _hilfe import f\n',
    );
    datei(
      'scripts/werkzeuge/gruppe/auswertung.py',
      'sys.path.insert(0, str(Path(__file__).parent.parent.parent / "audit"))\nfrom analyse import g\n',
    );
    datei('scripts/pruefungen/lauf.sh', 'cd "$(dirname "$0")/.." || exit 1\nbash werkzeuge/w.sh\n');
    datei('scripts/werkzeuge/w.sh');
    expect(skriptstrukturPruefen(wurzel).map((v: { quelle: string }) => v.quelle)).toEqual([
      'scripts/werkzeuge/gruppe/auswertung.py',
      'scripts/pruefungen/lauf.sh',
    ]);
  });
});

describe('Skriptstruktur: Aufrufformen', () => {
  it('folgt eindeutigen npm-Weiterleitungen mit dem Kontext des Aufrufers', () => {
    paket({ 'pruefen:a': 'npm run --silent helfer', helfer: 'node scripts/werkzeuge/h.mjs' });
    datei('scripts/werkzeuge/h.mjs');
    expect(skriptstrukturPruefen(wurzel)).toEqual([
      {
        pfad: 'scripts/werkzeuge/h.mjs',
        quelle: 'package.json scripts.pruefen:a → package.json scripts.helfer',
        erwartet: 'scripts/pruefungen',
      },
    ]);
  });

  it('berücksichtigt statisches cd, Unterschalen, relative Pfade, Optionen und Anführungszeichen', () => {
    expect(
      shellAufrufe(
        'cd src-tauri && node --no-warnings "../scripts/a.mjs" cargo test; (cd x && sh ./b.sh); python3 scripts/c.py',
      ),
    ).toEqual([
      { datei: 'scripts/a.mjs' },
      { datei: 'src-tauri/x/b.sh' },
      { datei: 'src-tauri/scripts/c.py' },
    ]);
    expect(shellAufrufe('out=$(cd sub && node ../d.mjs 2>&1); node e.mjs')).toEqual([
      { datei: 'd.mjs' },
      { datei: 'e.mjs' },
    ]);
  });

  it('normalisiert Windows-Pfadtrenner', () => {
    expect(shellAufrufe('node scripts\\pruefungen\\a.mjs')).toEqual([
      { datei: 'scripts/pruefungen/a.mjs' },
    ]);
  });

  it('wertet externe Programme und nicht eindeutige Aufrufe nicht als Einstieg', () => {
    expect(
      shellAufrufe(
        [
          'npx vitest run scripts/werkzeuge/x.test.ts',
          'eslint scripts/werkzeuge',
          'node -e "require(\'./scripts/werkzeuge/y.mjs\')"',
          'node "$SKRIPT"',
          'cd "$ORDNER" && node z.mjs',
          'echo "node scripts/werkzeuge/w.mjs" # node scripts/werkzeuge/k.mjs',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('meldet nicht zuordenbare Dateien und unklare Aufrufe nicht als Fehler', () => {
    paket({ 'pruefen:a': 'node "$WERKZEUG"' });
    datei('scripts/sonstiges/x.mjs', "import '../werkzeuge/w.mjs';");
    datei('scripts/werkzeuge/verwaist.mjs');
    expect(skriptstrukturPruefen(wurzel)).toEqual([]);
  });
});

describe('Skriptstruktur: Kommandozeile', () => {
  it('nennt Pfad, Quelle und erwartete Zuordnung und endet mit Exit 1', () => {
    paket({ 'pruefen:a': 'node scripts/werkzeuge/a.mjs' });
    datei('scripts/werkzeuge/a.mjs');
    const lauf = spawnSync(process.execPath, [skript], { cwd: wurzel, encoding: 'utf8' });
    expect(lauf.status).toBe(1);
    expect(lauf.stderr).toContain(
      'scripts/werkzeuge/a.mjs (Quelle: package.json scripts.pruefen:a) – erwartet: scripts/pruefungen',
    );
  });

  it('akzeptiert die aktuelle Skriptstruktur des Projekts', () => {
    expect(skriptstrukturPruefen(fileURLToPath(new URL('../../..', import.meta.url)))).toEqual([]);
  });

  it('endet ohne Verstoß mit Exit 0', () => {
    paket({ 'pruefen:a': 'node scripts/pruefungen/a.mjs' });
    datei('scripts/pruefungen/a.mjs');
    const lauf = spawnSync(process.execPath, [skript], { cwd: wurzel, encoding: 'utf8' });
    expect(lauf.status).toBe(0);
  });
});
