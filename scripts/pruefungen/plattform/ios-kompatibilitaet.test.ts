// ios-kompatibilitaet.test.ts
// Prüft iOS-Versionen, Kompatibilitätsbefunde und die versionierten Ausrichtungen.
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';

const projektvorlage = 'src-tauri/gen/apple/project.yml';
const xcodeProjekt = 'src-tauri/gen/apple/lexlata.xcodeproj/project.pbxproj';

async function pruefe(
  version: string,
  dateien: Record<string, string>,
  { xcodeVersion = version, architekturEingerueckt = true, releaseArchitektur = 'arm64' } = {},
) {
  const wurzel = await mkdtemp(join(tmpdir(), 'lexlata-ios-pruefung-'));
  const vorlage = {
    'package.json': '{"type": "module"}',
    'src-tauri/tauri.conf.json': JSON.stringify({
      bundle: { iOS: { minimumSystemVersion: version } },
    }),
    [projektvorlage]: `options:
  deploymentTarget:
    iOS: "${version}"
targets:
  lexlata_iOS:
    settings:
      base:
${architekturEingerueckt ? '        ' : '      '}ARCHS: arm64
`,
    [xcodeProjekt]: `\t\tDEBUG /* debug */ = {
\t\t\tbuildSettings = {
\t\t\t\tARCHS = arm64;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = ${version};
\t\t\t};
\t\t};
\t\tRELEASE /* release */ = {
\t\t\tbuildSettings = {
${releaseArchitektur && `\t\t\t\tARCHS = ${releaseArchitektur};`}
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = ${xcodeVersion};
\t\t\t};
\t\t};
\t\tLISTE /* Build configuration list for PBXNativeTarget "lexlata_iOS" */ = {
\t\t\tbuildConfigurations = (
\t\t\t\tDEBUG /* debug */,
\t\t\t\tRELEASE /* release */,
\t\t\t);
\t\t};
`,
    'vite.config.ts': `export default { build: { target: ['chrome111', 'ios${version}'] } };\n`,
    'tsconfig.json':
      '{"compilerOptions":{"lib":["ES2022","DOM"],"jsx":"preserve"},"include":["src"]}',
    ...dateien,
  };
  try {
    for (const [pfad, inhalt] of Object.entries(vorlage)) {
      const ziel = join(wurzel, pfad);
      await mkdir(dirname(ziel), { recursive: true });
      await writeFile(ziel, inhalt);
    }
    const ergebnis = spawnSync(
      process.execPath,
      ['scripts/pruefungen/plattform/ios-kompatibilitaet.mjs', wurzel],
      { encoding: 'utf8' },
    );
    return { status: ergebnis.status, stderr: ergebnis.stderr };
  } finally {
    await rm(wurzel, { recursive: true, force: true });
  }
}

const arrayDateien = {
  'src/lib/gemeinsam.ts': "const werte = ['A', 'B']; werte.at(-1);\n",
};

it('meldet Array.at für iOS 15.0 und akzeptiert denselben Aufruf für 16.4', async () => {
  const alt = await pruefe('15.0', arrayDateien);
  expect(alt.status).toBe(1);
  expect(alt.stderr).toContain('src/lib/gemeinsam.ts:1: javascript.Array.at');
  const aktuell = await pruefe('16.4', arrayDateien);
  expect(aktuell).toEqual({ status: 0, stderr: '' });
}, 10_000);

it('meldet die Abweichung einer einzelnen Xcode-Konfiguration', async () => {
  const ergebnis = await pruefe('16.4', arrayDateien, { xcodeVersion: '16.3' });
  expect(ergebnis.status).toBe(1);
  expect(ergebnis.stderr).toContain('project.pbxproj: Erwartet iOS 16.4');
  expect(ergebnis.stderr).toContain('gefunden 16.4, 16.3.');
});

