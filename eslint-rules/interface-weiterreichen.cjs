// interface-weiterreichen.cjs
// Ein Modul-Interface (`*.index.ts`) bietet jeden Namen unter seinem eigenen
// Namen an und gibt nur Namen aus dem eigenen Modulordner weiter
// (Submodule eingeschlossen). Gemeldet werden `export { x as y }`
// (außer `default as X`) und Weitergaben aus Dateien außerhalb des
// Modulordners, auch über einen vorher importierten Namen – einschließlich
// `export const y = x` und `export type Y = X` ohne eigene Logik.
// Weiterreichen im Fachbereich: Das Interface eines öffentlichen Moduls
// `<fachbereich>/<modul>/` darf zusätzlich einzelne Namen aus
// `<fachbereich>/intern/` aufnehmen, nur ausdrücklich benannt und ohne
// Umbenennung (kein `export *`, kein Namensraum-Objekt). Dass jeder Name
// höchstens ein öffentliches Modul weiterreicht, prüft
// scripts/pruefungen/architektur/interfaces/weiterreichen-eindeutig.mjs.
// Öffentliche Typdateien direkt im Fachbereich unterliegen derselben Weitergaberegel
// für intern/. Auch direkt in intern/ sind nur Typdefinitionen, Typimporte und
// benannte Typexporte erlaubt.
// Keine Logik: Ein Interface enthält nur Import-Deklarationen, Weitergaben
// (`export { … } from '…'`, `export { … }`, `export *`), Typdeklarationen
// (`type`, `interface`, Namensräume nur mit Typen) und Kommentare. Gemeldet wird
// jede Anweisung mit Laufzeitwirkung: Funktionen, Klassen, Enums, Variablen,
// Ausdrucksanweisungen, `export default <Ausdruck>`, `export =`,
// `import x = require(…)` und Namensräume mit Laufzeitinhalt.
const path = require('node:path');
const {
  fachbereichsTypdatei,
  ladeModulbestand,
} = require('../scripts/pruefungen/architektur/module/modulgrenzen.cjs');

// Modulbestand je geprüfter Wurzel (Arbeitsverzeichnis von ESLint), einmal je
// Prozess ermittelt; Strukturfehler meldet pruefen:modulgrenzen.
const bestaende = new Map();
function bestandVon(wurzel) {
  if (!bestaende.has(wurzel)) bestaende.set(wurzel, ladeModulbestand(wurzel, { streng: false }));
  return bestaende.get(wurzel);
}

const LOGIK_ARTEN = {
  FunctionDeclaration: 'Funktion',
  TSDeclareFunction: 'Funktion',
  ClassDeclaration: 'Klasse',
  TSEnumDeclaration: 'Enum',
  VariableDeclaration: 'Variable',
  ExpressionStatement: 'Ausdrucksanweisung',
  TSExportAssignment: '`export =`',
  TSImportEqualsDeclaration: '`import … = …`',
};
const TYPDEKLARATIONEN = new Set(['TSTypeAliasDeclaration', 'TSInterfaceDeclaration']);

/** Namensraum ohne Laufzeitinhalt: `declare` oder nur Typen und Weitergaben von Typen. */
function istTypnamensraum(knoten) {
  if (knoten.declare) return true;
  const inhalt = knoten.body?.type === 'TSModuleBlock' ? knoten.body.body : [];
  if (knoten.body?.type === 'TSModuleDeclaration') return istTypnamensraum(knoten.body);
  return inhalt.every((anweisung) => {
    const deklaration =
      anweisung.type === 'ExportNamedDeclaration' ? anweisung.declaration : anweisung;
    if (!deklaration) return anweisung.exportKind === 'type';
    if (deklaration.type === 'TSModuleDeclaration') return istTypnamensraum(deklaration);
    return TYPDEKLARATIONEN.has(deklaration.type);
  });
}

/** Art der Logik einer Anweisung auf oberster Ebene; undefined, wenn sie zulässig ist. */
function logikArt(anweisung) {
  switch (anweisung.type) {
    case 'ImportDeclaration':
    case 'ExportAllDeclaration':
    case 'EmptyStatement':
      return undefined;
    case 'ExportNamedDeclaration':
      return anweisung.declaration ? logikArt(anweisung.declaration) : undefined;
    case 'ExportDefaultDeclaration':
      return TYPDEKLARATIONEN.has(anweisung.declaration.type)
        ? undefined
        : (LOGIK_ARTEN[anweisung.declaration.type] ?? '`export default <Ausdruck>`');
    case 'TSModuleDeclaration':
      return istTypnamensraum(anweisung) ? undefined : 'Namensraum mit Laufzeitinhalt';
    case 'TSImportEqualsDeclaration':
      return anweisung.importKind === 'type' ? undefined : LOGIK_ARTEN[anweisung.type];
    default:
      if (TYPDEKLARATIONEN.has(anweisung.type)) return undefined;
      return LOGIK_ARTEN[anweisung.type] ?? 'Anweisung mit Laufzeitwirkung';
  }
}

