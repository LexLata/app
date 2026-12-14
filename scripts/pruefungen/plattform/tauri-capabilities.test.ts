// Sichert die vereinbarten Tauri-Rechte, engen Scopes und Weiterleitungsprüfung.
// Grenzen: Nur direkte Aufrufe werden erkannt, keine internen Bibliotheksaufrufe
// (z. B. onCloseRequested → destroy). Ersetzt nicht die manuelle Plattformprüfung.

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// null bedeutet: lokaler Helfer, Konstruktor oder eigener Rust-Command ohne ACL.
const moduleTabelle: Record<string, Record<string, string | null>> = {
  '@tauri-apps/api/core': {
    invoke: null,
    isTauri: null,
    // Resource.close nutzt core:resources:allow-close, enthalten in core:default.
    close: 'core:default',
    // PluginListener.unregister (onBackButtonPress) nutzt core:app:allow-remove-listener aus core:default.
    unregister: 'core:default',
  },
  '@tauri-apps/api/app': {
    getName: 'core:default',
    getVersion: 'core:default',
    onBackButtonPress: 'core:default',
  },
  '@tauri-apps/api/path': Object.fromEntries(
    ['join', 'localDataDir', 'resolveResource', 'downloadDir', 'dirname'].map((name) => [
      name,
      'core:default',
    ]),
  ),
  '@tauri-apps/api/event': {
    UnlistenFn: null,
    EventCallback: null,
    listen: 'core:default',
    emit: 'core:default',
    emitTo: 'core:default',
  },
  '@tauri-apps/api/menu': { new: 'core:default', popup: 'core:default' },
  '@tauri-apps/api/dpi': {
    LogicalSize: null,
    PhysicalSize: null,
    LogicalPosition: null,
    PhysicalPosition: null,
    toLogical: null,
  },
  '@tauri-apps/api/webview': {
    listen: 'core:default',
    getCurrentWebview: null,
    onDragDropEvent: 'core:default',
  },
  '@tauri-apps/api/window': {
    getCurrentWindow: null,
    preventDefault: null,
    getAllWindows: null,
    ...Object.fromEntries(
      [
        'minimize',
        'toggleMaximize',
        'setFocus',
        'setDecorations',
        'close',
        'destroy',
        'show',
        'hide',
        'center',
        'setSize',
        'setTitle',
        'setPosition',
        'maximize',
        'unmaximize',
        'startDragging',
        'setCursorIcon',
      ].map((name) => [
        name,
        `core:window:allow-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
      ]),
    ),
    // Diese Getter gehören laut eingebundener Tauri-Version zu core:window:default,
    // das core:default enthält. Ereignisabonnements laufen über core:event.
    ...Object.fromEntries(
      [
        'currentMonitor',
        'isMaximized',
        'isFullscreen',
        'innerSize',
        'outerSize',
        'scaleFactor',
        'outerPosition',
        'isFocused',
        'onResized',
        'onMoved',
        'onCloseRequested',
        'onDragDropEvent',
      ].map((name) => [name, 'core:default']),
    ),
  },
  '@tauri-apps/plugin-fs': Object.fromEntries(
    ['readFile', 'writeFile', 'writeTextFile', 'readTextFile', 'readDir', 'exists', 'mkdir'].map(
      (name) => [
        name,
        `fs:allow-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
      ],
    ),
  ),
  '@tauri-apps/plugin-http': { fetch: 'http:allow-fetch' },
  '@tauri-apps/plugin-dialog': {
    open: 'dialog:default',
    save: 'dialog:default',
    message: 'dialog:default',
    confirm: 'dialog:default',
  },
  '@tauri-apps/plugin-deep-link': { getCurrent: 'deep-link:default' },
  '@tauri-apps/plugin-os': { platform: null },
};

type Permission =
  string | { identifier: string; allow?: Array<{ path?: string; url?: string }>; deny?: unknown[] };
type Capability = { identifier: string; platforms?: string[]; permissions: Permission[] };
const lesen = (pfad: string) => JSON.parse(readFileSync(resolve(pfad), 'utf8'));
const capabilityDateien = readdirSync(resolve('src-tauri/capabilities')).sort();
const capabilities: Record<string, Capability> = Object.fromEntries(
  capabilityDateien.map((datei) => [datei, lesen(`src-tauri/capabilities/${datei}`)]),
);
const identifier = (permission: Permission) =>
  typeof permission === 'string' ? permission : permission.identifier;
const ids = [...new Set(Object.values(capabilities).flatMap((c) => c.permissions.map(identifier)))];
const ressourcenLesen = [
  '$RESOURCE/resources/europa/**',
  '$RESOURCE/resources/importindizes/**',
  '$RESOURCE/resources/nichtamtliche-titel/**',
];
// Gebündelte Ressourcen werden nicht aufgelistet (Android: APK-Assets), daher
// kein fs:allow-read-dir für $RESOURCE.
// Desktop und Android beschränken den Zugriff auf $LOCALDATA/LexLata.
const datenordnerScopes = (inhalt: string) =>
  Object.fromEntries(
    ['fs:allow-read-text-file', 'fs:allow-read-dir', 'fs:allow-exists', 'fs:allow-mkdir'].map(
      (id) => [id, [inhalt]],
    ),
  );
const vereinbart: Record<string, { platforms?: string[]; fsScopes: Record<string, string[]> }> = {
  'default.json': {
    fsScopes: {
      'fs:allow-read-text-file': ressourcenLesen,
    },
  },
  'datenordner.json': {
    platforms: ['macOS', 'windows', 'linux', 'android'],
    fsScopes: datenordnerScopes('$LOCALDATA/LexLata/**'),
  },
  'datenordner-ios.json': {
    platforms: ['iOS'],
    fsScopes: {
      ...datenordnerScopes('$DOCUMENT/**'),
      'fs:allow-read-dir': ['$DOCUMENT', '$DOCUMENT/**'],
    },
  },
};

function importModul(node: ts.Node): string | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)
      ? node.moduleSpecifier.text
      : undefined;
  }
  if (ts.isImportTypeNode(node)) {
    return ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)
      ? node.argument.literal.text
      : undefined;
  }
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const argument = node.arguments[0];
    return argument && ts.isStringLiteral(argument) ? argument.text : undefined;
  }
}

