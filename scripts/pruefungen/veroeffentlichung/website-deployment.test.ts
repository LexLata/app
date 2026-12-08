// website-deployment.test.ts
// Sicherheitsregeln des Website-Deployment-Workflows (Cloudflare Workers Static Assets).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ohneKommentare, workflowRegelverstoesse } from './workflow-regeln';

const workflow = readFileSync('.github/workflows/website.yml', 'utf8');
const DEPLOY_SCHRITT = 'Produktions-Build hochladen';

interface Schritt {
  name: string;
  text: string;
}

/** Zerlegt die Schritte des einzigen Jobs (Einrückung sechs Leerzeichen). */
function schritte(inhalt: string): Schritt[] {
  const block = inhalt.split(/^ {4}steps:\n/m)[1] ?? '';
  return block
    .split(/^ {6}- /m)
    .slice(1)
    .map((text) => ({ name: /name:\s*(.*)/.exec(text)?.[1].trim() ?? '', text }));
}

/** Befehle aller run-Zeilen (ein- und mehrzeilig) in Reihenfolge. */
function befehle(schritt: Schritt): string[] {
  const treffer = /^ *run:[ \t]*(\|)?(.*)\n?((?: {10,}.*\n?)*)/m.exec(schritt.text);
  if (!treffer) return [];
  const zeilen = treffer[1] ? treffer[3].split('\n') : [treffer[2]];
  return zeilen.map((zeile) => zeile.trim()).filter(Boolean);
}

const ABLAUF = 'Ablauf: installieren, prüfen, Produktion bauen und prüfen, Telemetrie, hochladen';

/** Gemeinsame Regeln und zusätzliche Regeln für das Website-Deployment. */
function regelverstoesse(text: string): string[] {
  const inhalt = ohneKommentare(text);
  const verstoesse = workflowRegelverstoesse(text);
  const alle = schritte(inhalt);

  const geheimnisse = [...inhalt.matchAll(/secrets\.(\w+)/g)].map((t) => t[1]).sort();
  const imDeploy = alle.find((s) => s.name === DEPLOY_SCHRITT)?.text ?? '';
  const deployGeheimnisse = [...imDeploy.matchAll(/secrets\.(\w+)/g)].map((t) => t[1]).sort();
  const erwartet = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'];
  if (
    geheimnisse.join() !== erwartet.join() ||
    deployGeheimnisse.join() !== erwartet.join() ||
    /\$\{\{\s*secrets\s*\}\}|toJSON\(secrets\)/.test(inhalt)
  ) {
    verstoesse.push('Secrets nur im Deploy-Schritt');
  }

  const workflowEnv = /^env:\n((?: {2}.*\n?)*)/m.exec(inhalt)?.[1] ?? '';
  for (const variable of ['WRANGLER_SEND_METRICS', 'WRANGLER_SEND_ERROR_REPORTS']) {
    if (!new RegExp(`^ {2}${variable}: '?false'?$`, 'm').test(workflowEnv)) {
      verstoesse.push('Wrangler-Telemetrie aus');
    }
  }
  if (/WRANGLER_SEND_(METRICS|ERROR_REPORTS):\s*'?true/.test(inhalt)) {
    verstoesse.push('Wrangler-Telemetrie aus');
  }
  // Ohne Banner keine Versionsabfrage bei der npm-Registry.
  if (
    !/^ {2}WRANGLER_HIDE_BANNER: 'true'$/m.test(workflowEnv) ||
    /WRANGLER_HIDE_BANNER:\s*'?false/.test(inhalt)
  ) {
    verstoesse.push('keine Update-Abfrage');
  }

  if (!/^ {4}if: github\.ref == 'refs\/heads\/main'$/m.test(inhalt)) verstoesse.push('nur main');
  if (!/^ {4}environment: Website$/m.test(inhalt)) verstoesse.push('Environment Website');

  if (/\bnpx\b|wrangler@|\bwrangler-action\b/.test(inhalt)) verstoesse.push('Wrangler nur lokal');

  // Je Schritt die Befehle; geprüfter Produktions-Build und Telemetrieprüfung direkt vor dem Upload.
  const ablauf = alle.map((s) => befehle(s).join('\n'));
  const telemetrie = ablauf[5] ?? '';
  if (
    ablauf.slice(2, 4).join('\n') !== 'npm ci\nnpm run pruefen' ||
    ablauf[4] !== 'npm run build:produktion\nnpm run pruefen:artefakt:produktion' ||
    !telemetrie.includes('npm exec --no -- wrangler telemetry status') ||
    !/grep -q 'Status: Disabled' \|\| \{ .*exit 1; \}/.test(telemetrie) ||
    ablauf[6] !== 'npm exec --no -- wrangler deploy' ||
    alle.length !== 7 ||
    alle[6].name !== DEPLOY_SCHRITT
  ) {
    verstoesse.push(ABLAUF);
  }
  return verstoesse;
}

