import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import {
  pruefungenAusfuehren as ausfuehren,
  pruefskripteAuswaehlen,
  pruefungenPlanen,
  websiteUmfang,
} from './pruefen.mjs';

vi.mock('node:child_process', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:child_process')>();
  return { ...original, spawnSync: vi.fn(original.spawnSync) };
});

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return { ...original, existsSync: vi.fn(original.existsSync) };
});

let protokollOrdner: string;
let protokollPfad: string;
beforeEach(() => {
  protokollOrdner = mkdtempSync(join(tmpdir(), 'lexlata-pruefen-'));
  protokollPfad = join(protokollOrdner, 'letzter-lauf.log');
});
function pruefungenAusfuehren(pruefungen: Parameters<typeof ausfuehren>[0]) {
  return ausfuehren(pruefungen, protokollPfad);
}

afterEach(() => {
  rmSync(protokollOrdner, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe('Prüflauf', () => {
  it('führt im Gesamtlauf vollständig Lint aus und lässt den Hook-Lint aus', () => {
    expect(
      pruefskripteAuswaehlen({
        dev: 'vite',
        'pruefen:typen': 'tsc --noEmit',
        'pruefen:lint': 'node scripts/pruefungen/codequalitaet/lint-geaendert.mjs',
        'pruefen:lint-voll': 'eslint . --max-warnings 0',
        'pruefen:tests': 'vitest run',
      }),
    ).toEqual(['pruefen:typen', 'pruefen:lint-voll', 'pruefen:tests']);
  });

  it('lässt den BW-Browsertest in Kurz- und Vollprüfung aus', () => {
    const paket: { scripts: Record<string, string> } = JSON.parse(
      readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
    );
    const { scripts } = paket;
    expect(scripts['pruefen:bw-browser']).toBe('node scripts/pruefungen/ablauf/bw-browsertest.mjs');
    for (const voll of [false, true])
      expect(pruefskripteAuswaehlen(scripts, { voll })).not.toContain('pruefen:bw-browser');
  });

  it('nimmt vollpruefen-Skripte nur in die Vollprüfung auf, pruefen-Skripte in beide', () => {
    const scripts = {
      'pruefen:typen': 'tsc --noEmit',
      'vollpruefen:interface-namen':
        'node scripts/pruefungen/architektur/interfaces/interface-namen-pruefen.mjs',
      'pruefen:tests': 'vitest run',
    };
    expect(pruefskripteAuswaehlen(scripts)).toEqual(['pruefen:typen', 'pruefen:tests']);
    expect(pruefskripteAuswaehlen(scripts, { voll: true })).toEqual([
      'pruefen:typen',
      'vollpruefen:interface-namen',
      'pruefen:tests',
    ]);
  });

  it('führt die Ordnergrößenprüfung in Kurz- und Vollprüfung unabhängig vom Kurzprüfplan aus', () => {
    const { scripts } = JSON.parse(
      readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
    ) as { scripts: Record<string, string> };
    const plan = { tests: 'keine', rust: false, lint: [], testDateien: [] };
    for (const voll of [false, true]) {
      const namen = pruefskripteAuswaehlen(scripts, { voll });
      const geplant = pruefungenPlanen(namen, { plan, npmPfad: 'npm-cli.js', korrigieren: false });
      expect(geplant.filter(({ name }) => name === 'pruefen:ordnergroesse')).toEqual([
        {
          name: 'pruefen:ordnergroesse',
          befehl: process.execPath,
          args: ['npm-cli.js', 'run', 'pruefen:ordnergroesse'],
        },
      ]);
    }
  });

  describe('Website-Umfang', () => {
    const namen = ['pruefen:typen', 'pruefen:tests', 'pruefen:rust'];
    const basis = { npmPfad: 'npm-cli.js', korrigieren: false };
    const websiteSchritt = {
      name: 'website',
      befehl: process.execPath,
      args: ['npm-cli.js', '--prefix', 'website', 'run', 'pruefen'],
      wiederholung: 'npm --prefix website run pruefen',
    };
    const appPlan = { tests: 'alle', rust: true, lint: 'alle', testDateien: [], app: true };

    it('prüft bei reiner website/-Änderung nur die Website', () => {
      const plan = { ...appPlan, tests: 'keine', rust: false, lint: [], app: false, website: true };
      expect(pruefungenPlanen(namen, { ...basis, plan, website: 'bereit' })).toEqual([
        websiteSchritt,
      ]);
      expect(websiteUmfang(true, 'bereit')).toBe(
        'Website: geprüft (npm --prefix website run pruefen).',
      );
    });

    it('prüft bei gemeinsamen Dateien App und Website, bei reinen App-Dateien nur die App', () => {
      const beides = pruefungenPlanen(namen, {
        ...basis,
        plan: { ...appPlan, website: true },
        website: 'bereit',
      });
      expect(beides.map(({ name }) => name)).toEqual([...namen, 'website']);
      const nurApp = pruefungenPlanen(namen, {
        ...basis,
        plan: { ...appPlan, website: false },
        website: 'bereit',
      });
      expect(nurApp.map(({ name }) => name)).toEqual(namen);
      expect(websiteUmfang(false, 'bereit')).toBe('Website: ausgelassen (nicht betroffen).');
    });

    it('prüft in der Vollprüfung beides', () => {
      const geplant = pruefungenPlanen(namen, { ...basis, plan: undefined, website: 'bereit' });
      expect(geplant.map(({ name }) => name)).toEqual([...namen, 'website']);
    });

    it('lässt die Website ohne website/ mit Hinweis aus', () => {
      const geplant = pruefungenPlanen(namen, { ...basis, plan: undefined, website: 'fehlt' });
      expect(geplant.map(({ name }) => name)).toEqual(namen);
      expect(websiteUmfang(true, 'fehlt')).toBe(
        'Website: ausgelassen (website/ nicht vorhanden; auch pruefen:website-grenzen, pruefen:lockfile-website).',
      );
    });

    describe('website/-abhängige Paketskripte', () => {
      const mitWebsiteSkripten = [
        'pruefen:typen',
        'pruefen:lockfile-website',
        'pruefen:website-grenzen',
        'pruefen:tests',
      ];

      it.each([undefined, { ...appPlan, website: false }])(
        'plant sie ohne website/ nicht ein (Plan %o)',
        (plan) => {
          const geplant = pruefungenPlanen(mitWebsiteSkripten, {
            ...basis,
            plan,
            website: 'fehlt',
          });
          expect(geplant.map(({ name }) => name)).toEqual(['pruefen:typen', 'pruefen:tests']);
        },
      );

      it.each(['bereit', 'unvorbereitet'])(
        'plant sie bei vorhandenem website/ (%s) als App-Prüfung ein',
        (website) => {
          const geplant = pruefungenPlanen(mitWebsiteSkripten, {
            ...basis,
            plan: { ...appPlan, website: false },
            website,
          });
          expect(geplant.map(({ name }) => name)).toEqual(mitWebsiteSkripten);
        },
      );
    });

    it('scheitert ohne website/node_modules mit klarer Meldung', async () => {
      const [schritt] = pruefungenPlanen([], {
        ...basis,
        plan: undefined,
        website: 'unvorbereitet',
      });
      expect(schritt).toBeDefined();
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(await pruefungenAusfuehren([schritt!])).toBe(1);
      expect(fehler.mock.calls.flat().join('\n')).toContain('npm ci');
      expect(log).toHaveBeenCalledWith('Erneut ausführen: npm --prefix website run pruefen');
    });
  });

  it('führt nach einer fehlgeschlagenen Prüfung die nächste aus und bleibt erfolglos', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const status = await pruefungenAusfuehren([
      { name: 'Fehler', befehl: process.execPath, args: ['-e', 'process.exit(2)'] },
      { name: 'Danach', befehl: process.execPath, args: ['-e', 'process.exit(0)'] },
    ]);
    expect(status).toBe(1);
    expect(log).toHaveBeenCalledWith('1 von 2 Prüfungen fehlgeschlagen.');
    expect(log).toHaveBeenCalledWith(`Vollständiges Protokoll: ${protokollPfad}`);
    expect(readFileSync(protokollPfad, 'utf8')).toContain('Prüfung: Danach');
  });

  it('setzt den Lauf auch nach einem Startfehler fort und meldet diesen', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      await pruefungenAusfuehren([
        { name: 'Startfehler', befehl: './nicht-vorhandenes-pruefprogramm', args: [] },
        { name: 'Danach', befehl: process.execPath, args: ['-e', 'process.exit(0)'] },
      ]),
    ).toBe(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Startfehler:'));
    expect(log).toHaveBeenCalledWith('1 von 2 Prüfungen fehlgeschlagen.');
  });

  it('meldet Erfolg, wenn alle Prüfungen erfolgreich waren', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(
      await pruefungenAusfuehren([
        { name: 'Erfolg', befehl: process.execPath, args: ['-e', 'process.exit(0)'] },
      ]),
    ).toBe(0);
    expect(log.mock.calls).toEqual([['1 Prüfung erfolgreich.']]);
  });
  it('protokolliert beide Ausgabekanäle, ersetzt alte Inhalte und zeigt nur Fehlerdiagnosen', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    writeFileSync(protokollPfad, 'Alter Lauf');
    expect(
      await pruefungenAusfuehren([
        { name: 'Grün', befehl: process.execPath, args: ['-e', 'console.log("Erfolgsdetail")'] },
        {
          name: 'Rot',
          befehl: process.execPath,
          args: [
            '-e',
            'console.log("Diagnose stdout"); console.error("Diagnose stderr"); process.exit(1)',
          ],
        },
      ]),
    ).toBe(1);
    const protokoll = readFileSync(protokollPfad, 'utf8');
    expect(protokoll).not.toContain('Alter Lauf');
    expect(protokoll).toContain('Erfolgsdetail');
    expect(protokoll).toContain('Diagnose stdout');
    expect(protokoll).toContain('Diagnose stderr');
    expect(protokoll).toContain('1 von 2 Prüfungen fehlgeschlagen.');
    expect(error.mock.calls.flat().join('\n')).toContain('Prüfung: Rot');
    expect(error.mock.calls.flat().join('\n')).toContain('Diagnose stdout');
    expect(error.mock.calls.flat().join('\n')).toContain('Diagnose stderr');
    expect(error.mock.calls.flat().join('\n')).not.toContain('Erfolgsdetail');
    expect(log.mock.calls.flat().join('\n')).not.toContain('Erfolgsdetail');
  });

  it('zeigt Warnzeilen erfolgreicher Prüfungen genau einmal und ordnet sie richtig zu', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      await pruefungenAusfuehren([
        {
          name: 'Gelb',
          befehl: process.execPath,
          args: [
            '-e',
            'console.log("WARNUNG: erste\\nDetail\\n  WARNUNG: eingerückt"); ' +
              'console.error("WARNUNG: zweite"); process.stdout.write("WARNUNG: letzte")',
          ],
        },
        {
          name: 'Rot',
          befehl: process.execPath,
          args: ['-e', 'console.log("WARNUNG: im Fehler"); process.exit(1)'],
        },
        {
          name: 'Grün',
          befehl: process.execPath,
          args: ['-e', 'process.stdout.write("Erfolgsdetail\\r\\nWARNUNG: danach\\r\\n")'],
        },
      ]),
    ).toBe(1);
    expect(log.mock.calls).toEqual([
      ['WARNUNG: erste'],
      ['WARNUNG: zweite'],
      ['WARNUNG: letzte'],
      ['Erneut ausführen: npm run Rot'],
      ['WARNUNG: danach'],
      ['1 von 3 Prüfungen fehlgeschlagen.'],
      [`Vollständiges Protokoll: ${protokollPfad}`],
    ]);
    const fehlerausgabe = error.mock.calls.flat().join('\n');
    expect(fehlerausgabe.match(/WARNUNG: im Fehler/g)).toHaveLength(1);
    expect(fehlerausgabe).not.toContain('WARNUNG: erste');
    const protokoll = readFileSync(protokollPfad, 'utf8');
    for (const zeile of ['erste', 'zweite', 'letzte', 'im Fehler', 'danach']) {
      expect(protokoll).toContain(`WARNUNG: ${zeile}`);
    }
  });

  it('meldet einen Signalabbruch und setzt die übrigen Prüfungen fort', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(spawnSync).mockReturnValueOnce({
      pid: 1,
      output: [],
      stdout: null,
      stderr: null,
      status: null,
      signal: 'SIGTERM',
    });
    expect(
      await pruefungenAusfuehren([
        { name: 'Abbruch', befehl: process.execPath, args: [] },
        { name: 'Danach', befehl: process.execPath, args: ['-e', 'process.exit(0)'] },
      ]),
    ).toBe(1);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('Abgebrochen durch Signal: SIGTERM'),
    );
    expect(log).toHaveBeenCalledWith('1 von 2 Prüfungen fehlgeschlagen.');
  });

  it('hinterlässt bei unerwartetem Abbruch kein abschließendes Gesamtergebnis', async () => {
    vi.mocked(spawnSync).mockImplementationOnce(() => {
      throw new Error('Unterbrochen');
    });
    await expect(
      pruefungenAusfuehren([{ name: 'Abbruch', befehl: process.execPath, args: [] }]),
    ).rejects.toThrow('Unterbrochen');
    const protokoll = readFileSync(protokollPfad, 'utf8');
    expect(protokoll).toContain('Prüflauf läuft:');
    expect(protokoll).toContain('Prüfung: Abbruch');
    expect(protokoll).not.toContain('Prüfergebnis:');
  });

  it('vererbt im ausführlichen Modus die Terminalkanäle direkt', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.mocked(spawnSync).mockReturnValueOnce({
      pid: 1,
      output: [],
      stdout: null,
      stderr: null,
      status: 0,
      signal: null,
    });
    await ausfuehren(
      [{ name: 'Terminal', befehl: process.execPath, args: [] }],
      protokollPfad,
      true,
    );
    expect(spawnSync).toHaveBeenCalledWith(
      process.execPath,
      [],
      expect.objectContaining({ stdio: 'inherit' }),
    );
  });

  it('nennt Wiederholungsbefehle bei Fehlern und erklärt das Protokoll im Kopf', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await pruefungenAusfuehren([
      { name: 'pruefen:typen', befehl: process.execPath, args: ['-e', 'process.exit(1)'] },
    ]);
    expect(log).toHaveBeenCalledWith('Erneut ausführen: npm run pruefen:typen');
    const protokoll = readFileSync(protokollPfad, 'utf8');
    expect(protokoll).toContain('Aufruf: npm run pruefen');
    expect(protokoll).toContain('Bei fehlender Abschlusszeile ist der Lauf unvollständig.');
    expect(protokoll).toContain('Gezielt den Abschnitt der fehlgeschlagenen Prüfung lesen');
    expect(protokoll).toContain('Erneut ausführen: npm run pruefen:typen');
  });

  it('verarbeitet auch große Ausgaben ohne Pufferlimit', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(
      await pruefungenAusfuehren([
        {
          name: 'Groß',
          befehl: process.execPath,
          args: ['-e', 'require("node:fs").writeSync(1, "x".repeat(2 * 1024 * 1024))'],
        },
      ]),
    ).toBe(0);
    expect(readFileSync(protokollPfad).length).toBeGreaterThan(2 * 1024 * 1024);
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe('Rust-Umgebung', () => {
  const pfadSchluessel =
    Object.keys(process.env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
  async function pruefumgebung(name = 'pruefen:rust') {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.mocked(spawnSync).mockImplementationOnce(() => ({
      pid: 1,
      output: [],
      stdout: null,
      stderr: null,
      status: 0,
      signal: null,
    }));
    await pruefungenAusfuehren([{ name, befehl: process.execPath, args: [] }]);
    return vi.mocked(spawnSync).mock.lastCall![2]!.env!;
  }

  function containerInstallation() {
    vi.stubEnv('CARGO_HOME', undefined);
    vi.stubEnv('RUSTUP_HOME', undefined);
    vi.mocked(existsSync).mockImplementation((pfad) =>
      ['/usr/local/cargo/bin/cargo', '/usr/local/rustup/settings.toml'].includes(String(pfad)),
    );
  }

  it.skipIf(process.platform !== 'linux').each(['pruefen:rust', 'pruefen:rust-clippy'])(
    '%s findet die Container-Toolchain und Caches ohne Shell-Profil',
    async (name) => {
      containerInstallation();
      vi.stubEnv(pfadSchluessel, '/usr/bin');
      const env = await pruefumgebung(name);
      expect(env[pfadSchluessel]).toBe(`/usr/local/cargo/bin${delimiter}/usr/bin`);
      expect(env.CARGO_HOME).toBe('/usr/local/cargo');
      expect(env.RUSTUP_HOME).toBe('/usr/local/rustup');
    },
  );

  it.skipIf(process.platform !== 'linux')(
    'ergänzt die Container-Homes auch wenn cargo bereits im Suchpfad liegt',
    async () => {
      containerInstallation();
      vi.stubEnv(pfadSchluessel, '/usr/local/cargo/bin');
      const env = await pruefumgebung();
      expect(env[pfadSchluessel]).toBe('/usr/local/cargo/bin');
      expect(env.CARGO_HOME).toBe('/usr/local/cargo');
      expect(env.RUSTUP_HOME).toBe('/usr/local/rustup');
    },
  );

  it('erhält ausdrücklich gesetzte Homes', async () => {
    containerInstallation();
    vi.stubEnv(pfadSchluessel, '/usr/local/cargo/bin');
    vi.stubEnv('CARGO_HOME', '/eigener/cargo');
    vi.stubEnv('RUSTUP_HOME', '/eigener/rustup');
    const env = await pruefumgebung();
    expect(env.CARGO_HOME).toBe('/eigener/cargo');
    expect(env.RUSTUP_HOME).toBe('/eigener/rustup');
  });

  it('weist einer Installation im Benutzerverzeichnis keine Container-Homes zu', async () => {
    containerInstallation();
    vi.stubEnv(pfadSchluessel, '/usr/bin');
    const cargo = join(
      homedir(),
      '.cargo',
      'bin',
      process.platform === 'win32' ? 'cargo.exe' : 'cargo',
    );
    vi.mocked(existsSync).mockImplementation((pfad) => String(pfad) === cargo);
    const env = await pruefumgebung();
    expect(env[pfadSchluessel]).toBe(`${join(homedir(), '.cargo', 'bin')}${delimiter}/usr/bin`);
    expect(env.CARGO_HOME).toBeUndefined();
    expect(env.RUSTUP_HOME).toBeUndefined();
  });

  it('lässt die Umgebung anderer Prüfungen unverändert', async () => {
    containerInstallation();
    vi.stubEnv(pfadSchluessel, '/usr/bin');
    expect(await pruefumgebung('pruefen:typen')).toBe(process.env);
  });
});

describe('Korrektur im Prüflauf', () => {
  const kurz = { tests: 'keine', rust: false, lint: ['src/a.ts'], testDateien: [] };

  it('lässt ESLint lokal korrigieren, in der Kurzprüfung und im vollständigen Lint', () => {
    const [kurzLint] = pruefungenPlanen(['pruefen:lint-voll'], {
      plan: kurz,
      npmPfad: 'npm-cli.js',
      korrigieren: true,
    });
    expect(kurzLint.args).toContain('--fix');
    const [vollLint] = pruefungenPlanen(['pruefen:lint-voll'], {
      plan: undefined,
      npmPfad: 'npm-cli.js',
      korrigieren: true,
    });
    expect(vollLint.args).toEqual(['npm-cli.js', 'run', 'pruefen:lint-voll', '--', '--fix']);
  });

  it('prüft in der CI nur und korrigiert nichts', () => {
    const aufrufe = [
      ...pruefungenPlanen(['pruefen:lint-voll'], {
        plan: kurz,
        npmPfad: 'npm-cli.js',
        korrigieren: false,
      }),
      ...pruefungenPlanen(['pruefen:lint-voll', 'pruefen:typen'], {
        plan: undefined,
        npmPfad: 'npm-cli.js',
        korrigieren: false,
      }),
    ];
    expect(aufrufe.flatMap((aufruf) => aufruf.args)).not.toContain('--fix');
  });

  it('formatiert vor allen anderen Prüfungen und korrigiert den Lint direkt danach', () => {
    const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pruefskripteAuswaehlen(scripts, { voll: true }).slice(0, 2)).toEqual([
      'pruefen:format',
      'pruefen:lint-voll',
    ]);
  });
});
