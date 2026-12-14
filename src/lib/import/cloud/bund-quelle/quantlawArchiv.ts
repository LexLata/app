// Lebenszyklus und Dateivertrag des QuantLaw-Archivs (Branch `data` von
// QuantLaw/gesetze-im-internet): flacher Checkout genau eines Commits in einem temporären
// Verzeichnis, Bestätigung des Archivierungsbeginns und sicheres Lesen regulärer Dateien.
// Keine fachliche Auswertung; keine fremde Skriptausführung, keine Zugangsdaten.
import { execFile } from 'node:child_process';
import { lstat, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { devNull, tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { promisify } from 'node:util';

/** Öffentliches Archiv; nur Tests übergeben ein lokales Fixture-Repository. */
const QUANTLAW_ARCHIV_URL = 'https://github.com/QuantLaw/gesetze-im-internet.git';
const QUANTLAW_BRANCH = 'data';
/** Höchstes zulässiges Alter des Archivierungsbeginns gegenüber der tatsächlichen Laufzeit. */
const QUANTLAW_MAX_ARCHIVALTER_MS = 72 * 60 * 60 * 1000;
const GIT_TIMEOUT_MS = 30 * 60 * 1000;
const MAX_DATEIGROESSE = 64 * 1024 * 1024;

export type QuantlawArchivfehlerArt =
  'git' | 'archiv' | 'zeit' | 'fehlt' | 'mehrdeutig' | 'unsicher' | 'groesse';

/** Quellenfehler des Archivs; die Meldung enthält keine Quelltexte oder Zugangsdaten. */
export class QuantlawArchivfehler extends Error {
  constructor(
    readonly art: QuantlawArchivfehlerArt,
    meldung: string,
    optionen?: ErrorOptions,
  ) {
    super(meldung, optionen);
  }
}

export interface QuantlawCommit {
  commit: string;
  /** `%aI`: Autordatum in lokaler Darstellung mit Offset. */
  autordatum: string;
  /** `%cI`: Committerdatum in lokaler Darstellung mit Offset. */
  committerdatum: string;
  nachricht: string;
}

const LOKALZEIT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/u;
const ISO_MIT_OFFSET = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:Z|[+-]\d{2}:\d{2})$/u;

function zeitfehler(meldung: string): never {
  throw new QuantlawArchivfehler('zeit', `Archivierungsbeginn nicht bestätigt: ${meldung}`);
}

/** Bestätigt den Archivierungsbeginn: letzter Protokolleintrag von `log.md`, Commit-Nachricht
 * `scrape <Zeit>` und lokale Darstellung des Autordatums müssen übereinstimmen; der Offset des
 * Commits liefert die UTC-Zeit. Committerdatum nicht vor dem Autordatum und nicht in der
 * Zukunft; Archivierungsbeginn nicht in der Zukunft und höchstens 72 Stunden alt. */
export function bestaetigeArchivierungsbeginn(
  protokoll: string,
  { autordatum, committerdatum, nachricht }: QuantlawCommit,
  jetzt: Date,
): Date {
  const zeilen = protokoll.split(/\r?\n/u).filter((zeile) => zeile.trim() !== '');
  const letzte = zeilen.at(-1) ?? '';
  const eintrag = /^- (\S+)$/u.exec(letzte)?.[1];
  if (!eintrag || !LOKALZEIT.test(eintrag)) zeitfehler('Protokolleintrag fehlt oder ist ungültig.');
  if (nachricht.trim() !== `scrape ${eintrag}`)
    zeitfehler('Commit-Nachricht passt nicht zum Protokoll.');
  const autor = ISO_MIT_OFFSET.exec(autordatum);
  if (!autor || autor[1] !== eintrag) zeitfehler('Autordatum passt nicht zum Protokoll.');
  const beginn = new Date(autordatum);
  const committer = new Date(committerdatum);
  if (!Number.isFinite(beginn.getTime()) || !ISO_MIT_OFFSET.test(committerdatum))
    zeitfehler('Commit-Zeitangaben sind ungültig.');
  if (!(committer >= beginn) || committer > jetzt)
    zeitfehler('Committerdatum ist unplausibel oder liegt in der Zukunft.');
  if (beginn > jetzt) zeitfehler('Archivierungsbeginn liegt in der Zukunft.');
  if (jetzt.getTime() - beginn.getTime() > QUANTLAW_MAX_ARCHIVALTER_MS)
    zeitfehler('Archivstand ist älter als 72 Stunden.');
  return beginn;
}

/** Kontrollierte Git-Umgebung: keine System-/Nutzerkonfiguration, keine Hooks, keine
 * Eingabeaufforderung und keine geerbten Zugangsdaten oder Tokens. */
function gitUmgebung(home: string): NodeJS.ProcessEnv {
  const { PATH, SystemRoot, SYSTEMROOT } = process.env;
  return {
    PATH,
    ...(SystemRoot !== undefined && { SystemRoot }),
    ...(SYSTEMROOT !== undefined && { SYSTEMROOT }),
    HOME: home,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: devNull,
    GIT_TERMINAL_PROMPT: '0',
    GIT_LFS_SKIP_SMUDGE: '1',
    LC_ALL: 'C',
  };
}

async function git(args: string[], home: string, signal?: AbortSignal) {
  const { stdout } = await promisify(execFile)(
    'git',
    ['-c', `core.hooksPath=${devNull}`, '-c', 'core.fsmonitor=false', ...args],
    { env: gitUmgebung(home), timeout: GIT_TIMEOUT_MS, maxBuffer: 1024 * 1024, signal },
  );
  return stdout;
}

/** Liest eine reguläre Datei (kein Symlink) unterhalb des Datenverzeichnisses. */
async function liesRegulaereDatei(datenordner: string, pfad: string) {
  const info = await lstat(pfad).catch(() => undefined);
  if (!info) throw new QuantlawArchivfehler('fehlt', 'Archivdatei fehlt.');
  if (!info.isFile()) throw new QuantlawArchivfehler('unsicher', 'Archivdatei ist nicht regulär.');
  if (info.size > MAX_DATEIGROESSE)
    throw new QuantlawArchivfehler('groesse', 'Archivdatei überschreitet die Größengrenze.');
  if (!(await realpath(pfad)).startsWith(datenordner + sep))
    throw new QuantlawArchivfehler('unsicher', 'Archivpfad verlässt das Datenverzeichnis.');
  return readFile(pfad, 'utf8');
}

async function pruefeVerzeichnis(pfad: string, fehlend: QuantlawArchivfehlerArt) {
  const info = await lstat(pfad).catch(() => undefined);
  if (!info) throw new QuantlawArchivfehler(fehlend, 'Archivverzeichnis fehlt.');
  if (!info.isDirectory())
    throw new QuantlawArchivfehler('unsicher', 'Archivverzeichnis ist kein reguläres Verzeichnis.');
}

export interface QuantlawArchiv {
  commit: string;
  archivierungsbeginn: Date;
  /** Inhalt von `data/toc.xml`. */
  toc: string;
  /** Abrufkennungen aus `data/not_found.txt`. */
  nichtGefunden: ReadonlySet<string>;
  /** Genau eine reguläre XML-Datei in `data/items/<Abrufkennung>/` samt Dateinamen; sonst
   * QuantlawArchivfehler (`fehlt`, `mehrdeutig`, `unsicher`). Die Kennung muss geprüft sein. */
  liesOriginal: (abrufkennung: string) => Promise<{ dateiname: string; xml: string }>;
  /** Entfernt das temporäre Verzeichnis; mehrfacher Aufruf ist zulässig. */
  schliessen: () => Promise<void>;
}

interface Archivauftrag {
  jetzt: () => Date;
  signal?: AbortSignal;
  /** Nur für Tests; im Betrieb stets das öffentliche Archiv. */
  url?: string;
}

/** Stellt den aktuellen Archivstand genau einmal bereit und bestätigt ihn. Quellenfehler als
 * QuantlawArchivfehler; Benutzerabbruch wirft den Abbruchgrund. Temporäre Dateien werden bei
 * jedem Fehler entfernt; nach Erfolg entfernt `schliessen` sie. */
export async function oeffneQuantlawArchiv({
  jetzt,
  signal,
  url = QUANTLAW_ARCHIV_URL,
}: Archivauftrag): Promise<QuantlawArchiv> {
  signal?.throwIfAborted();
  const basis = await mkdtemp(join(tmpdir(), 'lexlata-quantlaw-'));
  const schliessen = () => rm(basis, { recursive: true, force: true });
  try {
    const ziel = join(basis, 'archiv');
    let commit: QuantlawCommit;
    try {
      // prettier-ignore
      await git(['clone', '--depth', '1', '--single-branch', '--branch', QUANTLAW_BRANCH, '--no-tags', '--template=', '--quiet', '--', url, ziel], basis, signal);
      const [hash = '', autordatum = '', committerdatum = '', nachricht = ''] = (
        await git(['-C', ziel, 'log', '-1', '--format=%H%n%aI%n%cI%n%s'], basis, signal)
      ).split('\n');
      commit = { commit: hash, autordatum, committerdatum, nachricht };
    } catch (fehler) {
      signal?.throwIfAborted();
      throw new QuantlawArchivfehler('git', 'Archiv konnte nicht bereitgestellt werden.', {
        cause: fehler,
      });
    }
    signal?.throwIfAborted();
    if (!/^[0-9a-f]{40}$/u.test(commit.commit))
      throw new QuantlawArchivfehler('git', 'Archivcommit ist ungültig.');
    await pruefeVerzeichnis(join(ziel, 'data'), 'archiv');
    const datenordner = await realpath(join(ziel, 'data'));
    const datei = (name: string) =>
      liesRegulaereDatei(datenordner, join(datenordner, name)).catch((fehler: unknown) => {
        if (fehler instanceof QuantlawArchivfehler && fehler.art === 'fehlt')
          throw new QuantlawArchivfehler('archiv', `Archivdatei ${name} fehlt.`);
        throw fehler;
      });
    const archivierungsbeginn = bestaetigeArchivierungsbeginn(
      await datei('log.md'),
      commit,
      jetzt(),
    );
    const [toc, nichtGefunden] = await Promise.all([datei('toc.xml'), datei('not_found.txt')]);
    await pruefeVerzeichnis(join(datenordner, 'items'), 'archiv');
    return {
      commit: commit.commit,
      archivierungsbeginn,
      toc,
      nichtGefunden: new Set(
        nichtGefunden
          .split(/\r?\n/u)
          .map((zeile) => zeile.trim().toLowerCase())
          .filter(Boolean),
      ),
      liesOriginal: async (abrufkennung) => {
        const ordner = join(datenordner, 'items', abrufkennung);
        await pruefeVerzeichnis(ordner, 'fehlt');
        const kandidaten = (await readdir(ordner, { withFileTypes: true })).filter(({ name }) =>
          name.toLowerCase().endsWith('.xml'),
        );
        if (kandidaten.some((eintrag) => !eintrag.isFile()))
          throw new QuantlawArchivfehler('unsicher', 'Original ist keine reguläre Datei.');
        const [einzige, ...weitere] = kandidaten;
        if (!einzige) throw new QuantlawArchivfehler('fehlt', 'Original fehlt im Archiv.');
        if (weitere.length)
          throw new QuantlawArchivfehler('mehrdeutig', 'Original ist mehrdeutig.');
        return {
          dateiname: einzige.name,
          xml: await liesRegulaereDatei(datenordner, join(ordner, einzige.name)),
        };
      },
      schliessen,
    };
  } catch (fehler) {
    await schliessen();
    throw fehler;
  }
}