function aufrufName(
  node: ts.CallExpression | ts.NewExpression,
  declaration: ts.SignatureDeclaration,
): string {
  if ('name' in declaration && declaration.name && ts.isIdentifier(declaration.name))
    return declaration.name.text;
  if (ts.isPropertyAccessExpression(node.expression)) return node.expression.name.text;
  if (ts.isConstructorDeclaration(declaration)) return declaration.parent.name?.text ?? '';
  if (ts.isTypeAliasDeclaration(declaration.parent)) return declaration.parent.name.text;
  return '';
}

function aufrufPermission(
  node: ts.Node,
  checker: ts.TypeChecker,
  hatFensterbezug: boolean,
): string | null | undefined {
  if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) return;
  const declaration = checker.getResolvedSignature(node)?.declaration;
  if (!declaration) return;
  const pfad = declaration.getSourceFile().fileName.replaceAll('\\', '/');
  const match = pfad.match(/node_modules\/(@tauri-apps\/[^/]+)\/(?:dist-js\/)?([^/]+)\.d\.ts$/);
  if (!match) return;
  const modul = match[1] + (match[2] !== 'index' ? `/${match[2]}` : '');
  if (modul === '@tauri-apps/api/window' && !hatFensterbezug) return;
  const name = aufrufName(node, declaration);
  const tabelle = moduleTabelle[modul];
  const hinweis = `${node.getSourceFile().fileName}: Aufruf-/Permission-Tabelle um ${modul}.${name} ergänzen`;
  expect(tabelle, hinweis).toBeDefined();
  expect(Object.hasOwn(tabelle ?? {}, name), hinweis).toBe(true);
  return tabelle?.[name];
}

function direkteAufrufe(): Set<string> {
  const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();
  const genutzt = new Set<string>();
  for (const datei of program.getSourceFiles()) {
    const pfad = datei.fileName.replaceAll('\\', '/');
    if (!pfad.startsWith(resolve('src').replaceAll('\\', '/') + '/') || /\.test\.[^.]+$/.test(pfad))
      continue;
    let hatFensterbezug = false;
    const importePruefen = (node: ts.Node) => {
      const modul = importModul(node);
      if (modul?.startsWith('@tauri-apps/')) {
        expect(
          Object.hasOwn(moduleTabelle, modul),
          `${datei.fileName}: Neues Tauri-Modul ${modul}; bitte die Aufruf-/Permission-Tabelle ergänzen.`,
        ).toBe(true);
      }
      if (modul === '@tauri-apps/api/window' || modul?.match(/\/tauriHelpers(?:\.ts)?$/))
        hatFensterbezug = true;
      ts.forEachChild(node, importePruefen);
    };
    importePruefen(datei);
    const aufrufePruefen = (node: ts.Node) => {
      const permission = aufrufPermission(node, checker, hatFensterbezug);
      if (permission) genutzt.add(permission);
      ts.forEachChild(node, aufrufePruefen);
    };
    aufrufePruefen(datei);
  }
  return genutzt;
}

