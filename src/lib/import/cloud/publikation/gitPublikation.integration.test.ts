// Prüft Veröffentlichung, Freigabe und Konkurrenz mit ausschließlich temporären Git-Repositorys.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { strToU8, zipSync } from 'fflate';
import { afterEach, expect, it, vi } from 'vitest';
import { IMPORTINDEX_KATEGORIEN } from '@/lib/domain/gesetz/normgeber';
import { aktualisiereCloudBund } from '@/lib/import/cloud/cloudBundLauf';
import { beginneCloudErgebnisliste } from '@/lib/import/cloud/cloudLaufbericht';
import { fuehreCloudWorkflowAus } from '@/lib/import/cloud/cloudWorkflow';
import { veroeffentlicheCloudPublikationssatz } from './gitPublikation';
import { pruefeCloudPruefbranchFreigabe } from './gitPrueffreigabe';
import { bereiteCloudPublikationssatzVor } from './publikationssatz';
import { schreibeDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { bundIndexquelle } from '@/test/import/bundTocAttrappe';

/** Bundesläufe tragen stets einen Herkunftsnachweis; hier die amtliche Datenquelle. */
const herkunft = (normgeber: string) =>
  normgeber === 'de-bund'
    ? { herkunft: { datenquelle: 'gesetze-im-internet' as const, status: 'ausgewaehlt' as const } }
    : {};

// Die bisherigen Fälle prüfen die Schalterstellung „Landesrecht aktiv“; einzelne Fälle schalten es ab.
const landesrecht = vi.hoisted(() => ({ landesrechtAktiv: true }));
vi.mock('@/lib/import/cloud/cloudKonfiguration', async (importiere) => {
  const original = await importiere<typeof import('@/lib/import/cloud/cloudKonfiguration')>();
  const konfiguration = () => ({ ...original.CLOUD_KONFIGURATION, ...landesrecht });
  return {
    ...original,
    // Ausdrücklich gewählte Originalquelle für den Bund; der Standard QuantLaw hat eigene Tests.
    CLOUD_KONFIGURATION: {
      ...original.CLOUD_KONFIGURATION,
      datenquellen: {
        ...original.CLOUD_KONFIGURATION.datenquellen,
        'de-bund': 'gesetze-im-internet',
      },
    },
    aktiveCloudNormgeber: () => original.aktiveCloudNormgeber(konfiguration()),
    vorgeseheneNormgeber: (workflow: 'gesetze' | 'importindizes', nurBund?: boolean) =>
      original.vorgeseheneNormgeber(workflow, nurBund, konfiguration()),
    cloudKonfigurationsauskunft: (workflow: 'gesetze' | 'importindizes', nurBund?: boolean) =>
      original.cloudKonfigurationsauskunft(workflow, nurBund, konfiguration()),
  };
});
afterEach(() => {
  landesrecht.landesrechtAktiv = true;
});

// Echte Git-Prozesse brauchen unter Last des Gesamtlaufs länger; reine Abbruchgrenze.
vi.setConfig({ testTimeout: 30_000 });

const gitGrenze = vi.hoisted((): { vorPush?: () => Promise<void>; datenrepo?: string } => ({}));
const { bestandslesungen } = vi.hoisted(() => ({ bestandslesungen: new Array<string>() }));
vi.mock('@/lib/import/cloud/cloudBestand', async (importiere) => {
  const original = await importiere<typeof import('@/lib/import/cloud/cloudBestand')>();
  return {
    ...original,
    liesDatenbankbestand: (...args: Parameters<typeof original.liesDatenbankbestand>) => {
      bestandslesungen.push(args[0].bestand);
      return original.liesDatenbankbestand(...args);
    },
  };
});
const browserstarts = vi.hoisted(() => ({ anzahl: 0 }));
vi.mock('playwright', () => ({
  chromium: {
    launch: async () => {
      browserstarts.anzahl += 1;
      throw new Error('Lokaler Browserausfall');
    },
  },
}));

vi.mock('node:child_process', async (importiere) => {
  const original = await importiere<typeof import('node:child_process')>();
  const { promisify } = await import('node:util');
  return {
    ...original,
    execFile: Object.assign(original.execFile.bind(null), {
      [promisify.custom]: async (
        datei: string,
        args: string[],
        optionen: { cwd: string; env: NodeJS.ProcessEnv },
      ) => {
        if (datei === 'git' && args.includes('push') && args.includes('--no-follow-tags')) {
          const vorPush = gitGrenze.vorPush;
          delete gitGrenze.vorPush;
          await vorPush?.();
        }
        if (datei === 'git' && args.includes('protocol.https.allow=always')) {
          const { datenrepo } = gitGrenze;
          if (!datenrepo) throw new Error('GitHub ist in diesem Test nicht erreichbar.');
          if (args.includes('clone')) {
            expect(args).toContain('https://github.com/LexLata/gesetze.git');
            expect(optionen.env.GIT_CONFIG_KEY_0).toBe(
              'http.https://github.com/LexLata/gesetze.git.extraHeader',
            );
            expect(optionen.env.GIT_CONFIG_VALUE_0).toBe(
              `Authorization: Basic ${Buffer.from('x-access-token:lokales-fixture').toString('base64')}`,
            );
          }
          args = args.map((arg) =>
            arg === 'https://github.com/LexLata/gesetze.git'
              ? datenrepo
              : arg === 'protocol.https.allow=always'
                ? 'protocol.file.allow=always'
                : arg,
          );
        }
        return promisify(original.execFile)(datei, args, optionen);
      },
    }),
  };
});

const ordner: string[] = [];
const indexdatei = 'datenbankindex.xml';
const anfang = new Date('2026-01-01T10:00:00Z');
const abruf = new Date('2026-01-02T10:00:00Z');
const alt = { letzteNeuerung: anfang, quellabrufzeit: anfang };
const neu = { letzteNeuerung: abruf, quellabrufzeit: abruf };
const grundbestand = (inhalt: string) =>
  `<grundbestand version="1"><infos><geaendert>2026-01-01T10:00:00Z</geaendert></infos><inhalt>${inhalt}</inhalt></grundbestand>`;
const ursprung = {
  verarbeitungszeit: anfang,
  gesetze: [{ normgeber: 'de-bund' as const, kurztitel: 'BauGB', ...alt }],
  importindizes: IMPORTINDEX_KATEGORIEN.map((normgeber) => ({ normgeber, ...alt })),
};
type Bestand = typeof ursprung;
type Workflow = 'gesetze' | 'importindizes';

async function schreibe(pfad: string, text: string) {
  await mkdir(dirname(pfad), { recursive: true });
  await writeFile(pfad, text);
}

async function git(cwd: string, ...argumente: string[]) {
  const { stdout } = await promisify(execFile)(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...argumente],
    { cwd },
  );
  return stdout.trim();
}

