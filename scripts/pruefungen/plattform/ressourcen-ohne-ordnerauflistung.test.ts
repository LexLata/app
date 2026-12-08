// Sichert, dass gebündelte Ressourcen nur als Einzeldateien gelesen werden.
// Hintergrund: Auf Android sind Ressourcen APK-Assets; das fs-Plugin kann sie
// einzeln lesen, aber nicht als Ordner auflisten ("forbidden path").
// Regel: Eine Produktivdatei unter src darf readDir aus '@tauri-apps/plugin-fs'
// nicht zusammen mit einem Ressourcenpfad (resolveResource bzw. ressourcenPfad)
// importieren. Grenzen: Erkennt nur direkte Importe derselben Datei, keine
// Weitergabe von Ressourcenpfaden über Modulgrenzen.

import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

function produktivdateien(ordner: string): string[] {
  return readdirSync(ordner, { withFileTypes: true }).flatMap((eintrag) => {
    const pfad = join(ordner, eintrag.name);
    if (eintrag.isDirectory()) return eintrag.name === 'test' ? [] : produktivdateien(pfad);
    return /\.tsx?$/.test(pfad) && !/\.test\.tsx?$/.test(pfad) ? [pfad] : [];
  });
}

/** Importierte Originalnamen je Modul einer Datei. */
function importierteNamen(pfad: string): Map<string, Set<string>> {
  const baum = ts.createSourceFile(pfad, readFileSync(pfad, 'utf8'), ts.ScriptTarget.Latest);
  const namen = new Map<string, Set<string>>();
  for (const anweisung of baum.statements) {
    if (!ts.isImportDeclaration(anweisung) || !ts.isStringLiteral(anweisung.moduleSpecifier))
      continue;
    const gebunden = anweisung.importClause?.namedBindings;
    if (!gebunden || !ts.isNamedImports(gebunden)) continue;
    const menge = namen.get(anweisung.moduleSpecifier.text) ?? new Set<string>();
    for (const element of gebunden.elements) menge.add((element.propertyName ?? element.name).text);
    namen.set(anweisung.moduleSpecifier.text, menge);
  }
  return namen;
}

function verbindetAuflistungMitRessourcen(pfad: string): boolean {
  const namen = importierteNamen(pfad);
  const listetAuf = namen.get('@tauri-apps/plugin-fs')?.has('readDir') ?? false;
  const nutztRessourcen =
    (namen.get('@tauri-apps/api/path')?.has('resolveResource') ?? false) ||
    (namen.get('@/lib/plattform/dateipfade')?.has('ressourcenPfad') ?? false);
  return listetAuf && nutztRessourcen;
}

it('listet gebündelte Ressourcen nirgends als Ordner auf', () => {
  const treffer = produktivdateien('src').filter(verbindetAuflistungMitRessourcen);
  expect(treffer).toEqual([]);
});

it('erkennt die Verbindung auch bei umbenannten Importen', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'ressourcen-auflistung-'));
  const umbenannt = join(ordner, 'umbenannt.ts');
  writeFileSync(
    umbenannt,
    "import { readDir } from '@tauri-apps/plugin-fs';\n" +
      "import { ressourcenPfad as resolveResource } from '@/lib/plattform/dateipfade';\n",
  );
  expect(verbindetAuflistungMitRessourcen(umbenannt)).toBe(true);
  expect(
    verbindetAuflistungMitRessourcen(
      join('src', 'lib', 'persistenz', 'kern', 'dateizugriff', 'appDatenZugriff.ts'),
    ),
  ).toBe(false);
});
