// Prüft beide lokalen Publikationssätze mit vollständigen Staging- und Bestandsverzeichnissen.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { strToU8, zipSync } from 'fflate';
import { afterEach, expect, it, vi } from 'vitest';
import { aktualisiereCloudBund } from '@/lib/import/cloud/cloudBundLauf';
import { aktualisiereCloudBw } from '@/lib/import/cloud/cloudBwLauf';
import { aktualisiereCloudEu } from '@/lib/import/cloud/cloudEuLauf';
import { beginneCloudErgebnisliste } from '@/lib/import/cloud/cloudLaufbericht';
import { bereiteCloudPublikationssatzVor } from './publikationssatz';
import { IMPORTINDEX_KATEGORIEN } from '@/lib/domain/gesetz/normgeber';
import {
  leseDatenbankindex,
  schreibeDatenbankindex,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';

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

const ordner: string[] = [];
const n = '2026-01-01T10:00:00Z';
const q = '2026-01-02T10:00:00Z';
const aktuell = '2026-01-03T10:00:00Z';
const alt = { letzteNeuerung: new Date(n), quellabrufzeit: new Date(q) };
const indexdatei = 'datenbankindex.xml';
const grundbestand = (inhalt: string) =>
  `<grundbestand version="1"><infos><geaendert>${n}</geaendert></infos><inhalt>${inhalt}</inhalt></grundbestand>`;

async function schreibe(pfad: string, inhalt: string) {
  await mkdir(dirname(pfad), { recursive: true });
  await writeFile(pfad, inhalt);
}

async function setup() {
  const basis = await mkdtemp(join(tmpdir(), 'lexlata-publikationssatz-'));
  ordner.push(basis);
  const bestand = join(basis, 'bestand');
  await schreibe(
    join(bestand, 'grundbestand.xml'),
    grundbestand('<de-bund><gesetz>BauGB</gesetz></de-bund>'),
  );
  return {
    basis,
    repository: process.cwd(),
    bestand,
    staging: { 'de-bund': join(basis, 'bund'), 'de-bw': join(basis, 'bw'), eu: join(basis, 'eu') },
    ausgabe: join(basis, 'publikation'),
    basiscommit: 'a'.repeat(40),
    release: 'v0.1.2',
    laufkennung: 'fixture',
  };
}

afterEach(async () => {
  await Promise.all(ordner.splice(0).map((pfad) => rm(pfad, { recursive: true, force: true })));
});

function cloudIndexXml(normgeber: string, zeit: string, titel = 'Test') {
  return `<importindex version="1"><infos><normgeber>${normgeber}</normgeber><letzteNeuerung>${zeit}</letzteNeuerung><datenquelle name="Quelle"/></infos><inhalt><gesetz><kurztitel>${titel}</kurztitel><langtitel>Beispiel</langtitel><abrufkennung>x</abrufkennung></gesetz></inhalt></importindex>`;
}

async function schreibeAusgang(auftrag: Awaited<ReturnType<typeof setup>>, index: Datenbankindex) {
  await schreibe(join(auftrag.bestand, indexdatei), schreibeDatenbankindex(index, new Date()));
  for (const { normgeber } of index.importindizes) {
    await schreibe(
      join(auftrag.bestand, `importindizes/${normgeber}.xml`),
      cloudIndexXml(normgeber, n),
    );
  }
}

async function stagingGesetze(auftrag: Awaited<ReturnType<typeof setup>>) {
  const quelltext =
    '<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>BauGB</jurabk><langue>Baugesetzbuch</langue></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein Satz.</P></Content></text></textdaten></norm></dokumente>';
  const quellen = {
    'de-bund': {
      lauf: aktualisiereCloudBund,
      abrufen: async () =>
        new Response(Uint8Array.from(zipSync({ 'gesetz.xml': strToU8(quelltext) }))),
    },
    'de-bw': { lauf: aktualisiereCloudBw, abrufen: unreachable },
    eu: { lauf: aktualisiereCloudEu, abrufen: unreachable },
  };
  async function unreachable(): Promise<never> {
    throw new Error('Diese Fixture benötigt keine weitere Quelle.');
  }
  await Promise.all(
    IMPORTINDEX_KATEGORIEN.map(async (normgeber) => {
      const ausgabe = auftrag.staging[normgeber];
      const quelle = quellen[normgeber];
      const bericht = beginneCloudErgebnisliste({ ...auftrag, normgeber });
      const lauf = await quelle.lauf({
        ...auftrag,
        ausgabe,
        abrufen: quelle.abrufen,
        jetzt: () => new Date(aktuell),
      });
      await bericht(auftrag.bestand, ausgabe, Array.isArray(lauf) ? { ergebnisse: lauf } : lauf);
    }),
  );
}

async function stagingImportindizes(auftrag: Awaited<ReturnType<typeof setup>>) {
  const gesetze = [{ normgeber: 'de-bund', kurztitel: 'BauGB', ...alt }] as const;
  const importindizes = IMPORTINDEX_KATEGORIEN.map((normgeber) => ({ normgeber, ...alt }));
  const index = { verarbeitungszeit: new Date(q), gesetze, importindizes };
  await schreibeAusgang(auftrag, index);
  await schreibe(
    join(auftrag.bestand, 'de-bund/BauGB.xml'),
    `<gesetz version="1"><infos><kurztitel>BauGB</kurztitel><normgeber>de-bund</normgeber><letzteNeuerung>${n}</letzteNeuerung></infos><inhalt/></gesetz>`,
  );
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    const art = ({ 'de-bund': 'unveraendert', 'de-bw': 'fehler', eu: 'auffaellig' } as const)[
      normgeber
    ];
    const neu = {
      letzteNeuerung: normgeber === 'eu' ? new Date(aktuell) : alt.letzteNeuerung,
      quellabrufzeit: new Date(aktuell),
    };
    const ziel = auftrag.staging[normgeber];
    const bericht = beginneCloudErgebnisliste({ ...auftrag, normgeber });
    const aenderung = {
      ...index,
      importindizes: importindizes.map((eintrag) =>
        eintrag.normgeber === normgeber ? { normgeber, ...neu } : eintrag,
      ),
    };
    const xmlIndex = (index: Datenbankindex) => schreibeDatenbankindex(index, new Date());
    if (art !== 'fehler')
      await schreibe(join(ziel, indexdatei), xmlIndex(art === 'auffaellig' ? index : aenderung));
    if (art === 'auffaellig') {
      await schreibe(join(ziel, 'pruefung', indexdatei), xmlIndex(aenderung));
      await schreibe(
        join(ziel, 'pruefung/importindizes/eu.xml'),
        cloudIndexXml('eu', aktuell, 'Neu'),
      );
    }
    const ergebnis =
      art === 'fehler'
        ? {
            art: 'fehler' as const,
            normgeber,
            alt,
            fehler: { art: 'dokument' as const, beschreibung: '/geheim/quelldaten' },
          }
        : {
            art,
            normgeber,
            alt,
            neu,
            ...(art === 'auffaellig' && { datei: 'importindizes/eu.xml' }),
          };
    await bericht(auftrag.bestand, ziel, { importindex: ergebnis, ...herkunft(normgeber) });
  }
  return index;
}