function importindex(normgeber: string, geaendert = false) {
  const n = (geaendert ? abruf : anfang).toISOString().replace('.000Z', 'Z');
  return `<importindex version="1"><infos><normgeber>${normgeber}</normgeber><letzteNeuerung>${n}</letzteNeuerung><datenquelle name="Quelle"/></infos><inhalt><gesetz><kurztitel>${geaendert ? 'Neu' : 'Alt'}</kurztitel><langtitel>Beispiel</langtitel><abrufkennung>x</abrufkennung></gesetz></inhalt></importindex>`;
}

async function setup() {
  const basis = await mkdtemp(join(tmpdir(), 'lexlata-git-publikation-'));
  ordner.push(basis);
  const datenrepo = join(basis, 'daten.git');
  const bestand = join(basis, 'bestand');
  await git(basis, 'init', '--bare', '--initial-branch=main', datenrepo);
  await git(basis, 'init', '--initial-branch=main', bestand);
  await schreibe(
    join(bestand, 'grundbestand.xml'),
    grundbestand('<de-bund><gesetz>BauGB</gesetz></de-bund>'),
  );
  await schreibe(join(bestand, indexdatei), schreibeDatenbankindex(ursprung, abruf));
  await schreibe(
    join(bestand, 'de-bund/BauGB.xml'),
    '<gesetz version="1"><infos><kurztitel>BauGB</kurztitel><normgeber>de-bund</normgeber><letzteNeuerung>2026-01-01T10:00:00Z</letzteNeuerung></infos><inhalt/></gesetz>\n',
  );
  for (const normgeber of IMPORTINDEX_KATEGORIEN)
    await schreibe(join(bestand, `importindizes/${normgeber}.xml`), importindex(normgeber));
  await git(bestand, 'add', '--all');
  await git(bestand, 'commit', '-m', 'Gemeinsamer Ausgangsbestand');
  await git(bestand, 'remote', 'add', 'origin', datenrepo);
  await git(bestand, 'push', 'origin', 'main');
  return { basis, datenrepo, bestand, repository: process.cwd() };
}

afterEach(async () => {
  delete gitGrenze.vorPush;
  delete gitGrenze.datenrepo;
  await Promise.all(ordner.splice(0).map((pfad) => rm(pfad, { recursive: true, force: true })));
});

async function stagingGesetz(
  ziel: string,
  normgeber: (typeof IMPORTINDEX_KATEGORIEN)[number],
  stagingindex: Bestand,
) {
  const gesetz = stagingindex.gesetze.find((eintrag) => eintrag.normgeber === normgeber);
  const datei = 'de-bund/BauGB.xml';
  if (gesetz) {
    Object.assign(gesetz, neu);
    await schreibe(
      join(ziel, datei),
      '<gesetz version="1"><infos><kurztitel>BauGB</kurztitel><langtitel>Geändert</langtitel><normgeber>de-bund</normgeber><letzteNeuerung>2026-01-02T10:00:00Z</letzteNeuerung></infos><inhalt/></gesetz>',
    );
  }
  await schreibe(join(ziel, indexdatei), schreibeDatenbankindex(stagingindex, abruf));
  return gesetz
    ? [
        {
          art: 'geaendert' as const,
          normgeber: 'de-bund' as const,
          kurztitel: gesetz.kurztitel,
          alt: { ...alt, stichtag: undefined },
          neu: { ...neu, stichtag: undefined },
          datei,
        },
      ]
    : [];
}

