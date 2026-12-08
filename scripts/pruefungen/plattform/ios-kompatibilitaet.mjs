// ios-kompatibilitaet.mjs
// Prüft iOS-Buildziel, Architektur und statisch erkennbare APIs und CSS-Eigenschaften.
import { globSync, readFileSync } from 'node:fs';
import { basename, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import daten from '@mdn/browser-compat-data' with { type: 'json' };
import postcss from 'postcss';
import ts from 'typescript';
import { loadConfigFromFile } from 'vite';
import { apiPruefen } from './ios-api-pruefung.mjs';

const XCODE = 'src-tauri/gen/apple';
const DEKLARATION = /^\d+(?:\.\d+)*$/;
// Diese Dateien verwenden die genannten Merkmale mit bereits vorhandenen Ersatzpfaden.
const BESTANDSAUSNAHMEN = {
  'src/lib/gesetz-laden/leerlauf.ts': [
    // typeof-Prüfungen vor den Aufrufen; fehlendes requestIdleCallback führt zu setTimeout.
    'api.Window.requestIdleCallback',
    'api.Window.cancelIdleCallback',
    'api.IdleDeadline.timeRemaining',
  ],
  'src/desktop/components/tableiste/tableiste.css': [
    'css.scrollbar-width', // Dieselbe Leiste hat eine ::-webkit-scrollbar-Regel.
  ],
  'src/components/bedienbausteine/scrollbereich/UeberlagerterScrollbereich.tsx': [
    'css.scrollbar-width', // ::-webkit-scrollbar in src/index.css übernimmt dieselbe Aufgabe.
  ],
  'src/components/gesetzestextansicht/Gesetzestextansicht.tsx': [
    'css.overflow-anchor', // Schaltet die in älteren Safari-Versionen fehlende automatische Verankerung ab.
  ],
};
const VERSION = new Intl.Collator('en', { numeric: true });

const liesText = (wurzel, pfad) => readFileSync(resolve(wurzel, pfad), 'utf8');

function iosArchitekturPruefen(wurzel) {
  const vorlage = `${XCODE}/project.yml`;
  const projekt = `${XCODE}/lexlata.xcodeproj/project.pbxproj`;
  const fehler = [];

  const ziel = /^  lexlata_iOS:[ \t]*\r?\n((?:^ {4}.+\r?\n|^[ \t]*\r?\n)*)/m.exec(
    liesText(wurzel, vorlage),
  )?.[1];
  const basis =
    /^    settings:[ \t]*\r?\n      base:[ \t]*\r?\n((?:^ {8}.+\r?\n|^[ \t]*\r?\n)*)/m.exec(
      ziel ?? '',
    )?.[1];
  if (!/^ {8}ARCHS:[ \t]+(?:arm64|\[arm64\])[ \t]*$/m.test(basis ?? '')) {
    fehler.push(`${vorlage}: iOS-Ziel braucht ARCHS: arm64 in settings.base.`);
  }

  const xcode = liesText(wurzel, projekt);
  const konfigurationsliste =
    /\/\* Build configuration list for PBXNativeTarget "lexlata_iOS" \*\/ = \{[\s\S]*?\bbuildConfigurations = \(([^)]*)\)/.exec(
      xcode,
    )?.[1];
  const konfigurationen = new Map(
    [...xcode.matchAll(/^\t\t(\w+) \/\* (?:debug|release) \*\/ = \{\r?\n([\s\S]*?)^\t\t\};/gm)].map(
      ([, id, einstellungen]) => [id, einstellungen],
    ),
  );
  for (const name of ['debug', 'release']) {
    const id = new RegExp(`(\\w+) /\\* ${name} \\*/`).exec(konfigurationsliste ?? '')?.[1];
    if (!/^\t{4}ARCHS = arm64;$/m.test(konfigurationen.get(id) ?? '')) {
      fehler.push(`${projekt}: iOS-Ziel ${name} braucht ARCHS = arm64.`);
    }
  }
  return fehler;
}

export async function iosMindestversionPruefen(wurzel) {
  const tauri = 'src-tauri/tauri.conf.json';
  const vorlage = `${XCODE}/project.yml`;
  const projekt = `${XCODE}/lexlata.xcodeproj/project.pbxproj`;
  const version = JSON.parse(liesText(wurzel, tauri)).bundle?.iOS?.minimumSystemVersion;
  if (typeof version !== 'string' || !DEKLARATION.test(version))
    throw new Error(`${tauri}: iOS-Mindestversion fehlt oder ist ungültig.`);
  const vite = await loadConfigFromFile(
    { command: 'build', mode: 'production', isSsrBuild: false, isPreview: false },
    resolve(wurzel, 'vite.config.ts'),
    wurzel,
  );
  const buildziele = [vite?.config.build?.target].flat();
  const werte = [
    [
      vorlage,
      [...liesText(wurzel, vorlage).matchAll(/^\s+iOS:\s*["']?([\d.]+)["']?\s*$/gm)].map(
        (m) => m[1],
      ),
    ],
    [
      projekt,
      [
        ...liesText(wurzel, projekt).matchAll(/IPHONEOS_DEPLOYMENT_TARGET\s*=\s*([^;\s]+)\s*;/g),
      ].map((m) => m[1]),
    ],
    [
      'vite.config.ts',
      buildziele
        .filter((ziel) => typeof ziel === 'string' && ziel.startsWith('ios'))
        .map((ziel) => ziel.slice(3)),
    ],
  ];
  const fehler = werte
    .filter(([, versionen]) => !versionen.length || versionen.some((wert) => wert !== version))
    .map(
      ([pfad, versionen]) =>
        `${pfad}: Erwartet iOS ${version} aus ${tauri}, gefunden ${versionen.join(', ') || 'kein Ziel'}.`,
    );
  return { version, fehler };
}

function wirdUnterstuetzt(merkmal, ziel, praefix) {
  const support = merkmal?.__compat?.support?.safari_ios;
  if (!support) return true;
  const ausdruecklich = [support]
    .flat()
    .filter(
      (eintrag) =>
        !eintrag.flags?.length && eintrag.prefix === praefix && !eintrag.alternative_name,
    );
  return ausdruecklich.some(({ version_added: ab, version_removed: bis }) => {
    if (ab === null) return true; // Unbekannt bedeutet keine belegte Inkompatibilität.
    const hinzugefuegt =
      ab === true || (typeof ab === 'string' && VERSION.compare(ab.replace(/^≤/, ''), ziel) <= 0);
    return hinzugefuegt && (!bis || VERSION.compare(bis.replace(/^≤/, ''), ziel) > 0);
  });
}

function cssPruefen(css, fundstelle, pruefe, version) {
  postcss.parse(css).walkDecls((regel) => {
    const eigenschaft = regel.prop.toLowerCase();
    for (let eltern = regel.parent; eltern; eltern = eltern.parent) {
      // Die Deklaration gilt nur, wenn der Browser genau diese Eigenschaft mit diesem Wert unterstützt.
      const bedingung = `(${eigenschaft}: ${regel.value})`;
      if (eltern.type === 'atrule' && eltern.name === 'supports' && eltern.params === bedingung)
        return;
    }
    const merkmal = daten.css.properties[eigenschaft];
    const hatWebkitErsatz = regel.parent.nodes.some(
      (nachbar) =>
        nachbar.type === 'decl' &&
        nachbar.prop === `-webkit-${eigenschaft}` &&
        nachbar.value === regel.value &&
        nachbar.important === regel.important,
    );
    if (hatWebkitErsatz && wirdUnterstuetzt(merkmal, version, '-webkit-')) return;
    pruefe(`css.${eigenschaft}`, merkmal, () => fundstelle(regel.source.start.line));
  });
}

function reactStilPruefen(knoten, fundstelle, pruefe, version) {
  if (!ts.isJsxAttribute(knoten) || knoten.name.getText() !== 'style') return;
  const ausdruck = knoten.initializer?.expression;
  if (!ausdruck || !ts.isObjectLiteralExpression(ausdruck)) return;
  for (const eintrag of ausdruck.properties) {
    const name = eintrag.name?.text;
    if (!name) continue;
    const eigenschaft = name.replace(/[A-Z]/g, (buchstabe) => `-${buchstabe.toLowerCase()}`);
    const merkmal = daten.css.properties[eigenschaft];
    const webkitName = `Webkit${name.charAt(0).toUpperCase()}${name.slice(1)}`;
    const hatWebkitErsatz =
      eintrag.initializer &&
      ausdruck.properties.some(
        (nachbar) =>
          nachbar.name?.text === webkitName &&
          nachbar.initializer?.getText() === eintrag.initializer.getText(),
      );
    if (hatWebkitErsatz && wirdUnterstuetzt(merkmal, version, '-webkit-')) continue;
    pruefe(`css.${eigenschaft}`, merkmal, fundstelle);
  }
}

export function iosAppPruefen(wurzel, version) {
  const fehler = [];
  function pruefe(name, merkmal, fundstelle) {
    if (!wirdUnterstuetzt(merkmal, version)) {
      const stelle = fundstelle();
      const pfad = stelle.slice(0, stelle.lastIndexOf(':'));
      if (BESTANDSAUSNAHMEN[pfad]?.includes(name)) return;
      fehler.push(`${stelle}: ${name} wird von iOS ${version} nicht unterstützt.`);
    }
  }

  const config = ts.readConfigFile(resolve(wurzel, 'tsconfig.json'), ts.sys.readFile);
  if (config.error)
    throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const projekt = ts.parseJsonConfigFileContent(config.config, ts.sys, wurzel, { allowJs: true });
  const quellpfade = projekt.fileNames.filter((pfad) => {
    const normalisiert = relative(wurzel, pfad).replaceAll('\\', '/');
    return (
      normalisiert.startsWith('src/') &&
      !normalisiert.startsWith('src/test/') &&
      !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(basename(pfad))
    );
  });

  for (const pfad of globSync('src/**/*.css', { cwd: wurzel })) {
    const ausgabepfad = pfad.replaceAll('\\', '/');
    cssPruefen(liesText(wurzel, pfad), (zeile) => `${ausgabepfad}:${zeile}`, pruefe, version);
  }
  const htmlSkripte = new Map();
  for (const pfad of globSync('*.html', { cwd: wurzel })) {
    // Kommentare ausblenden und ihre Zeilen für die Fundstellen erhalten.
    const html = liesText(wurzel, pfad).replace(/<!--[\s\S]*?-->/g, (kommentar) =>
      kommentar.replace(/[^\n]/g, ' '),
    );
    const ersteZeile = (treffer) => {
      const inhaltsbeginn = treffer.index + treffer[0].indexOf('>') + 1;
      return html.slice(0, inhaltsbeginn).split('\n').length;
    };
    for (const treffer of html.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi)) {
      cssPruefen(
        treffer[1],
        (zeile) => `${pfad}:${ersteZeile(treffer) + zeile - 1}`,
        pruefe,
        version,
      );
    }
    const skripte = html.matchAll(
      /<script(?:\s+type=["'](?:module|text\/javascript)["'])?\s*>([\s\S]*?)<\/script>/gi,
    );
    for (const [nummer, treffer] of [...skripte].entries()) {
      if (!treffer[1].trim()) continue;
      const inhalt = '\n'.repeat(ersteZeile(treffer) - 1) + treffer[1];
      htmlSkripte.set(resolve(wurzel, `${pfad}.${nummer}.js`), inhalt);
    }
  }
  apiPruefen(wurzel, projekt, quellpfade, htmlSkripte, daten, pruefe, (knoten, fundstelle) =>
    reactStilPruefen(knoten, fundstelle, pruefe, version),
  );
  return [...new Set(fehler)];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const wurzel = resolve(process.argv[2] ?? '.');
  const { version, fehler: versionsfehler } = await iosMindestversionPruefen(wurzel);
  const fehler = [
    ...versionsfehler,
    ...iosArchitekturPruefen(wurzel),
    ...iosAppPruefen(wurzel, version),
  ];
  for (const meldung of fehler) console.error(meldung);
  if (fehler.length) process.exitCode = 1;
  else console.log(`iOS ${version}: Plattformgrenzen und statische Kompatibilität geprüft.`);
}
