// msix.test.ts
// Plattformunabhängige Paketprüfung an einer kleinen, unabhängig erzeugten MSIX-Attrappe.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { msixPruefen } from './msix.mjs';

const manifest = `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:uap3="http://schemas.microsoft.com/appx/manifest/uap/windows10/3"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap uap3 rescap">
  <Identity Name="CWild.LexLata" Publisher="CN=1E6A80D1-7CDF-4404-9A27-54F940A60EAB" Version="0.1.2.0" ProcessorArchitecture="x64"/>
  <Properties><DisplayName>LexLata</DisplayName><PublisherDisplayName>C Wild</PublisherDisplayName><Logo>assets\\StoreLogo.png</Logo></Properties>
  <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.17763.0"/></Dependencies>
  <Resources><Resource Language="de-DE"/></Resources>
  <Applications>
    <Application Id="LexLata" Executable="lexlata.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="LexLata" Description="Rechtstexte lesen, durchsuchen und annotieren"
        BackgroundColor="transparent" Square150x150Logo="assets\\Square150x150Logo.png" Square44x44Logo="assets\\Square44x44Logo.png"/>
      <Extensions><uap3:Extension Category="windows.protocol">
        <uap3:Protocol Name="lexlata" Parameters="&quot;%1&quot;"/>
      </uap3:Extension></Extensions>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
</Package>`;

const ressourcen = {
  'resources/europa/test.xml': Buffer.from('<test/>\n'),
  'icons/menu/dark/test.png': Buffer.from('Menübild'),
};
const logos = Object.fromEntries(
  ['StoreLogo.png', 'Square150x150Logo.png', 'Square44x44Logo.png'].map((name) => [
    `assets/${name}`,
    readFileSync(`src-tauri/icons/${name}`),
  ]),
);

const exe = Buffer.alloc(65_555);
exe.write('MZ');
exe.writeUInt32LE(64, 0x3c);
exe.write('PE\0\0', 64);
exe.writeUInt16LE(0x8664, 68);

function blockkarte(dateien: Record<string, Buffer>) {
  const bloecke = Object.entries(dateien).map(([name, inhalt]) => {
    const blockeins = createHash('sha256').update(inhalt.subarray(0, 65_536)).digest('base64');
    const blockzwei = createHash('sha256').update(inhalt.subarray(65_536)).digest('base64');
    const dateihash = createHash('sha256').update(inhalt).digest('base64');
    const zusaetzlich =
      inhalt.length > 65_536
        ? `<Block Hash="${blockzwei}"/><b4:FileHash Hash="${dateihash}"/>`
        : '';
    return `<File Name="${name.replaceAll('/', '\\')}" Size="${inhalt.length}" LfhSize="64"><Block Hash="${blockeins}"/>${zusaetzlich}</File>`;
  });
  return Buffer.from(
    `<BlockMap xmlns="http://schemas.microsoft.com/appx/2010/blockmap" xmlns:b4="http://schemas.microsoft.com/appx/2021/blockmap" IgnorableNamespaces="b4" HashMethod="http://www.w3.org/2001/04/xmlenc#sha256">${bloecke.join('')}</BlockMap>`,
  );
}

let wurzel: string;
beforeEach(() => {
  wurzel = mkdtempSync(join(tmpdir(), 'lexlata-msix-test-'));
  const konfig = {
    'package.json': Buffer.from('{"version":"0.1.2"}'),
    'src/lib/domain/app/microsoft-store.json': readFileSync(
      'src/lib/domain/app/microsoft-store.json',
    ),
    'src-tauri/tauri.conf.json': readFileSync('src-tauri/tauri.conf.json'),
    'src-tauri/tauri.windows.conf.json': readFileSync('src-tauri/tauri.windows.conf.json'),
  };
  const dateien = {
    ...konfig,
    ...Object.fromEntries(
      Object.entries(ressourcen).map(([datei, inhalt]) => [`src-tauri/${datei}`, inhalt]),
    ),
    ...Object.fromEntries(
      Object.entries(logos).map(([datei, inhalt]) => [
        datei.replace('assets/', 'src-tauri/icons/'),
        inhalt,
      ]),
    ),
  };
  for (const [datei, inhalt] of Object.entries(dateien)) {
    const ziel = join(wurzel, datei);
    mkdirSync(dirname(ziel), { recursive: true });
    writeFileSync(ziel, inhalt);
  }
});
afterEach(() => rmSync(wurzel, { force: true, recursive: true }));

