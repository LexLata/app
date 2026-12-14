// Prüft Workflow-Verträge und den Prüf-PR-Aufruf ohne Zugriff auf GitHub.
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseDocument } from 'yaml';
import { erstelleGitHubPruefPR } from './githubPruefPR.mjs';

const vorlagen = 'scripts/werkzeuge/cloud/datenrepository/workflows';
const arbeitsablaeufe = [
  ['gesetze', [{ cron: '17 2 * * *' }]],
  ['importindizes', [{ cron: '43 8 * * 1-6' }, { cron: '43 8 * * 0' }]],
] as const;

const PUBLIKATIONSSCHRITT = 'Quellen prüfen und Daten veröffentlichen';

interface Schritt {
  name?: string;
  uses?: string;
  run?: string;
}

/** Statische Sicherheitsregeln einer Vorlage; liefert die Verstöße als Text. */
function sicherheitsverstoesse(vorlage: string): string[] {
  const { jobs }: { jobs: Record<string, { steps: Schritt[] }> } = parseDocument(vorlage).toJSON();
  return Object.values(jobs).flatMap(({ steps }) =>
    steps.flatMap((schritt) => {
      const name = schritt.name ?? '(ohne Namen)';
      const verstoesse: string[] = [];
      if (schritt.uses !== undefined && !/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/u.test(schritt.uses))
        verstoesse.push(`${name}: Action nicht per SHA gepinnt`);
      if (schritt.run?.includes('${{')) verstoesse.push(`${name}: Ausdruck im run-Block`);
      if (
        name !== PUBLIKATIONSSCHRITT &&
        /github\.token|LEXLATA_PUBLIKATIONSTOKEN|GITHUB_TOKEN/u.test(JSON.stringify(schritt))
      )
        verstoesse.push(`${name}: Token außerhalb des Publikationsschritts`);
      return verstoesse;
    }),
  );
}

describe('Sicherheitsregeln der Workflow-Vorlagen', () => {
  const abwandlungen = [
    [
      'ungepinnte Action',
      (vorlage: string) =>
        vorlage.replace(/actions\/setup-node@[0-9a-f]{40}/u, 'actions/setup-node@v7'),
      'Node LTS einrichten: Action nicht per SHA gepinnt',
    ],
    [
      'Ausdruck im run-Block',
      (vorlage: string) =>
        vorlage.replace('run: npm ci', 'run: npm ci ${{ github.event.inputs.x }}'),
      'Abhängigkeiten installieren: Ausdruck im run-Block',
    ],
    [
      'Token außerhalb des Publikationsschritts',
      (vorlage: string) =>
        vorlage.replace(
          'working-directory: app\n        run: npm ci',
          'working-directory: app\n        env:\n          TOKEN: ${{ github.token }}\n        run: npm ci',
        ),
      'Abhängigkeiten installieren: Token außerhalb des Publikationsschritts',
    ],
  ] as const;

  it.each(arbeitsablaeufe.flatMap(([workflow]) => abwandlungen.map((fall) => [workflow, ...fall])))(
    '%s: erkennt %s',
    async (workflow, _fall, abwandeln, verstoss) => {
      const vorlage = await readFile(`${vorlagen}/${workflow}.yml`, 'utf8');
      const abgewandelt = abwandeln(vorlage);
      expect(abgewandelt).not.toBe(vorlage);
      expect(sicherheitsverstoesse(abgewandelt)).toEqual([verstoss]);
    },
  );
});

