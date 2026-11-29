// scripts/pruefungen/architektur/interfaces/interface-aufrufer.mjs
//
// Ermittelt für Modul-Interfaces und Typdateien eines Fachbereichs je Name die Aufrufer.
// Bei Interfaces zählen Aufrufer außerhalb des Modulordners, bei Typdateien
// Aufrufer außerhalb der Datei. Als Nutzung zählen
// statische und dynamische Importe, Namespace- und Modulobjekt-Zugriffe
// (`modul.name`), Destrukturierung von `await import(…)` und
// `import('…').Typ`.
//
// Zusätzlich nennt jeder Name sein Ziel (die ursprüngliche Deklaration). So
// lässt sich erkennen, welche Interfaces denselben Namen weiterreichen.
//
// Grundlage ist ein einmal erzeugtes TypeScript-Programm aus tsconfig.json
// und den Dateien unter scripts/. Genutzt von der Prüfung der Interface-Namen
// (interface-namen-pruefen.mjs) und der Modulauswertung
// (scripts/werkzeuge/architektur/modulauswertung.mjs).

import { existsSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import ts from 'typescript';
import { fachbereichsTypdatei, ladeModulbestand } from '../module/modulgrenzen.cjs';

const SKRIPT_ENDUNG = /\.(ts|tsx|mts|mjs|js)$/;
const TEST = /\.test\.(ts|tsx)$|^src\/test\//;

function skriptDateien(ordner) {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner, { withFileTypes: true, recursive: true })
    .filter((eintrag) => eintrag.isFile() && SKRIPT_ENDUNG.test(eintrag.name))
    .map((eintrag) => join(eintrag.parentPath, eintrag.name))
    .filter((pfad) => !pfad.split(sep).includes('node_modules'));
}