const liesIndex = async (ordner: string) =>
  leseDatenbankindex(await readFile(join(ordner, indexdatei), 'utf8'), new Date());

it.each(['v0.1.2', `commit:${'b'.repeat(40)}`])(
  'legt den Erstaufbau mit einem gemeinsamen Bericht zur manuellen Freigabe vor (%s)',
  async (release) => {
    // Der CLI-Kindprozess verwendet die tatsächliche Konfiguration mit deaktiviertem Landesrecht.
    landesrecht.landesrechtAktiv = false;
    const auftrag = { ...(await setup()), release };
    const index = {
      verarbeitungszeit: new Date(q),
      gesetze: [],
      importindizes: [{ normgeber: 'eu' as const, ...alt }],
    };
    await schreibeAusgang(auftrag, index);
    await stagingGesetze(auftrag);
    const argumente = [
      resolve('scripts/werkzeuge/cloud/cloudLauf.mjs'),
      '--integration',
      'gesetze',
      '--bestand',
      auftrag.bestand,
      '--ausgabe',
      auftrag.ausgabe,
      '--basiscommit',
      auftrag.basiscommit,
      '--release',
      auftrag.release,
      '--staging-bund',
      auftrag.staging['de-bund'],
      '--staging-eu',
      auftrag.staging.eu,
    ];
    const env = { ...process.env, GITHUB_RUN_ID: 'fixture', GITHUB_RUN_ATTEMPT: '1' };
    // Ein Staging des deaktivierten Landesrechts wird vor jeder Integration abgelehnt.
    await expect(
      promisify(execFile)(
        process.execPath,
        [...argumente, '--staging-bw', auftrag.staging['de-bw']],
        { env },
      ),
    ).rejects.toMatchObject({
      stderr: expect.stringContaining('Landesrecht BW ist in der Cloud-Konfiguration deaktiviert'),
    });
    await expect(readdir(auftrag.ausgabe)).rejects.toThrow();
    const cli = await promisify(execFile)(process.execPath, argumente, { env });
    expect(await readdir(join(auftrag.ausgabe, 'regulaer'))).toEqual(['laufberichte']);
    const pruefung = await liesIndex(join(auftrag.ausgabe, 'pruefung'));
    expect(pruefung.importindizes).toEqual(index.importindizes);
    expect(pruefung.gesetze).toEqual([
      {
        normgeber: 'de-bund',
        kurztitel: 'BauGB',
        letzteNeuerung: new Date(aktuell),
        quellabrufzeit: new Date(aktuell),
      },
    ]);
    expect(await readFile(join(auftrag.ausgabe, 'pruefung/de-bund/BauGB.xml'), 'utf8')).toContain(
      'Ein Satz.',
    );
    const pfad = cli.stdout.match(/Laufbericht: (.+)/u)?.[1] ?? '';
    const bericht = JSON.parse(await readFile(join(auftrag.ausgabe, pfad), 'utf8'));
    expect(bericht).toMatchObject({
      release,
      basiscommit: auftrag.basiscommit,
      publikation: { erstfreigabe: true, zurueckgehalten: 1 },
      normgeber: {
        'de-bund': { gesetze: { soll: 1, erfolg: 1 } },
        'de-bw': { status: 'nicht-vorgesehen', grund: 'landesrecht-deaktiviert' },
        eu: { gesetze: { soll: 0 } },
      },
    });
    expect(bericht.normgeber['de-bw']).not.toHaveProperty('gesetze');
  },
);

