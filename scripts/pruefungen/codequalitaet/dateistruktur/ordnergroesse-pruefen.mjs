#!/usr/bin/env node
// Weist auf Ordner unter src/ und scripts/ hin, die unmittelbar mehr als 20
// Quellcode-, Skript-, Konfigurations- oder JSON-Dateien enthalten; Tests
// zählen nicht.
//
// Ein Fund ist ein Hinweis, kein Fehler: Ausgabe als Zeile mit Präfix
// „WARNUNG:“ auf stdout, Exit 0. Nur Lesefehler beenden mit Exit 1.
//
// Dateiklassifikation (nur reguläre Dateien, unmittelbar im Ordner):
// - zählen: .ts, .tsx, .js, .mjs, .cjs, .py, .sh, .rs, .css, .toml, .json;
// - zählen nicht: Tests (*.test.* und test_*.py), übrige Dateien,
//   insbesondere Ressourcen- und Musterdaten (.xml, .fmx4, .md, Schriften,
//   Bilder), Snapshots, Python-Bytecode und Systemdateien wie .DS_Store;
// - nicht besucht: Ordner mit Punkt am Anfang, node_modules, dist, target,
//   gen, __pycache__, __snapshots__, assets sowie die Testdaten-Ordner
//   testdaten und musterdateien.
// Symbolische Verweise werden weder gezählt noch verfolgt.
//
// Ausnahmen in ordnergroesse-ausnahmen.json brauchen eine Begründung und die
// exakt erlaubte Dateizahl über dem Richtwert. Jede Abweichung davon ist ein
// abzustimmender Hinweis; hält der Ordner den Richtwert ein oder fehlt er, ist
// die Ausnahme zu streichen. Eine formal ungültige Liste beendet mit Exit 1.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const RICHTWERT = 20;
export const WURZELORDNER = ['src', 'scripts'];
const AUSNAHMEN_DATEI =
  'scripts/pruefungen/codequalitaet/dateistruktur/ordnergroesse-ausnahmen.json';

const QUELLENDUNG = /\.(ts|tsx|js|mjs|cjs|py|sh|rs|css|toml|json)$/;
const TESTDATEI = /\.test\.[^.]+$|^test_.*\.py$/;
const AUSGENOMMENE_ORDNER = new Set([
  'node_modules',
  'dist',
  'target',
  'gen',
  '__pycache__',
  '__snapshots__',
  'assets',
  'testdaten',
  'musterdateien',
]);

/** Ob eine reguläre Datei für die Ordnergröße zählt. */
function zaehltFuerOrdnergroesse(dateiname) {
  return QUELLENDUNG.test(dateiname) && !TESTDATEI.test(dateiname);
}

/**
 * Zählt für die Projektwurzel jeden besuchten Ordner.
 * Fehlende Wurzelordner werden übersprungen; jeder andere Lesefehler wird geworfen.
 * @returns {Map<string, number>}
 */
function ordnerZaehlen(projektWurzel, wurzelordner) {
  const zaehlung = new Map();
  const besuchen = (relativ, istWurzel) => {
    let eintraege;
    try {
      eintraege = readdirSync(join(projektWurzel, relativ), { withFileTypes: true });
    } catch (fehler) {
      if (istWurzel && fehler.code === 'ENOENT') return;
      throw new Error(`Ordner ${relativ} nicht lesbar: ${fehler.message}`);
    }
    let anzahl = 0;
    for (const eintrag of eintraege) {
      if (eintrag.isFile() && zaehltFuerOrdnergroesse(eintrag.name)) anzahl++;
      if (
        eintrag.isDirectory() &&
        !eintrag.name.startsWith('.') &&
        !AUSGENOMMENE_ORDNER.has(eintrag.name)
      ) {
        besuchen(`${relativ}/${eintrag.name}`, false);
      }
    }
    zaehlung.set(relativ, anzahl);
  };
  for (const ordner of wurzelordner) besuchen(ordner, true);
  return zaehlung;
}

const nachPfad = (a, b) => (a.pfad < b.pfad ? -1 : a.pfad > b.pfad ? 1 : 0);

/**
 * Liefert für die Projektwurzel alle Ordner über dem Richtwert, sortiert nach Pfad.
 * @returns {{ pfad: string, anzahl: number }[]}
 */
export function grosseOrdnerFinden(projektWurzel, wurzelordner = WURZELORDNER) {
  return [...ordnerZaehlen(projektWurzel, wurzelordner)]
    .filter(([, anzahl]) => anzahl > RICHTWERT)
    .map(([pfad, anzahl]) => ({ pfad, anzahl }))
    .sort(nachPfad);
}

