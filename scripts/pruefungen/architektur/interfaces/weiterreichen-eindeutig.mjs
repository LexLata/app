#!/usr/bin/env node
// scripts/pruefungen/architektur/interfaces/weiterreichen-eindeutig.mjs
//
// Weiterreichen im Fachbereich (G5 a im Fahrplan Modulzuschnitt): Jeder Name
// aus `<fachbereich>/intern/` wird von höchstens einem öffentlichen Modul des
// Fachbereichs weitergereicht, damit Aufrufer einen eindeutigen Besitzer
// finden. Öffentliche Module sind die Ordner `<fachbereich>/<modul>/` mit
// Interface `<modul>.index.ts` und öffentliche Typzugänge direkt im Fachbereich. Erfasst werden `export { x } from '…'` und
// `import { x } from '…'; export { x }`, wenn der Pfad in intern/ des
// Fachbereichs führt. Pauschales Weiterreichen und Umbenennen verbietet die
// ESLint-Regel eslint-rules/interface-weiterreichen.cjs; darauf baut diese
// rein syntaktische Prüfung auf.
//
// Fachbereiche und ihre Struktur: Modulbestand der geprüften Wurzel
// (ladeModulbestand in modulgrenzen.cjs).
//
// Aufruf: node scripts/pruefungen/architektur/interfaces/weiterreichen-eindeutig.mjs
//         (Projekt im Arbeitsverzeichnis; Exit-Code 1 bei Funden)

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { ladeModulbestand } = require('../module/modulgrenzen.cjs');

/** Projektrelativer Zielpfad eines Importpfads aus `datei`; undefined bei Paketen. */
function zielpfad(spezifizierer, datei) {
  if (spezifizierer.startsWith('@/')) return posix.normalize(`src/${spezifizierer.slice(2)}`);
  if (spezifizierer.startsWith('.'))
    return posix.normalize(posix.join(posix.dirname(datei), spezifizierer));
  return undefined;
}

/** Namen, die das Interface `datei` aus dem Ordner `intern` weiterreicht. */
export function weitergereichteNamen(quelltext, datei, intern) {
  const quelle = ts.createSourceFile(datei, quelltext, ts.ScriptTarget.Latest);
  const ausIntern = (knoten) =>
    ts.isStringLiteral(knoten) && zielpfad(knoten.text, datei)?.startsWith(`${intern}/`);
  const importiert = new Set();
  for (const anweisung of quelle.statements) {
    if (ts.isImportDeclaration(anweisung) && ausIntern(anweisung.moduleSpecifier)) {
      const bindungen = anweisung.importClause?.namedBindings;
      if (bindungen && ts.isNamedImports(bindungen))
        for (const e of bindungen.elements) importiert.add(e.name.text);
    }
  }
  const namen = [];
  for (const anweisung of quelle.statements) {
    if (!ts.isExportDeclaration(anweisung) || !anweisung.exportClause) continue;
    if (!ts.isNamedExports(anweisung.exportClause)) continue;
    const vonIntern = anweisung.moduleSpecifier && ausIntern(anweisung.moduleSpecifier);
    for (const e of anweisung.exportClause.elements) {
      const lokal = (e.propertyName ?? e.name).text;
      if (vonIntern || (!anweisung.moduleSpecifier && importiert.has(lokal)))
        namen.push(e.name.text);
    }
  }
  return namen;
}

/** Alle Namen, die mehr als ein öffentliches Modul desselben Fachbereichs weiterreicht. */
export function pruefeWeiterreichen(wurzel, { fachbereiche } = ladeModulbestand(wurzel)) {
  const funde = [];
  for (const fachbereich of fachbereiche) {
    const intern = `${fachbereich}/intern`;
    const besitzer = new Map();
    for (const eintrag of readdirSync(join(wurzel, fachbereich), { withFileTypes: true })) {
      const datei =
        eintrag.isFile() && eintrag.name.endsWith('.types.ts')
          ? `${fachbereich}/${eintrag.name}`
          : eintrag.isDirectory() && eintrag.name !== 'intern'
            ? `${fachbereich}/${eintrag.name}/${eintrag.name}.index.ts`
            : undefined;
      if (!datei) continue;
      if (!existsSync(join(wurzel, datei))) continue;
      const text = readFileSync(join(wurzel, datei), 'utf8');
      for (const name of new Set(weitergereichteNamen(text, datei, intern)))
        besitzer.set(name, [...(besitzer.get(name) ?? []), datei]);
    }
    for (const [name, interfaces] of [...besitzer].sort(([a], [b]) => a.localeCompare(b)))
      if (interfaces.length > 1) funde.push({ fachbereich, name, interfaces });
  }
  return funde;
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (istHauptmodul) {
  // Modulbestand des geprüften Projekts (Arbeitsverzeichnis).
  const funde = pruefeWeiterreichen(process.cwd());
  for (const { fachbereich, name, interfaces } of funde)
    console.error(
      `${fachbereich}: „${name}“ wird mehrfach aus intern/ weitergereicht: ${interfaces.join(', ')}`,
    );
  if (funde.length) {
    console.error(
      '\nRegel: Jeder Name aus intern/ wird über höchstens ein öffentliches Modul oder einen Typzugang weitergereicht. ' +
        'Den Namen im fachlich zuständigen Interface belassen und Aufrufer dort importieren lassen.',
    );
    process.exit(1);
  }
}
