#!/usr/bin/env node
// scripts/pruefungen/architektur/module/modulgrenzen-attrappen.mjs
//
// Modulgrenzen gelten auch für Attrappen. Ein Test darf auf das Innere des
// eigenen Moduls zugreifen, auf ein fremdes Modul nur über dessen Interface
// (<modul>.index.ts). Geprüft werden in Testdateien (src/**/*.test.ts[x]),
// Testhilfen (src/test/**) und allen Skripten unter scripts/** die Ziele von
// vi.mock, vi.doMock, vi.importActual, vi.importMock und dynamischem import(),
// auch bei umbenanntem vi (import { vi as v }) und über vitest.vi. Das Ziel von
// importOriginal in vi.mock(pfad, async (importOriginal) => …) ist der Pfad
// von vi.mock. Ziele ohne festes Zeichenkettenliteral (Variable, Template mit
// Platzhaltern) sind nicht prüfbar und werden selbst gemeldet. Zielpfade werden
// vor der Prüfung normalisiert (z. B. @/lib/../lib/x).
// Gewöhnliche Importe prüft dependency-cruiser (npm run pruefen:modulgrenzen).
//
// Importrichtung gemeinsam → App: Tests unter src/components, src/hooks und
// src/lib erreichen src/desktop/ und src/mobile/ weder über Attrappenziele,
// importActual oder import() noch mittelbar über Testhilfen unter src/test
// (deren Importe, dynamische Importe und Attrappenziele, transitiv). Zulässig
// sind nur die benannten APP_TESTAUSNAHMEN aus modulgrenzen.cjs mit ihrem
// einzigen Ziel und nur unmittelbar.
//
// Module und abgestimmte Direktimporte stammen aus dem Modulbestand der
// geprüften Wurzel (ladeModulbestand in scripts/pruefungen/architektur/module/modulgrenzen.cjs);
// es gibt keine eigene Liste. Die Logik entspricht der dortigen Basisregel: Für jedes Modul
// gilt, dass eine Datei außerhalb des Modulordners nur das Interface erreicht,
// es sei denn, die Kante steht in DIREKTIMPORTE. Ein äußeres Modul erreicht ein
// Submodul daher ebenfalls nur über dessen Interface. Dateien außerhalb jedes
// Modulordners sind frei. Module unter <fachbereich>/intern/ erreicht nur Code
// innerhalb des Fachbereichs (Fachbereiche aus dem Dateibaum, siehe
// ermittleModulbestand in modulgrenzen.cjs). Ein Moduleintrag mit `attrappeVonAussen` (Grund)
// erlaubt sein Interface als Attrappenziel (vi.mock, vi.doMock, vi.importMock)
// von überall; gewöhnliche Importe, vi.importActual und import() bleiben davon
// unberührt.
//
// Aufruf: node scripts/pruefungen/architektur/module/modulgrenzen-attrappen.mjs
//         (Projekt im Arbeitsverzeichnis; Exit-Code 1 bei Funden)

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const { ladeModulbestand, MODULGRENZEN_DATEI, APP_TESTAUSNAHMEN } = createRequire(import.meta.url)(
  './modulgrenzen.cjs',
);
const VI_AUFRUFE = new Set(['mock', 'doMock', 'importActual', 'importMock']);
const ENDUNGEN = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs'];

const ATTRAPPEN_ARTEN = new Set(['vi.mock', 'vi.doMock', 'vi.importMock']);

export function istGepruefteDatei(pfad) {
  return (
    /^src\/.*\.test\.tsx?$/.test(pfad) ||
    /^src\/test\/.*\.tsx?$/.test(pfad) ||
    (/^scripts\/.*\.(ts|tsx|mts|js|jsx|mjs|cjs)$/.test(pfad) && !pfad.endsWith('.d.ts'))
  );
}

/** Lokale Namen von vi und vom Namensraum vitest aus den Importen von 'vitest'. */
function vitestNamen(quelle) {
  const vi = new Map();
  const namensraeume = new Map();
  for (const anweisung of quelle.statements) {
    if (!ts.isImportDeclaration(anweisung)) continue;
    if (!ts.isStringLiteral(anweisung.moduleSpecifier)) continue;
    if (anweisung.moduleSpecifier.text !== 'vitest') continue;
    if (anweisung.importClause?.isTypeOnly) continue;
    const bindungen = anweisung.importClause?.namedBindings;
    if (!bindungen) continue;
    if (ts.isNamespaceImport(bindungen)) namensraeume.set(bindungen.name.text, bindungen);
    else
      for (const element of bindungen.elements)
        if (!element.isTypeOnly && (element.propertyName ?? element.name).text === 'vi')
          vi.set(element.name.text, element);
  }
  return { vi, namensraeume };
}