async function vorbereiten(
  auftrag: Awaited<ReturnType<typeof setup>>,
  workflow: Workflow,
  versuch: string,
  basisindex: Bestand = ursprung,
) {
  const basiscommit = await git(auftrag.bestand, 'rev-parse', 'HEAD');
  const ausgabe = join(auftrag.basis, `ausgabe-${versuch}`);
  const staging = {
    'de-bund': join(ausgabe, 'bund'),
    'de-bw': join(ausgabe, 'bw'),
    eu: join(ausgabe, 'eu'),
  };
  const konfig = {
    ...auftrag,
    workflow,
    staging,
    basiscommit,
    release: 'v0.1.2',
    laufkennung: 'fixture',
    versuch,
  };
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    const bericht = beginneCloudErgebnisliste({ ...konfig, normgeber });
    const ziel = staging[normgeber];
    const stagingindex = structuredClone(basisindex);
    if (workflow === 'gesetze') {
      const ergebnisse = await stagingGesetz(ziel, normgeber, stagingindex);
      await bericht(auftrag.bestand, ziel, { ergebnisse, ...herkunft(normgeber) });
      continue;
    }
    const auffaellig = normgeber === 'eu';
    stagingindex.importindizes = stagingindex.importindizes.map((eintrag) =>
      eintrag.normgeber === normgeber ? { ...eintrag, ...neu } : eintrag,
    );
    await schreibe(
      join(ziel, indexdatei),
      schreibeDatenbankindex(auffaellig ? basisindex : stagingindex, abruf),
    );
    const unterordner = auffaellig ? 'pruefung' : '';
    if (auffaellig)
      await schreibe(
        join(ziel, unterordner, indexdatei),
        schreibeDatenbankindex(stagingindex, abruf),
      );
    const datei = `importindizes/${normgeber}.xml`;
    await schreibe(join(ziel, unterordner, datei), importindex(normgeber, true));
    await bericht(auftrag.bestand, ziel, {
      importindex: { art: auffaellig ? 'auffaellig' : 'geaendert', normgeber, alt, neu, datei },
      ...herkunft(normgeber),
    });
  }
  return bereiteCloudPublikationssatzVor({ ...konfig, ausgabe: join(ausgabe, 'satz') });
}

function veroeffentliche(
  auftrag: Awaited<ReturnType<typeof setup>>,
  { gitPublikation }: Awaited<ReturnType<typeof vorbereiten>>,
) {
  return veroeffentlicheCloudPublikationssatz({ ...auftrag, satz: gitPublikation });
}

async function dateienImCommit(datenrepo: string, commit: string) {
  return (await git(datenrepo, 'diff-tree', '--no-commit-id', '--name-only', '-r', commit)).split(
    '\n',
  );
}

it('veröffentlicht Daten, Index und Bericht gemeinsam und prüft die getrennte Auffälligkeit', async () => {
  const auftrag = await setup();
  const vorbereitet = await vorbereiten(auftrag, 'importindizes', '1');
  expect(vorbereitet.fehler).toBeUndefined();
  const { berichtspfad } = vorbereitet.gitPublikation;
  const ergebnis = await veroeffentliche(auftrag, vorbereitet);
  const { commit } = ergebnis;
  const pruefbranch = 'pruefbranch' in ergebnis ? ergebnis.pruefbranch : undefined;
  expect(pruefbranch).toBeDefined();
  if (!pruefbranch) throw new Error('Unvollständiges Testergebnis.');
  expect(await dateienImCommit(auftrag.datenrepo, commit)).toEqual([
    indexdatei,
    'importindizes/de-bund.xml',
    'importindizes/de-bw.xml',
    berichtspfad,
  ]);
  expect(await dateienImCommit(auftrag.datenrepo, pruefbranch.commit)).toEqual([
    indexdatei,
    'importindizes/eu.xml',
  ]);
  expect(JSON.parse(await git(auftrag.datenrepo, 'show', `main:${berichtspfad}`))).toMatchObject({
    publikation: {
      status: 'in-diesem-commit',
      pruefstatus: 'pruefbranch-vorgesehen',
      zurueckgehalten: 1,
    },
    ergebnisse: [
      { publikation: 'in-diesem-commit' },
      { publikation: 'in-diesem-commit' },
      { publikation: 'zur-pruefung-zurueckgehalten' },
    ],
  });
  const freigabe = { ...auftrag, ...pruefbranch, workflow: 'importindizes' as const };
  await expect(pruefeCloudPruefbranchFreigabe(freigabe)).resolves.toMatchObject({
    commit: pruefbranch.commit,
  });
  const manipuliert = 'pruefung/importindizes/abweichend';
  await git(auftrag.bestand, 'fetch', 'origin', 'main');
  await git(auftrag.bestand, 'checkout', '--detach', 'origin/main');
  await schreibe(join(auftrag.bestand, 'README.md'), 'Zusätzliche Datei');
  await git(auftrag.bestand, 'add', 'README.md');
  await git(auftrag.bestand, 'commit', '-m', 'Kein gültiger Publikationssatz');
  await git(auftrag.bestand, 'push', 'origin', `HEAD:refs/heads/${manipuliert}`);
  await expect(
    pruefeCloudPruefbranchFreigabe({ ...freigabe, branch: manipuliert }),
  ).rejects.toThrow('Datenbankindex fehlt');
  await git(auftrag.bestand, 'checkout', 'main');
  await expect(veroeffentliche(auftrag, vorbereitet)).rejects.toThrow('EEXIST');
  expect(await git(auftrag.datenrepo, 'rev-parse', 'main')).toBe(commit);

  // Ein Bericht auf alter Basis verändert main und sperrt damit auch die frühere Freigabe.
  const altLauf = await vorbereiten(auftrag, 'gesetze', '2');
  const nurBericht = await veroeffentliche(auftrag, altLauf);
  expect(await dateienImCommit(auftrag.datenrepo, nurBericht.commit)).toEqual([
    altLauf.gitPublikation.berichtspfad,
  ]);
  await expect(pruefeCloudPruefbranchFreigabe(freigabe)).rejects.toThrow(
    'ursprüngliche Basiscommit',
  );

  await git(auftrag.bestand, 'pull', '--ff-only', 'origin', 'main');
  const neuerIndex = {
    ...ursprung,
    importindizes: ursprung.importindizes.map((eintrag) =>
      eintrag.normgeber === 'eu' ? eintrag : { ...eintrag, ...neu },
    ),
  };
  const gesetzesdatei = join(auftrag.bestand, 'de-bund/BauGB.xml');
  const xml = await readFile(gesetzesdatei, 'utf8');
  await writeFile(gesetzesdatei, xml.replaceAll('\n', '\r\n'));
  const neuerLauf = await vorbereiten(auftrag, 'gesetze', '3', neuerIndex);
  expect(neuerLauf.fehler).toBeUndefined();
  const gesetzescommit = await veroeffentliche(auftrag, neuerLauf);
  expect(await dateienImCommit(auftrag.datenrepo, gesetzescommit.commit)).toEqual([
    indexdatei,
    'de-bund/BauGB.xml',
    neuerLauf.gitPublikation.berichtspfad,
  ]);
  expect(await git(auftrag.datenrepo, 'show', 'main:importindizes/de-bund.xml')).toContain(
    '<kurztitel>Neu</kurztitel>',
  );
});