/** Reine Typdateien erlauben ausschließlich explizite Typimporte und benannte Typexporte. */
function typdateiLogikArt(anweisung) {
  if (anweisung.type === 'ImportDeclaration') {
    const nurTypen =
      anweisung.importKind === 'type' ||
      (anweisung.specifiers.length > 0 &&
        anweisung.specifiers.every((s) => s.importKind === 'type'));
    return nurTypen ? undefined : 'Laufzeitimport';
  }
  if (anweisung.type === 'ExportNamedDeclaration' && !anweisung.declaration) {
    const nurTypen =
      anweisung.exportKind === 'type' ||
      (anweisung.specifiers.length > 0 &&
        anweisung.specifiers.every((s) => s.exportKind === 'type'));
    return nurTypen ? undefined : 'Laufzeitexport';
  }
  if (anweisung.type === 'TSModuleDeclaration') {
    if (anweisung.body?.type === 'TSModuleBlock')
      return anweisung.body.body.map(typdateiLogikArt).find(Boolean);
    if (anweisung.body) return typdateiLogikArt(anweisung.body);
  }
  return logikArt(anweisung);
}

module.exports = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      umbenannt:
        'Das Interface bietet „{{lokal}}“ unter anderem Namen („{{name}}“) an. Den Namen in der Quelldatei festlegen.',
      vonAussen:
        'Das Interface reicht „{{quelle}}“ von außerhalb des Modulordners weiter. Den Namen beim besitzenden Modul importieren.',
      pauschal:
        'Das Interface reicht „{{quelle}}“ aus intern/ pauschal weiter. Die weitergereichten Namen einzeln aufzählen.',
      benennen:
        'Die Typdatei reicht einen Typ aus „{{quelle}}“ über einen Typalias weiter. Den Typ mit `export type { … }` weiterreichen.',
      typdateiLogik:
        'Die Typdatei enthält {{art}}. Erlaubt sind nur Typdefinitionen, Typimporte und Typexporte.',
      logik:
        'Das Interface enthält Logik ({{art}}). Ein Interface reicht nur weiter und deklariert Typen: Logik in eine Implementierungsdatei des Modulordners verschieben und hier weiterreichen.',
    },
  },
  create(context) {
    const datei = context.filename;
    const projektwurzel = context.cwd;
    const relativ = path.relative(projektwurzel, datei).split(path.sep).join('/');
    const bestand = bestandVon(projektwurzel);
    const typdatei = fachbereichsTypdatei(bestand, relativ);
    if (!typdatei && !datei.endsWith('.index.ts')) return {};
    const modulordner = path.dirname(datei);
    // intern/ des Fachbereichs, falls dies ein öffentliches Modul eines Fachbereichs ist.
    const fachbereich = typdatei?.fachbereich ?? path.posix.dirname(path.posix.dirname(relativ));
    const fachbereichIntern = bestand.fachbereiche.includes(fachbereich)
      ? path.join(projektwurzel, fachbereich, 'intern')
      : undefined;

    /** 'innen' (eigener Modulordner), 'intern' (intern/ des Fachbereichs) oder 'aussen'. */
    function herkunft(quelle) {
      let ziel;
      if (quelle.startsWith('@/')) ziel = path.resolve(projektwurzel, 'src', quelle.slice(2));
      else if (quelle.startsWith('.')) ziel = path.resolve(modulordner, quelle);
      else return 'aussen';
      if (!typdatei && ziel.startsWith(modulordner + path.sep)) return 'innen';
      if (fachbereichIntern && ziel.startsWith(fachbereichIntern + path.sep)) return 'intern';
      return 'aussen';
    }
    const istAusserhalb = (quelle) => herkunft(quelle) === 'aussen';
    const name = (knoten) => knoten.name ?? knoten.value;
    const importeVonAussen = new Map();
    const importeAusIntern = new Map();
    const namensraeumeAusIntern = new Map();

    function typdefinitionVon(knoten) {
      if (knoten.type !== 'Identifier') return undefined;
      return context.sourceCode
        .getScope(knoten)
        .references.find((referenz) => referenz.identifier === knoten)
        ?.resolved?.defs.find((definition) => definition.isTypeDefinition);
    }

    function quelleDesTypalias(deklaration) {
      const gesehen = new Set();
      while (deklaration && !gesehen.has(deklaration)) {
        gesehen.add(deklaration);
        const typ = deklaration.typeAnnotation;
        if (typ.typeArguments) return undefined;
        if (typ.type === 'TSImportType') return typ.source.value;
        if (typ.type !== 'TSTypeReference') return undefined;
        let bezug = typ.typeName;
        while (bezug.type === 'TSQualifiedName') bezug = bezug.left;
        const definition = typdefinitionVon(bezug);
        if (definition?.type === 'ImportBinding') {
          const quelle = definition.parent.source.value;
          return herkunft(quelle) === 'intern' ? 'intern/' : quelle;
        }
        deklaration =
          typ.typeName.type === 'Identifier' && definition?.node.type === 'TSTypeAliasDeclaration'
            ? definition.node
            : undefined;
      }
      return undefined;
    }

    function pruefeTypalias(deklaration, node) {
      const quelle = quelleDesTypalias(deklaration);
      if (quelle !== undefined) context.report({ node, messageId: 'benennen', data: { quelle } });
    }

    function merkeImport(node) {
      const art = herkunft(node.source.value);
      for (const s of node.specifiers) {
        if (art === 'aussen') importeVonAussen.set(s.local.name, node.source.value);
        else if (art === 'intern' && s.type === 'ImportNamespaceSpecifier')
          namensraeumeAusIntern.set(s.local.name, node.source.value);
        else if (art === 'intern')
          importeAusIntern.set(
            s.local.name,
            s.type === 'ImportSpecifier' ? name(s.imported) : 'default',
          );
      }
    }

    function pruefeSpezifizierer(spezifizierer) {
      const lokal = name(spezifizierer.local);
      const exportiert = name(spezifizierer.exported);
      if (lokal !== exportiert && lokal !== 'default') {
        context.report({
          node: spezifizierer,
          messageId: 'umbenannt',
          data: { lokal, name: exportiert },
        });
      }
    }

    // Bloße Zuweisung eines importierten Namens ist eine Weitergabe unter neuem Namen.
    function pruefeDeklaration(deklaration) {
      const verweise = [];
      if (deklaration?.type === 'VariableDeclaration') {
        for (const d of deklaration.declarations)
          if (d.init?.type === 'Identifier') verweise.push({ verweis: d.init, neu: d.id.name });
      } else if (
        deklaration?.type === 'TSTypeAliasDeclaration' &&
        deklaration.typeAnnotation.type === 'TSTypeReference' &&
        deklaration.typeAnnotation.typeName.type === 'Identifier' &&
        !deklaration.typeAnnotation.typeArguments
      ) {
        verweise.push({ verweis: deklaration.typeAnnotation.typeName, neu: deklaration.id.name });
      }
      for (const { verweis, neu } of verweise) {
        const quelle = importeVonAussen.get(verweis.name);
        if (quelle !== undefined) {
          context.report({ node: verweis, messageId: 'vonAussen', data: { quelle } });
        }
        if (importeAusIntern.has(verweis.name)) {
          context.report({
            node: verweis,
            messageId: 'umbenannt',
            data: { lokal: verweis.name, name: neu },
          });
        }
        const namensraum = namensraeumeAusIntern.get(verweis.name);
        if (namensraum !== undefined) {
          context.report({ node: verweis, messageId: 'pauschal', data: { quelle: namensraum } });
        }
      }
    }

    function meldeLogik(node, art) {
      context.report({ node, messageId: 'logik', data: { art } });
    }

    return {
      Program(programm) {
        for (const anweisung of programm.body) {
          const art = typdatei ? typdateiLogikArt(anweisung) : logikArt(anweisung);
          if (typdatei && art)
            context.report({ node: anweisung, messageId: 'typdateiLogik', data: { art } });
          else if (art) meldeLogik(anweisung, art);
          if (typdatei && !typdatei.intern && anweisung.type === 'ImportDeclaration')
            merkeImport(anweisung);
        }
      },
      ImportDeclaration(node) {
        if (!typdatei) merkeImport(node);
      },
      ExportAllDeclaration(node) {
        const art = herkunft(node.source.value);
        if (typdatei || art === 'intern') {
          context.report({ node, messageId: 'pauschal', data: { quelle: node.source.value } });
        } else if (art === 'aussen') {
          context.report({ node, messageId: 'vonAussen', data: { quelle: node.source.value } });
        }
      },
      ExportNamedDeclaration(node) {
        if (typdatei?.intern) return;
        if (typdatei && node.declaration?.type === 'TSTypeAliasDeclaration')
          pruefeTypalias(node.declaration, node.declaration.typeAnnotation);
        else pruefeDeklaration(node.declaration);
        for (const s of node.specifiers) pruefeSpezifizierer(s);
        if (node.source) {
          if (istAusserhalb(node.source.value)) {
            context.report({ node, messageId: 'vonAussen', data: { quelle: node.source.value } });
          }
          return;
        }
        for (const s of node.specifiers) {
          if (typdatei) {
            const deklaration = typdefinitionVon(s.local)?.node;
            if (deklaration?.type === 'TSTypeAliasDeclaration') pruefeTypalias(deklaration, s);
          }
          const quelle = importeVonAussen.get(name(s.local));
          if (quelle !== undefined) {
            context.report({ node: s, messageId: 'vonAussen', data: { quelle } });
          }
          const namensraum = namensraeumeAusIntern.get(name(s.local));
          if (namensraum !== undefined) {
            context.report({ node: s, messageId: 'pauschal', data: { quelle: namensraum } });
          }
          // Umbenennung schon beim Import: import { x as y } … ; export { y }
          const original = importeAusIntern.get(name(s.local));
          if (original !== undefined && original !== 'default' && original !== name(s.exported)) {
            context.report({
              node: s,
              messageId: 'umbenannt',
              data: { lokal: original, name: name(s.exported) },
            });
          }
        }
      },
    };
  },
};
