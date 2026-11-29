#!/usr/bin/env node
// scripts/pruefungen/architektur/interfaces/interface-namen-pruefen.mjs
//
// Modul-Interfaces und öffentliche Typzugänge nennen nur tatsächlich Genutztes.
// Gemeldet wird jeder exportierte Name (Werte und Typen), den außerhalb des
// Modulordners niemand verwendet, sowie jeder außerhalb nur von Tests genutzte
// Name ohne begründeten Eintrag in der Liste der Testzugänge. Als Nutzung zählen Zugriffe aus Dateien
// außerhalb des Modulordners einschließlich Tests und scripts/: statische
// und dynamische Importe, Namespace- und Modulobjekt-Zugriffe (`modul.name`),
// Destrukturierung von `await import(…)` und `import('…').Typ`. Dateien im
// Modulordner, auch Tests, zählen nicht.
//
// Grundlage ist die Aufrufer-Ermittlung in interface-aufrufer.mjs
// (TypeScript-Programm aus tsconfig.json und scripts/). Die Prüfung läuft in
// npm run pruefen (pruefen:interface-namen) und im Pre-Commit bei TypeScript-Änderungen.
//
// interface-namen-testzugaenge.json nennt je Interface die nur von Tests
// genutzten Namen mit Begründung (Vertrag und Test); ein Eintrag entsteht nur
// nach vorheriger Abstimmung mit dem Nutzer. Fehler sind ein fehlender
// Eintrag, eine fehlende Begründung und ein überholter Eintrag (Name regulär
// genutzt, ungenutzt oder nicht mehr vorhanden). Für ungenutzte Namen gibt es
// keine Ausnahme.
//
// Aufruf: node scripts/pruefungen/architektur/interfaces/interface-namen-pruefen.mjs              (Prüfung)
//         node scripts/pruefungen/architektur/interfaces/interface-namen-pruefen.mjs --nur-tests  (Bericht: Namen,
//         die außerhalb des Modulordners nur Tests nutzen; keine Prüfung)
// Geprüft wird das Projekt im Arbeitsverzeichnis. Exit-Code 1 bei Fehlern.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ermittleInterfaceAufrufer } from './interface-aufrufer.mjs';

const TESTZUGAENGE_DATEI =
  'scripts/pruefungen/architektur/interfaces/interface-namen-testzugaenge.json';

/**
 * Ermittelt für jedes Interface und jeden exportierten Namen, wie er
 * außerhalb des Modulordners genutzt wird: 'keine', 'nurTests' oder 'genutzt'.
 * @returns {{ interface: string, name: string, nutzung: 'keine'|'nurTests'|'genutzt' }[]}
 */
export function ermittleInterfaceNutzung(wurzel) {
  return ermittleInterfaceAufrufer(wurzel)
    .filter(({ typzugang }) => typzugang !== 'intern')
    .flatMap(({ pfad, namen }) =>
      namen.map(({ name, aufrufer }) => ({
        interface: pfad,
        name,
        nutzung:
          aufrufer.length === 0 ? 'keine' : aufrufer.some((a) => !a.test) ? 'genutzt' : 'nurTests',
      })),
    )
    .sort((a, b) => a.interface.localeCompare(b.interface) || a.name.localeCompare(b.name));
}

/**
 * Liest die Liste der Testzugänge; wirft bei ungültiger Form.
 * Form: { "testzugaenge": [{ "interface": Pfad, "namen": { Name: Begründung } }] }
 */
export function liesTestzugaenge(text) {
  const liste = JSON.parse(text)?.testzugaenge;
  const istNamensobjekt = (namen) =>
    typeof namen === 'object' &&
    namen !== null &&
    !Array.isArray(namen) &&
    Object.values(namen).every((begruendung) => typeof begruendung === 'string');
  if (
    !Array.isArray(liste) ||
    !liste.every((e) => typeof e?.interface === 'string' && istNamensobjekt(e.namen))
  ) {
    throw new Error(
      `${TESTZUGAENGE_DATEI}: erwartet { "testzugaenge": [{ "interface": Pfad, "namen": { Name: Begründung } }] }.`,
    );
  }
  return liste;
}