describe('GitHub-Workflow-Vorlagen', () => {
  it.each(arbeitsablaeufe)(
    'koordiniert den vollständigen Ablauf für %s',
    async (workflow, cron) => {
      const vorlage = await readFile(`${vorlagen}/${workflow}.yml`, 'utf8');
      const yaml = parseDocument(vorlage);
      expect(yaml.errors).toEqual([]);
      expect(yaml.get('permissions')?.toJSON()).toEqual({});
      expect(yaml.get('concurrency')?.toJSON()).toEqual({
        group: 'datenbankpflege',
        'cancel-in-progress': false,
      });
      expect(yaml.get('on')?.toJSON()).toEqual({
        workflow_dispatch: {
          inputs: {
            app_commit: {
              description: expect.any(String),
              required: false,
              type: 'string',
            },
          },
        },
        schedule: cron,
      });
      expect(yaml.get('jobs')?.toJSON()).toEqual({
        pflege: expect.objectContaining({
          'runs-on': 'ubuntu-latest',
          permissions: { contents: 'write', 'pull-requests': 'write' },
        }),
      });
      expect(vorlage).not.toMatch(
        /app-private|pull_request_target|upload-artifact|download-artifact|secrets\./u,
      );
      expect(
        vorlage.match(/https:\/\/api\.github\.com\/repos\/LexLata\/app\/releases\/latest/gu),
      ).toHaveLength(1);
      expect(vorlage).toContain(
        'git clone --depth=1 --single-branch --branch main https://github.com/LexLata/gesetze.git daten',
      );
      expect(vorlage).toContain('npm ci');
      // Konfigurationsabfrage und eigentlicher Lauf verwenden denselben ausgecheckten App-Code.
      expect(vorlage.match(/node scripts\/werkzeuge\/cloud\/cloudLauf\.mjs/gu)).toHaveLength(2);
      expect(sicherheitsverstoesse(vorlage)).toEqual([]);
      expect(vorlage).toContain(`--workflow ${workflow}`);
      expect(vorlage).toContain('--basiscommit "$BASISCOMMIT" --release "$RELEASE"');
      expect(vorlage.match(/github\.token/gu)).toHaveLength(1);
      if (workflow === 'importindizes') {
        expect(vorlage).toContain("github.event.schedule == '43 8 * * 0'");
        expect(vorlage).toContain('--nur-bund');
      }
    },
  );
});

interface Workflowschritt extends Schritt {
  id?: string;
  if?: string;
}

async function schritte(workflow: string): Promise<Workflowschritt[]> {
  const vorlage = await readFile(`${vorlagen}/${workflow}.yml`, 'utf8');
  return parseDocument(vorlage).toJSON().jobs.pflege.steps;
}

describe.each(arbeitsablaeufe.map(([workflow]) => workflow))(
  'Browserinstallation nach Cloud-Konfiguration (%s)',
  (workflow) => {
    it('leitet Chromium aus der Abfrage ab und setzt ihren Erfolg für den Lauf voraus', async () => {
      const liste = await schritte(workflow);
      const ids = liste.map(({ id }) => id);
      expect(ids.indexOf('npm')).toBeLessThan(ids.indexOf('konfiguration'));
      expect(ids.indexOf('konfiguration')).toBeLessThan(ids.indexOf('chromium'));
      expect(liste.find(({ id }) => id === 'chromium')?.if).toBe(
        "steps.konfiguration.outputs.browser == 'true'",
      );
      // Fehlgeschlagene Abfrage oder erforderliche Installation verhindert den Lauf, bewusstes Überspringen nicht.
      expect(liste.find(({ name }) => name === PUBLIKATIONSSCHRITT)?.if).toBe(
        "${{ !cancelled() && steps.npm.outcome == 'success' && steps.konfiguration.outcome == 'success' && (steps.chromium.outcome == 'success' || (steps.chromium.outcome == 'skipped' && steps.konfiguration.outputs.browser == 'false')) }}",
      );
    });

    // Die GitHub-Runner verwenden Bash und Python; Windows hat diese nicht zwingend installiert.
    it.skipIf(process.platform === 'win32').each([
      ['meldet nicht benötigten Browser', '{"browser":false}', 0, 'browser=false\n'],
      ['meldet benötigten Browser', '{"browser":true}', 0, 'browser=true\n'],
      ['lehnt älteren App-Code ohne Abfrage ab', '', 1, ''],
      ['lehnt eine ungültige Antwort ab', '{"browser":"ja"}', 1, ''],
    ])('%s', async (_fall, antwort, exitcode, ausgabe) => {
      const skript = (await schritte(workflow)).find(({ id }) => id === 'konfiguration')?.run;
      if (typeof skript !== 'string') throw new Error('Konfigurationsschritt fehlt.');
      const ordner = await mkdtemp(join(tmpdir(), 'lexlata-workflow-konfiguration-'));
      try {
        const githubOutput = join(ordner, 'output');
        // node bleibt lokal: Ohne Antwort verhält er sich wie App-Code ohne --konfiguration.
        const ersatz = `node() { [[ -n "$ANTWORT" ]] || { echo "Unknown option '--konfiguration'" >&2; return 1; }; printf '%s\\n' "$ANTWORT"; }`;
        const lauf = spawnSync(
          'bash',
          ['--noprofile', '--norc', '-eo', 'pipefail', '-c', `${ersatz}\n${skript}`],
          {
            cwd: ordner,
            env: {
              ...process.env,
              ANTWORT: antwort,
              GITHUB_OUTPUT: githubOutput,
              VOLLSTAENDIG: 'true',
            },
            encoding: 'utf8',
          },
        );
        expect(lauf.status).toBe(exitcode);
        expect(await readFile(githubOutput, 'utf8').catch(() => '')).toBe(ausgabe);
        if (!antwort) expect(lauf.stderr).toContain('keine gültige Cloud-Konfigurationsabfrage');
      } finally {
        await rm(ordner, { recursive: true, force: true });
      }
    });
  },
);