function pruefePermission(datei: string, permission: Permission) {
  const fsScopes = vereinbart[datei]?.fsScopes ?? {};
  const id = identifier(permission);
  expect(id).not.toMatch(
    /^fs:allow-app-|^opener:|^(fs:default|fs:scope|os:default|core:event:default)$/,
  );
  if (id === 'fs:allow-write-file' || id === 'fs:allow-write-text-file')
    expect(typeof permission).toBe('string');
  if (fsScopes[id] || id === 'http:allow-fetch')
    expect(typeof permission, `Enger Scope erforderlich: ${datei} ${id}`).toBe('object');
  if (typeof permission === 'string') return;
  if (id.startsWith('fs:')) {
    expect(permission.allow, `Vereinbarter fs-Scope: ${datei} ${id}`).toEqual(
      fsScopes[id]?.map((path) => ({ path })),
    );
    const verboten =
      datei === 'datenordner-ios.json'
        ? /\$(APPDATA|HOME|DOWNLOAD|DESKTOP|LOCALDATA)/
        : /\$(APPDATA|HOME|DOWNLOAD|DESKTOP|DOCUMENT)/;
    expect(JSON.stringify(permission)).not.toMatch(verboten);
  }
  if (id === 'http:allow-fetch') {
    expect(permission.allow?.map(({ url }) => url)).toEqual([
      'https://www.gesetze-im-internet.de/:kuerzel/xml.zip',
      'https://www.gesetze-im-internet.de/gii-toc.xml',
      'https://www.landesrecht-bw.de/*',
      'https://publications.europa.eu/**',
      'https://raw.githubusercontent.com/lexlata/gesetze/main/**',
    ]);
  }
}

describe('Tauri-Capability', () => {
  it('enthält genau die vereinbarten Capability-Dateien und Plattformen', () => {
    expect(capabilityDateien).toEqual(Object.keys(vereinbart).sort());
    for (const [datei, { platforms }] of Object.entries(vereinbart))
      expect(capabilities[datei]?.platforms, datei).toEqual(platforms);
  });

  it('verbietet breite und doppelte Rechte und hält die vereinbarten Scopes ein', () => {
    for (const id of ['core:default', 'http:default', 'dialog:default', 'deep-link:default'])
      expect(capabilities['default.json']?.permissions.map(identifier)).toContain(id);
    for (const [datei, capability] of Object.entries(capabilities)) {
      const dateiIds = capability.permissions.map(identifier);
      expect(new Set(dateiIds).size, datei).toBe(dateiIds.length);
      expect(dateiIds, datei).toEqual(
        expect.arrayContaining(Object.keys(vereinbart[datei]?.fsScopes ?? {})),
      );
      for (const permission of capability.permissions) pruefePermission(datei, permission);
    }
  });

  it('gibt den Datenordner je Plattform genau einmal frei', () => {
    const datenordnerPfade = (plattform: string) =>
      Object.values(capabilities)
        .filter((c) => !c.platforms || c.platforms.includes(plattform))
        .flatMap((c) => c.permissions)
        .flatMap((p) => (typeof p === 'string' ? [] : (p.allow ?? [])))
        .map(({ path }) => path)
        .filter((path) => path && !path.startsWith('$RESOURCE'));
    for (const plattform of ['macOS', 'windows', 'linux', 'android'])
      expect(new Set(datenordnerPfade(plattform))).toEqual(new Set(['$LOCALDATA/LexLata/**']));
    expect(new Set(datenordnerPfade('iOS'))).toEqual(new Set(['$DOCUMENT', '$DOCUMENT/**']));
  });

  it('verwendet für iOS die zur Freigabe passende Rust-Pfadauflösung', () => {
    const rust = readFileSync(resolve('src-tauri/src/lib.rs'), 'utf8');
    // Cargo-Tests verwenden einen Testordner. Hier den produktiven iOS-Zweig prüfen.
    expect(rust).toMatch(
      /#\[cfg\(all\(not\(test\), target_os = "ios"\)\)\]\s+return app\.path\(\)\.document_dir\(\);/,
    );
  });

  it('deckt direkte Aufrufe ab und enthält keine ungenutzten expliziten Rechte', () => {
    const genutzt = direkteAufrufe();
    for (const id of genutzt)
      expect(ids, `Permission für direkten Aufruf fehlt: ${id}`).toContain(id);
    const ausnahmen = ['core:default', 'http:default', 'dialog:default', 'deep-link:default'];
    for (const id of ids)
      if (!ausnahmen.includes(id))
        expect(genutzt, `Permission ohne direkten Aufrufer: ${id}`).toContain(id);
  }, 30_000);

  it('prüft auch jedes HTTP-Weiterleitungsziel', () => {
    expect(lesen('src-tauri/tauri.conf.json').plugins?.http?.scopeRedirects).toBe(true);
  });
});