/** Bindungen der einzelnen Datei, ohne Bibliotheken oder aufgelöste Importe zu laden. */
function lokaleSymbole(quelle) {
  const optionen = { noLib: true, noResolve: true, types: [] };
  const host = ts.createCompilerHost(optionen);
  host.getSourceFile = (datei) => (datei === quelle.fileName ? quelle : undefined);
  return ts.createProgram([quelle.fileName], optionen, host).getTypeChecker();
}

/** Liefert den Namen des vi-Aufrufs (mock, doMock, …) oder undefined. */
function viAufruf(aufruf, { vi, namensraeume }, symbolVon) {
  if (!ts.isPropertyAccessExpression(aufruf) || !VI_AUFRUFE.has(aufruf.name.text)) return undefined;
  const ziel = aufruf.expression;
  if (ts.isIdentifier(ziel) && (ziel.text === 'vi' || vi.has(ziel.text))) {
    const symbol = symbolVon(ziel);
    const importbindung = vi.get(ziel.text);
    if (importbindung ? symbol?.declarations?.includes(importbindung) : !symbol)
      return aufruf.name.text;
  } else if (
    ts.isPropertyAccessExpression(ziel) &&
    ziel.name.text === 'vi' &&
    ts.isIdentifier(ziel.expression)
  ) {
    const importbindung = namensraeume.get(ziel.expression.text);
    if (importbindung && symbolVon(ziel.expression)?.declarations?.includes(importbindung))
      return aufruf.name.text;
  }
  return undefined;
}

const istImportAufruf = (knoten) =>
  knoten && ts.isCallExpression(knoten) && knoten.expression.kind === ts.SyntaxKind.ImportKeyword;

/**
 * Liefert die Attrappen- und dynamischen Importziele eines Quelltexts. Ziele
 * ohne festes Zeichenkettenliteral erscheinen mit `fest: false`; ihr `ziel`
 * ist der Quelltext des Arguments. `importAusdruck` kennzeichnet Ziele, die
 * syntaktisch aus einem dynamischen Import stammen.
 * @returns {{art: string, ziel: string, zeile: number, fest: boolean, importAusdruck: boolean}[]}
 */
export function findeAttrappenziele(quelltext, dateiname = 'datei.test.ts') {
  const quelle = ts.createSourceFile(dateiname, quelltext, ts.ScriptTarget.Latest, true);
  const namen = vitestNamen(quelle);
  let symbole;
  const symbolVon = (knoten) => (symbole ??= lokaleSymbole(quelle)).getSymbolAtLocation(knoten);
  const funde = [];
  const vermerke = (art, knoten, aufrufknoten, importAusdruck) => {
    const ort = knoten ?? aufrufknoten;
    const zeile = quelle.getLineAndCharacterOfPosition(ort.getStart()).line + 1;
    const fest = Boolean(knoten && ts.isStringLiteralLike(knoten));
    const ziel = fest ? knoten.text : (knoten?.getText() ?? '');
    funde.push({ art, ziel, zeile, fest, importAusdruck });
  };
  const besuche = (knoten) => {
    if (ts.isCallExpression(knoten)) {
      if (istImportAufruf(knoten)) vermerke('import()', knoten.arguments[0], knoten, true);
      else {
        const name = viAufruf(knoten.expression, namen, symbolVon);
        if (name) {
          const argument = knoten.arguments[0];
          // vi.mock(import('…')) ist eine Attrappe mit dem Ziel des import().
          const importAusdruck = Boolean(istImportAufruf(argument));
          const ziel = importAusdruck ? argument.arguments[0] : argument;
          vermerke(`vi.${name}`, ziel, knoten, importAusdruck);
          if (importAusdruck) {
            ts.forEachChild(argument, besuche);
            knoten.arguments.slice(1).forEach(besuche);
            return;
          }
        }
      }
    }
    ts.forEachChild(knoten, besuche);
  };
  besuche(quelle);
  return funde;
}

/**
 * Löst einen Spezifizierer wie im Projekt auf (Alias @/, relativ, mit oder
 * ohne Endung, Ordner mit index). Externe Pakete liefern undefined.
 * Nicht vorhandene Ziele bleiben als normalisierter Pfad erhalten.
 */