const inhaltstypen = (eintraege: string) =>
  Buffer.from(
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${eintraege}</Types>`,
  );
const zuordnungen = [
  '<Default Extension="xml" ContentType="application/xml"/>',
  '<Default Extension="png" ContentType="image/png"/>',
  '<Default Extension="exe" ContentType="application/octet-stream"/>',
  '<Override PartName="/AppxManifest.xml" ContentType="application/vnd.ms-appx.manifest+xml"/>',
  '<Override PartName="/AppxBlockMap.xml" ContentType="application/vnd.ms-appx.blockmap+xml"/>',
];

function paket(
  veraendern: (dateien: Record<string, Buffer>) => void = () => {},
  typen = inhaltstypen(zuordnungen.join('')),
) {
  const dateien: Record<string, Buffer> = {
    'AppxManifest.xml': Buffer.from(manifest),
    'lexlata.exe': exe,
    ...ressourcen,
    ...logos,
  };
  veraendern(dateien);
  dateien['AppxBlockMap.xml'] ??= blockkarte(dateien);
  dateien['[Content_Types].xml'] = typen;
  const pfad = join(wurzel, 'paket.msix');
  writeFileSync(pfad, zipSync(dateien));
  return pfad;
}

describe('statische Prüfung des unsignierten MSIX', () => {
  it('akzeptiert das vollständige x64-Desktop-Paket mit deutschen Ressourcen', () => {
    expect(msixPruefen(paket(), '0.1.2', wurzel)).toMatchObject({
      version: '0.1.2.0',
      publisher: 'CN=1E6A80D1-7CDF-4404-9A27-54F940A60EAB',
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it.each([
    ['leere Tabelle', []],
    ['fehlender PNG-Typ', zuordnungen.filter((typ) => !typ.includes('image/png'))],
    ['falscher Blockkartentyp', zuordnungen.slice(0, -1)],
    ['doppelter Typ', [...zuordnungen, zuordnungen[0]]],
  ])('weist fehlerhafte Inhaltstypen ab (%s)', (_fall, eintraege) => {
    const pfad = paket(undefined, inhaltstypen(eintraege.join('')));
    expect(() => msixPruefen(pfad, '0.1.2', wurzel)).toThrow(/MSIX-Inhaltstyp/);
  });

  it.each([
    ['CWild.LexLata', 'Fremd.Paket'],
    ['CN=1E6A80D1-7CDF-4404-9A27-54F940A60EAB', 'CN=Fremd'],
    ['C Wild', 'Fremd'],
    ['0.1.2.0', '0.1.3.0'],
    ['x64', 'arm64'],
    ['Windows.Desktop', 'Windows.Universal'],
    ['10.0.17763.0', '10.0.19041.0'],
    ['de-DE', 'en-US'],
    ['runFullTrust', 'unvirtualizedResources'],
    ['Name="lexlata"', 'Name="fremd"'],
  ])('weist eine Manifeständerung von %s auf %s ab', (soll, ist) => {
    const pfad = paket((dateien) => {
      dateien['AppxManifest.xml'] = Buffer.from(manifest.replace(soll, ist));
    });
    expect(() => msixPruefen(pfad, '0.1.2', wurzel)).toThrow(/AppxManifest/);
  });

  it.each(['0.1.2-alpha', '01.1.2', '0.1.65536', '0.1.2.0', '-1.1.2', '0.1.2\n'])(
    'weist die ungültige App-Version %s ab',
    (version) => {
      expect(() => msixPruefen(paket(), version, wurzel)).toThrow(/App-Version/);
    },
  );

  it('weist eine fehlende Ressource ab', () => {
    const pfad = paket((dateien) => delete dateien['icons/menu/dark/test.png']);
    expect(() => msixPruefen(pfad, '0.1.2', wurzel)).toThrow(/fehlt.*icons\/menu\/dark\/test.png/);
  });

  it.each(['fremd.exe', 'AppxSignature.p7x', 'privat.pfx'])(
    'weist die unerwartete Datei %s ab',
    (name) => {
      const pfad = paket((dateien) => {
        dateien[name] = Buffer.from('unerwartet');
      });
      expect(() => msixPruefen(pfad, '0.1.2', wurzel)).toThrow(new RegExp(name));
    },
  );

  it('weist gekennzeichnete x64-Pakete mit einer Arm64-EXE ab', () => {
    const pfad = paket((dateien) => {
      dateien['lexlata.exe'] = Buffer.from(exe);
      dateien['lexlata.exe'].writeUInt16LE(0xaa64, 68);
    });
    expect(() => msixPruefen(pfad, '0.1.2', wurzel)).toThrow(/x64-EXE/);
  });

  it('weist eine Ressource mit abweichendem Inhalt zurück, auch bei passender Blockkarte', () => {
    const pfad = paket((dateien) => {
      dateien['resources/europa/test.xml'] = Buffer.from('<test/> ');
    });
    expect(() => msixPruefen(pfad, '0.1.2', wurzel)).toThrow(/Inhalt.*test.xml/);
  });

  it('akzeptiert CRLF-Zeilenenden von Textressourcen aus einem Windows-Checkout', () => {
    const pfad = paket((dateien) => {
      dateien['resources/europa/test.xml'] = Buffer.from('<test/>\r\n');
    });
    expect(msixPruefen(pfad, '0.1.2', wurzel).version).toBe('0.1.2.0');
  });

  it('weist nicht übereinstimmende Blockhashes zurück', () => {
    const pfad = paket((dateien) => {
      dateien['AppxBlockMap.xml'] = blockkarte(dateien);
      dateien['lexlata.exe'] = Buffer.from(exe);
      dateien['lexlata.exe'][256] = 8;
    });
    expect(() => msixPruefen(pfad, '0.1.2', wurzel)).toThrow(/Blockhash.*lexlata.exe/);
  });
});

describe('Staging aus der Windows-Bauquelle', () => {
  const einstieg = resolve('scripts/werkzeuge/msix/msix.mjs');
  const bauen = () =>
    spawnSync(process.execPath, [einstieg, 'bauen', 'ungenutztes-makeappx.exe'], {
      cwd: wurzel,
      encoding: 'utf8',
    });

  it('bricht vor MakeAppx ab, wenn eine Tauri-Ressource im Bauordner fehlt', () => {
    const ergebnis = bauen();
    expect(ergebnis.status).toBe(1);
    expect(ergebnis.stderr).toMatch(/ENOENT.*target[/\\]release/);
  });

  it('bricht bei einer veralteten Tauri-Ressource im Bauordner ab', () => {
    const ressourcenpfad = join(wurzel, 'src-tauri/target/release/resources/europa');
    mkdirSync(ressourcenpfad, { recursive: true });
    writeFileSync(join(ressourcenpfad, 'test.xml'), '<veraltet/>');
    const ergebnis = bauen();
    expect(ergebnis.status).toBe(1);
    expect(ergebnis.stderr).toContain(
      'Bauressource weicht vom Quellstand ab: resources/europa/test.xml',
    );
  });
});