it('bestätigt nur das neue Q und behält Teilfehler sowie Auffälligkeiten auf dem Altstand', async () => {
  const auftrag = await setup();
  const index = await stagingImportindizes(auftrag);
  const ergebnis = await bereiteCloudPublikationssatzVor({ ...auftrag, workflow: 'importindizes' });
  expect(ergebnis).toMatchObject({ fehler: undefined, teilfehler: true });
  const normal = await liesIndex(join(auftrag.ausgabe, 'regulaer'));
  expect(normal.gesetze).toEqual(index.gesetze);
  expect(normal.importindizes).toEqual(
    index.importindizes.map((eintrag) =>
      eintrag.normgeber === 'de-bund' ? { ...eintrag, quellabrufzeit: new Date(aktuell) } : eintrag,
    ),
  );
  expect(await readdir(join(auftrag.ausgabe, 'regulaer'))).toEqual([indexdatei, 'laufberichte']);
  expect((await liesIndex(join(auftrag.ausgabe, 'pruefung'))).importindizes).toEqual(
    normal.importindizes.map((eintrag) =>
      eintrag.normgeber === 'eu'
        ? { ...eintrag, quellabrufzeit: new Date(aktuell), letzteNeuerung: new Date(aktuell) }
        : eintrag,
    ),
  );
  expect(await readdir(join(auftrag.ausgabe, 'pruefung/importindizes'))).toEqual(['eu.xml']);
  const json = await readFile(join(auftrag.ausgabe, ergebnis.berichtspfad), 'utf8');
  expect(json).not.toContain('/geheim/');
  expect(JSON.parse(json).ergebnisse).toMatchObject([
    { art: 'unveraendert', letztesBestaetigtesQ: new Date(aktuell).toISOString() },
    { art: 'fehler', letztesBestaetigtesQ: new Date(q).toISOString() },
    { art: 'auffaellig', letztesBestaetigtesQ: new Date(q).toISOString() },
  ]);
});

