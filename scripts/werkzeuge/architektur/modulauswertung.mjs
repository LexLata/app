#!/usr/bin/env node
// scripts/werkzeuge/architektur/modulauswertung.mjs
//
// Misst Modul-Interfaces und öffentliche Typzugänge als Grundlage für Modulprüfungen (/mod).
//
// Mit Ordnerangabe (Modul, Dachmodul oder Fachbereich):
// - öffentliche(s) Interface(s): jeder Name mit Herkunft (Submodul bzw.
//   internes Modul oder „eigen“) und Aufrufern außerhalb des Ordners,
//   Produktivcode und Tests getrennt
// - Aufrufer nach Bereich (Produktivcode): nächstliegendes Modul des Aufrufers,
//   sonst sein Ordner, mit den genutzten Submodulen bzw. öffentlichen Modulen
// - interne Module: Namen gesamt, weitergereicht, nur intern; bei nur
//   intern genutzten Namen die verwendenden Module (Produktivcode und Tests)
// - Direktimport-Ausnahmen (scripts/pruefungen/architektur/module/modulgrenzen.cjs) in den Ordner
// Ein Ordner mit eigenem Interface ist ein Modul (mit Submodulen ein
// Dachmodul), ohne eigenes Interface ein Fachbereich: Module unter
// `<ordner>/intern/` sind intern, alle anderen öffentlich.
//
// Ohne Ordnerangabe: Übersicht der Interfaces und öffentlichen Typzugänge.
//
// Aufruf: npm run modulauswertung [-- <ordner>]
// Ausgewertet wird das Projekt im Arbeitsverzeichnis.

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ermittleInterfaceAufrufer } from '../../pruefungen/architektur/interfaces/interface-aufrufer.mjs';

const MODULGRENZEN = 'scripts/pruefungen/architektur/module/modulgrenzen.cjs';