export function loeseAuf(spezifizierer, von, gibtEs) {
  let basis;
  if (spezifizierer.startsWith('@/')) basis = posix.normalize(`src/${spezifizierer.slice(2)}`);
  else if (spezifizierer.startsWith('.'))
    basis = posix.normalize(posix.join(posix.dirname(von), spezifizierer));
  else return undefined;
  const kandidaten = [
    basis,
    ...ENDUNGEN.map((e) => basis + e),
    ...ENDUNGEN.map((e) => `${basis}/index${e}`),
  ];
  return kandidaten.find(gibtEs) ?? basis;
}

const interfaceVon = (pfad) => `${pfad}/${pfad.split('/').pop()}.index.ts`;

/**
 * Prüft eine Kante von → nach gegen alle Modulgrenzen.
 * @returns {string | undefined} Pfad des verletzten Moduls
 */
export function verletztesModul(
  von,
  nach,
  module,
  direktimporte,
  { attrappe = false, fachbereiche = [] } = {},
) {
  const freieInterfaces = module
    .filter((m) => m.attrappeVonAussen)
    .map((m) => interfaceVon(m.pfad));
  if (attrappe && freieInterfaces.includes(nach)) return undefined;
  const abgestimmt = direktimporte.some((d) => d.von === von && d.nach === nach);
  for (const fachbereich of fachbereiche) {
    const intern = `${fachbereich}/intern`;
    if (nach.startsWith(`${intern}/`) && !von.startsWith(`${fachbereich}/`) && !abgestimmt)
      return intern;
  }
  for (const { pfad } of module) {
    if (!nach.startsWith(`${pfad}/`) || von.startsWith(`${pfad}/`)) continue;
    if (nach === interfaceVon(pfad)) continue;
    if (abgestimmt) continue;
    return pfad;
  }
  return undefined;
}

const GEMEINSAMER_TEST = /^src\/(components|hooks|lib)\/.*\.test\.tsx?$/;
const APP = /^src\/(desktop|mobile)\//;
const TESTHILFE = /^src\/test\/.*\.tsx?$/;

/** Statische Importe und Weitergaben (auch reine Typen) mit Zeile. */
function findeStatischeImporte(quelltext, dateiname) {
  const quelle = ts.createSourceFile(dateiname, quelltext, ts.ScriptTarget.Latest, true);
  return quelle.statements.flatMap((anweisung) => {
    const spez =
      (ts.isImportDeclaration(anweisung) || ts.isExportDeclaration(anweisung)) &&
      anweisung.moduleSpecifier &&
      ts.isStringLiteral(anweisung.moduleSpecifier)
        ? anweisung.moduleSpecifier
        : undefined;
    if (!spez) return [];
    const zeile = quelle.getLineAndCharacterOfPosition(spez.getStart()).line + 1;
    return [{ art: 'import', ziel: spez.text, zeile }];
  });
}

/**
 * Prüft die Importrichtung gemeinsam → App für Tests im gemeinsamen Bereich
 * einschließlich der über Testhilfen erreichten Ziele.
 * @returns {{datei: string, zeile: number, art: string, ziel: string, kette: string[]}[]}
 *   kette: Weg über Testhilfen bis zur App-Datei (letztes Element)
 */
export function pruefeAppRichtung(wurzel, ausnahmen = APP_TESTAUSNAHMEN) {
  const gibtEs = (p) => existsSync(join(wurzel, p)) && statSync(join(wurzel, p)).isFile();
  const erlaubt = [[ausnahmen.MOBILE_TESTQUELLE, ausnahmen.MOBILE_TESTZIEL]].map(
    ([quelle, ziel]) => [new RegExp(quelle), new RegExp(ziel)],
  );
  const zieleCache = new Map();
  const zieleVon = (datei) => {
    if (!zieleCache.has(datei)) {
      const text = readFileSync(join(wurzel, datei), 'utf8');
      const funde = [...findeStatischeImporte(text, datei), ...findeAttrappenziele(text, datei)];
      zieleCache.set(
        datei,
        funde.flatMap((fund) => {
          const nach = fund.fest === false ? undefined : loeseAuf(fund.ziel, datei, gibtEs);
          return nach ? [{ ...fund, nach }] : [];
        }),
      );
    }
    return zieleCache.get(datei);
  };
  const ketten = new Map();
  /** Weg von einer Testhilfe zu einer App-Datei oder null. */
  const appWeg = (hilfe, besucht = new Set()) => {
    if (ketten.has(hilfe)) return ketten.get(hilfe);
    if (besucht.has(hilfe) || !gibtEs(hilfe)) return null;
    besucht.add(hilfe);
    let weg = null;
    for (const { nach } of zieleVon(hilfe)) {
      if (APP.test(nach)) weg = [nach];
      else if (TESTHILFE.test(nach)) {
        const rest = appWeg(nach, besucht);
        if (rest) weg = [nach, ...rest];
      }
      if (weg) break;
    }
    ketten.set(hilfe, weg);
    return weg;
  };
  return dateienUnter(wurzel, 'src')
    .filter((datei) => GEMEINSAMER_TEST.test(datei))
    .sort()
    .flatMap((datei) =>
      zieleVon(datei).flatMap(({ art, ziel, zeile, nach }) => {
        if (APP.test(nach)) {
          const ausnahme = erlaubt.some(([q, z]) => q.test(datei) && z.test(nach));
          return ausnahme || art === 'import' ? [] : [{ datei, zeile, art, ziel, kette: [nach] }];
        }
        if (!TESTHILFE.test(nach)) return [];
        const weg = appWeg(nach);
        return weg ? [{ datei, zeile, art, ziel, kette: [nach, ...weg] }] : [];
      }),
    );
}

