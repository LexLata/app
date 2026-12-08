// rust-abgleich.test.ts
// Gleicht Rust-Festlegungen mit dem übrigen Bestand ab: Startaufgaben-Anzahl
// (Rust ↔ Frontend), feste Rust-Version (rust-toolchain.toml ↔ Workflows),
// dass jeder cargo-Aufruf aus src-tauri/ startet (sonst gilt die Datei nicht) und
// gleiche Haupt- und Unterversion der Tauri-Pakete in Cargo.lock und package-lock.json
// (sonst bricht `tauri build` ab, was die übrigen Prüfungen nicht bemerken).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const lesen = (pfad: string) => readFileSync(pfad, 'utf8');

function startaufgabenAbweichung(rustQuelle: string, tsQuelle: string): string | null {
  const rust = /const STARTAUFGABEN_ANZAHL: u8 = (\d+);/.exec(rustQuelle)?.[1];
  const ts = /export const STARTAUFGABEN_ANZAHL = (\d+);/.exec(tsQuelle)?.[1];
  if (!rust || !ts) return 'STARTAUFGABEN_ANZAHL nicht gefunden';
  return rust === ts ? null : `Rust ${rust}, Frontend ${ts}`;
}

const CARGO_AUFRUF = /(^|[\s|;&(])cargo\s/;

/** Befunde eines Workflows: abweichende Version, cargo-Schritt außerhalb von src-tauri/. */
function workflowBefunde(datei: string, inhalt: string, version: string): string[] {
  const befunde = [...inhalt.matchAll(/^\s*toolchain:\s*(\S+)/gm)]
    .filter(([, gefunden]) => gefunden !== version)
    .map(([, gefunden]) => `${datei}: toolchain ${gefunden} statt ${version}`);
  const schritte = inhalt.replace(/^\s*#.*$/gm, '').split(/^\s*- (?=name:|uses:|run:|id:|if:)/m);
  for (const schritt of schritte) {
    const ohneName = schritt.replace(/^.*\bname:.*$/gm, '');
    if (CARGO_AUFRUF.test(ohneName) && !/^\s*working-directory:\s*src-tauri\s*$/m.test(schritt)) {
      befunde.push(`${datei}: cargo-Aufruf ohne working-directory: src-tauri`);
    }
  }
  return befunde;
}

/** Befunde zur festen Rust-Version; leer, wenn alles passt. */
function toolchainBefunde(
  toolchainToml: string,
  workflows: Record<string, string>,
  skripte: Record<string, string>,
): string[] {
  const version = /^channel\s*=\s*"([^"]+)"/m.exec(toolchainToml)?.[1];
  if (!version) return ['rust-toolchain.toml: channel fehlt'];
  return [
    ...Object.entries(workflows).flatMap(([datei, inhalt]) =>
      workflowBefunde(datei, inhalt, version),
    ),
    ...Object.entries(skripte)
      .filter(([, befehl]) => CARGO_AUFRUF.test(befehl) && !befehl.startsWith('cd src-tauri && '))
      .map(([name]) => `package.json ${name}: cargo-Aufruf nicht aus src-tauri/`),
  ];
}

/** Versionen je Crate aus Cargo.lock (ein Crate kann mehrfach vorkommen). */
function cargoVersionen(cargoLock: string): Map<string, string[]> {
  const versionen = new Map<string, string[]>();
  for (const [, name, version] of cargoLock.matchAll(/^name = "([^"]+)"\nversion = "([^"]+)"/gm)) {
    versionen.set(name, [...(versionen.get(name) ?? []), version]);
  }
  return versionen;
}

const hauptUnter = (version: string) => version.split('.').slice(0, 2).join('.');

/**
 * Befunde zu Tauri-Paketen: @tauri-apps/api ↔ tauri und @tauri-apps/plugin-x ↔ tauri-plugin-x
 * müssen in Haupt- und Unterversion übereinstimmen (Prüfung von `tauri build`).
 */
function tauriBefunde(cargoLock: string, packageLock: string): string[] {
  const crates = cargoVersionen(cargoLock);
  const pakete = (JSON.parse(packageLock) as { packages: Record<string, { version?: string }> })
    .packages;
  const befunde: string[] = [];
  for (const [pfad, { version }] of Object.entries(pakete)) {
    const npm = /^node_modules\/@tauri-apps\/(api|plugin-[^/]+)$/.exec(pfad)?.[1];
    if (!npm || !version) continue;
    const crate = npm === 'api' ? 'tauri' : `tauri-${npm}`;
    for (const rust of crates.get(crate) ?? []) {
      if (hauptUnter(rust) !== hauptUnter(version)) {
        befunde.push(`${crate} ${rust} (Cargo.lock) ≠ @tauri-apps/${npm} ${version} (npm)`);
      }
    }
  }
  return befunde;
}

