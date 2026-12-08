// ios-api-pruefung.mjs
// Ordnet statisch auflösbare Browser- und JavaScript-APIs den TypeScript-Standardbibliotheken zu.
import { relative } from 'node:path';
import ts from 'typescript';

const JAVASCRIPT_TYPEN = {
  ReadonlyArray: 'Array',
  ArrayBufferTypes: 'ArrayBuffer',
};

function merkmalVonDeklaration(deklaration, daten) {
  const datei = deklaration.getSourceFile().fileName;
  const name = deklaration.name?.text;
  if (!name) return;
  const typ = deklaration.parent.name?.text;
  if (/[/\\]lib\.dom(?:\.iterable|\.asynciterable)?\.d\.ts$/.test(datei)) {
    if (typ && ts.isInterfaceDeclaration(deklaration.parent)) {
      const gruppe = typ === 'WindowOrWorkerGlobalScope' ? 'Window' : typ;
      return [`api.${gruppe}.${name}`, daten.api[gruppe]?.[name]];
    }
    if (ts.isFunctionDeclaration(deklaration) || ts.isVariableDeclaration(deklaration)) {
      return daten.api[name]
        ? [`api.${name}`, daten.api[name]]
        : [`api.Window.${name}`, daten.api.Window[name]];
    }
  }
  if (/[/\\]lib\.es[\w.]*\.d\.ts$/.test(datei)) {
    if (typ && ts.isInterfaceDeclaration(deklaration.parent)) {
      const gruppe = JAVASCRIPT_TYPEN[typ] ?? typ.replace(/Constructor$/, '');
      return [`javascript.${gruppe}.${name}`, daten.javascript.builtins[gruppe]?.[name]];
    }
    if (ts.isFunctionDeclaration(deklaration) || ts.isVariableDeclaration(deklaration)) {
      return [`javascript.${name}`, daten.javascript.builtins[name]];
    }
  }
}

function symbolAmKnoten(knoten, typpruefer) {
  if (ts.isElementAccessExpression(knoten) && ts.isStringLiteralLike(knoten.argumentExpression)) {
    return typpruefer
      .getNonNullableType(typpruefer.getTypeAtLocation(knoten.expression))
      .getProperty(knoten.argumentExpression.text);
  }
  if (ts.isIdentifier(knoten)) return typpruefer.getSymbolAtLocation(knoten);
}

/** Prüft die angegebenen eigenen Quellen. Abhängigkeiten dienen nur der Typauflösung. */
export function apiPruefen(wurzel, projekt, quellpfade, htmlSkripte, daten, pruefe, besucheKnoten) {
  const host = ts.createCompilerHost(projekt.options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (pfad, sprache, ...args) =>
    htmlSkripte.has(pfad)
      ? ts.createSourceFile(pfad, htmlSkripte.get(pfad), sprache, true, ts.ScriptKind.JS)
      : getSourceFile(pfad, sprache, ...args);
  const dateien = [...quellpfade, ...htmlSkripte.keys()];
  const programm = ts.createProgram(dateien, projekt.options, host);
  const typpruefer = programm.getTypeChecker();
  const merkmaleJeSymbol = new Map();

  for (const pfad of dateien) {
    const quelle = programm.getSourceFile(pfad);
    if (!quelle) throw new Error(`Quelldatei konnte nicht geprüft werden: ${pfad}`);
    const ausgabepfad = relative(wurzel, pfad)
      .replaceAll('\\', '/')
      .replace(/\.html\.\d+\.js$/, '.html');
    const besuche = (knoten) => {
      const symbol = symbolAmKnoten(knoten, typpruefer);
      const fundstelle = () => {
        const { line } = quelle.getLineAndCharacterOfPosition(knoten.getStart(quelle));
        return `${ausgabepfad}:${line + 1}`;
      };
      if (symbol) {
        if (!merkmaleJeSymbol.has(symbol)) {
          merkmaleJeSymbol.set(
            symbol,
            (symbol.declarations ?? [])
              .filter((deklaration) =>
                programm.isSourceFileDefaultLibrary(deklaration.getSourceFile()),
              )
              .map((deklaration) => merkmalVonDeklaration(deklaration, daten))
              .filter((merkmal) => merkmal?.[1]?.__compat),
          );
        }
        const gesehen = new Set();
        for (const [name, merkmal] of merkmaleJeSymbol.get(symbol)) {
          if (gesehen.has(name)) continue;
          gesehen.add(name);
          pruefe(name, merkmal, fundstelle);
        }
      }
      besucheKnoten(knoten, fundstelle);
      ts.forEachChild(knoten, besuche);
    };
    besuche(quelle);
  }
}