it('bewahrt einen manuellen Merge mit Grundbestandsentfernung und hängt nur einen Bericht an', async () => {
  const auftrag = await setup();
  const vorbereitet = await vorbereiten(auftrag, 'gesetze', '1');
  await git(auftrag.bestand, 'checkout', '-b', 'entfernung');
  await rm(join(auftrag.bestand, 'de-bund/BauGB.xml'));
  await schreibe(join(auftrag.bestand, 'grundbestand.xml'), grundbestand(''));
  await schreibe(
    join(auftrag.bestand, indexdatei),
    schreibeDatenbankindex({ ...ursprung, gesetze: [] }, abruf),
  );
  await git(auftrag.bestand, 'commit', '-am', 'Grundbestand verkleinern');
  await git(auftrag.bestand, 'checkout', 'main');
  await git(auftrag.bestand, 'merge', '--no-ff', 'entfernung', '-m', 'Manuell freigeben');
  const merge = await git(auftrag.bestand, 'rev-parse', 'HEAD');
  await git(auftrag.bestand, 'push', 'origin', 'main');
  const ergebnis = await veroeffentliche(auftrag, vorbereitet);
  expect(ergebnis).toMatchObject({ grund: 'basis-veraltet' });
  expect(await git(auftrag.datenrepo, 'rev-parse', 'main^')).toBe(merge);
  expect(await dateienImCommit(auftrag.datenrepo, ergebnis.commit)).toEqual([
    vorbereitet.gitPublikation.berichtspfad,
  ]);
  expect(await git(auftrag.datenrepo, 'ls-tree', '-r', 'main')).not.toContain('de-bund/BauGB.xml');
});

it('verwirft Daten bei Konkurrenz zwischen Basisprüfung und Push und meldet keinen Erfolg', async () => {
  const auftrag = await setup();
  const vorbereitet = await vorbereiten(auftrag, 'importindizes', '1');
  await schreibe(join(auftrag.bestand, 'README.md'), 'Manueller Stand\n');
  await git(auftrag.bestand, 'add', 'README.md');
  await git(auftrag.bestand, 'commit', '-m', 'Manuelle Änderung');
  // Startet einen echten zweiten Push unmittelbar vor dem ersten Publikations-Push.
  gitGrenze.vorPush = async () => {
    await git(auftrag.bestand, 'push', 'origin', 'main');
  };
  gitGrenze.datenrepo = auftrag.datenrepo;
  const ergebnis = await veroeffentlicheCloudPublikationssatz({
    repository: auftrag.repository,
    datenrepo: { githubRepository: 'LexLata/gesetze', token: 'lokales-fixture' },
    satz: vorbereitet.gitPublikation,
  });
  expect(ergebnis).toMatchObject({ grund: 'git-publikation' });
  const { berichtspfad } = vorbereitet.gitPublikation;
  expect(await dateienImCommit(auftrag.datenrepo, ergebnis.commit)).toEqual([berichtspfad]);
  expect(await git(auftrag.datenrepo, 'rev-parse', 'main^')).toBe(
    await git(auftrag.bestand, 'rev-parse', 'HEAD'),
  );
  expect(await git(auftrag.datenrepo, 'show', 'main:importindizes/de-bund.xml')).toContain(
    '<kurztitel>Alt</kurztitel>',
  );
  expect(await git(auftrag.datenrepo, 'branch', '--list', 'pruefung/*')).toBe('');
  expect(JSON.parse(await git(auftrag.datenrepo, 'show', `main:${berichtspfad}`))).toMatchObject({
    publikation: { status: 'nur-bericht', rueckstellung: 'git-publikation' },
    ergebnisse: [
      { publikation: 'blockiert' },
      { publikation: 'blockiert' },
      { publikation: 'blockiert' },
    ],
  });
});

