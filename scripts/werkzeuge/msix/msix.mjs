// Gemeinsamer Einstieg zum Bau und zur statischen Prüfung des unsignierten Store-Pakets.
import { execFileSync } from 'node:child_process';
import {
  constants,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXE, MANIFEST, paketinhalt } from './paketinhalt.mjs';
import { paketPruefen, sha256 } from './paketpruefung.mjs';

/**
 * Prüft ein unsigniertes MSIX gegen die angegebene Version und den ausgecheckten Stand.
 * Liefert Paketversion, Publisher und SHA-256 von Paket und EXE. Wirft bei Abweichungen.
 */
export function msixPruefen(paketpfad, version, wurzel = process.cwd()) {
  const soll = paketinhalt(wurzel, version);
  return {
    ...paketPruefen(paketpfad, soll),
    version: soll.version,
    publisher: soll.publisher,
  };
}

function stagingFuellen(staging, build, soll) {
  writeFileSync(join(staging, MANIFEST), soll.manifest);
  for (const [pfad, quelle] of soll.ressourcen) {
    const gebaut = readFileSync(join(build, pfad));
    if (!gebaut.equals(quelle)) throw new Error(`Bauressource weicht vom Quellstand ab: ${pfad}`);
    const ziel = join(staging, pfad);
    mkdirSync(dirname(ziel), { recursive: true });
    writeFileSync(ziel, gebaut);
  }
  for (const [pfad, bild] of soll.logos) {
    const ziel = join(staging, pfad);
    mkdirSync(dirname(ziel), { recursive: true });
    writeFileSync(ziel, bild);
  }
  const exe = readFileSync(join(build, EXE));
  writeFileSync(join(staging, EXE), exe);
  return sha256(exe);
}

function msixBauen(makeAppx, wurzel) {
  const { version } = JSON.parse(readFileSync(join(wurzel, 'package.json'), 'utf8'));
  const soll = paketinhalt(wurzel, version);
  const temporaer = mkdtempSync(join(tmpdir(), 'lexlata-msix-'));
  try {
    const staging = join(temporaer, 'staging');
    mkdirSync(staging);
    const build = join(wurzel, 'src-tauri', 'target', 'release');
    const exeSha256 = stagingFuellen(staging, build, soll);
    const paket = join(temporaer, soll.dateiname);
    execFileSync(makeAppx, ['pack', '/h', 'SHA256', '/d', staging, '/p', paket], {
      stdio: ['ignore', 2, 2],
    });
    const geprueft = paketPruefen(paket, soll);
    if (geprueft.exeSha256 !== exeSha256)
      throw new Error('Die Paket-EXE weicht von der NSIS-Bauquelle ab.');
    console.error(`MSIX ${soll.version}, SHA-256 ${geprueft.sha256}, EXE SHA-256 ${exeSha256}`);
    const ausgabe = join(build, 'msix-store', soll.dateiname);
    mkdirSync(dirname(ausgabe), { recursive: true });
    copyFileSync(paket, ausgabe, constants.COPYFILE_EXCL);
    return ausgabe;
  } finally {
    rmSync(temporaer, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [befehl, pfad, version, wurzel] = process.argv.slice(2);
  try {
    if (befehl === 'bauen' && pfad && !version) {
      console.log(msixBauen(resolve(pfad), process.cwd()));
    } else if (befehl === 'pruefen' && pfad && version) {
      console.log(JSON.stringify(msixPruefen(pfad, version, wurzel)));
    } else {
      throw new Error(
        'Aufruf: msix.mjs bauen <MakeAppx.exe> | pruefen <MSIX> <App-Version> [Projektwurzel]',
      );
    }
  } catch (fehler) {
    console.error(`MSIX: ${fehler.message}`);
    process.exitCode = 1;
  }
}
