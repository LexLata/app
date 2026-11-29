#!/usr/bin/env node
// Prüft die Ablage der Entwicklungsskripte unter scripts/ (siehe scripts/ueberblick.md).
//
// Regeln:
// - Einstiege aus regulären Aufrufquellen (npm-Skripte pruefen, vollpruefen,
//   pruefen:*, vollpruefen:*, lint-staged, Git-Hooks unter .husky/) liegen unter
//   scripts/pruefungen.
// - Einstiege aus dem Audit (npm-Skript audit und dessen Aufrufe) liegen unter
//   scripts/audit, übrige npm-Einstiege unter scripts/werkzeuge – es sei denn,
//   die Datei ist zugleich regulärer Einstieg oder direkte Abhängigkeit einer
//   Prüfung; dann bleibt sie unter scripts/pruefungen.
// - Direkte lokale Abhängigkeiten: pruefungen → pruefungen, gemeinsam;
//   audit → pruefungen, audit, gemeinsam; werkzeuge → pruefungen, werkzeuge,
//   gemeinsam; gemeinsam → gemeinsam.
//
// Unterstützte statische Formen:
// - Shell (npm-Skripte, lint-staged, Hooks, .sh-Dateien): Aufrufe über node,
//   bash, sh, python, python3, tsx und npx tsx, auch als Argument einer
//   Shellfunktion (z. B. pruefe_still "x" node …); direkt ausgeführte Pfade;
//   npm run <name> als Weiterleitung; cd mit festem oder relativem Ziel sowie
//   "$(dirname "$0")"; Unterschalen ( … ) und $( … ); Optionen und
//   Anführungszeichen; Backslashes als Pfadtrenner. Arbeitsordner ist
//   anfangs die Projektwurzel (so starten npm und Git-Hooks).
// - JavaScript/TypeScript: relative import/export … from, import(), require(),
//   createRequire(import.meta.url)(…) und new URL('<pfad>.<skriptendung>',
//   import.meta.url).
// - Python: import/from-Import benachbarter Module und von Ordnern, die über
//   sys.path.insert(…, str(Path(__file__).parent… / "ordner")) ergänzt werden.
//
// Grenzen: Pfade mit Variablen, berechnete Pfade (path.join, spawn-Argumente),
// node -e und sonstige nicht eindeutige Aufrufe bleiben unberücksichtigt und
// sind keine Fehler. Externe Programme sind keine lokalen Einstiege. Tests
// (*.test.*, test_*.py) und Fixture-Ordner werden weder zugeordnet noch als
// Quelle von Abhängigkeiten gewertet. Dateien ohne Einstieg werden nicht
// beanstandet. Es wird nichts ausgeführt.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const BEREICHE = ['pruefungen', 'audit', 'werkzeuge', 'gemeinsam'];
const ERLAUBTE_ZIELE = {
  pruefungen: ['pruefungen', 'gemeinsam'],
  audit: ['pruefungen', 'audit', 'gemeinsam'],
  werkzeuge: ['pruefungen', 'werkzeuge', 'gemeinsam'],
  gemeinsam: ['gemeinsam'],
};
const SKRIPTENDUNG = /\.(mjs|cjs|js|ts|sh|py)$/;
const INTERPRETER = new Set(['node', 'bash', 'sh', 'python', 'python3', 'tsx']);
const SCHLUESSELWORTE = new Set(['if', 'then', 'elif', 'else', 'while', 'do', '!', 'exec', 'time']);
const SKRIPTORDNER = '@skriptordner:';
const OPERATOREN = ['&&', '||', '$(', ';', '|', '(', ')', '\n'];

/** Bereich einer projekt-relativen Datei unter scripts/ oder null. */
export function bereichVon(pfad) {
  const [wurzel, bereich] = pfad.split('/');
  return wurzel === 'scripts' && BEREICHE.includes(bereich) ? bereich : null;
}

function istTestOderFixture(pfad) {
  return (
    /\.test\.[cm]?[jt]sx?$/.test(pfad) ||
    /(^|\/)test_[^/]*\.py$/.test(pfad) ||
    /\/(__)?fixtures?(__)?\//.test(pfad)
  );
}