/**
 * Prüft die Interface-Namen gegen die Liste der Testzugänge: Ungenutzte Namen
 * sind immer Fehler; nur von Tests genutzte Namen brauchen einen Eintrag mit
 * Begründung; Einträge für andere oder fehlende Namen sind überholt.
 */
export function pruefeInterfaceNamen({ nutzung, testzugaenge }) {
  const fehler = [];
  const vorhanden = new Map(nutzung.map((n) => [`${n.interface}\0${n.name}`, n.nutzung]));
  const eingetragen = new Set();
  const gesehen = new Set();
  for (const { interface: pfad, namen } of testzugaenge) {
    if (gesehen.has(pfad)) fehler.push(`${pfad}: steht doppelt in ${TESTZUGAENGE_DATEI}.`);
    gesehen.add(pfad);
    for (const [name, begruendung] of Object.entries(namen)) {
      const art = vorhanden.get(`${pfad}\0${name}`);
      if (art !== 'nurTests') {
        const grund =
          art === undefined
            ? 'wird nicht (mehr) exportiert'
            : art === 'genutzt'
              ? 'wird außerhalb des Modulordners regulär genutzt'
              : 'wird außerhalb des Modulordners nicht genutzt';
        fehler.push(
          `Eintrag überholt: ${pfad}: ${name} ${grund}. Eintrag aus ${TESTZUGAENGE_DATEI} entfernen.`,
        );
        continue;
      }
      eingetragen.add(`${pfad}\0${name}`);
      if (begruendung.trim() === '') {
        fehler.push(
          `${pfad}: ${name} steht ohne Begründung in ${TESTZUGAENGE_DATEI}. Vertrag und Test nennen.`,
        );
      }
    }
  }
  for (const { interface: pfad, name, nutzung: art } of nutzung) {
    if (art === 'keine') {
      fehler.push(
        `${pfad}: ungenutzt: ${name} – außerhalb des Modulordners nirgends verwendet. Export entfernen oder den Namen außen nutzen.`,
      );
    } else if (art === 'nurTests' && !eingetragen.has(`${pfad}\0${name}`)) {
      fehler.push(
        `${pfad}: nur von Tests genutzt: ${name} – ohne Eintrag in ${TESTZUGAENGE_DATEI}. Lösung: den Test über einen außen genutzten Namen führen, den Test ins Modul verschieben oder den Namen aus dem Interface entfernen. Ein Testzugang wird nur nach vorheriger Abstimmung mit dem Nutzer eingetragen.`,
      );
    }
  }
  return fehler;
}

function main() {
  const wurzel = process.cwd();
  const nutzung = ermittleInterfaceNutzung(wurzel);
  if (process.argv.slice(2).includes('--nur-tests')) {
    const nurTests = nutzung.filter((n) => n.nutzung === 'nurTests');
    console.log(
      `Interface-Namen, die außerhalb des Modulordners nur Tests nutzen (${nurTests.length}):`,
    );
    for (const { interface: pfad, name } of nurTests) console.log(`  ${pfad}: ${name}`);
    return;
  }
  const testzugaenge = liesTestzugaenge(readFileSync(join(wurzel, TESTZUGAENGE_DATEI), 'utf8'));
  const fehler = pruefeInterfaceNamen({ nutzung, testzugaenge });
  if (fehler.length > 0) {
    for (const meldung of fehler) console.error(`Interface-Namen: ${meldung}`);
    console.error(`\nInterface-Namen: ${fehler.length} Fehler.`);
    process.exitCode = 1;
    return;
  }
  const interfaces = new Set(nutzung.map((n) => n.interface)).size;
  console.log(
    `Interface-Namen: ${nutzung.length} Namen in ${interfaces} Interfaces geprüft, ${testzugaenge.reduce((s, a) => s + Object.keys(a.namen).length, 0)} Testzugänge, keine Verstöße.`,
  );
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (istHauptmodul) main();
