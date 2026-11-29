#!/usr/bin/env node
// scripts/pruefungen/architektur/interfaces/exportnamen-eindeutig.mjs
//
// Projektweit eindeutige Exportnamen: Unter src/ (Produktivcode und
// Testhilfen in src/test) exportiert höchstens eine Datei einen Namen aus
// eigener Deklaration. Gleiche Namen für verschiedene Dinge erschweren
// Suche, Importvorschläge und das Verständnis, welcher Besitzer gemeint ist;
// gleiche Namen für dieselbe Logik deuten auf eine Kopie. Keine Ausnahmeliste.
//
// Gezählt werden exportierte Funktionen, Variablen, Klassen, Typen,
// Interfaces, Enums und Namensräume, `export default function X`/`class X`
// sowie `export { x }` einer eigenen Deklaration der Datei. Bloße
// Weitergaben (`export { x } from …`, `export * from …`, `export { x }`
// eines importierten Namens) zählen nicht. Nicht geprüft werden Testdateien
// (*.test.ts[x]), Interfaces (*.index.ts) und Deklarationsdateien (*.d.ts).
//
// Aufruf: node scripts/pruefungen/architektur/interfaces/exportnamen-eindeutig.mjs
//         (getrackte und ungetrackte, nicht ignorierte Dateien des
//         Arbeitsbaums; Exit-Code 1 bei Funden)

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

/** Ob `pfad` (projektrelativ, mit `/`) unter die Prüfung fällt. */
export function istGeprueft(pfad) {
  return (
    pfad.startsWith('src/') &&
    /\.tsx?$/.test(pfad) &&
    !/\.test\.tsx?$/.test(pfad) &&
    !pfad.endsWith('.index.ts') &&
    !pfad.endsWith('.d.ts')
  );
}

function hatModifikator(knoten, art) {
  return ts.canHaveModifiers(knoten) && (ts.getModifiers(knoten) ?? []).some((m) => m.kind === art);
}

/** Bezeichner einer Bindung, auch aus Destrukturierung. */
function bindungsnamen(name) {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : bindungsnamen(e.name)));
}

/** Namen, die eine Anweisung auf oberster Ebene selbst deklariert. */
function deklarierteNamen(anweisung) {
  if (ts.isVariableStatement(anweisung))
    return anweisung.declarationList.declarations.flatMap((d) => bindungsnamen(d.name));
  if (
    ts.isFunctionDeclaration(anweisung) ||
    ts.isClassDeclaration(anweisung) ||
    ts.isInterfaceDeclaration(anweisung) ||
    ts.isTypeAliasDeclaration(anweisung) ||
    ts.isEnumDeclaration(anweisung) ||
    (ts.isModuleDeclaration(anweisung) && ts.isIdentifier(anweisung.name))
  )
    return anweisung.name ? [anweisung.name.text] : [];
  return [];
}

/** Exportnamen aus eigener Deklaration der Datei `pfad`. */
export function eigeneExportnamen(quelltext, pfad) {
  const quelle = ts.createSourceFile(pfad, quelltext, ts.ScriptTarget.Latest);
  const lokal = new Set(quelle.statements.flatMap(deklarierteNamen));
  const namen = new Set();
  for (const anweisung of quelle.statements) {
    if (hatModifikator(anweisung, ts.SyntaxKind.ExportKeyword))
      for (const name of deklarierteNamen(anweisung)) namen.add(name);
    if (ts.isExportAssignment(anweisung) && !anweisung.isExportEquals) {
      const ausdruck = anweisung.expression;
      if (ts.isIdentifier(ausdruck) && lokal.has(ausdruck.text)) namen.add(ausdruck.text);
    }
    if (
      ts.isExportDeclaration(anweisung) &&
      !anweisung.moduleSpecifier &&
      anweisung.exportClause &&
      ts.isNamedExports(anweisung.exportClause)
    )
      for (const element of anweisung.exportClause.elements) {
        const lokalerName = (element.propertyName ?? element.name).text;
        if (!lokal.has(lokalerName)) continue;
        namen.add(element.name.text === 'default' ? lokalerName : element.name.text);
      }
  }
  return [...namen];
}

/**
 * Namen, die mehr als eine geprüfte Datei aus eigener Deklaration exportiert,
 * sortiert nach Name; Dateien je Fund sortiert.
 * @param {{ pfad: string, quelltext: string }[]} dateien
 * @returns {{ name: string, dateien: string[] }[]}
 */
export function doppelteExportnamen(dateien) {
  const besitzer = new Map();
  for (const { pfad, quelltext } of dateien) {
    if (!istGeprueft(pfad)) continue;
    for (const name of eigeneExportnamen(quelltext, pfad))
      besitzer.set(name, [...(besitzer.get(name) ?? []), pfad]);
  }
  return [...besitzer]
    .filter(([, pfade]) => pfade.length > 1)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, pfade]) => ({ name, dateien: [...pfade].sort() }));
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (istHauptmodul) {
  const pfade = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'src'],
    { encoding: 'utf8' },
  )
    .split('\n')
    .filter((pfad) => istGeprueft(pfad) && existsSync(pfad));
  const funde = doppelteExportnamen(
    pfade.map((pfad) => ({ pfad, quelltext: readFileSync(pfad, 'utf8') })),
  );
  for (const { name, dateien } of funde)
    console.error(`„${name}“ wird von mehreren Dateien exportiert:\n  ${dateien.join('\n  ')}`);
  if (funde.length) {
    console.error(
      '\nRegel: Jeder exportierte Name unter src/ hat genau eine deklarierende Datei. ' +
        'Lösung: Namen nach Verantwortung unterscheiden oder doppelte Logik zusammenlegen; keine Ausnahme.',
    );
    process.exit(1);
  }
}