async function importindexWorkflow(gegenstand: Awaited<ReturnType<typeof setup>>, lauf: string) {
  const teile = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const inhalt = Array.from(
    teile,
    (teil) =>
      `<gesetz><kurztitel>${teil}</kurztitel><langtitel>Beispiel ${teil}</langtitel><abrufkennung>${teil.toLowerCase()}</abrufkennung></gesetz>`,
  ).join('');
  // Der Grundbestandstitel BauGB muss im Bundes-Importindex auflösbar bleiben.
  const baugb =
    '<gesetz><kurztitel>BauGB</kurztitel><langtitel>Baugesetzbuch</langtitel><abrufkennung>bbaug</abrufkennung></gesetz>';
  await schreibe(
    join(gegenstand.bestand, 'importindizes/de-bund.xml'),
    importindex('de-bund').replace(/<inhalt>.*<\/inhalt>/u, `<inhalt>${inhalt}${baugb}</inhalt>`),
  );
  await git(gegenstand.bestand, 'commit', '-am', 'Ausgangsbestand mit vollständigem Bundesindex');
  await git(gegenstand.bestand, 'push', 'origin', 'main');
  const bericht = vi.fn<(pfad: string, commit: string) => void>();
  const pruefPR = vi.fn<Parameters<typeof fuehreCloudWorkflowAus>[0]['erstellePruefPR']>();
  return {
    ...gegenstand,
    workflow: 'importindizes' as const,
    basiscommit: await git(gegenstand.bestand, 'rev-parse', 'HEAD'),
    release: 'v0.1.2',
    arbeitsordner: join(gegenstand.basis, lauf),
    laufkennung: lauf,
    signal: new AbortController().signal,
    meldeBericht: bericht,
    erstellePruefPR: pruefPR,
  };
}

function bundQuelle(geaendert: (teil: string) => boolean): typeof fetch {
  const titel = Object.fromEntries([
    ...Array.from('123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', (teil) => [
      teil.toLowerCase(),
      geaendert(teil) ? `Neu ${teil}` : `Beispiel ${teil}`,
    ]),
    ['bbaug', 'Baugesetzbuch'],
  ]);
  const amtlich = bundIndexquelle({ titel });
  return async (url) =>
    String(url).startsWith('https://www.gesetze-im-internet.de/')
      ? amtlich(url)
      : new Response('Unbereinigte Fremdantwort', { status: 503 });
}

