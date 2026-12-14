// release-bau.test.ts
// Sicherheitsregeln des öffentlichen Release-Bau-Workflows.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ohneKommentare, workflowRegelverstoesse } from './workflow-regeln';

const workflow = readFileSync('.github/workflows/release-bau.yml', 'utf8');

/** Gemeinsame Regeln; zusätzlich darf der Release-Bau keine Secrets verwenden. */
function regelverstoesse(text: string): string[] {
  const verstoesse = workflowRegelverstoesse(text);
  if (/secrets\./.test(ohneKommentare(text))) verstoesse.push('keine Secrets');
  return verstoesse;
}

describe('Release-Bau-Workflow', () => {
  it('hält alle Sicherheitsregeln ein', () => {
    expect(regelverstoesse(workflow)).toEqual([]);
  });

  const sha = /@[0-9a-f]{40}/;
  it.each([
    ['nur workflow_dispatch', (t: string) => t.replace('on:\n', 'on:\n  push:\n')],
    [
      'nur workflow_dispatch',
      (t: string) => t.replace('  workflow_dispatch:\n', '  pull_request_target:\n'),
    ],
    ['nur Leserechte', (t: string) => t.replace('contents: read', 'contents: write')],
    [
      'nur Leserechte',
      (t: string) => t.replace('contents: read', 'contents: read\n  actions: write'),
    ],
    [
      'nur Leserechte',
      (t: string) => t.replace('permissions:\n  contents: read', 'permissions: write-all'),
    ],
    [
      'nur Leserechte',
      (t: string) =>
        t.replace(
          '    runs-on: windows-latest',
          '    permissions:\n      contents: write\n    runs-on: windows-latest',
        ),
    ],
    ['keine Secrets', (t: string) => t.replace('run: npm ci', 'run: echo ${{ secrets.TOKEN }}')],
    [
      'kein Cache',
      (t: string) => t.replace(/(node-version-file: 'package.json')/, '$1\n          cache: npm'),
    ],
    [
      'kein Cache',
      (t: string) =>
        t.replace(
          '      - name: Abhängigkeiten installieren',
          '      - uses: Swatinem/rust-cache@6323deb102c322ba6fcbdcafc7e3dddab59af2b6\n      - name: Abhängigkeiten installieren',
        ),
    ],
    ['uses per SHA', (t: string) => t.replace(sha, '@v7')],
    ['uses per SHA', (t: string) => t.replace(sha, '@main')],
    [
      'persist-credentials: false',
      (t: string) => t.replace('persist-credentials: false', 'persist-credentials: true'),
    ],
    [
      'persist-credentials: false',
      (t: string) => t.replace(/\n {8}with:\n {10}persist-credentials: false/, ''),
    ],
  ])('erkennt den Verstoß gegen „%s“', (regel, abwandeln) => {
    const abgewandelt = abwandeln(workflow);
    expect(abgewandelt).not.toBe(workflow);
    expect(regelverstoesse(abgewandelt)).toContain(regel);
  });
});

it('verlangt in der App-Konfiguration eine signierte Update-Version', () => {
  const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
  expect(config.plugins.updater.requireSignedVersion).toBe(true);
});

it('packt das Store-MSIX nach dem einzigen Windows-Bau und lädt es getrennt von NSIS hoch', () => {
  const [windows, linux] = ohneKommentare(workflow).split(/^ {2}linux:/m);
  const bau = 'npx tauri build --ci --bundles nsis';
  const paketierung = 'run: ./scripts/werkzeuge/msix/windows-msix.ps1';
  expect(windows.match(/npx tauri build\b/g)).toHaveLength(1);
  expect(windows).toContain(
    `${bau} --config '{"bundle":{"createUpdaterArtifacts":false}}' -- --locked`,
  );
  expect(windows).toContain(paketierung + '\n');
  expect(windows.indexOf(bau)).toBeLessThan(windows.indexOf(paketierung));
  expect(windows).toContain('name: lexlata-windows\n');
  expect(windows).toContain('path: src-tauri/target/release/bundle/nsis/*-setup.exe');
  expect(windows).toContain('name: lexlata-windows-store\n');
  expect(windows).toContain(
    'path: src-tauri/target/release/msix-store/LexLata_*_x64-store-unsigned.msix',
  );
  expect(linux).toContain('npx tauri build --ci --bundles appimage,deb,rpm');
  expect(linux).not.toContain('msix');
});

it('verwendet die Windows-SDK-Werkzeuge aus dem festgelegten Pfad und prüft ihre Signaturen', () => {
  const skript = readFileSync('scripts/werkzeuge/msix/windows-msix.ps1', 'utf8');
  expect(skript).toContain('Windows Kits\\10\\bin\\10.0.26100.0\\x64');
  expect(skript).toContain('Get-AuthenticodeSignature -LiteralPath $pfad');
  expect(skript).toContain("$signatur.Status -ne 'Valid'");
  expect(skript).toContain('CN=Microsoft (Corporation|Windows|Windows Kits Publisher)');
  expect(skript).not.toMatch(/Invoke-WebRequest|Invoke-RestMethod|winget/);
});