function erzeugeProgramm(wurzel) {
  const konfigPfad = join(wurzel, 'tsconfig.json');
  const { config, error } = ts.readConfigFile(konfigPfad, ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  const { options, fileNames } = ts.parseJsonConfigFileContent(config, ts.sys, wurzel);
  return ts.createProgram({
    rootNames: [...fileNames, ...skriptDateien(join(wurzel, 'scripts'))],
    options: { ...options, allowJs: true, checkJs: false, noEmit: true },
  });
}

/**
 * @typedef {{ datei: string, test: boolean }} Aufrufer
 * @typedef {{ name: string, ziel: string, aufrufer: Aufrufer[] }} InterfaceName
 * @typedef {{ pfad: string, ordner: string, typzugang?: 'oeffentlich' | 'intern', namen: InterfaceName[] }} InterfaceAufrufer
 */

/**
 * Alle Interfaces des Projekts mit ihren Namen und deren Aufrufern außerhalb
 * des Modulordners. Pfade sind projektrelativ mit '/'; `ordner` endet auf '/'.
 * @returns {InterfaceAufrufer[]}
 */
export function ermittleInterfaceAufrufer(wurzel) {
  const programm = erzeugeProgramm(wurzel);
  // Typzugänge aus dem Modulbestand der Wurzel; Strukturfehler meldet pruefen:modulgrenzen.
  const bestand = ladeModulbestand(wurzel, { streng: false });
  const pruefer = programm.getTypeChecker();
  // TypeScript nennt Dateien plattformunabhängig mit '/'.
  const wurzelpfad = wurzel.split(sep).join('/').replace(/\/$/, '') + '/';
  const projektpfad = (datei) =>
    datei.startsWith(wurzelpfad) ? datei.slice(wurzelpfad.length) : datei;
  const eigeneDateien = programm
    .getSourceFiles()
    .filter((datei) => !datei.isDeclarationFile && !datei.fileName.includes('/node_modules/'));

  function zielVon(symbol, pfad) {
    const ziel = symbol.flags & ts.SymbolFlags.Alias ? pruefer.getAliasedSymbol(symbol) : symbol;
    const deklaration = ziel.declarations?.[0];
    if (!deklaration) return `${pfad}#${symbol.name}`;
    return `${projektpfad(deklaration.getSourceFile().fileName)}:${deklaration.getStart()}`;
  }

  // Je Interface: Modulsymbol, Modulordner, Exportsymbol → Name, Aufrufer je Name.
  const interfaces = new Map();
  const exportsymbole = new Map();
  for (const datei of eigeneDateien) {
    const pfad = projektpfad(datei.fileName);
    const typdatei = fachbereichsTypdatei(bestand, pfad);
    if (!typdatei && !datei.fileName.endsWith('.index.ts')) continue;
    const modul = pruefer.getSymbolAtLocation(datei);
    if (!modul) continue;
    const eintrag = {
      pfad,
      ...(typdatei && { typzugang: typdatei.intern ? 'intern' : 'oeffentlich' }),
      ordner: datei.fileName.slice(0, datei.fileName.lastIndexOf('/') + 1),
      namen: new Map(),
    };
    interfaces.set(modul, eintrag);
    for (const symbol of pruefer.getExportsOfModule(modul)) {
      eintrag.namen.set(symbol.name, { ziel: zielVon(symbol, pfad), aufrufer: new Map() });
      if (!exportsymbole.has(symbol)) exportsymbole.set(symbol, []);
      exportsymbole.get(symbol).push({ eintrag, name: symbol.name });
    }
  }

  const modulDerDatei = new Map(
    [...interfaces.keys()].map((modul) => [modul.valueDeclaration?.fileName, modul]),
  );
  function interfaceModul(symbol) {
    if (!symbol) return undefined;
    const ziel = symbol.flags & ts.SymbolFlags.Alias ? pruefer.getAliasedSymbol(symbol) : symbol;
    return interfaces.has(ziel) ? ziel : undefined;
  }
  function modulAusSpezifizierer(knoten, quelldatei) {
    if (!ts.isStringLiteralLike(knoten)) return undefined;
    const aufgeloest = ts.resolveModuleName(
      knoten.text,
      quelldatei.fileName,
      programm.getCompilerOptions(),
      ts.sys,
    ).resolvedModule;
    return aufgeloest && modulDerDatei.get(aufgeloest.resolvedFileName);
  }

  for (const quelldatei of eigeneDateien) {
    const datei = projektpfad(quelldatei.fileName);
    const test = TEST.test(datei);
    const vermerke = (eintrag, name) => {
      if (
        eintrag.typzugang ? datei === eintrag.pfad : quelldatei.fileName.startsWith(eintrag.ordner)
      )
        return;
      eintrag.namen.get(name)?.aufrufer.set(datei, test);
    };
    const vermerkeImModul = (modul, name) => {
      const eintrag = modul && interfaces.get(modul);
      if (eintrag) vermerke(eintrag, name);
    };

    const besuche = (knoten) => {
      if (ts.isIdentifier(knoten)) {
        // Import- und Exportbindungen folgen der Aliaskette bis zum Interface-Namen.
        let symbol = pruefer.getSymbolAtLocation(knoten);
        const gesehen = new Set();
        while (symbol && !gesehen.has(symbol)) {
          gesehen.add(symbol);
          for (const { eintrag, name } of exportsymbole.get(symbol) ?? []) vermerke(eintrag, name);
          if (!(symbol.flags & ts.SymbolFlags.Alias)) break;
          symbol = pruefer.getImmediateAliasedSymbol(symbol);
        }
      } else if (ts.isPropertyAccessExpression(knoten)) {
        // modul.name auf Namespace-Importen und dynamisch geladenen Modulobjekten.
        const typ = pruefer.getTypeAtLocation(knoten.expression);
        vermerkeImModul(interfaceModul(typ.getSymbol()), knoten.name.text);
      } else if (ts.isQualifiedName(knoten)) {
        vermerkeImModul(
          interfaceModul(pruefer.getSymbolAtLocation(knoten.left)),
          knoten.right.text,
        );
      } else if (ts.isObjectBindingPattern(knoten)) {
        // const { name } = await import('…')
        const modul = interfaceModul(pruefer.getTypeAtLocation(knoten).getSymbol());
        for (const element of knoten.elements) {
          const name = element.propertyName ?? element.name;
          if (ts.isIdentifier(name)) vermerkeImModul(modul, name.text);
        }
      } else if (ts.isImportTypeNode(knoten) && knoten.qualifier) {
        // import('…').Typ
        const argument = knoten.argument;
        const modul =
          ts.isLiteralTypeNode(argument) && modulAusSpezifizierer(argument.literal, quelldatei);
        let links = knoten.qualifier;
        while (ts.isQualifiedName(links)) links = links.left;
        if (modul) vermerkeImModul(modul, links.text);
      }
      ts.forEachChild(knoten, besuche);
    };
    besuche(quelldatei);
  }

  return [...interfaces.values()]
    .map(({ pfad, ordner, typzugang, namen }) => ({
      ...(typzugang && { typzugang }),
      pfad,
      ordner: projektpfad(ordner),
      namen: [...namen]
        .map(([name, { ziel, aufrufer }]) => ({
          name,
          ziel,
          aufrufer: [...aufrufer]
            .map(([datei, test]) => ({ datei, test }))
            .sort((a, b) => a.datei.localeCompare(b.datei)),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.pfad.localeCompare(b.pfad));
}