it.each([true, false])(
  'veröffentlicht Bund mit Bericht auf gemeinsamer Basis (nur Bund: %s)',
  async (nurBund) => {
    const auftrag = await importindexWorkflow(await setup(), 'teil');
    bestandslesungen.length = 0;
    const ergebnis = fuehreCloudWorkflowAus({
      ...auftrag,
      nurBund,
      abrufen: bundQuelle((teil) => teil === 'A'),
    });
    if (nurBund) await ergebnis;
    else await expect(ergebnis).rejects.toThrow('Quellen- oder Verarbeitungsfehler');
    const [pfad, commit] = auftrag.meldeBericht.mock.calls[0] ?? [];
    expect(pfad).toMatch(/^laufberichte\/importindizes\//u);
    expect(await dateienImCommit(auftrag.datenrepo, commit ?? '')).toEqual([
      'datenbankindex.xml',
      'importindizes/de-bund.xml',
      pfad,
    ]);
    const bericht = await git(auftrag.datenrepo, 'show', `main:${pfad}`);
    expect(JSON.parse(bericht)).toMatchObject({
      release: auftrag.release,
      basiscommit: auftrag.basiscommit,
      ergebnisse: [
        { normgeber: 'de-bund', art: 'geaendert', publikation: 'in-diesem-commit' },
        ...['de-bw', 'eu'].map((normgeber) => ({
          normgeber,
          art: nurBund ? 'nicht-versucht' : 'fehler',
          letztesBestaetigtesQ: anfang.toISOString(),
          ...(nurBund && { publikation: 'nicht-vorgesehen' }),
        })),
      ],
    });
    expect(bericht).not.toContain('Unbereinigte Fremdantwort');
    // Der Workflow liest und prüft den Ausgangsbestand genau einmal für alle Normgeberläufe.
    expect(bestandslesungen.filter((pfad) => pfad === auftrag.bestand)).toHaveLength(1);
    expect(auftrag.erstellePruefPR).not.toHaveBeenCalled();
  },
);

it('behält bei Totalausfall die Daten und veröffentlicht den Laufbericht', async () => {
  const auftrag = await importindexWorkflow(await setup(), 'ausfall');
  await expect(
    fuehreCloudWorkflowAus({
      ...auftrag,
      abrufen: async () => new Response(null, { status: 503 }),
    }),
  ).rejects.toThrow('Quellen- oder Verarbeitungsfehler');
  const [pfad, commit] = auftrag.meldeBericht.mock.calls[0] ?? [];
  expect(await dateienImCommit(auftrag.datenrepo, commit ?? '')).toEqual([pfad]);
  const http = { kategorie: 'http', meldung: 'Quelle meldete einen HTTP-Fehler (HTTP 503).' };
  expect(JSON.parse(await git(auftrag.datenrepo, 'show', `main:${pfad}`))).toMatchObject({
    publikation: { status: 'nur-bericht', pruefstatus: 'kein-pruefbranch' },
    ergebnisse: IMPORTINDEX_KATEGORIEN.map((normgeber) => ({
      normgeber,
      art: 'fehler',
      letztesBestaetigtesQ: anfang.toISOString(),
      fehler: normgeber === 'de-bw' ? { kategorie: 'verarbeitung' } : http,
    })),
  });
  // Der Laufbericht entsteht nur im Publikationssatz, nicht zusätzlich je Normgeber.
  expect((await readdir(auftrag.arbeitsordner)).sort()).toEqual([
    'publikationssatz',
    'staging-bund',
    'staging-bw',
    'staging-eu',
  ]);
});

it('führt fehlende Originale neu zu bestimmender Bundeszuordnungen bis in den Laufbericht', async () => {
  const auftrag = await importindexWorkflow(await setup(), 'zuordnung');
  const amtlich = bundQuelle((teil) => teil === 'A');
  await expect(
    fuehreCloudWorkflowAus({
      ...auftrag,
      nurBund: true,
      abrufen: async (url, init) =>
        String(url).endsWith('/a/xml.zip')
          ? new Response(null, { status: 404 })
          : amtlich(url, init),
    }),
  ).rejects.toThrow('Quellen- oder Verarbeitungsfehler');
  const [pfad] = auftrag.meldeBericht.mock.calls[0] ?? [];
  expect(JSON.parse(await git(auftrag.datenrepo, 'show', `main:${pfad}`))).toMatchObject({
    ergebnisse: [
      {
        normgeber: 'de-bund',
        art: 'fehler',
        letztesBestaetigtesQ: anfang.toISOString(),
        fehler: {
          kategorie: 'metadaten',
          zuordnungen: [
            {
              abrufkennung: 'a',
              langtitel: 'Neu A',
              anlass: 'geaendert',
              fehlerart: 'http',
              status: 404,
            },
          ],
        },
      },
      { normgeber: 'de-bw', art: 'nicht-versucht' },
      { normgeber: 'eu', art: 'nicht-versucht' },
    ],
  });
});

it('öffnet bei Auffälligkeit einen Prüf-PR und meldet das Scheitern nach dem Berichtcommit', async () => {
  const auftrag = await importindexWorkflow(await setup(), 'pruefung');
  auftrag.erstellePruefPR.mockRejectedValue(new Error('PR-Schnittstelle ausgefallen'));
  await expect(
    fuehreCloudWorkflowAus({
      ...auftrag,
      nurBund: true,
      abrufen: bundQuelle(() => true),
    }),
  ).rejects.toThrow('PR-Schnittstelle ausgefallen');
  const [pfad, commit] = auftrag.meldeBericht.mock.calls[0] ?? [];
  expect(await dateienImCommit(auftrag.datenrepo, commit ?? '')).toEqual([pfad]);
  expect(auftrag.erstellePruefPR).toHaveBeenCalledExactlyOnceWith(
    {
      basiscommit: commit,
      branch: expect.stringMatching(/^pruefung\/importindizes\//u),
      commit: expect.any(String),
    },
    pfad,
  );
  expect(JSON.parse(await git(auftrag.datenrepo, 'show', `main:${pfad}`))).toMatchObject({
    publikation: { status: 'nur-bericht', pruefstatus: 'pruefbranch-vorgesehen' },
    ergebnisse: [
      { normgeber: 'de-bund', art: 'auffaellig', publikation: 'zur-pruefung-zurueckgehalten' },
      { normgeber: 'de-bw', art: 'nicht-versucht' },
      { normgeber: 'eu', art: 'nicht-versucht' },
    ],
  });
});

it('bestätigt im Gesetzesworkflow trotz vieler Quellenfehler das erfolgreiche Gesetz', async () => {
  const auftrag = await setup();
  const quelltext =
    '<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>BauGB</jurabk><langue>Testgesetz BauGB</langue></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein erster Satz.</P></Content></text></textdaten></norm></dokumente>';
  const quelle = Uint8Array.from(zipSync({ 'gesetz.xml': strToU8(quelltext) })).buffer;
  const abrufen: typeof fetch = async (url) => {
    expect(String(url)).toBe('https://www.gesetze-im-internet.de/bbaug/xml.zip');
    return new Response(quelle);
  };
  await schreibe(
    join(auftrag.bestand, indexdatei),
    schreibeDatenbankindex({ ...ursprung, gesetze: [] }, abruf),
  );
  await rm(join(auftrag.bestand, 'de-bund/BauGB.xml'));
  await schreibe(
    join(auftrag.bestand, 'importindizes/de-bund.xml'),
    importindex('de-bund')
      .replace('<kurztitel>Alt</kurztitel>', '<kurztitel>BauGB</kurztitel>')
      .replace('<abrufkennung>x</abrufkennung>', '<abrufkennung>bbaug</abrufkennung>'),
  );
  const ersterStand = join(auftrag.basis, 'ersterStand');
  await aktualisiereCloudBund({ ...auftrag, ausgabe: ersterStand, abrufen, jetzt: () => abruf });
  for (const datei of [indexdatei, 'de-bund/BauGB.xml'])
    await schreibe(join(auftrag.bestand, datei), await readFile(join(ersterStand, datei), 'utf8'));
  const fehlerhafteGesetze = ['Fehlend 1', 'Fehlend 2', 'Fehlend 3', 'Fehlend 4', 'Fehlend 5'];
  const soll = ['BauGB', ...fehlerhafteGesetze]
    .map((titel) => `<gesetz>${titel}</gesetz>`)
    .join('');
  await schreibe(
    join(auftrag.bestand, 'grundbestand.xml'),
    grundbestand(`<de-bund>${soll}</de-bund>`),
  );
  await git(auftrag.bestand, 'add', '--all');
  await git(auftrag.bestand, 'commit', '-m', 'Freigegebener Ausgangsbestand');
  await git(auftrag.bestand, 'push', 'origin', 'main');
  const basiscommit = await git(auftrag.bestand, 'rev-parse', 'HEAD');

  const bericht = vi.fn<(pfad: string, commit: string) => void>();
  const pruefPR = vi.fn<Parameters<typeof fuehreCloudWorkflowAus>[0]['erstellePruefPR']>();
  await expect(
    fuehreCloudWorkflowAus({
      ...auftrag,
      workflow: 'gesetze',
      basiscommit,
      release: 'v0.1.2',
      arbeitsordner: join(auftrag.basis, 'gesetzeslauf'),
      abrufen,
      signal: new AbortController().signal,
      meldeBericht: bericht,
      erstellePruefPR: pruefPR,
    }),
  ).rejects.toThrow('Quellen- oder Verarbeitungsfehler');
  const [pfad, commit] = bericht.mock.calls[0] ?? [];
  expect(await dateienImCommit(auftrag.datenrepo, commit ?? '')).toEqual([indexdatei, pfad]);
  expect(pruefPR).not.toHaveBeenCalled();
  expect(JSON.parse(await git(auftrag.datenrepo, 'show', `main:${pfad}`))).toMatchObject({
    basiscommit,
    normgeber: {
      'de-bund': { gesetze: { soll: 6, erfolg: 1, ergebnisse: { unveraendert: 1, fehler: 5 } } },
      'de-bw': { gesetze: { soll: 0 } },
      eu: { gesetze: { soll: 0 } },
    },
    ergebnisse: expect.arrayContaining([
      expect.objectContaining({
        normgeber: 'de-bund',
        kurztitel: 'BauGB',
        art: 'unveraendert',
        publikation: 'in-diesem-commit',
        letztesBestaetigtesQ: expect.not.stringMatching(/^2026-01-02T10:00:00/u),
      }),
    ]),
  });
});

it('stoppt bei einem abweichenden Grundbestandspfad vor den Quellenabrufen und hängt nur den Bericht an', async () => {
  const auftrag = await setup();
  await schreibe(
    join(auftrag.bestand, 'grundbestand.xml'),
    grundbestand('<de-bund><gesetz>BAUGB</gesetz></de-bund>'),
  );
  await git(auftrag.bestand, 'commit', '-am', 'Grundbestand mit abweichender Schreibung');
  await git(auftrag.bestand, 'push', 'origin', 'main');
  const basiscommit = await git(auftrag.bestand, 'rev-parse', 'HEAD');
  const abrufen = vi.fn<typeof fetch>();
  const bericht = vi.fn<(pfad: string, commit: string) => void>();
  const pruefPR = vi.fn<Parameters<typeof fuehreCloudWorkflowAus>[0]['erstellePruefPR']>();
  await expect(
    fuehreCloudWorkflowAus({
      ...auftrag,
      workflow: 'gesetze',
      basiscommit,
      release: 'v0.1.2',
      arbeitsordner: join(auftrag.basis, 'fehlerhafte-basis'),
      abrufen,
      signal: new AbortController().signal,
      meldeBericht: bericht,
      erstellePruefPR: pruefPR,
    }),
  ).rejects.toThrow('ergibt einen anderen Dateipfad');
  const [pfad, commit] = bericht.mock.calls[0] ?? [];
  expect(await dateienImCommit(auftrag.datenrepo, commit ?? '')).toEqual([pfad]);
  expect(abrufen).not.toHaveBeenCalled();
  expect(pruefPR).not.toHaveBeenCalled();
});

async function ohneLandesrecht(auftrag: Awaited<ReturnType<typeof setup>>) {
  landesrecht.landesrechtAktiv = false;
  await rm(join(auftrag.bestand, 'importindizes/de-bw.xml'));
  await schreibe(
    join(auftrag.bestand, indexdatei),
    schreibeDatenbankindex(
      {
        ...ursprung,
        importindizes: ursprung.importindizes.filter(({ normgeber }) => normgeber !== 'de-bw'),
      },
      abruf,
    ),
  );
  // Der unveränderte Grundbestand führt weiterhin BW-Gesetze.
  await schreibe(
    join(auftrag.bestand, 'grundbestand.xml'),
    grundbestand('<de-bund><gesetz>BauGB</gesetz></de-bund><de-bw><gesetz>LVG</gesetz></de-bw>'),
  );
  await git(auftrag.bestand, 'add', '--all');
  await git(auftrag.bestand, 'commit', '-m', 'Ausgangsbestand ohne Landesrecht');
  await git(auftrag.bestand, 'push', 'origin', 'main');
}

it.each(['gesetze', 'importindizes'] as const)(
  'führt den Workflow %s bei deaktiviertem Landesrecht ohne BW-Abruf, Browserstart und BW-Fehler aus',
  async (workflow) => {
    const auftrag = await importindexWorkflow(await setup(), 'ohne-bw');
    await ohneLandesrecht(auftrag);
    browserstarts.anzahl = 0;
    const urls: string[] = [];
    const bund = bundQuelle(() => false);
    const ergebnis = fuehreCloudWorkflowAus({
      ...auftrag,
      workflow,
      basiscommit: await git(auftrag.bestand, 'rev-parse', 'HEAD'),
      abrufen: async (url, init) => {
        urls.push(String(url));
        return bund(url, init);
      },
    });
    // Nur EU scheitert an der lokalen Fixture-Quelle; BW erscheint nicht als Fehler.
    await expect(ergebnis).rejects.toThrow('Quellen- oder Verarbeitungsfehler');
    expect(browserstarts.anzahl).toBe(0);
    expect(urls.filter((url) => /landesrecht-bw|bw\.de/u.test(url))).toEqual([]);
    expect(await readdir(auftrag.arbeitsordner)).not.toContain('staging-bw');
    const [pfad, commit] = auftrag.meldeBericht.mock.calls[0] ?? [];
    const bericht = JSON.parse(await git(auftrag.datenrepo, 'show', `${commit}:${pfad}`));
    expect(bericht.normgeber['de-bw']).toEqual({
      status: 'nicht-vorgesehen',
      grund: 'landesrecht-deaktiviert',
    });
    expect(
      bericht.ergebnisse.map(({ normgeber }: { normgeber: string }) => normgeber),
    ).not.toContain('de-bw');
    expect(await git(auftrag.datenrepo, 'ls-tree', '-r', '--name-only', 'main')).not.toMatch(
      /de-bw/u,
    );
  },
);

it('lehnt bei deaktiviertem Landesrecht BW-Daten in Integration und Prüfbranch-Freigabe ab', async () => {
  const auftrag = await setup();
  await ohneLandesrecht(auftrag);
  const basiscommit = await git(auftrag.bestand, 'rev-parse', 'HEAD');
  // Ein Prüfbranch schleust den BW-Importindex samt Indexangebot ein.
  await git(auftrag.bestand, 'checkout', '-b', 'pruefung/importindizes/mit-bw');
  await schreibe(join(auftrag.bestand, 'importindizes/de-bw.xml'), importindex('de-bw'));
  await schreibe(join(auftrag.bestand, indexdatei), schreibeDatenbankindex(ursprung, abruf));
  await git(auftrag.bestand, 'add', '--all');
  await git(auftrag.bestand, 'commit', '-m', 'BW einschleusen');
  await git(auftrag.bestand, 'push', 'origin', 'pruefung/importindizes/mit-bw');
  await expect(
    pruefeCloudPruefbranchFreigabe({
      ...auftrag,
      basiscommit,
      branch: 'pruefung/importindizes/mit-bw',
      workflow: 'importindizes',
    }),
  ).rejects.toThrow('deaktivierten Normgebers de-bw');
  // Die Integration liest ein vorhandenes BW-Staging nicht und übernimmt keine BW-Angebote.
  await git(auftrag.bestand, 'checkout', 'main');
  const vorbereitet = await vorbereiten(auftrag, 'importindizes', '1', {
    ...ursprung,
    importindizes: ursprung.importindizes.filter(({ normgeber }) => normgeber !== 'de-bw'),
  });
  expect(vorbereitet.fehler).toBeUndefined();
  const regulaer = join(auftrag.basis, 'ausgabe-1', 'satz', 'regulaer');
  expect(await readdir(join(regulaer, 'importindizes'))).toEqual(['de-bund.xml']);
  expect((await readFile(join(regulaer, indexdatei), 'utf8')).includes('de-bw')).toBe(false);
});
