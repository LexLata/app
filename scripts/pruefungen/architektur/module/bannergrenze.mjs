// bannergrenze.mjs
// Beschränkt den einzigen Zugriff des Datei-Imports auf das Interface der Meldungsanzeige.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const DATEI_IMPORT =
  'src/components/hauptfenster/dateiaustausch-bedienung/DateiImportOverlayInhalt.tsx';
const MELDUNGSANZEIGE = 'src/components/hauptfenster/meldungsanzeige/meldungsanzeige.index.ts';

/** Prüft alle Zugriffe des Datei-Imports auf das im Importgraphen aufgelöste Interface. */
export function pruefeBannergrenze(module, wurzel) {
  const quelle = module.find(({ source }) => source === DATEI_IMPORT);
  const importe = new Set(
    quelle?.dependencies
      .filter(({ resolved }) => resolved === MELDUNGSANZEIGE)
      .map((kante) => kante.module),
  );
  if (!importe.size) return [];

  const datei = ts.createSourceFile(
    DATEI_IMPORT,
    readFileSync(join(wurzel, DATEI_IMPORT), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const funde = [];
  function besuche(knoten) {
    if (ts.isStringLiteralLike(knoten) && importe.has(knoten.text)) {
      const anweisung = knoten.parent;
      const klausel = ts.isImportDeclaration(anweisung) && anweisung.importClause;
      const bindungen = klausel && klausel.namedBindings;
      const name =
        bindungen && ts.isNamedImports(bindungen) && bindungen.elements.length === 1
          ? (bindungen.elements[0].propertyName ?? bindungen.elements[0].name)
          : undefined;
      if (!klausel || klausel.name || name?.text !== 'MeldungsgliederungAnzeige') {
        const zeile = datei.getLineAndCharacterOfPosition(knoten.getStart(datei)).line + 1;
        funde.push(
          `${DATEI_IMPORT}:${zeile}: Der Datei-Import darf nur MeldungsgliederungAnzeige direkt als benannten Import beziehen.`,
        );
      }
    }
    ts.forEachChild(knoten, besuche);
  }
  besuche(datei);
  return funde;
}
