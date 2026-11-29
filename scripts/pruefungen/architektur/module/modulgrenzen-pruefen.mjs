// modulgrenzen-pruefen.mjs
// Prüft Modulgrenzen und die Erforderlichkeit der freigegebenen Direktimport-Kanten.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { pruefeBannergrenze } from './bannergrenze.mjs';
import { cruise, format } from 'dependency-cruiser';
import extractDepcruiseOptions from 'dependency-cruiser/config-utl/extract-depcruise-options';
import extractTsConfig from 'dependency-cruiser/config-utl/extract-ts-config';
import { findeAttrappenzugaenge, verletztesModul } from './modulgrenzen-attrappen.mjs';
import {
  fachbereichRegeln,
  fachbereichsTypdatei,
  ladeModulbestand,
  modulRegeln,
} from './modulgrenzen.cjs';

const optionen = await extractDepcruiseOptions(
  './scripts/pruefungen/architektur/module/dependency-cruiser.cjs',
);
const tsConfigDatei = optionen.tsConfig?.fileName;
const { output: ergebnis } = await cruise(
  ['src', 'scripts'],
  { ...optionen, outputType: 'json' },
  undefined,
  tsConfigDatei ? { tsConfig: extractTsConfig(tsConfigDatei) } : undefined,
);
const graph = JSON.parse(ergebnis);
const wurzel = process.cwd();
const grenzen = ladeModulbestand(wurzel);
const zugaenge = findeAttrappenzugaenge(wurzel).filter(({ vorhanden }) => vorhanden);
const grenzregelNamen = new Set(
  grenzregeln(grenzen, grenzen.direktimporte).map(({ name }) => name),
);
const importe = werteImportgraphAus(graph.modules, zugaenge);

function grenzregeln({ module, fachbereiche }, direktimporte) {
  return [...modulRegeln(module, direktimporte), ...fachbereichRegeln(fachbereiche, direktimporte)];
}

// Die generierten Modul- und Fachbereichsregeln prüfen ausschließlich Pfade.
function verletztPfadregel(regeln, von, nach) {
  const passt = (pfad, { path, pathNot }) =>
    (!path || path.some((muster) => new RegExp(muster).test(pfad))) &&
    !pathNot?.some((muster) => new RegExp(muster).test(pfad));
  return regeln.some(({ from, to }) => passt(von, from) && passt(nach, to));
}

function werteImportgraphAus(importgraph, zugaenge) {
  const dynamischeZugaenge = new Map();
  for (const { datei, ziel, nach, attrappe, importAusdruck } of zugaenge) {
    if (!importAusdruck) continue;
    if (!dynamischeZugaenge.has(datei)) dynamischeZugaenge.set(datei, new Map());
    const ziele = dynamischeZugaenge.get(datei);
    // Der Graph fasst gleiche Spezifizierer zusammen. Ein einziges echtes
    // Vorkommen hält den dynamischen Import im Graphen wirksam.
    ziele.set(ziel, attrappe && ziele.get(ziel) !== false ? nach : false);
  }
  const importe = new Map();
  for (const { source, dependencies } of importgraph) {
    const ziele = new Set();
    importe.set(source, ziele);
    for (const kante of dependencies) {
      if (kante.couldNotResolve) continue;
      const nach = kante.resolved;
      if (!kante.dynamic || dynamischeZugaenge.get(source)?.get(kante.module) !== nach) {
        ziele.add(nach);
        continue;
      }

      // Der Reporter erstellt Diagnosen aus den Regeln an jeder Kante.
      // Für erlaubte Attrappen entfallen nur die Modul- und Fachbereichsregeln.
      const modul = verletztesModul(source, nach, grenzen.module, grenzen.direktimporte, {
        attrappe: true,
        fachbereiche: grenzen.fachbereiche,
      });
      if (modul || kante.valid !== false) continue;
      kante.rules = kante.rules.filter(({ name }) => !grenzregelNamen.has(name));
      kante.valid = kante.rules.length === 0;
    }
  }
  return importe;
}

