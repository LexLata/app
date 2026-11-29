// import.index.test.ts
//
// Prüft benennbare Fassadenverträge, Quellenaggregation und transitive
// Ladegrenzen. Datei-/Indexverhalten wird in den jeweiligen Integrationstests geprüft.

import { describe, it, expect, expectTypeOf } from 'vitest';
import type { importiereVomInternetEU } from '@/lib/import/intern/eu/eu.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AktualisierungsErgebnis,
  aktualisiereGesetzeAutomatisch,
  aktualisiereGesetz,
  aktualisiereGesetze,
  importiereGesetze,
  mitGesetzDateiImport,
  repariereGesetze,
  ImportEinzelErgebnis,
  ImportFehler,
} from './gesetzesimport.index';
import type { GesetzAktualisierungsErgebnis } from './aktualisierung/aktualisierung.types';
import type {
  AktualisierungsErgebnis as AbschlussAktualisierungsErgebnis,
  ImportEinzelErgebnis as AbschlussImportEinzelErgebnis,
} from '@/lib/import/intern/importvertrag.types';

type AutomatischesErgebnis = Awaited<ReturnType<typeof aktualisiereGesetzeAutomatisch>>;

describe('öffentliche Importverträge', () => {
  it('liefert beim EU-Import das gemeinsame Einzelergebnis des Importvertrags', () => {
    expectTypeOf<
      Awaited<ReturnType<typeof importiereVomInternetEU>>
    >().toEqualTypeOf<ImportEinzelErgebnis>();
  });
  it('schließt Erfolge ohne Gesetz und Fehler ohne Grund aus', () => {
    expectTypeOf<{ art: 'erfolg' }>().not.toMatchTypeOf<ImportEinzelErgebnis>();
    expectTypeOf<{
      art: 'fehler';
      fehler: { meldung: string };
    }>().not.toMatchTypeOf<ImportEinzelErgebnis>();
    expectTypeOf<{
      art: 'erfolg';
      gesetz: GesetzDarstellung;
    }>().toMatchTypeOf<ImportEinzelErgebnis>();
    expectTypeOf<{
      art: 'erfolg';
      gesetz: GesetzDarstellung;
    }>().not.toMatchTypeOf<AktualisierungsErgebnis>();
    expectTypeOf<Extract<AktualisierungsErgebnis, { art: 'fehler' }>>()
      .toHaveProperty('fehler')
      .toMatchTypeOf<ImportFehler>();
    expectTypeOf<AbschlussImportEinzelErgebnis>().toEqualTypeOf<ImportEinzelErgebnis>();
    expectTypeOf<AbschlussAktualisierungsErgebnis>().toEqualTypeOf<AktualisierungsErgebnis>();
  });

  it('hält Sammelergebnisse eindeutig', () => {
    expectTypeOf<GesetzAktualisierungsErgebnis>()
      .toHaveProperty('fehlgeschlagene')
      .toMatchTypeOf<
        { gesetz: Pick<GesetzDarstellung, 'kurztitel' | 'normgeber'>; fehler: ImportFehler }[]
      >();
    expectTypeOf<Extract<AutomatischesErgebnis, { art: 'ausgefuehrt' }>>()
      .toHaveProperty('ergebnis')
      .toEqualTypeOf<GesetzAktualisierungsErgebnis>();
  });
});

// Quellenaggregation und Teilfehler werden mit echten Modulen über Dateisystem-
// Doubles in importindexZwischenspeicher.integration.test.ts geprüft.

import type { GesetzDateiImport as AussenGesetzDateiImport } from './gesetzesimport.index';
import type { GesetzDateiErgebnis as AussenGesetzDateiErgebnis } from './gesetzesimport.index';
import type { GesetzReparaturZiel as AussenGesetzReparaturZiel } from './gesetzesimport.index';
import type { GesetzReparaturErgebnis as AussenGesetzReparaturErgebnis } from './gesetzesimport.index';
import type { ImportindexStatus as AussenIndexStatus } from '@/lib/import/importindex/importindex.index';
import type { GesetzImportEingabe as VertragGesetzImportEingabe } from './quellenimport/quellenimport.types';
import type { GesetzDateiImport as VertragGesetzDateiImport } from './dateiimport/dateiimport.types';
import type { GesetzDateiErgebnis as VertragGesetzDateiErgebnis } from './dateiimport/dateiimport.types';
import type { GesetzReparaturZiel as VertragGesetzReparaturZiel } from '@/lib/import/intern/importvertrag.types';
import type { GesetzReparaturErgebnis as VertragGesetzReparaturErgebnis } from './reparatur/reparatur.types';
import type { GesetzImportErgebnis as VertragGesetzImportErgebnis } from './quellenimport/quellenimport.types';
import type { ImportindexStatus as VertragIndexStatus } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { GesammelteNorm } from '@/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index';
import type { GesetzInfosFuerXML } from '@/lib/domain/gesetz/gesetzInfos';