it.each(['basis', 'datei', 'doppelt', 'pfad'])(
  'legt bei strukturellem Fehler (%s) ausschließlich den Bericht ab',
  async (fall) => {
    const auftrag = await setup();
    await stagingImportindizes(auftrag);
    const euListe = join(auftrag.staging.eu, 'ergebnisse.json');
    if (fall === 'basis')
      await schreibe(
        euListe,
        (await readFile(euListe, 'utf8')).replace('a'.repeat(40), 'b'.repeat(40)),
      );
    if (fall === 'datei') await rm(join(auftrag.staging.eu, 'pruefung/importindizes/eu.xml'));
    if (fall === 'doppelt') {
      const liste = JSON.parse(await readFile(euListe, 'utf8'));
      liste.ergebnisse.push(liste.ergebnisse[0]);
      await schreibe(euListe, JSON.stringify(liste));
    }
    if (fall === 'pfad') await schreibe(join(auftrag.staging.eu, 'unbekannt.xml'), '<x/>');
    const ergebnis = await bereiteCloudPublikationssatzVor({
      ...auftrag,
      workflow: 'importindizes',
    });
    expect(ergebnis.fehler).toBeTruthy();
    expect(await readdir(auftrag.ausgabe)).toEqual(['regulaer']);
    expect(await readdir(join(auftrag.ausgabe, 'regulaer'))).toEqual(['laufberichte']);
    expect(
      JSON.parse(await readFile(join(auftrag.ausgabe, ergebnis.berichtspfad), 'utf8')),
    ).toMatchObject({
      publikation: { status: 'blockiert' },
    });
  },
);

it.each(['de-bund/verwaist.xml', 'importindizes/eu.xml'])(
  'bricht vor dem Quellenabruf bei inkonsistenter Datei %s ab',
  async (pfad) => {
    const auftrag = await setup();
    await schreibe(join(auftrag.bestand, pfad), cloudIndexXml('eu', '2999-01-01T00:00:00Z'));
    const abrufen = vi.fn<typeof fetch>();
    await expect(
      aktualisiereCloudBund({ ...auftrag, ausgabe: auftrag.staging['de-bund'], abrufen }),
    ).rejects.toThrow(pfad);
    expect(abrufen).not.toHaveBeenCalled();
  },
);