/** Löst einen Pfad relativ zum Arbeitsordner auf; null, wenn nicht eindeutig. */
function aufloesen(arbeitsordner, pfad) {
  if (!pfad || /[$`*?{}]/.test(pfad)) return null;
  // SKRIPTORDNER steht für "$(dirname "$0")" und ist projekt-relativ.
  const vonWurzel = pfad.startsWith(SKRIPTORDNER);
  if (arbeitsordner === null && !vonWurzel) return null;
  const relativ = vonWurzel ? pfad.slice(SKRIPTORDNER.length) : pfad;
  const basis = vonWurzel ? '.' : arbeitsordner;
  const ziel = posix.normalize(posix.join(basis, relativ.replaceAll('\\', '/')));
  return ziel.startsWith('..') || posix.isAbsolute(ziel) ? null : ziel;
}

function zerlegeShell(text, skriptordner) {
  const vorbereitet = text
    .replace(/\\\r?\n/g, ' ')
    .replace(
      /\$\(dirname\s+("\$0"|\$0)\)/g,
      skriptordner ? SKRIPTORDNER + skriptordner : '$unbekannt',
    );
  const woerter = [];
  let wort = null;
  for (let i = 0; i < vorbereitet.length;) {
    const zeichen = vorbereitet[i];
    const operator = OPERATOREN.find((op) => vorbereitet.startsWith(op, i));
    if (operator || /\s/.test(zeichen) || zeichen === '#') {
      if (wort !== null) woerter.push({ wort });
      wort = null;
      if (zeichen === '#') {
        while (i < vorbereitet.length && vorbereitet[i] !== '\n') i++;
      } else if (operator) {
        woerter.push({ operator: operator === '$(' ? '(' : operator });
        i += operator.length;
      } else i++;
      continue;
    }
    if (zeichen === "'" || zeichen === '"') {
      const ende = vorbereitet.indexOf(zeichen, i + 1);
      const bis = ende === -1 ? vorbereitet.length : ende;
      wort = (wort ?? '') + vorbereitet.slice(i + 1, bis);
      i = bis + 1;
      continue;
    }
    wort = (wort ?? '') + zeichen;
    i++;
  }
  if (wort !== null) woerter.push({ wort });
  return woerter;
}

function skriptArgument(woerter) {
  for (let i = 0; i < woerter.length; i++) {
    if (woerter[i] === '-e' || woerter[i] === '-p' || woerter[i].startsWith('--eval')) return null;
    if (!woerter[i].startsWith('-')) return woerter[i];
  }
  return null;
}

/**
 * Liefert die statisch erkennbaren Aufrufe eines Shelltexts.
 * @returns {{ datei?: string, npm?: string }[]}
 */
export function shellAufrufe(text, arbeitsordner = '.', skriptordner = null) {
  const aufrufe = [];
  const ordnerStapel = [arbeitsordner];
  let segment = [];
  const segmentAuswerten = () => {
    let woerter = segment;
    segment = [];
    while (woerter.length && (SCHLUESSELWORTE.has(woerter[0]) || /^\w+=/.test(woerter[0]))) {
      woerter = woerter.slice(1);
    }
    if (!woerter.length) return;
    const ordner = ordnerStapel.at(-1);
    if (woerter[0] === 'cd') {
      ordnerStapel[ordnerStapel.length - 1] = aufloesen(ordner, woerter[1] ?? null);
      return;
    }
    if (woerter[0] === 'npm' && (woerter[1] === 'run' || woerter[1] === 'run-script')) {
      const name = skriptArgument(woerter.slice(2));
      if (name) aufrufe.push({ npm: name });
      return;
    }
    if (SKRIPTENDUNG.test(woerter[0]) && !woerter[0].startsWith('-')) {
      const datei = aufloesen(ordner, woerter[0]);
      if (datei) aufrufe.push({ datei });
      return;
    }
    const index = woerter.findIndex(
      (w, i) => INTERPRETER.has(w) || (w === 'npx' && woerter[i + 1] === 'tsx'),
    );
    if (index === -1) return;
    const versatz = woerter[index] === 'npx' ? 2 : 1;
    const datei = aufloesen(ordner, skriptArgument(woerter.slice(index + versatz)));
    if (datei) aufrufe.push({ datei });
  };
  for (const teil of zerlegeShell(text, skriptordner)) {
    if (teil.wort !== undefined) {
      segment.push(teil.wort);
      continue;
    }
    segmentAuswerten();
    if (teil.operator === '(') ordnerStapel.push(ordnerStapel.at(-1));
    if (teil.operator === ')' && ordnerStapel.length > 1) ordnerStapel.pop();
  }
  segmentAuswerten();
  return aufrufe;
}

function jsAbhaengigkeiten(text) {
  const muster = [
    /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g,
    /import\s*\(?\s*['"]([^'"]+)['"]/g,
    /require\(\s*['"]([^'"]+)['"]/g,
    /createRequire\(import\.meta\.url\)\(\s*['"]([^'"]+)['"]/g,
    /new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g,
  ];
  return muster
    .flatMap((re) => [...text.matchAll(re)].map((t) => t[1]))
    .filter((spez) => spez.startsWith('.'));
}

function pythonAbhaengigkeiten(text, ordner, wurzel) {
  const suchordner = [ordner];
  for (const t of text.matchAll(
    /sys\.path\.insert\([^,]*,\s*str\(Path\(__file__\)((?:\.parent)+)\s*\/\s*['"]([^'"]+)['"]\)\)/g,
  )) {
    const stufen = t[1].split('.parent').length - 2;
    suchordner.push(aufloesen(ordner, posix.join(...Array(stufen).fill('..'), t[2]) || '.'));
  }
  const module = [
    ...text.matchAll(/^\s*from\s+(\w+)\s+import\b/gm),
    ...text.matchAll(/^\s*import\s+(\w+)\s*$/gm),
  ].map((t) => t[1]);
  return module.flatMap((name) => {
    const treffer = suchordner
      .filter(Boolean)
      .map((o) => `${o}/${name}.py`)
      .find((p) => existsSync(join(wurzel, p)));
    return treffer ? [treffer] : [];
  });
}

/** Direkte lokale Abhängigkeiten einer Skriptdatei (projekt-relativ). */
export function lokaleAbhaengigkeiten(wurzel, datei) {
  const text = readFileSync(join(wurzel, datei), 'utf8');
  const ordner = posix.dirname(datei);
  if (datei.endsWith('.sh')) {
    // npm und Hooks starten Shellskripte in der Projektwurzel.
    return shellAufrufe(text, '.', ordner).flatMap((a) => (a.datei ? [a.datei] : []));
  }
  if (datei.endsWith('.py')) return pythonAbhaengigkeiten(text, ordner, wurzel);
  return jsAbhaengigkeiten(text)
    .map((spez) => aufloesen(ordner, spez))
    .filter((ziel) => ziel && (SKRIPTENDUNG.test(ziel) || !posix.extname(ziel)));
}

function skriptdateien(wurzel, relativ = 'scripts') {
  if (!existsSync(join(wurzel, relativ))) return [];
  return readdirSync(join(wurzel, relativ), { withFileTypes: true }).flatMap((eintrag) => {
    const pfad = `${relativ}/${eintrag.name}`;
    if (eintrag.isDirectory() && !['node_modules', '__pycache__'].includes(eintrag.name)) {
      return skriptdateien(wurzel, pfad);
    }
    return eintrag.isFile() && SKRIPTENDUNG.test(pfad) && !istTestOderFixture(pfad) ? [pfad] : [];
  });
}

function npmKontext(name) {
  if (/^(voll)?pruefen(:|$)/.test(name)) return 'pruefungen';
  return name === 'audit' ? 'audit' : 'werkzeuge';
}

/** Einstiege aus package.json (Skripte, lint-staged) und Git-Hooks. */
export function einstiegeFinden(wurzel) {
  const paket = JSON.parse(readFileSync(join(wurzel, 'package.json'), 'utf8'));
  const skripte = paket.scripts ?? {};
  const einstiege = [];
  const besuchteSkripte = new Set();
  const aufnehmen = (aufrufe, kontext, quelle) => {
    for (const aufruf of aufrufe) {
      if (aufruf.datei) einstiege.push({ datei: aufruf.datei, kontext, quelle });
      else if (aufruf.npm in skripte && !besuchteSkripte.has(`${kontext}:${aufruf.npm}`)) {
        besuchteSkripte.add(`${kontext}:${aufruf.npm}`);
        const weiter = `${quelle} → package.json scripts.${aufruf.npm}`;
        aufnehmen(shellAufrufe(skripte[aufruf.npm]), kontext, weiter);
      }
    }
  };
  for (const [name, befehl] of Object.entries(skripte)) {
    aufnehmen(shellAufrufe(befehl), npmKontext(name), `package.json scripts.${name}`);
  }
  for (const [muster, befehle] of Object.entries(paket['lint-staged'] ?? {})) {
    for (const befehl of [befehle].flat()) {
      aufnehmen(shellAufrufe(befehl), 'pruefungen', `package.json lint-staged["${muster}"]`);
    }
  }
  const hookOrdner = join(wurzel, '.husky');
  if (existsSync(hookOrdner)) {
    for (const eintrag of readdirSync(hookOrdner, { withFileTypes: true })) {
      if (!eintrag.isFile() || eintrag.name.startsWith('.')) continue;
      const text = readFileSync(join(hookOrdner, eintrag.name), 'utf8');
      aufnehmen(shellAufrufe(text, '.', '.husky'), 'pruefungen', `.husky/${eintrag.name}`);
    }
  }
  return einstiege.filter((e) => e.datei.startsWith('scripts/') && !istTestOderFixture(e.datei));
}

/** Prüft die Skriptstruktur einer Projektwurzel; liefert eindeutige Verstöße. */
export function skriptstrukturPruefen(wurzel) {
  const kanten = skriptdateien(wurzel).flatMap((quelle) =>
    lokaleAbhaengigkeiten(wurzel, quelle)
      .filter((ziel) => ziel.startsWith('scripts/') && !istTestOderFixture(ziel))
      .map((ziel) => ({ quelle, ziel })),
  );
  const einstiege = einstiegeFinden(wurzel);
  // Audit-Aufrufe aus Audit-Skripten zählen wie Einstiege des Audits.
  for (const { quelle, ziel } of kanten) {
    if (bereichVon(quelle) === 'audit' && quelle.endsWith('.sh')) {
      einstiege.push({ datei: ziel, kontext: 'audit', quelle });
    }
  }
  const regulaerGenutzt = new Set([
    ...einstiege.filter((e) => e.kontext === 'pruefungen').map((e) => e.datei),
    ...kanten.filter((k) => bereichVon(k.quelle) === 'pruefungen').map((k) => k.ziel),
  ]);
  const verstoesse = [];
  for (const { datei, kontext, quelle } of einstiege) {
    const bereich = bereichVon(datei);
    if (bereich === kontext) continue;
    if (kontext !== 'pruefungen' && bereich === 'pruefungen' && regulaerGenutzt.has(datei))
      continue;
    verstoesse.push({ pfad: datei, quelle, erwartet: `scripts/${kontext}` });
  }
  for (const { quelle, ziel } of kanten) {
    const von = bereichVon(quelle);
    const nach = bereichVon(ziel);
    if (!von || !nach || ERLAUBTE_ZIELE[von].includes(nach)) continue;
    verstoesse.push({
      pfad: ziel,
      quelle,
      erwartet: `Abhängigkeit von scripts/${von} nur nach ${ERLAUBTE_ZIELE[von].map((b) => `scripts/${b}`).join(', ')}`,
    });
  }
  const schluessel = (v) => `${v.pfad}\0${v.quelle}\0${v.erwartet}`;
  const eindeutig = new Map(verstoesse.map((v) => [schluessel(v), v]));
  return [...eindeutig.values()].sort((a, b) => (schluessel(a) < schluessel(b) ? -1 : 1));
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (istHauptmodul) {
  try {
    const verstoesse = skriptstrukturPruefen(process.cwd());
    for (const v of verstoesse) {
      console.error(`Skriptstruktur: ${v.pfad} (Quelle: ${v.quelle}) – erwartet: ${v.erwartet}`);
    }
    if (verstoesse.length) {
      console.error('Zuordnung siehe scripts/ueberblick.md.');
      process.exitCode = 1;
    }
  } catch (fehler) {
    console.error(fehler.message);
    process.exitCode = 1;
  }
}