it.each([201, 403])('erstellt genau einen Prüf-PR und meldet HTTP %s', async (status) => {
  const abrufen = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status }));
  const daten = {
    abrufen,
    token: 'lokales-fixture',
    branch: 'pruefung/gesetze/2026-12-13-lauf-1',
    basiscommit: 'a'.repeat(40),
    commit: 'b'.repeat(40),
    release: 'v1.2.3',
    berichtspfad: 'laufberichte/gesetze/2026/12/2026-12-13-lauf-1.json',
  };
  const ergebnis = erstelleGitHubPruefPR(daten);
  if (status === 201) await ergebnis;
  else await expect(ergebnis).rejects.toThrow('HTTP 403');
  expect(abrufen).toHaveBeenCalledExactlyOnceWith(
    'https://api.github.com/repos/LexLata/gesetze/pulls',
    expect.objectContaining({
      method: 'POST',
      redirect: 'error',
      headers: expect.objectContaining({ Authorization: 'Bearer lokales-fixture' }),
    }),
  );
  const inhalt = abrufen.mock.calls[0]?.[1]?.body;
  expect(typeof inhalt).toBe('string');
  expect(JSON.parse(String(inhalt))).toMatchObject({
    head: daten.branch,
    base: 'main',
    body: expect.stringContaining(daten.basiscommit),
  });
  expect(inhalt).toContain(`App-Release: \`${daten.release}\``);
  expect(inhalt).toContain(daten.commit);
  expect(inhalt).toContain(daten.berichtspfad);
});

// Der Prüf-PR unterscheidet den App-Commit vom Basis- und Prüfcommit des Datenrepositorys.
it('nennt den exakten App-Commit im Prüf-PR statt eines Releases', async () => {
  const abrufen = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }));
  const appCommit = 'c'.repeat(40);
  await erstelleGitHubPruefPR({
    abrufen,
    token: 'lokales-fixture',
    branch: 'pruefung/gesetze/lauf-1',
    basiscommit: 'a'.repeat(40),
    commit: 'b'.repeat(40),
    release: `commit:${appCommit}`,
    berichtspfad: 'laufberichte/gesetze/2026/12/lauf-1.json',
  });
  const body = JSON.parse(String(abrufen.mock.calls[0]?.[1]?.body));
  expect(body.body).toContain(`App-Commit: \`${appCommit}\``);
  expect(body.body).not.toContain('App-Release:');
});