it('bestätigt die konsolidierte Fassung trotz Fehlern beim Originaltext und bei der Ergänzung', async () => {
  const auftrag = await setup();
  const kurztitel = 'DSGVO';
  await schreibe(
    join(auftrag.bestand, 'grundbestand.xml'),
    grundbestand(`<eu><gesetz>${kurztitel}</gesetz></eu>`),
  );
  const stichtag = '2025-01-01';
  const euAngebote = [
    { fassung: 'original' as const, ...alt },
    { fassung: 'konsolidiert' as const, stichtag, ...alt },
    { fassung: 'konsolidiert-mit-erwaegungsgruenden' as const, stichtag, ...alt },
  ];
  const index = {
    verarbeitungszeit: new Date(q),
    gesetze: [{ normgeber: 'eu' as const, kurztitel, angebote: euAngebote }],
    importindizes: [{ normgeber: 'eu' as const, ...alt }],
  };
  await schreibeAusgang(auftrag, index);
  for (const angebot of euAngebote) {
    const fassung =
      angebot.fassung === 'original'
        ? '<fassung art="original"/>'
        : `<fassung art="konsolidiert" stichtag="${stichtag}"/>`;
    const inhalt =
      angebot.fassung === 'konsolidiert-mit-erwaegungsgruenden'
        ? '<norm typ="erwaegungsgrund"/>'
        : '';
    await schreibe(
      join(auftrag.bestand, 'eu', angebot.fassung, 'DSGVO.xml'),
      `<gesetz version="1"><infos><kurztitel>${kurztitel}</kurztitel><normgeber>eu</normgeber><letzteNeuerung>${n}</letzteNeuerung>${fassung}</infos><inhalt>${inhalt}</inhalt></gesetz>`,
    );
  }
  const neueAngebote = euAngebote.map((angebot) =>
    angebot.fassung === 'konsolidiert'
      ? { ...angebot, quellabrufzeit: new Date(aktuell) }
      : angebot,
  );
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    const ausgabe = auftrag.staging[normgeber];
    const stagingindex = {
      ...index,
      gesetze:
        normgeber === 'eu'
          ? [{ ...index.gesetze[0], normgeber, kurztitel, angebote: neueAngebote }]
          : index.gesetze,
    };
    await schreibe(join(ausgabe, indexdatei), schreibeDatenbankindex(stagingindex, new Date()));
    const ergebnisse =
      normgeber === 'eu'
        ? euAngebote.map((angebot) => ({
            normgeber,
            kurztitel,
            fassung: angebot.fassung,
            alt: { ...angebot, stichtag: 'stichtag' in angebot ? angebot.stichtag : undefined },
            ...(angebot.fassung === 'konsolidiert'
              ? {
                  art: 'unveraendert' as const,
                  neu: { ...angebot, quellabrufzeit: new Date(aktuell) },
                }
              : {
                  art: 'fehler' as const,
                  fehlerkategorie: 'erwaegungsgruende',
                  meldung: 'Quelle fehlgeschlagen.',
                }),
          }))
        : [];
    await beginneCloudErgebnisliste({ ...auftrag, normgeber })(auftrag.bestand, ausgabe, {
      ergebnisse,
      ...herkunft(normgeber),
    });
  }
  const satz = await bereiteCloudPublikationssatzVor({ ...auftrag, workflow: 'gesetze' });
  expect(satz).toMatchObject({ fehler: undefined, teilfehler: true });
  const result = await liesIndex(join(auftrag.ausgabe, 'regulaer'));
  expect(result.gesetze).toEqual([{ ...index.gesetze[0], angebote: neueAngebote }]);
  expect(result.importindizes).toEqual(index.importindizes);
  expect(await readdir(auftrag.ausgabe)).toEqual(['regulaer']);
});

