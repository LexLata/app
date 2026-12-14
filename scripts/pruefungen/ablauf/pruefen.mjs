import { spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  writeSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Findet Rust samt Container-Toolchain auch ohne geladenes Shell-Profil. */
function umgebungFuerPruefung(name) {
  if (name !== 'pruefen:rust' && name !== 'pruefen:rust-clippy') return process.env;

  const cargoName = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
  const pfadSchluessel =
    Object.keys(process.env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
  const suchpfad = process.env[pfadSchluessel] ?? '';
  const vorhandenerRustOrdner = suchpfad
    .split(delimiter)
    .find((ordner) => ordner && existsSync(join(ordner, cargoName)));
  const rustOrdner =
    vorhandenerRustOrdner ??
    [process.env.CARGO_HOME, join(homedir(), '.cargo'), '/usr/local/cargo']
      .filter(Boolean)
      .map((ordner) => join(ordner, 'bin'))
      .find((ordner) => existsSync(join(ordner, cargoName)));

  if (!rustOrdner) return process.env;

  const env = { ...process.env };
  if (!vorhandenerRustOrdner) {
    env[pfadSchluessel] = `${rustOrdner}${delimiter}${suchpfad}`;
  }

  // Das Rust-Image installiert unter /usr/local. Ohne dessen Umgebungsvariablen
  // sucht rustup im kurzlebigen Benutzerverzeichnis nach einer neuen Toolchain.
  // Explizite Homes und andere Installationen bleiben maßgeblich.
  if (
    process.platform === 'linux' &&
    join(rustOrdner, cargoName) === '/usr/local/cargo/bin/cargo' &&
    existsSync('/usr/local/rustup/settings.toml')
  ) {
    env.CARGO_HOME ??= '/usr/local/cargo';
    env.RUSTUP_HOME ??= '/usr/local/rustup';
  }

  return env;
}

/** Zeilenvertrag: Zeilen mit diesem Präfix sind Warnungen einer erfolgreichen Prüfung. */
const WARNPRAEFIX = 'WARNUNG:';

/**
 * Liest die Warnzeilen aus dem Protokollbereich [anfang, ende) blockweise,
 * ohne das übrige Protokoll einzulesen. Auch eine letzte Zeile ohne
 * abschließenden Zeilenumbruch zählt.
 */
function warnzeilenLesen(protokollPfad, anfang, ende) {
  const zeilen = [];
  const pruefeZeile = (zeile) => {
    const ohneUmbruch = zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
    if (ohneUmbruch.startsWith(WARNPRAEFIX)) zeilen.push(ohneUmbruch);
  };
  const datei = openSync(protokollPfad, 'r');
  try {
    const puffer = Buffer.alloc(64 * 1024);
    const decoder = new TextDecoder('utf-8');
    let rest = '';
    for (let position = anfang; position < ende;) {
      const gelesen = readSync(
        datei,
        puffer,
        0,
        Math.min(puffer.length, ende - position),
        position,
      );
      if (gelesen === 0) break;
      position += gelesen;
      const teile = (rest + decoder.decode(puffer.subarray(0, gelesen), { stream: true })).split(
        '\n',
      );
      rest = teile.pop();
      teile.forEach(pruefeZeile);
    }
    pruefeZeile(rest + decoder.decode());
  } finally {
    closeSync(datei);
  }
  return zeilen;
}

/** Führt alle Prüfungen aus; auch Startfehler machen den Gesamtlauf erfolglos. */
export async function pruefungenAusfuehren(
  pruefungen,
  protokollPfad = '.reports/pruefen/letzter-lauf.log',
  ausfuehrlich = false,
  { aufruf = 'pruefen', umfang = '' } = {},
) {
  let protokoll;
  if (!ausfuehrlich) {
    mkdirSync(dirname(protokollPfad), { recursive: true });
    protokoll = openSync(protokollPfad, 'w');
  }
  const protokollieren = (text) => {
    if (protokoll !== undefined) writeSync(protokoll, text);
  };
  let fehleranzahl = 0;
  try {
    protokollieren(
      `Prüflauf läuft: ${new Date().toISOString()}\n` +
        `Aufruf: npm run ${aufruf}\n${umfang}\n` +
        'Bei fehlender Abschlusszeile ist der Lauf unvollständig.\n' +
        'Gezielt den Abschnitt der fehlgeschlagenen Prüfung lesen; ' +
        'der Wiederholungsbefehl steht dort.\n',
    );
    for (const { name, befehl, args, wiederholung: eigeneWiederholung } of pruefungen) {
      const anfang = protokoll === undefined ? 0 : fstatSync(protokoll).size;
      protokollieren(`\nPrüfung: ${name}\n`);
      const ausgabeAnfang = protokoll === undefined ? 0 : fstatSync(protokoll).size;
      if (ausfuehrlich) console.log(`\nPrüfung: ${name}`);
      const env = umgebungFuerPruefung(name);
      // Direkter Terminalzugriff erhält Statusanzeigen und Farben der Werkzeuge.
      // Der kompakte Lauf schreibt ohne Puffergrenze direkt in die Datei.
      const { status, error, signal } = spawnSync(befehl, args, {
        stdio: ausfuehrlich ? 'inherit' : ['ignore', protokoll, protokoll],
        env,
      });
      const diagnose = error
        ? `Startfehler: ${error.message}`
        : signal
          ? `Abgebrochen durch Signal: ${signal}`
          : '';
      if (diagnose) {
        protokollieren(`\n${diagnose}\n`);
        if (ausfuehrlich) console.error(diagnose);
      }
      const erfolgreich = status === 0 && !error && !signal;
      // Warnungen erfolgreicher Prüfungen bleiben im kompakten Lauf sichtbar;
      // im ausführlichen Lauf stehen sie bereits in der direkten Ausgabe.
      if (erfolgreich && protokoll !== undefined) {
        const ausgabeEnde = fstatSync(protokoll).size;
        for (const zeile of warnzeilenLesen(protokollPfad, ausgabeAnfang, ausgabeEnde)) {
          console.log(zeile);
        }
      }
      protokollieren(`\nErgebnis: ${erfolgreich ? 'OK' : 'FEHLER'} (Status: ${status})\n`);
      if (!erfolgreich) {
        fehleranzahl++;
        if (!ausfuehrlich) {
          console.error(readFileSync(protokollPfad).subarray(anfang).toString('utf8').trim());
        }
        const wiederholung = eigeneWiederholung
          ? `Erneut ausführen: ${eigeneWiederholung}`
          : `Erneut ausführen: npm run ${name}${args.includes('--') ? ' -- ' + args.slice(args.indexOf('--') + 1).join(' ') : ''}`;
        console.log(wiederholung);
        protokollieren(`${wiederholung}\n`);
      }
    }
    const ergebnis = fehleranzahl
      ? `${fehleranzahl} von ${pruefungen.length} Prüfungen fehlgeschlagen.`
      : pruefungen.length === 1
        ? '1 Prüfung erfolgreich.'
        : `Alle ${pruefungen.length} Prüfungen erfolgreich.`;
    protokollieren(`\nPrüfergebnis: ${ergebnis}\n`);
    console.log(ergebnis);
    if (fehleranzahl && !ausfuehrlich) console.log(`Vollständiges Protokoll: ${protokollPfad}`);
    return fehleranzahl ? 1 : 0;
  } finally {
    if (protokoll !== undefined) closeSync(protokoll);
  }
}

/**
 * Wählt die vorgesehenen npm-Prüfungen in Paket-Reihenfolge. `vollpruefen:*`
 * läuft nur in der Vollprüfung (langsame Prüfungen), `pruefen:*` in beiden.
 * Manuelle Nutzerabnahmen wie der BW-Browsertest laufen in keiner von beiden.
 */
export function pruefskripteAuswaehlen(scripts, { voll = false } = {}) {
  // Der Hook-Lint wäre neben pruefen:lint-voll doppelt.
  return Object.keys(scripts).filter(
    (name) =>
      (name.startsWith('pruefen:') && name !== 'pruefen:lint' && !MANUELLE_PRUEFUNGEN.has(name)) ||
      (voll && name.startsWith('vollpruefen:')),
  );
}

// Benötigen einen lokal installierten Browser und werden nur von Hand gestartet.
const MANUELLE_PRUEFUNGEN = new Set(['pruefen:bw-browser']);

/**
 * Zustand der privaten Website für den Prüflauf: im öffentlichen Arbeitsbaum fehlt
 * website/ ('fehlt'); ohne website/node_modules ist sie nicht prüfbar ('unvorbereitet').
 */
export function websiteZustand(ordner = process.cwd()) {
  if (!existsSync(join(ordner, 'website', 'package.json'))) return 'fehlt';
  return existsSync(join(ordner, 'website', 'node_modules')) ? 'bereit' : 'unvorbereitet';
}

const WEBSITE_BEFEHL = 'npm --prefix website run pruefen';

/**
 * App-Prüfungen, die website/ voraussetzen. Sie laufen auch bei reinen App-Änderungen
 * (Importgrenzen), entfallen aber, wo website/ fehlt (öffentlicher Arbeitsbaum).
 */
const WEBSITE_ABHAENGIGE_SKRIPTE = ['pruefen:website-grenzen', 'pruefen:lockfile-website'];

/** Website-Prüfung als eigener Schritt; nicht prüfbare Website lässt den Lauf scheitern. */
function websitePruefung(zustand, npmPfad) {
  if (zustand === 'fehlt') return [];
  if (zustand === 'unvorbereitet') {
    const meldung = 'website/node_modules fehlt: zuerst "npm ci" in website/ ausführen.';
    return [
      {
        name: 'website',
        befehl: process.execPath,
        args: ['-e', `console.error(${JSON.stringify(meldung)}); process.exit(1);`],
        wiederholung: WEBSITE_BEFEHL,
      },
    ];
  }
  return [
    {
      name: 'website',
      befehl: process.execPath,
      args: [npmPfad, '--prefix', 'website', 'run', 'pruefen'],
      wiederholung: WEBSITE_BEFEHL,
    },
  ];
}

/** Text zum Website-Umfang für Konsole und Protokoll. */
export function websiteUmfang(noetig, zustand) {
  if (!noetig) return 'Website: ausgelassen (nicht betroffen).';
  if (zustand === 'fehlt')
    return `Website: ausgelassen (website/ nicht vorhanden; auch ${WEBSITE_ABHAENGIGE_SKRIPTE.join(', ')}).`;
  if (zustand === 'unvorbereitet')
    return 'Website: nötig, aber nicht prüfbar (npm ci in website/).';
  return `Website: geprüft (${WEBSITE_BEFEHL}).`;
}

/**
 * Übersetzt die ausgewählten npm-Prüfungen in Aufrufe. Ohne `plan` (Vollprüfung) laufen
 * App- und Website-Prüfung; mit `plan` nur die betroffenen. `website` ist der Zustand
 * aus websiteZustand (Vorgabe 'fehlt': keine Website-Prüfung und keine website/-abhängigen
 * App-Prüfungen). Mit `korrigieren` (lokal)
 * behebt der Lint korrigierbare ESLint-Funde selbst; ohne (CI) wird nur geprüft.
 */
export function pruefungenPlanen(namen, { plan, npmPfad, korrigieren, website = 'fehlt' }) {
  const appNamen =
    website === 'fehlt'
      ? namen.filter((name) => !WEBSITE_ABHAENGIGE_SKRIPTE.includes(name))
      : namen;
  const app = appPruefungenPlanen(plan?.app === false ? [] : appNamen, {
    plan,
    npmPfad,
    korrigieren,
  });
  return [...app, ...(!plan || plan.website ? websitePruefung(website, npmPfad) : [])];
}

function appPruefungenPlanen(namen, { plan, npmPfad, korrigieren }) {
  const fix = korrigieren ? ['--fix'] : [];
  return namen.flatMap((name) => {
    if (plan) {
      if (name === 'pruefen:tests' && plan.tests === 'keine') return [];
      if ((name === 'pruefen:rust' || name === 'pruefen:rust-clippy') && !plan.rust) return [];
      if (name === 'pruefen:tests' && plan.tests === 'betroffen') {
        return [
          {
            name,
            befehl: process.execPath,
            args: [
              'scripts/pruefungen/ablauf/wegwerf-heimat.mjs',
              process.execPath,
              'node_modules/vitest/vitest.mjs',
              'related',
              '--run',
              ...plan.testDateien,
            ],
          },
        ];
      }
      if (name === 'pruefen:lint-voll' && plan.lint !== 'alle' && plan.lint.length < 100) {
        return plan.lint.length
          ? [
              {
                name,
                befehl: process.execPath,
                args: [
                  'node_modules/eslint/bin/eslint.js',
                  '--max-warnings',
                  '0',
                  '--no-warn-ignored',
                  ...fix,
                  ...plan.lint,
                ],
              },
            ]
          : [];
      }
    }
    const zusatz = name === 'pruefen:lint-voll' && fix.length ? ['--', ...fix] : [];
    return [{ name, befehl: process.execPath, args: [npmPfad, 'run', name, ...zusatz] }];
  });
}

const istHauptmodul = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (istHauptmodul) {
  // npm über Node starten: funktioniert auch unter Windows ohne .cmd-Shell-Aufruf.
  const npmPfad = process.env.npm_execpath;
  const vollstaendig = process.argv.slice(2).includes('--voll');
  const aufruf = vollstaendig ? 'vollpruefen' : 'pruefen';
  const protokollPfad = `.reports/${aufruf}/letzter-lauf.log`;
  const ausfuehrlich = process.argv.slice(2).includes('--ausfuehrlich');
  if (!npmPfad) {
    console.error('Bitte über npm run pruefen oder npm run vollpruefen starten.');
    process.exitCode = 1;
  } else {
    process.chdir(fileURLToPath(new URL('../../..', import.meta.url)));
    const { scripts } = JSON.parse(
      readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
    );
    const { kurzpruefungPlanen } = await import('./kurzpruefung.mjs');
    const plan = vollstaendig ? undefined : kurzpruefungPlanen();
    const website = websiteZustand();
    const websiteText = websiteUmfang(!plan || plan.website, website);
    const appUmfang = plan
      ? plan.app === false
        ? `Kurzprüfung gegen HEAD (staged, unstaged, ungetrackt): ${plan.dateien.length} geänderte Dateien.\n` +
          `${plan.grund}\nApp-Prüfungen (Tests, Lint, Rust, Typen, Projektprüfungen): ausgelassen.\n`
        : `Kurzprüfung gegen HEAD (staged, unstaged, ungetrackt): ${plan.dateien.length} geänderte Dateien.\n` +
          `${plan.grund}\nTests: ${plan.tests}; Lint: ${plan.lint === 'alle' || plan.lint.length >= 100 ? 'alle' : plan.lint.length + ' Dateien'}; Rust: ${plan.rust ? 'vollständig' : 'ausgelassen'}.\n` +
          'Typprüfung und übrige Projektprüfungen: vollständig.\n' +
          (plan.tests === 'betroffen'
            ? `Testauswahl: ${plan.testDateien.join(', ')}\nKeine zugeordneten Tests oder Analysefehler lassen den Lauf scheitern.`
            : '')
      : 'Vollprüfung: alle Prüfklassen und Dateien.';
    const umfang = `${appUmfang}\n${websiteText}`;
    console.log(umfang);
    const pruefungen = pruefungenPlanen(pruefskripteAuswaehlen(scripts, { voll: vollstaendig }), {
      plan,
      npmPfad,
      korrigieren: !process.env.CI,
      website,
    });
    if (pruefungen.length === 0) {
      console.error('Keine Prüfungen in package.json gefunden.');
      process.exitCode = 1;
    } else {
      try {
        process.exitCode = await pruefungenAusfuehren(pruefungen, protokollPfad, ausfuehrlich, {
          aufruf,
          umfang,
        });
      } catch (error) {
        console.error(`Prüflauf nicht abgeschlossen: ${error.message}`);
        if (!ausfuehrlich) {
          console.error(`Protokoll (sofern angelegt): ${protokollPfad}`);
        }
        process.exitCode = 1;
      }
    }
  }
}