export function formatiereAppFund(f) {
  const ueber = f.kette.length > 1 ? ` über ${f.kette.slice(0, -1).join(' → ')}` : '';
  const zugriff = f.art === 'import' ? `import '${f.ziel}'` : `${f.art}('${f.ziel}')`;
  return `${f.datei}:${f.zeile}  ${zugriff} erreicht${ueber} die App-Datei ${f.kette.at(-1)}; gemeinsamer Code (components/, hooks/, lib/) erreicht desktop/ und mobile/ auch in Tests nicht`;
}

export const APP_ERKLAERUNG = `
Regel: Tests unter src/components, src/hooks und src/lib erreichen src/desktop/
und src/mobile/ weder über Attrappenziele, importActual oder import() noch
mittelbar über Testhilfen unter src/test. Zulässig sind nur die in
${MODULGRENZEN_DATEI} unter APP_TESTAUSNAHMEN benannten Testausnahmen.

Zulässige Lösungen:
  1. Gemeinsame Logik ohne App-Code prüfen (nur über Interfaces des gemeinsamen
     Moduls, Attrappen nur für externe Abhängigkeiten).
  2. Das Zusammenspiel mit einer App als Test unter src/desktop/ bzw. src/mobile/
     führen.
  3. Eine Testhilfe ohne App-Bezug abspalten.
  Neue Ausnahmen nur nach vorheriger Abstimmung mit dem Nutzer.`;

function dateienUnter(wurzel, ordner) {
  const voll = join(wurzel, ordner);
  if (!existsSync(voll)) return [];
  return readdirSync(voll, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => relative(wurzel, join(e.parentPath, e.name)).split(sep).join('/'))
    .filter((p) => !p.includes('/node_modules/'));
}

/** Aufgelöste Attrappenziele und dynamische Importe einschließlich unprüfbarer Zugriffe. */
export function findeAttrappenzugaenge(wurzel) {
  const gibtEs = (p) => existsSync(join(wurzel, p)) && statSync(join(wurzel, p)).isFile();
  const dateien = [...dateienUnter(wurzel, 'src'), ...dateienUnter(wurzel, 'scripts')];
  return dateien
    .filter(istGepruefteDatei)
    .sort()
    .flatMap((datei) =>
      findeAttrappenziele(readFileSync(join(wurzel, datei), 'utf8'), datei).flatMap((fund) => {
        const nach = fund.fest ? loeseAuf(fund.ziel, datei, gibtEs) : undefined;
        if (fund.fest && !nach) return [];
        return [
          {
            ...fund,
            datei,
            nach,
            vorhanden: nach !== undefined && gibtEs(nach),
            attrappe: ATTRAPPEN_ARTEN.has(fund.art),
          },
        ];
      }),
    );
}

/** Alle Funde im Projekt unter wurzel. */
export function pruefeAttrappen(
  wurzel,
  { module, direktimporte, fachbereiche } = ladeModulbestand(wurzel),
  zugaenge = findeAttrappenzugaenge(wurzel),
) {
  return zugaenge.flatMap(({ datei, zeile, art, ziel, nach, attrappe }) => {
    const modul = nach
      ? verletztesModul(datei, nach, module, direktimporte, { attrappe, fachbereiche })
      : undefined;
    return !nach || modul ? [{ datei, zeile, art, ziel, nach, modul }] : [];
  });
}