it('legt erste BW- und EU-Gesetze zur Freigabe vor und veröffentlicht Bundesänderungen direkt', async () => {
  const auftrag = await setup();
  await schreibe(
    join(auftrag.bestand, 'grundbestand.xml'),
    grundbestand(
      '<de-bund><gesetz>BauGB</gesetz></de-bund><de-bw><gesetz>LVG</gesetz></de-bw><eu><gesetz>DSGVO</gesetz></eu>',
    ),
  );
  const index: Datenbankindex = {
    verarbeitungszeit: new Date(q),
    gesetze: [{ normgeber: 'de-bund', kurztitel: 'BauGB', ...alt }],
    importindizes: [],
  };
  await schreibeAusgang(auftrag, index);
  const gesetzesXml = (normgeber: string, kurztitel: string, zeit: string, zusatz = '') =>
    `<gesetz version="1"><infos><kurztitel>${kurztitel}</kurztitel><normgeber>${normgeber}</normgeber><letzteNeuerung>${zeit}</letzteNeuerung>${zusatz}</infos><inhalt/></gesetz>`;
  await schreibe(join(auftrag.bestand, 'de-bund/BauGB.xml'), gesetzesXml('de-bund', 'BauGB', n));
  const zeiten = { letzteNeuerung: new Date(aktuell), quellabrufzeit: new Date(aktuell) };
  const neu = { ...zeiten, stichtag: undefined };
  const staging = {
    'de-bund': {
      datei: 'de-bund/BauGB.xml',
      xml: gesetzesXml('de-bund', 'BauGB', aktuell),
      eintrag: { normgeber: 'de-bund' as const, kurztitel: 'BauGB', ...zeiten },
      ergebnisse: [{ kurztitel: 'BauGB', art: 'geaendert', alt: { ...alt, stichtag: undefined } }],
    },
    'de-bw': {
      datei: 'de-bw/LVG.xml',
      xml: gesetzesXml('de-bw', 'LVG', aktuell),
      eintrag: { normgeber: 'de-bw' as const, kurztitel: 'LVG', ...zeiten },
      ergebnisse: [{ kurztitel: 'LVG', art: 'neu' }],
    },
    eu: {
      datei: 'eu/original/DSGVO.xml',
      xml: gesetzesXml('eu', 'DSGVO', aktuell, '<fassung art="original"/>'),
      eintrag: {
        normgeber: 'eu' as const,
        kurztitel: 'DSGVO',
        angebote: [{ fassung: 'original' as const, ...zeiten }],
      },
      ergebnisse: [
        { kurztitel: 'DSGVO', fassung: 'original', art: 'neu' },
        { kurztitel: 'DSGVO', fassung: 'konsolidiert', art: 'nicht-verfuegbar' },
        {
          kurztitel: 'DSGVO',
          fassung: 'konsolidiert-mit-erwaegungsgruenden',
          art: 'nicht-verfuegbar',
        },
      ],
    },
  };
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    const { datei, xml, eintrag, ergebnisse } = staging[normgeber];
    const ziel = auftrag.staging[normgeber];
    const gesetze = [...index.gesetze.filter((gesetz) => gesetz.normgeber !== normgeber), eintrag];
    await schreibe(join(ziel, datei), xml);
    await schreibe(
      join(ziel, indexdatei),
      schreibeDatenbankindex({ ...index, gesetze }, new Date()),
    );
    await schreibe(
      join(ziel, 'ergebnisse.json'),
      JSON.stringify({
        version: 1,
        basiscommit: auftrag.basiscommit,
        release: auftrag.release,
        beginn: q,
        ende: q,
        dauerMs: 0,
        normgeber,
        ...herkunft(normgeber),
        ergebnisse: ergebnisse.map((ergebnis) =>
          ergebnis.art === 'nicht-verfuegbar'
            ? { normgeber, ...ergebnis }
            : { normgeber, ...ergebnis, neu, datei },
        ),
      }),
    );
  }
  const satz = await bereiteCloudPublikationssatzVor({ ...auftrag, workflow: 'gesetze' });
  expect(satz.fehler).toBeUndefined();
  expect((await liesIndex(join(auftrag.ausgabe, 'regulaer'))).gesetze).toEqual([
    { normgeber: 'de-bund', kurztitel: 'BauGB', ...zeiten },
  ]);
  expect(await readdir(join(auftrag.ausgabe, 'regulaer'))).toEqual([
    indexdatei,
    'de-bund',
    'laufberichte',
  ]);
  expect(await readdir(join(auftrag.ausgabe, 'pruefung'))).toEqual([indexdatei, 'de-bw', 'eu']);
  const bericht = JSON.parse(await readFile(join(auftrag.ausgabe, satz.berichtspfad), 'utf8'));
  expect(bericht.publikation).toMatchObject({ erstfreigabe: true, zurueckgehalten: 2 });
  expect(bericht.ergebnisse).toMatchObject([
    { normgeber: 'de-bund', art: 'geaendert', publikation: 'staged' },
    { normgeber: 'de-bw', art: 'neu', publikation: 'erstfreigabe-erforderlich' },
    { normgeber: 'eu', fassung: 'original', publikation: 'erstfreigabe-erforderlich' },
    { normgeber: 'eu', art: 'nicht-verfuegbar' },
    { normgeber: 'eu', art: 'nicht-verfuegbar' },
  ]);
});

// Abgekürzte Hashes, bewegliche Referenzen und Vorab-Releases sind keine Code-Kennung.
it.each(['commit:abc123', 'main', 'commit:refs/heads/main', 'v0.1.3-beta'])(
  'verwirft eine ungültige App-Code-Kennung: %s',
  (release) => {
    expect(() => beginneCloudErgebnisliste({ normgeber: 'de-bund', release })).toThrow(
      'Release muss eine stabile App-Version oder commit: mit vollständigem Git-Hash sein.',
    );
  },
);
