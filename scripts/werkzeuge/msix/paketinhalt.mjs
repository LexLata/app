// Ermittelt die MSIX-Nutzlast und erzeugt das gemeinsame Sollmanifest.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const MANIFEST = 'AppxManifest.xml';
export const EXE = 'lexlata.exe';

const logos = {
  StoreLogo: 'assets/StoreLogo.png',
  Square150x150Logo: 'assets/Square150x150Logo.png',
  Square44x44Logo: 'assets/Square44x44Logo.png',
};

function xml(wert) {
  const zeichen = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
  return wert.replace(/[&<>"']/g, (treffer) => zeichen[treffer]);
}

function ressourcen(tauri, pfad) {
  if (!/^[\w-]+(?:\/[\w-]+)*$/.test(pfad)) {
    throw new Error(`MSIX unterstützt nur Verzeichnisse als Tauri-Ressourcen: ${pfad}`);
  }
  const dateien = readdirSync(join(tauri, pfad), { withFileTypes: true })
    .filter((eintrag) => eintrag.name !== '.DS_Store')
    .flatMap((eintrag) => {
      const relativ = `${pfad}/${eintrag.name}`;
      if (eintrag.isDirectory()) return ressourcen(tauri, relativ);
      if (!eintrag.isFile()) throw new Error(`Keine reguläre Ressourcendatei: ${relativ}`);
      return [[relativ, readFileSync(join(tauri, relativ))]];
    });
  if (dateien.length === 0) throw new Error(`Keine MSIX-Ressourcen in ${pfad}`);
  return dateien;
}

function manifest(konfig, app, version) {
  const { paketname, publisher, publisherAnzeigename } = konfig;
  const name = xml(app.productName);
  const beschreibung = xml(app.bundle.shortDescription);
  const protokolle = app.plugins['deep-link'].desktop.schemes.map(
    (name) => `        <uap3:Extension Category="windows.protocol">
          <uap3:Protocol Name="${xml(name)}" Parameters="&quot;%1&quot;"/>
        </uap3:Extension>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:uap3="http://schemas.microsoft.com/appx/manifest/uap/windows10/3"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap uap3 rescap">
  <Identity Name="${xml(paketname)}" Publisher="${xml(publisher)}" Version="${version}" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>${name}</DisplayName>
    <PublisherDisplayName>${xml(publisherAnzeigename)}</PublisherDisplayName>
    <Logo>${logos.StoreLogo.replace('/', '\\')}</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.17763.0"/>
  </Dependencies>
  <Resources><Resource Language="de-DE"/></Resources>
  <Applications>
    <Application Id="LexLata" Executable="${EXE}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${name}" Description="${beschreibung}" BackgroundColor="transparent"
        Square150x150Logo="${logos.Square150x150Logo.replace('/', '\\')}"
        Square44x44Logo="${logos.Square44x44Logo.replace('/', '\\')}"/>
      <Extensions>
${protokolle.join('\n')}
      </Extensions>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
</Package>
`;
}

function gueltigerVersionsteil(teil) {
  const zahl = Number(teil);
  return Number.isInteger(zahl) && zahl >= 0 && zahl <= 65535 && String(zahl) === teil;
}

/** Liest Paketidentität, App-Version und Nutzlast aus demselben ausgecheckten Stand. */
export function paketinhalt(wurzel, version) {
  const teile = typeof version === 'string' ? version.split('.') : [];
  if (teile.length !== 3 || teile.some((teil) => !gueltigerVersionsteil(teil))) {
    throw new Error(`Ungültige App-Version für MSIX: ${version}`);
  }
  const json = (pfad) => JSON.parse(readFileSync(join(wurzel, pfad), 'utf8'));
  if (json('package.json').version !== version) {
    throw new Error(`Die App-Version ${version} stimmt nicht mit dem ausgecheckten Stand überein.`);
  }
  const tauri = join(wurzel, 'src-tauri');
  const app = json('src-tauri/tauri.conf.json');
  const windows = json('src-tauri/tauri.windows.conf.json');
  const bundle = { ...app.bundle, ...windows.bundle };
  const windowsBundle = { ...app.bundle.windows, ...windows.bundle?.windows };
  const windowsBuild = { ...app.build?.windows, ...windows.build?.windows };
  if (
    !Array.isArray(bundle.resources) ||
    !bundle.resources.length ||
    bundle.externalBin?.length ||
    windowsBuild.staticVCRuntime === false ||
    windowsBundle.bundleVCRuntime ||
    windowsBundle.webviewInstallMode?.type === 'fixedRuntime'
  ) {
    throw new Error(
      'Das MSIX muss an die geänderte Windows-Bundle-Konfiguration angepasst werden.',
    );
  }
  const konfig = json('src/lib/domain/app/microsoft-store.json');
  const paketversion = `${version}.0`;
  return {
    version: paketversion,
    publisher: konfig.publisher,
    dateiname: `${app.productName}_${version}_x64-store-unsigned.msix`,
    manifest: manifest(konfig, app, paketversion),
    ressourcen: new Map(bundle.resources.flatMap((pfad) => ressourcen(tauri, pfad))),
    logos: new Map(
      Object.values(logos).map((pfad) => [
        pfad,
        readFileSync(join(tauri, pfad.replace('assets/', 'icons/'))),
      ]),
    ),
  };
}