const zahl = (liste) => liste.length;
const ohneSrc = (pfad) => pfad.replace(/^src\//, '');
const ordnerVon = (datei) => datei.slice(0, datei.lastIndexOf('/') + 1);

/**
 * Bereich eines Aufrufers: nächstliegendes Modul, bei tieferer Lage samt dem
 * ersten Ordner darunter (z. B. ein Fenster im Modul der Hilfsfenster); ohne
 * Modul der Ordner der Datei. Angabe ohne `src/`.
 */
function bereichVon(datei, interfaces) {
  const modul = interfaces
    .filter(({ ordner, typzugang }) => !typzugang && datei.startsWith(ordner))
    .sort((a, b) => b.ordner.length - a.ordner.length)[0];
  let ordner = ordnerVon(datei);
  if (modul) {
    const darunter = ordner.slice(modul.ordner.length).split('/')[0];
    ordner = modul.ordner + (darunter ? `${darunter}/` : '');
  }
  return ohneSrc(ordner).replace(/\/$/, '') || 'src';
}

/** Oberste Module unterhalb des Ordners, ohne Modul dazwischen. */
function teilmoduleVon(wurzel, interfaces) {
  const darunter = interfaces.filter(
    (i) => !i.typzugang && i.ordner !== wurzel && i.ordner.startsWith(wurzel),
  );
  return darunter.filter((i) => !darunter.some((a) => a !== i && i.ordner.startsWith(a.ordner)));
}

/**
 * Wertet einen Ordner aus.
 * @param {{ interfaces: import('../../pruefungen/architektur/interfaces/interface-aufrufer.mjs').InterfaceAufrufer[],
 *   ordner: string, direktimporte: { von: string, nach: string }[] }} eingabe
 */
export function werteModulAus({ interfaces, ordner, direktimporte }) {
  const wurzel = ordner.replace(/\/?$/, '/');
  const eigen = interfaces.find((i) => !i.typzugang && i.ordner === wurzel);
  const teilmodule = teilmoduleVon(wurzel, interfaces);
  const oeffentlicheTypen = interfaces.filter(
    (i) => i.typzugang === 'oeffentlich' && i.ordner === wurzel,
  );
  const interneTypen = interfaces.filter(
    (i) => i.typzugang === 'intern' && i.ordner === `${wurzel}intern/`,
  );
  if (!eigen && !teilmodule.length && !oeffentlicheTypen.length && !interneTypen.length) {
    throw new Error(`${ordner}: weder Interface noch Module im Ordner gefunden.`);
  }
  const art = eigen ? (teilmodule.length ? 'Dachmodul' : 'Modul') : 'Fachbereich';
  const modulname = wurzel.slice(0, -1).split('/').pop();
  const label = (i) =>
    i.typzugang ? i.pfad.slice(wurzel.length) : i.ordner.slice(wurzel.length, -1) || modulname;
  const oeffentlich = eigen
    ? [eigen]
    : [...teilmodule.filter((i) => !i.ordner.startsWith(`${wurzel}intern/`)), ...oeffentlicheTypen];
  const intern = eigen
    ? teilmodule
    : [...teilmodule.filter((i) => !oeffentlich.includes(i)), ...interneTypen];

  const internNachZiel = new Map();
  for (const modul of intern)
    for (const { ziel } of modul.namen)
      if (!internNachZiel.has(ziel)) internNachZiel.set(ziel, label(modul));
  const oeffentlichNachZiel = new Map();
  for (const modul of oeffentlich)
    for (const { ziel } of modul.namen)
      oeffentlichNachZiel.set(ziel, [...(oeffentlichNachZiel.get(ziel) ?? []), label(modul)]);

  const aussen = (aufrufer) => aufrufer.filter(({ datei }) => !datei.startsWith(wurzel));
  const bereiche = new Map();
  const oeffentlicheModule = oeffentlich.map((modul) => ({
    modul: label(modul),
    ...(modul.typzugang && { typzugang: modul.typzugang }),
    pfad: modul.pfad,
    namen: modul.namen.map(({ name, ziel, aufrufer }) => {
      const herkunft = internNachZiel.get(ziel) ?? 'eigen';
      const produktiv = aussen(aufrufer).filter((a) => !a.test);
      for (const { datei } of produktiv) {
        const bereich = bereichVon(datei, interfaces);
        const gruppe = art === 'Fachbereich' ? label(modul) : herkunft;
        if (!bereiche.has(bereich)) bereiche.set(bereich, new Map());
        const namen = bereiche.get(bereich);
        if (!namen.has(gruppe)) namen.set(gruppe, new Set());
        namen.get(gruppe).add(name);
      }
      return {
        name,
        herkunft,
        produktiv: produktiv.map((a) => a.datei),
        tests: aussen(aufrufer)
          .filter((a) => a.test)
          .map((a) => a.datei),
      };
    }),
  }));

  // Verwendendes Modul innerhalb des Ordners, sonst Bereich außerhalb.
  const verwenderVon = (datei) => {
    const teil = teilmodule.find((i) => datei.startsWith(i.ordner));
    if (teil) return label(teil);
    if (datei.startsWith(wurzel)) return eigen ? modulname : ordnerVon(datei).slice(wurzel.length);
    return bereichVon(datei, interfaces);
  };
  const interneModule = intern.map((modul) => {
    const weitergereicht = [];
    const nurIntern = [];
    for (const { name, ziel, aufrufer } of modul.namen) {
      const von = oeffentlichNachZiel.get(ziel);
      if (von) weitergereicht.push({ name, von });
      else
        nurIntern.push({
          name,
          genutztVon: [...new Set(aufrufer.map(({ datei }) => verwenderVon(datei)))].sort(),
        });
    }
    return {
      modul: label(modul),
      ...(modul.typzugang && { typzugang: modul.typzugang }),
      pfad: modul.pfad,
      gesamt: zahl(modul.namen),
      weitergereicht,
      nurIntern,
    };
  });

  return {
    ordner: wurzel,
    art,
    oeffentlich: oeffentlicheModule,
    intern: interneModule,
    bereiche: [...bereiche]
      .map(([bereich, gruppen]) => ({
        bereich,
        module: [...gruppen]
          .map(([modul, namen]) => ({ modul, anzahl: namen.size }))
          .sort((a, b) => b.anzahl - a.anzahl || a.modul.localeCompare(b.modul)),
      }))
      .sort((a, b) => a.bereich.localeCompare(b.bereich)),
    direktimporte: direktimporte
      .filter(({ nach }) => nach.startsWith(wurzel))
      .map(({ von, nach }) => ({ von, nach: nach.slice(wurzel.length) })),
  };
}

/** Übersicht aller Interfaces, nach Zahl der Namen absteigend. */
export function werteUebersichtAus({ interfaces, direktimporte }) {
  return interfaces
    .filter(({ typzugang }) => typzugang !== 'intern')
    .map(({ pfad, ordner, typzugang, namen }) => ({
      ordner: typzugang ? pfad : ordner.slice(0, -1),
      pfad,
      namen: zahl(namen),
      nurTests: zahl(namen.filter((n) => n.aufrufer.length > 0 && n.aufrufer.every((a) => a.test))),
      ungenutzt: zahl(namen.filter((n) => n.aufrufer.length === 0)),
      submodule: typzugang ? 0 : zahl(teilmoduleVon(ordner, interfaces)),
      ausnahmen: zahl(
        direktimporte.filter(({ nach }) => (typzugang ? nach === pfad : nach.startsWith(ordner))),
      ),
    }))
    .sort((a, b) => b.namen - a.namen || a.ordner.localeCompare(b.ordner));
}

function tabelle(kopf, zeilen) {
  const breiten = kopf.map((k, i) => Math.max(k.length, ...zeilen.map((z) => String(z[i]).length)));
  const zeile = (werte) =>
    '  ' +
    werte
      .map((w, i) =>
        typeof w === 'number' ? String(w).padStart(breiten[i]) : String(w).padEnd(breiten[i]),
      )
      .join('  ')
      .trimEnd();
  return [zeile(kopf), ...zeilen.map(zeile)];
}

/** Lesbarer Bericht zu werteModulAus. */
export function berichtModul(auswertung) {
  const { ordner, art, oeffentlich, intern, bereiche, direktimporte } = auswertung;
  const zeilen = [];
  const teil = art === 'Fachbereich' ? 'interne Module' : 'Submodule';
  const interneTypdateien = intern.filter((zugang) => zugang.typzugang).length;
  const interneModule = intern.length - interneTypdateien;
  const zusatz = [
    interneModule && `${interneModule} ${teil}`,
    interneTypdateien &&
      `${interneTypdateien} interne Typdatei${interneTypdateien === 1 ? '' : 'en'}`,
  ]
    .filter(Boolean)
    .join(', ');
  zeilen.push(`${art} ${ordner.slice(0, -1)}` + (zusatz ? ` – ${zusatz}` : ''));
  for (const modul of oeffentlich) {
    const namen = modul.namen;
    const produktiv = zahl(namen.filter((n) => n.produktiv.length));
    const nurTests = zahl(namen.filter((n) => !n.produktiv.length && n.tests.length));
    const ungenutzt = zahl(namen) - produktiv - nurTests;
    zeilen.push(
      `${modul.typzugang ? 'Typzugang' : 'Interface'} ${modul.pfad}: ${zahl(namen)} Namen (${produktiv} im Produktivcode, ` +
        `${nurTests} nur von Tests genutzt, ${ungenutzt} außerhalb ungenutzt)`,
    );
  }

  if (intern.length) {
    zeilen.push(
      '',
      interneTypdateien ? 'Interne Module und Typdateien' : teil[0].toUpperCase() + teil.slice(1),
    );
    zeilen.push(
      ...tabelle(
        ['Modul', 'gesamt', 'weitergereicht', 'nur intern'],
        intern.map((m) => [m.modul, m.gesamt, zahl(m.weitergereicht), zahl(m.nurIntern)]),
      ),
    );
  }

  const gruppe = art === 'Fachbereich' ? 'öffentliche Module und Typzugänge' : 'genutzte Submodule';
  zeilen.push('', `Aufrufer nach Bereich (Produktivcode; Ordner des Aufrufers → ${gruppe})`);
  if (!bereiche.length) zeilen.push('  keine');
  const breite = Math.max(0, ...bereiche.map((b) => b.bereich.length));
  for (const { bereich, module } of bereiche)
    zeilen.push(
      `  ${bereich.padEnd(breite)}  → ${module.map((m) => `${m.modul} (${m.anzahl})`).join(', ')}`,
    );

  for (const modul of oeffentlich) {
    zeilen.push('', `Namen und Aufrufer: ${modul.pfad}`);
    const sortiert = [...modul.namen].sort(
      (a, b) => a.herkunft.localeCompare(b.herkunft) || a.name.localeCompare(b.name),
    );
    for (const { name, herkunft, produktiv, tests } of sortiert) {
      zeilen.push(`  ${name}` + (intern.length ? `  (aus ${herkunft})` : ''));
      zeilen.push(`    Produktiv: ${produktiv.join(', ') || '–'}`);
      zeilen.push(`    Tests:     ${tests.join(', ') || '–'}`);
    }
  }

  for (const modul of intern) {
    zeilen.push('', `${modul.modul}: ${modul.pfad}`);
    zeilen.push(
      `  weitergereicht (${zahl(modul.weitergereicht)}): ` +
        (modul.weitergereicht
          .map(({ name, von }) => (art === 'Fachbereich' ? `${name} [${von.join(', ')}]` : name))
          .join(', ') || '–'),
    );
    zeilen.push(`  nur intern (${zahl(modul.nurIntern)}):` + (modul.nurIntern.length ? '' : ' –'));
    for (const { name, genutztVon } of modul.nurIntern)
      zeilen.push(`    ${name} → ${genutztVon.join(', ') || 'ungenutzt'}`);
  }

  zeilen.push('', `Direktimport-Ausnahmen in diesen Ordner: ${zahl(direktimporte)}`);
  for (const { von, nach } of direktimporte) zeilen.push(`  ${von} → ${nach}`);
  return zeilen.join('\n');
}

/** Lesbarer Bericht zu werteUebersichtAus. */
export function berichtUebersicht(uebersicht) {
  return [
    `Interfaces: ${uebersicht.length} (einschließlich öffentlicher Typzugänge, Ausnahmen = Direktimport-Ausnahmen)`,
    ...tabelle(
      ['Namen', 'nur Tests', 'ungenutzt', 'Submodule', 'Ausnahmen', 'Ordner'],
      uebersicht.map((m) => [m.namen, m.nurTests, m.ungenutzt, m.submodule, m.ausnahmen, m.ordner]),
    ),
  ].join('\n');
}

/** Interfaces mit Aufrufern und Direktimport-Ausnahmen des Projekts. */
export function liesModuldaten(wurzel) {
  const pfad = join(wurzel, MODULGRENZEN);
  return {
    interfaces: ermittleInterfaceAufrufer(wurzel),
    direktimporte: existsSync(pfad)
      ? (createRequire(import.meta.url)(pfad).DIREKTIMPORTE ?? [])
      : [],
  };
}

function main() {
  const wurzel = process.cwd();
  const argumente = process.argv.slice(2);
  if (argumente.length > 1) throw new Error('Aufruf: npm run modulauswertung [-- <ordner>]');
  const { interfaces, direktimporte } = liesModuldaten(wurzel);
  if (!argumente.length) {
    console.log(berichtUebersicht(werteUebersichtAus({ interfaces, direktimporte })));
    return;
  }
  const ordner = relative(wurzel, resolve(wurzel, argumente[0])).split(sep).join('/');
  console.log(berichtModul(werteModulAus({ interfaces, ordner, direktimporte })));
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (istHauptmodul) {
  try {
    main();
  } catch (fehler) {
    console.error(fehler instanceof Error ? fehler.message : String(fehler));
    process.exitCode = 1;
  }
}