describe('Website-Deployment-Workflow', () => {
  it('hält alle Sicherheitsregeln ein', () => {
    expect(regelverstoesse(workflow)).toEqual([]);
  });

  it.each([
    ['nur workflow_dispatch', (t: string) => t.replace('on:\n', 'on:\n  push:\n')],
    [
      'nur workflow_dispatch',
      (t: string) => t.replace('  workflow_dispatch:\n', '  pull_request:\n'),
    ],
    ['nur Leserechte', (t: string) => t.replace('contents: read', 'contents: write')],
    [
      'nur Leserechte',
      (t: string) => t.replace('contents: read', 'contents: read\n  id-token: write'),
    ],
    [
      'kein Cache',
      (t: string) =>
        t.replace("node-version-file: 'website/package.json'", '$&\n          cache: npm'),
    ],
    ['uses per SHA', (t: string) => t.replace(/@[0-9a-f]{40}/, '@v7')],
    [
      'persist-credentials: false',
      (t: string) => t.replace('persist-credentials: false', 'persist-credentials: true'),
    ],
    [
      'Secrets nur im Deploy-Schritt',
      (t: string) =>
        t.replace(
          '      - name: Website prüfen\n',
          '      - name: Website prüfen\n        env:\n          T: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n',
        ),
    ],
    [
      'Secrets nur im Deploy-Schritt',
      (t: string) =>
        t.replace(
          '    environment: Website\n',
          '    environment: Website\n    env:\n      T: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n',
        ),
    ],
    [
      'Secrets nur im Deploy-Schritt',
      (t: string) => t.replace('secrets.CLOUDFLARE_ACCOUNT_ID', 'secrets.ANDERES_GEHEIMNIS'),
    ],
    [
      'Wrangler-Telemetrie aus',
      (t: string) => t.replace("WRANGLER_SEND_METRICS: 'false'", "WRANGLER_SEND_METRICS: 'true'"),
    ],
    [
      'Wrangler-Telemetrie aus',
      (t: string) => t.replace(/ {2}WRANGLER_SEND_ERROR_REPORTS: 'false'\n/, ''),
    ],
    [
      'Wrangler-Telemetrie aus',
      (t: string) =>
        t.replace(
          '          CLOUDFLARE_ACCOUNT_ID:',
          "          WRANGLER_SEND_METRICS: 'true'\n          CLOUDFLARE_ACCOUNT_ID:",
        ),
    ],
    ['keine Update-Abfrage', (t: string) => t.replace(/ {2}WRANGLER_HIDE_BANNER: 'true'\n/, '')],
    ['nur main', (t: string) => t.replace(/ {4}if: github\.ref == 'refs\/heads\/main'\n/, '')],
    ['Environment Website', (t: string) => t.replace(/ {4}environment: Website\n/, '')],
    [
      'Wrangler nur lokal',
      (t: string) => t.replace('npm exec --no -- wrangler deploy', 'npx wrangler deploy'),
    ],
    [
      'Wrangler nur lokal',
      (t: string) =>
        t.replace('npm exec --no -- wrangler deploy', 'npm exec -- wrangler@latest deploy'),
    ],
    [ABLAUF, (t: string) => t.replace('run: npm run pruefen', 'run: npm run build')],
    [ABLAUF, (t: string) => t.replace('npm run build:produktion', 'npm run build')],
    [ABLAUF, (t: string) => t.replace(/\n {10}npm run pruefen:artefakt:produktion/, '')],
    [ABLAUF, (t: string) => t.replace(/ {6}- name: Wrangler-Telemetrie prüfen\n(?: {8}.*\n)+/, '')],
  ])('erkennt den Verstoß gegen „%s“', (regel, abwandeln) => {
    const abgewandelt = abwandeln(workflow);
    expect(abgewandelt).not.toBe(workflow);
    expect(regelverstoesse(abgewandelt)).toContain(regel);
  });
});