function ueberholteDirektimporte(grenzen, importe, attrappenzugaenge) {
  const { module, direktimporte, fachbereiche } = grenzen;
  const regeln = grenzregeln(grenzen, direktimporte);

  return direktimporte.flatMap((eintrag) => {
    const { von, nach } = eintrag;
    const hatImport = importe.get(von)?.has(nach);
    const zugaenge = attrappenzugaenge.filter((fund) => fund.datei === von && fund.nach === nach);
    const meldung = (grund) => [`DIREKTIMPORTE: ${von} → ${nach} ist überholt. ${grund}`];
    if (!hatImport && !zugaenge.length) return meldung('Es gibt keine aufgelöste Kante.');

    const ohneEintrag = direktimporte.filter((anderer) => anderer !== eintrag);
    if (
      hatImport &&
      !verletztPfadregel(regeln, von, nach) &&
      verletztPfadregel(grenzregeln(grenzen, ohneEintrag), von, nach)
    )
      return [];
    if (
      zugaenge.some(({ attrappe }) => {
        const optionen = { attrappe, fachbereiche };
        return (
          !verletztesModul(von, nach, module, direktimporte, optionen) &&
          verletztesModul(von, nach, module, ohneEintrag, optionen)
        );
      })
    )
      return [];

    return meldung('Die Kante ist auch ohne die Ausnahme zulässig oder scheitert bereits mit ihr.');
  });
}

// Der Graph kann Laufzeitzugriffe mit einem Typimport desselben Spezifizierers
// zusammenfassen oder leere Bindungslisten als rein typbezogen einordnen.
function verdeckteLaufzeitzugriffe() {
  const funde = new Map();
  const melde = (von, nach) => funde.set(`${von}\0${nach}`, { von, nach });
  const istTypdatei = (ziel) => fachbereichsTypdatei(grenzen, ziel) !== undefined;
  for (const { datei, nach } of zugaenge) if (istTypdatei(nach)) melde(datei, nach);
  for (const { source, dependencies } of graph.modules) {
    const typen = new Map();
    for (const kante of dependencies) {
      const ziel = kante.resolved;
      if (kante.couldNotResolve || !istTypdatei(ziel)) continue;
      if (kante.rules?.some(({ name }) => name.startsWith('nur-typzugriff-'))) {
        funde.delete(`${source}\0${ziel}`);
      } else if (
        kante.dependencyTypes.includes('type-only') ||
        kante.dependencyTypes.includes('type-import')
      ) {
        typen.set(kante.module, ziel);
      }
    }
    if (!typen.size) continue;
    const quelle = ts.createSourceFile(
      source,
      readFileSync(join(wurzel, source), 'utf8'),
      ts.ScriptTarget.Latest,
    );
    function pruefeDynamischeImporte(knoten) {
      if (ts.isCallExpression(knoten) && knoten.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const argument = knoten.arguments[0];
        if (argument && ts.isStringLiteralLike(argument)) {
          const ziel = typen.get(argument.text);
          if (ziel) melde(source, ziel);
        }
      }
      ts.forEachChild(knoten, pruefeDynamischeImporte);
    }
    pruefeDynamischeImporte(quelle);
    for (const anweisung of quelle.statements) {
      if (ts.isImportDeclaration(anweisung) && !anweisung.importClause?.isTypeOnly) {
        const klaus = anweisung.importClause;
        const bindungen = klaus?.namedBindings;
        if (
          klaus?.name ||
          (bindungen && ts.isNamedImports(bindungen) && !bindungen.elements.length)
        ) {
          const ziel = typen.get(anweisung.moduleSpecifier.text);
          if (ziel) melde(source, ziel);
        }
      } else if (
        ts.isExportDeclaration(anweisung) &&
        !anweisung.isTypeOnly &&
        anweisung.exportClause &&
        ts.isNamedExports(anweisung.exportClause) &&
        !anweisung.exportClause.elements.length
      ) {
        const ziel = typen.get(anweisung.moduleSpecifier?.text);
        if (ziel) melde(source, ziel);
      }
    }
  }
  return [...funde.values()];
}

const bericht = await format(graph, { outputType: 'err-long' });
process.stdout.write(bericht.output);
const ueberholt = ueberholteDirektimporte(grenzen, importe, zugaenge);
for (const meldung of ueberholt) console.error(meldung);
const laufzeitzugriffe = verdeckteLaufzeitzugriffe();
for (const { von, nach } of laufzeitzugriffe)
  console.error(
    `Typzugang: ${von} → ${nach}. Fachbereichs-Typdateien ausschließlich als Typen verwenden.`,
  );
const bannergrenze = pruefeBannergrenze(graph.modules, wurzel);
for (const meldung of bannergrenze) console.error(meldung);
process.exitCode =
  bericht.exitCode ||
  Number(ueberholt.length > 0 || laufzeitzugriffe.length > 0 || bannergrenze.length > 0);