/** Liest die Ausnahmeliste; wirft bei ungültiger Form oder ungültigen Einträgen. */
export function liesAusnahmen(text) {
  let dokument;
  try {
    dokument = JSON.parse(text);
  } catch (fehler) {
    throw new Error(`Ordnergrößen-Ausnahmeliste ist kein gültiges JSON: ${fehler.message}`, {
      cause: fehler,
    });
  }
  const liste = dokument?.ausnahmen;
  if (!Array.isArray(liste)) {
    throw new Error('Ordnergrößen-Ausnahmeliste braucht ein Feld "ausnahmen" mit einer Liste.');
  }
  const gesehen = new Set();
  for (const eintrag of liste) {
    const ordner = eintrag?.ordner;
    if (typeof ordner !== 'string' || ordner === '') {
      throw new Error('Jede Ordnergrößen-Ausnahme braucht einen Ordner.');
    }
    if (gesehen.has(ordner)) throw new Error(`${ordner}: steht doppelt in der Ausnahmeliste.`);
    gesehen.add(ordner);
    if (!Number.isInteger(eintrag.anzahl) || eintrag.anzahl <= RICHTWERT) {
      throw new Error(`${ordner}: Die Anzahl muss eine ganze Zahl über ${RICHTWERT} sein.`);
    }
    if (typeof eintrag.begruendung !== 'string' || eintrag.begruendung.trim() === '') {
      throw new Error(`${ordner}: Die Ausnahme braucht eine Begründung.`);
    }
  }
  return liste;
}

/**
 * Liefert die Warnzeilen für die Projektwurzel unter Berücksichtigung der
 * Ausnahmen, je Ordner höchstens eine, sortiert nach Pfad.
 * @param {{ ordner: string, anzahl: number }[]} ausnahmen
 * @returns {string[]}
 */
export function ordnergroesseHinweise(projektWurzel, ausnahmen, wurzelordner = WURZELORDNER) {
  const zaehlung = ordnerZaehlen(projektWurzel, wurzelordner);
  const erlaubt = new Map(ausnahmen.map(({ ordner, anzahl }) => [ordner, anzahl]));
  const hinweise = [];
  for (const [pfad, anzahl] of zaehlung) {
    const erlaubteAnzahl = erlaubt.get(pfad);
    if (erlaubteAnzahl === undefined) {
      if (anzahl > RICHTWERT) hinweise.push({ pfad, text: warnzeile({ pfad, anzahl }) });
    } else if (anzahl <= RICHTWERT) {
      hinweise.push({
        pfad,
        text:
          `WARNUNG: Ordner ${pfad} hält mit ${anzahl} Dateien den Richtwert ${RICHTWERT} ein. ` +
          'Ausnahme streichen.',
      });
    } else if (anzahl !== erlaubteAnzahl) {
      hinweise.push({
        pfad,
        text:
          `WARNUNG: Ordner ${pfad} enthält jetzt ${anzahl} Dateien, die Ausnahme erlaubt genau ` +
          `${erlaubteAnzahl} (Richtwert ${RICHTWERT}). Die Änderung ist mit dem Nutzer ` +
          'abzustimmen; danach Ausnahme anpassen oder Ordner umstrukturieren.',
      });
    }
  }
  for (const pfad of erlaubt.keys()) {
    if (!zaehlung.has(pfad)) {
      hinweise.push({
        pfad,
        text:
          `WARNUNG: Die Ausnahme für ${pfad} verweist auf keinen geprüften Ordner. ` +
          'Ausnahme streichen oder Pfad korrigieren.',
      });
    }
  }
  return hinweise.sort(nachPfad).map(({ text }) => text);
}

/** Liest die Ausnahmeliste des Projekts; ohne Datei gibt es keine Ausnahmen. */
function projektAusnahmenLesen(projektWurzel) {
  let text;
  try {
    text = readFileSync(join(projektWurzel, AUSNAHMEN_DATEI), 'utf8');
  } catch (fehler) {
    if (fehler.code === 'ENOENT') return [];
    throw new Error(`Ausnahmeliste nicht lesbar: ${fehler.message}`);
  }
  return liesAusnahmen(text);
}

/** Warnzeile im Zeilenvertrag des Prüfstarters (Präfix „WARNUNG:“). */
export function warnzeile({ pfad, anzahl }) {
  return (
    `WARNUNG: Ordner ${pfad} enthält ${anzahl} Dateien (Richtwert ${RICHTWERT}). ` +
    'Eine Umstrukturierung ist vor der Umsetzung mit dem Nutzer abzustimmen. ' +
    'Keine künstliche Aufteilung allein zur Einhaltung des Richtwerts.'
  );
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (istHauptmodul) {
  try {
    const wurzel = process.cwd();
    for (const zeile of ordnergroesseHinweise(wurzel, projektAusnahmenLesen(wurzel))) {
      console.log(zeile);
    }
  } catch (fehler) {
    console.error(fehler.message);
    process.exitCode = 1;
  }
}
