// Führt die Code-Auswahl beider Workflow-Vorlagen mit lokalen Git-Repositories statt GitHub aus.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseDocument } from 'yaml';

const ordner: string[] = [];
afterEach(() => {
  for (const pfad of ordner.splice(0)) rmSync(pfad, { recursive: true, force: true });
});

function fixture(workflow: string) {
  const wurzel = mkdtempSync(join(tmpdir(), 'lexlata-workflow-basis-'));
  ordner.push(wurzel);
  const quelle = join(wurzel, 'quelle');
  const ausgabe = join(wurzel, 'output');
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.${quelle}.insteadOf`,
    GIT_CONFIG_VALUE_0: 'https://github.com/LexLata/app.git',
    GIT_ALLOW_PROTOCOL: 'file',
    GITHUB_OUTPUT: ausgabe,
  };
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args],
      { cwd: wurzel, env, encoding: 'utf8' },
    ).trim();
  git('init', '-b', 'main', 'quelle');
  git('-C', 'quelle', 'commit', '--allow-empty', '-m', 'Release');
  const stabil = git('-C', 'quelle', 'rev-parse', 'HEAD');
  git('-C', 'quelle', 'tag', 'v0.1.2');
  git('-C', 'quelle', 'commit', '--allow-empty', '-m', 'Erstabnahme');
  const manuell = git('-C', 'quelle', 'rev-parse', 'HEAD');
  git('-C', 'quelle', 'commit', '--allow-empty', '-m', 'Neuerer Stand');
  git('-C', 'quelle', 'checkout', '-b', 'fremd', stabil);
  git('-C', 'quelle', 'commit', '--allow-empty', '-m', 'Nicht in main');
  const fremd = git('-C', 'quelle', 'rev-parse', 'HEAD');
  git('init', '-b', 'main', 'daten');
  git('-C', 'daten', 'commit', '--allow-empty', '-m', 'Datenbasis');
  const datenbasis = git('-C', 'daten', 'rev-parse', 'HEAD');
  const vorlage = readFileSync(
    `scripts/werkzeuge/cloud/datenrepository/workflows/${workflow}.yml`,
    'utf8',
  );
  const skript = parseDocument(vorlage).getIn(['jobs', 'pflege', 'steps', 1, 'run']);
  if (typeof skript !== 'string') throw new Error('Basis-Schritt fehlt.');
  const stabilerRelease = JSON.stringify({ tag_name: 'v0.1.2', draft: false, prerelease: false });
  return {
    stabil,
    manuell,
    fremd,
    datenbasis,
    starten(ereignis: string, appCommit: string, releaseAntwort = stabilerRelease) {
      // GitHub führt shell: bash mit -e und pipefail aus. curl bleibt vollständig lokal.
      return spawnSync(
        'bash',
        [
          '--noprofile',
          '--norc',
          '-eo',
          'pipefail',
          '-c',
          `curl() { printf '%s\\n' "$RELEASE_ANTWORT"; }\n${skript}`,
        ],
        {
          cwd: wurzel,
          env: {
            ...env,
            GITHUB_EVENT_NAME: ereignis,
            APP_COMMIT: appCommit,
            RELEASE_ANTWORT: releaseAntwort,
          },
          encoding: 'utf8',
        },
      );
    },
    gewaehlterCommit: () => git('-C', 'app', 'rev-parse', 'HEAD'),
    workflowAusgabe: () => readFileSync(ausgabe, 'utf8'),
  };
}

// Die GitHub-Runner verwenden Bash und Python; Windows hat diese nicht zwingend installiert.
describe.skipIf(process.platform === 'win32').each(['gesetze', 'importindizes'])(
  'App-Code-Auswahl für %s',
  (workflow) => {
    it('verwendet exakt den angegebenen Commit aus main ohne Release-Abfrage', () => {
      const test = fixture(workflow);
      const lauf = test.starten('workflow_dispatch', test.manuell, 'kein Release vorhanden');
      expect(lauf.status, lauf.stderr).toBe(0);
      expect(test.gewaehlterCommit()).toBe(test.manuell);
      expect(test.workflowAusgabe()).toBe(
        `release=commit:${test.manuell}\ncommit=${test.datenbasis}\n`,
      );
    });

    it.each(['workflow_dispatch', 'schedule'])(
      'verwendet den stabilen Release bei %s',
      (ereignis) => {
        const test = fixture(workflow);
        const lauf = test.starten(ereignis, ereignis === 'schedule' ? test.manuell : '');
        expect(lauf.status, lauf.stderr).toBe(0);
        expect(test.gewaehlterCommit()).toBe(test.stabil);
        expect(test.workflowAusgabe()).toBe(`release=v0.1.2\ncommit=${test.datenbasis}\n`);
      },
    );

    it.each(['main', 'abc123', 'fremd', 'unbekannt'])(
      'verwirft die App-Referenz %s',
      (referenz) => {
        const test = fixture(workflow);
        const appCommit =
          referenz === 'fremd' ? test.fremd : referenz === 'unbekannt' ? 'f'.repeat(40) : referenz;
        expect(test.starten('workflow_dispatch', appCommit).status).not.toBe(0);
        expect(() => test.workflowAusgabe()).toThrow();
      },
    );

    it('verwirft beim Zeitplanlauf weiterhin einen Pre-Release', () => {
      const test = fixture(workflow);
      const lauf = test.starten(
        'schedule',
        test.manuell,
        JSON.stringify({ tag_name: 'v0.1.2', draft: false, prerelease: true }),
      );
      expect(lauf.status).not.toBe(0);
      expect(() => test.workflowAusgabe()).toThrow();
    });
  },
);