it('meldet eine ARM64-Vorgabe außerhalb der Basiseinstellungen und eine fehlende Release-Vorgabe', async () => {
  const ergebnis = await pruefe('16.4', arrayDateien, {
    architekturEingerueckt: false,
    releaseArchitektur: '',
  });
  expect(ergebnis.status).toBe(1);
  expect(ergebnis.stderr).toContain('project.yml: iOS-Ziel braucht ARCHS: arm64 in settings.base');
  expect(ergebnis.stderr).toContain('project.pbxproj: iOS-Ziel release braucht ARCHS = arm64');
  expect(ergebnis.stderr).not.toContain('iOS-Ziel debug braucht');
});

it('meldet eine zu neue Browser-API und CSS-Eigenschaften in CSS und direktem React-Stil', async () => {
  const ergebnis = await pruefe('16.4', {
    'src/lib/gemeinsam.ts': 'document.documentElement.checkVisibility();\n',
    'index.html': '<script>console.log(1)</script><script>document.body.checkVisibility()</script>',

    'src/mobile/mobile.css': '.eingabe { field-sizing: content; color: red; }\n',
    'src/mobile/Ansicht.tsx': [
      "const stil = { fieldSizing: 'content' };",
      'const separat = <input style={stil} />;',
      "const direkt = <input style={{ fieldSizing: 'content', color: 'red' }} />;",
    ].join('\n'),
  });
  expect(ergebnis.status).toBe(1);
  expect(ergebnis.stderr.trim().split('\n')).toEqual([
    expect.stringContaining('src/mobile/mobile.css:1: css.field-sizing'),
    expect.stringContaining('src/lib/gemeinsam.ts:1: api.Element.checkVisibility'),
    expect.stringContaining('src/mobile/Ansicht.tsx:3: css.field-sizing'),
    expect.stringContaining('index.html:1: api.Element.checkVisibility'),
  ]);
});

it('konfiguriert Hochformat auf iPhone und freie Ausrichtung auf iPad', async () => {
  const ordner = 'src-tauri/gen/apple';
  const vorlage = await readFile(`${ordner}/project.yml`, 'utf8');
  const plist = await readFile(`${ordner}/lexlata_iOS/Info.plist`, 'utf8');
  for (const [schluessel, ausrichtungen] of [
    ['UISupportedInterfaceOrientations', ['Portrait']],
    [
      'UISupportedInterfaceOrientations~ipad',
      ['Portrait', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight'],
    ],
  ] as const) {
    const vorlagenliste = new RegExp(`^ +${schluessel}:(\\n +-[^\\n]+)+`, 'm').exec(vorlage)?.[0];
    const plistliste = new RegExp(`<key>${schluessel}</key>\\s*<array>([\\s\\S]*?)</array>`).exec(
      plist,
    )?.[1];
    for (const liste of [vorlagenliste, plistliste]) {
      expect([...liste!.matchAll(/UIInterfaceOrientation(\w+)/g)].map((m) => m[1])).toEqual(
        ausrichtungen,
      );
    }
  }
});

it('bindet UIKit für die Geräteklasse bereits beim Bauen der Rust-Bibliothek ein', async () => {
  const [manifest, rust, einstieg] = await Promise.all(
    [
      'src-tauri/Cargo.toml',
      'src-tauri/src/mobile_geraeteklasse.rs',
      'src-tauri/gen/apple/Sources/gesetze/main.mm',
    ].map((pfad) => readFile(pfad, 'utf8')),
  );
  const iosAbhaengigkeiten = manifest.match(
    /\[target\.'cfg\(target_os = "ios"\)'\.dependencies\][\s\S]*?(?=\n\[|$)/,
  )?.[0];
  expect(iosAbhaengigkeiten).toContain('objc2-ui-kit');
  expect(rust).toContain('UIDevice::currentDevice');
  expect(rust).not.toContain('lexlata_ios_geraeteklasse');
  expect(einstieg).not.toContain('lexlata_ios_geraeteklasse');
});