function ueberholteAttrappenAusnahmen({ module, direktimporte, fachbereiche }, zugaenge) {
  const wirksameZiele = zugaenge.filter(({ attrappe, vorhanden }) => attrappe && vorhanden);
  return module
    .filter(({ attrappeVonAussen }) => attrappeVonAussen)
    .flatMap((eintrag) => {
      const nach = interfaceVon(eintrag.pfad);
      const ohneAusnahme = module.map((modul) =>
        modul === eintrag ? { ...modul, attrappeVonAussen: undefined } : modul,
      );
      const gebraucht = wirksameZiele.some(
        (fund) =>
          fund.nach === nach &&
          verletztesModul(fund.datei, nach, ohneAusnahme, direktimporte, {
            attrappe: true,
            fachbereiche,
          }),
      );
      return gebraucht
        ? []
        : [`attrappeVonAussen für ${nach} ist überholt. Keine Attrappe benötigt diese Freigabe.`];
    });
}

export function formatiereFund(f) {
  if (!f.modul)
    return `${f.datei}:${f.zeile}  ${f.art}(${f.ziel}) hat kein festes Zeichenkettenliteral als Ziel; die Modulgrenze ist so nicht prüfbar`;
  const name = f.modul.split('/').pop();
  if (name === 'intern')
    return `${f.datei}:${f.zeile}  ${f.art}('${f.ziel}') greift von außerhalb des Fachbereichs in ${f.modul}; erlaubt sind die öffentlichen Module des Fachbereichs`;
  return `${f.datei}:${f.zeile}  ${f.art}('${f.ziel}') greift ins Innere von ${f.modul}; erlaubt ist ${f.modul}/${name}.index.ts`;
}

export const ERKLAERUNG = `
Regel: Ein Test darf auf das Innere des eigenen Moduls zugreifen, auf ein
fremdes Modul nur über dessen Interface (<modul>.index.ts). Das gilt wie für
gewöhnliche Importe auch für Ziele von vi.mock, vi.doMock, vi.importActual,
vi.importMock, importOriginal und dynamischem import(). Ziele müssen feste
Zeichenkettenliterale sein. Ein äußeres Modul erreicht ein
Submodul ebenfalls nur über dessen Interface; Module unter
<fachbereich>/intern/ erreicht nur Code im Fachbereich. Module und abgestimmte
Direktimporte stehen in ${MODULGRENZEN_DATEI}.

Zulässige Lösungen:
  1. Das Interface des fremden Moduls als Attrappe ersetzen statt seiner
     inneren Datei.
  2. Das fremde Modul echt laufen lassen und nur externe Abhängigkeiten
     (Dateisystem, Tauri, Uhr, Netz) ersetzen.
  3. Den Test in das fachlich zuständige Modul verschieben, wenn er dessen
     Inneres prüft.
  Ändert eine Umstellung das Geprüfte oder kostet sie Abdeckung, nicht
  anpassen, sondern dem Nutzer melden.

Unzulässig sind Umgehungen: keine Bestandsliste, keine Ausnahme in
DIREKTIMPORTE und kein Vermerk attrappeVonAussen in EXTERNE_MODULE oder
INTERNE_MODULOPTIONEN ohne vorherige
Abstimmung mit dem Nutzer, kein Testzugang
(interface-namen-testzugaenge.json) ohne vorherige Abstimmung mit dem Nutzer,
kein Umweg über berechnete Pfade.`;

function main() {
  const wurzel = process.cwd();
  const grenzen = ladeModulbestand(wurzel);
  const zugaenge = findeAttrappenzugaenge(wurzel);
  const funde = pruefeAttrappen(wurzel, grenzen, zugaenge);
  const ueberholt = ueberholteAttrappenAusnahmen(grenzen, zugaenge);
  const appFunde = pruefeAppRichtung(wurzel);
  if (funde.length === 0 && ueberholt.length === 0 && appFunde.length === 0) {
    console.log('Modulgrenzen für Attrappen: keine Funde.');
    return;
  }
  for (const f of funde) console.error(`Modulgrenzen für Attrappen: ${formatiereFund(f)}`);
  for (const meldung of ueberholt) console.error(`Modulgrenzen für Attrappen: ${meldung}`);
  for (const f of appFunde) console.error(`Modulgrenzen für Attrappen: ${formatiereAppFund(f)}`);
  if (funde.length) console.error(ERKLAERUNG);
  if (appFunde.length) console.error(APP_ERKLAERUNG);
  const anzahl = funde.length + ueberholt.length + appFunde.length;
  console.error(`\nModulgrenzen für Attrappen: ${anzahl} Funde.`);
  process.exitCode = 1;
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (istHauptmodul) main();