describe('Startaufgaben-Anzahl', () => {
  it('meldet abweichende Zahlen', () => {
    expect(
      startaufgabenAbweichung(
        'pub(crate) const STARTAUFGABEN_ANZAHL: u8 = 5;',
        'export const STARTAUFGABEN_ANZAHL = 6;',
      ),
    ).toBe('Rust 5, Frontend 6');
    expect(startaufgabenAbweichung('', 'export const STARTAUFGABEN_ANZAHL = 6;')).toBe(
      'STARTAUFGABEN_ANZAHL nicht gefunden',
    );
  });

  it('stimmt im Bestand überein', () => {
    expect(
      startaufgabenAbweichung(
        lesen('src-tauri/src/commands/startaufgaben.rs'),
        lesen('src/desktop/hooks/app-start/startaufgaben.ts'),
      ),
    ).toBeNull();
  });
});

describe('feste Rust-Version', () => {
  const toml = '[toolchain]\nchannel = "1.96.0"\n';
  const workflow = (version: string, schritt: string) =>
    `jobs:\n  a:\n    steps:\n      - name: Rust einrichten\n        with:\n          toolchain: ${version}\n${schritt}`;

  it('meldet abweichende Workflow-Version', () => {
    expect(toolchainBefunde(toml, { 'a.yml': workflow('stable', '') }, {})).toEqual([
      'a.yml: toolchain stable statt 1.96.0',
    ]);
  });

  it('meldet cargo-Aufrufe vom Stammordner', () => {
    const vomStamm =
      '      - name: Tests\n        run: cargo test --manifest-path src-tauri/Cargo.toml\n';
    const ausSrcTauri =
      '      - name: Tests\n        working-directory: src-tauri\n        run: cargo test\n';
    expect(toolchainBefunde(toml, { 'a.yml': workflow('1.96.0', vomStamm) }, {})).toEqual([
      'a.yml: cargo-Aufruf ohne working-directory: src-tauri',
    ]);
    expect(toolchainBefunde(toml, { 'a.yml': workflow('1.96.0', ausSrcTauri) }, {})).toEqual([]);
    expect(
      toolchainBefunde(
        toml,
        {},
        {
          a: 'node x.mjs cargo test --manifest-path src-tauri/Cargo.toml',
          b: 'cd src-tauri && cargo clippy',
          c: 'node scripts/werkzeuge/veroeffentlichung/drittlizenzen.mjs',
        },
      ),
    ).toEqual(['package.json a: cargo-Aufruf nicht aus src-tauri/']);
  });

  it('ist im Bestand eingehalten', () => {
    const ordner = '.github/workflows';
    const workflows = Object.fromEntries(
      readdirSync(ordner)
        .filter((datei) => datei.endsWith('.yml'))
        .map((datei) => [datei, lesen(join(ordner, datei))]),
    );
    const skripte = (JSON.parse(lesen('package.json')) as { scripts: Record<string, string> })
      .scripts;
    expect(toolchainBefunde(lesen('src-tauri/rust-toolchain.toml'), workflows, skripte)).toEqual(
      [],
    );
  });
});

describe('Tauri-Versionen Rust ↔ npm', () => {
  const cargoLock = (tauri: string, plugin: string) =>
    `[[package]]\nname = "tauri"\nversion = "${tauri}"\nsource = "x"\n\n` +
    `[[package]]\nname = "tauri-plugin-fs"\nversion = "${plugin}"\n`;
  const packageLock = (api: string, plugin: string) =>
    JSON.stringify({
      packages: {
        '': { version: '0.1.1' },
        'node_modules/@tauri-apps/api': { version: api },
        'node_modules/@tauri-apps/cli': { version: '2.13.0' },
        'node_modules/@tauri-apps/plugin-fs': { version: plugin },
        'node_modules/@tauri-apps/plugin-os': { version: '2.4.0' },
      },
    });

  it('meldet abweichende Unterversionen von Kern und Plugins', () => {
    expect(tauriBefunde(cargoLock('2.12.7', '2.7.1'), packageLock('2.13.0', '2.6.0'))).toEqual([
      'tauri 2.12.7 (Cargo.lock) ≠ @tauri-apps/api 2.13.0 (npm)',
      'tauri-plugin-fs 2.7.1 (Cargo.lock) ≠ @tauri-apps/plugin-fs 2.6.0 (npm)',
    ]);
  });

  it('akzeptiert abweichende Patch-Versionen und Pakete nur auf einer Seite', () => {
    expect(tauriBefunde(cargoLock('2.12.7', '2.7.1'), packageLock('2.12.5', '2.7.4'))).toEqual([]);
  });

  it('ist im Bestand eingehalten', () => {
    expect(tauriBefunde(lesen('src-tauri/Cargo.lock'), lesen('package-lock.json'))).toEqual([]);
  });
});
