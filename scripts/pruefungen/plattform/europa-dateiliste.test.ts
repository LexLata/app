// Sichert, dass die feste Liste der mitgelieferten Europa-Dateien genau den
// XML-Dateien in src-tauri/resources/europa entspricht. Hintergrund: Der Ordner
// wird zur Laufzeit nicht aufgelistet (Android: APK-Assets), daher muss die Liste
// MITGELIEFERTE_EUROPA_DATEIEN in europaVerzeichnis.ts gepflegt werden.
// Berücksichtigt werden wie bisher Dateien mit Endung .xml (Groß-/Kleinschreibung egal).

import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, it } from 'vitest';

const ORDNER = 'src-tauri/resources/europa';
const QUELLE = 'src/lib/import/intern/importindexbestand/europaVerzeichnis.ts';

/** Liest die Zeichenkettenliste MITGELIEFERTE_EUROPA_DATEIEN aus dem Quelltext
 *  (kein Import: Modulgrenzen erlauben keinen Zugriff auf interne Module). */
function liesListe(): string[] {
  const baum = ts.createSourceFile(QUELLE, readFileSync(QUELLE, 'utf8'), ts.ScriptTarget.Latest);
  for (const anweisung of baum.statements) {
    if (!ts.isVariableStatement(anweisung)) continue;
    for (const d of anweisung.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || d.name.text !== 'MITGELIEFERTE_EUROPA_DATEIEN') continue;
      if (!d.initializer || !ts.isArrayLiteralExpression(d.initializer)) break;
      return d.initializer.elements.map((e) => {
        if (!ts.isStringLiteral(e))
          throw new Error(`${QUELLE}: Liste nur mit Zeichenketten pflegen.`);
        return e.text;
      });
    }
  }
  throw new Error(
    `${QUELLE}: Liste MITGELIEFERTE_EUROPA_DATEIEN als Array-Literal nicht gefunden.`,
  );
}
const LISTE =
  'MITGELIEFERTE_EUROPA_DATEIEN in src/lib/import/intern/importindexbestand/europaVerzeichnis.ts';

it('führt genau die mitgelieferten Europa-XML-Dateien in der festen Liste', () => {
  const liste = liesListe();
  const vorhanden = readdirSync(ORDNER, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.xml'))
    .map((e) => e.name);
  const fehlend = vorhanden.filter((name) => !liste.includes(name));
  const ueberzaehlig = liste.filter((name) => !vorhanden.includes(name));
  expect(
    fehlend,
    `Dateien in ${ORDNER} fehlen in ${LISTE}; dort ergänzen: ${fehlend.join(', ')}`,
  ).toEqual([]);
  expect(
    ueberzaehlig,
    `Einträge in ${LISTE} haben keine Datei in ${ORDNER}; dort entfernen: ${ueberzaehlig.join(', ')}`,
  ).toEqual([]);
  expect(new Set(liste).size, `${LISTE} enthält Doppeleinträge`).toBe(liste.length);
});