describe('vollständige benennbare Fassadentypen', () => {
  it('liefert identische Eingabe- und Ergebnisverträge an der erlaubten Grenze', () => {
    expectTypeOf<AussenGesetzDateiImport>().toEqualTypeOf<VertragGesetzDateiImport>();
    expectTypeOf<AussenGesetzDateiErgebnis>().toEqualTypeOf<VertragGesetzDateiErgebnis>();
    expectTypeOf<AussenGesetzReparaturZiel>().toEqualTypeOf<VertragGesetzReparaturZiel>();
    expectTypeOf<AussenGesetzReparaturErgebnis>().toEqualTypeOf<VertragGesetzReparaturErgebnis>();
    expectTypeOf<Parameters<typeof importiereGesetze>[0]>().toEqualTypeOf<
      VertragGesetzImportEingabe[]
    >();
    expectTypeOf<
      Awaited<ReturnType<typeof importiereGesetze>>
    >().toEqualTypeOf<VertragGesetzImportErgebnis>();
    expectTypeOf<
      Parameters<Parameters<typeof mitGesetzDateiImport>[0]>[0]
    >().toEqualTypeOf<VertragGesetzDateiImport>();
    expectTypeOf<
      Awaited<ReturnType<AussenGesetzDateiImport>>
    >().toEqualTypeOf<VertragGesetzDateiErgebnis>();
    expectTypeOf<Parameters<typeof repariereGesetze>[0]>().toEqualTypeOf<
      VertragGesetzReparaturZiel[]
    >();
    expectTypeOf<Awaited<ReturnType<typeof repariereGesetze>>>().toEqualTypeOf<
      VertragGesetzReparaturErgebnis[]
    >();
    expectTypeOf<AussenIndexStatus>().toEqualTypeOf<VertragIndexStatus>();
    expectTypeOf<GesetzInfosFuerXML>().toHaveProperty('normgeber').toEqualTypeOf<string>();
    expectTypeOf<GesammelteNorm>()
      .toHaveProperty('type')
      .toEqualTypeOf<'gliederung' | 'paragraph'>();
  });
});

// Echte transitive Laufzeitimporte prüfen; reine Typimporte bleiben aus dem Graphen.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';

function laufzeitAbhaengigkeiten(einstieg: string, dynamisch = false): Set<string> {
  const besucht = new Set<string>();
  function besuche(datei: string) {
    if (besucht.has(datei)) return;
    besucht.add(datei);
    const ast = ts.createSourceFile(
      datei,
      readFileSync(datei, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const module = new Set<string>();
    function pruefe(node: ts.Node) {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const klausel = node.importClause;
        const nurTypen =
          klausel?.isTypeOnly ||
          (!klausel?.name &&
            klausel?.namedBindings &&
            ts.isNamedImports(klausel.namedBindings) &&
            klausel.namedBindings.elements.every((element) => element.isTypeOnly));
        if (!nurTypen) module.add(node.moduleSpecifier.text);
      }
      if (
        ts.isExportDeclaration(node) &&
        !node.isTypeOnly &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const nurTypen =
          node.exportClause &&
          ts.isNamedExports(node.exportClause) &&
          node.exportClause.elements.every((element) => element.isTypeOnly);
        if (!nurTypen) module.add(node.moduleSpecifier.text);
      }
      if (
        dynamisch &&
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      )
        module.add(node.arguments[0].text);
      ts.forEachChild(node, pruefe);
    }
    pruefe(ast);
    for (const modul of module) {
      const basis = modul.startsWith('@/')
        ? resolve('src', modul.slice(2))
        : modul.startsWith('.')
          ? resolve(dirname(datei), modul)
          : undefined;
      if (!basis) continue;
      const ziel = [basis + '.ts', basis + '.tsx', basis + '/index.ts'].find(existsSync);
      if (ziel) besuche(ziel);
    }
  }
  besuche(resolve(einstieg));
  return besucht;
}

describe('transitive Ladegrenzen der Fassaden', () => {
  it('lädt die Außenfassade und Verzeichnisse ohne Quellenimplementierung', () => {
    for (const einstieg of [
      'src/lib/import/gesetzesimport/gesetzesimport.index.ts',
      'src/lib/import/importindex/importindex.index.ts',
      'src/lib/import/intern/importindexbestand/importindexbestand.index.ts',
    ]) {
      const dateien = [...laufzeitAbhaengigkeiten(einstieg)];
      expect(dateien.filter((datei) => /\/import\/intern\/(bund|bw|eu)\//.test(datei))).toEqual([]);
      expect(
        dateien.filter((datei) => /\/importindexErstellung(?:Bund|BW|EU)\.ts$/.test(datei)),
      ).toEqual([]);
    }
  });
  it('erreicht aus der Indexverwaltung auch bei Live-Aktualisierung keinen Gesetzesimport', () => {
    const dateien = [
      ...laufzeitAbhaengigkeiten('src/lib/import/importindex/importindex.index.ts', true),
    ];
    expect(
      dateien.filter((datei) =>
        /\/import\/(gesetzesimport|entwicklerlauf|intern\/(bund|bw|eu|importabschluss))\//.test(
          datei,
        ),
      ),
    ).toEqual([]);
  });
  it('Importabschluss importiert auch dynamisch keine Quellenimplementierung', () => {
    const dateien = [
      ...laufzeitAbhaengigkeiten(
        'src/lib/import/intern/importabschluss/importabschluss.index.ts',
        true,
      ),
    ];
    expect(dateien.filter((datei) => /\/import\/intern\/(bund|bw|eu)\//.test(datei))).toEqual([]);
  });
});

import type { AutomatischeAktualisierungErgebnis } from './aktualisierung/aktualisierung.types';

it('stellt die Aktualisierungsergebnisse über die öffentlichen Aufrufe bereit', () => {
  expectTypeOf<
    Awaited<ReturnType<typeof aktualisiereGesetz>>
  >().toEqualTypeOf<AktualisierungsErgebnis>();
  expectTypeOf<
    Awaited<ReturnType<typeof aktualisiereGesetze>>
  >().toEqualTypeOf<GesetzAktualisierungsErgebnis>();
  expectTypeOf<AutomatischesErgebnis>().toEqualTypeOf<AutomatischeAktualisierungErgebnis>();
});
