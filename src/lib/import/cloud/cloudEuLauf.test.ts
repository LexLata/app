// Prüft den EU-Cloud-Einstieg und seine Fassungsangebote mit lokalen Formex-Archiven.
import { execFile } from 'node:child_process';
import { copyFile, cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { datenbankGesetzespfad } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { aktualisiereCloudEu } from './cloudEuLauf';

let ordner: string;
const repository = process.cwd();
const archivordner = join(repository, 'src/lib/import/intern/eu/testdaten/formex');
const ersterAbruf = '2026-03-01T10:00:00Z';
const folgeabruf = '2026-03-02T10:00:00Z';
const dsGvoOriginal = '32016R0679';
const dsGvoKonsolidiert = '02016R0679-20160504';
const kombiniert = 'konsolidiert-mit-erwaegungsgruenden';

const lies = (ordner: string, pfad: string) => readFile(join(ordner, pfad), 'utf8');

function antwort(kennung?: string) {
  return Response.json({
    results: { bindings: kennung ? [{ kons: { value: kennung } }] : [] },
  });
}

async function formex(kennung: string) {
  return new Response(
    new Uint8Array(await readFile(join(archivordner, `${encodeURIComponent(kennung)}.fmx4`))),
    {
      headers: { 'content-type': 'application/zip' },
    },
  );
}

async function schreibeGrundbestand(kurztitel: string[], verzeichnis = ordner) {
  const gesetze = kurztitel.map((titel) => `<gesetz>${titel}</gesetz>`).join('');
  await writeFile(
    join(verzeichnis, 'grundbestand.xml'),
    `<grundbestand version="1"><infos><geaendert>2026-01-01T00:00:00Z</geaendert></infos><inhalt><eu>${gesetze}</eu></inhalt></grundbestand>`,
  );
}

beforeEach(async () => {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-cloud-eu-'));
});

afterEach(async () => {
  await rm(ordner, { recursive: true, force: true });
});

it('schreibt über den npm-Einstieg Originaltext und echte Konsolidierung mit unterschiedlichen Metadaten', async () => {
  await schreibeGrundbestand(['GRCh', 'DSGVO']);
  const datei = join(ordner, 'quelle.mjs');
  await writeFile(
    datei,
    `
    import { readFile } from 'node:fs/promises';
    const abrufe = new Set();
    globalThis.fetch = async (url) => {
      if (abrufe.has(url)) throw Error('Doppelter Abruf: ' + url);
      abrufe.add(url);
      if (url.includes('/sparql?')) {
        const bindings = decodeURIComponent(url).includes('32016R0679')
          ? [{ kons: { value: '02016R0679-20160504' } }]
          : [];
        return Response.json({ results: { bindings } });
      }
      const kennung = url.split('/celex/')[1];
      return new Response(await readFile(${JSON.stringify(archivordner)} + '/' + kennung + '.fmx4'), {
        headers: { 'content-type': 'application/zip' },
      });
    };
    const zeit = ${JSON.stringify(ersterAbruf)};
    Date = class extends Date { constructor(...args) { super(...(args.length ? args : [zeit])); } };
  `,
  );
  const npm = process.env.npm_execpath;
  const cliAufruf = npm
    ? [npm, '--prefix', repository, 'run', 'cloudaktualisierung:eu', '--']
    : [join(repository, 'scripts/werkzeuge/cloud/cloudLauf.mjs'), '--eu'];
  const cli = await promisify(execFile)(process.execPath, [...cliAufruf, '--ausgabe', 'staging'], {
    cwd: ordner,
    env: {
      ...process.env,
      INIT_CWD: ordner,
      NODE_OPTIONS: `--import=${pathToFileURL(datei).href}`,
    },
  });
  expect(cli.stdout).toContain('GRCh (konsolidiert): nicht-verfuegbar');
  expect(cli.stdout).toContain('GRCh (original): neu');
  expect(cli.stdout).toContain('DSGVO (original): neu');
  expect(cli.stdout).toContain('DSGVO (konsolidiert): neu');
  const ausgabe = join(ordner, 'staging');
  expect(await readdir(join(ausgabe, 'eu', 'konsolidiert'))).toEqual(['DSGVO.xml']);
  const original = await lies(ausgabe, 'eu/original/DSGVO.xml');
  const konsolidiert = await lies(ausgabe, 'eu/konsolidiert/DSGVO.xml');
  expect(original).toContain('<fassung art="original"/>');
  expect(original).toContain(`CELEX:${dsGvoOriginal}`);
  expect(konsolidiert).toContain('<fassung art="konsolidiert" stichtag="2016-05-04"/>');
  expect(konsolidiert).toContain(`CELEX:${dsGvoKonsolidiert}`);
  const index = await lies(ausgabe, 'datenbankindex.xml');
  const kombiniertXML = await lies(ausgabe, `eu/${kombiniert}/DSGVO.xml`);
  expect(kombiniertXML).toContain('erwaegungsgruendeErgaenzt="true"');
  expect(kombiniertXML.match(/typ="erwaegungsgrund"/g)).toHaveLength(173);
  expect(konsolidiert).not.toContain('typ="erwaegungsgrund"');
  expect(index.match(/<angebot fassung=/g)).toHaveLength(4);
  expect(index).toContain('<angebot fassung="konsolidiert" stichtag="2016-05-04">');
}, 10_000);

it('verwendet die vollständige Konsolidierung an beiden Pfaden bei fehlendem Original', async () => {
  const kurztitel = '2004/38/EG';
  const konsolidierung = '02004L0038-20110616';
  await schreibeGrundbestand([kurztitel]);
  const ausgabe = join(ordner, 'staging');
  const ergebnisse = await aktualisiereCloudEu({
    repository,
    bestand: ordner,
    ausgabe,
    jetzt: () => new Date(ersterAbruf),
    abrufen: async (url) => {
      if (String(url).includes('/sparql?')) return antwort(konsolidierung);
      if (String(url).endsWith(konsolidierung)) return formex(konsolidierung);
      return new Response(null, { status: 503 });
    },
  });
  expect(ergebnisse).toMatchObject([
    { fassung: 'original', art: 'fehler', meldung: expect.stringContaining('HTTP 503') },
    { fassung: 'konsolidiert', art: 'neu' },
    { fassung: kombiniert, art: 'neu' },
  ]);
  const rein = await lies(ausgabe, datenbankGesetzespfad('eu', kurztitel, 'konsolidiert'));
  expect(rein.match(/typ="erwaegungsgrund"/g)).toHaveLength(31);
  expect(rein).not.toContain('erwaegungsgruendeErgaenzt');
  expect(await lies(ausgabe, datenbankGesetzespfad('eu', kurztitel, kombiniert))).toBe(rein);
});

async function dsGvoOhneErwaegungsgruende() {
  const dateien = unzipSync(await readFile(join(archivordner, `${dsGvoOriginal}.fmx4`)));
  for (const [name, inhalt] of Object.entries(dateien)) {
    const xml = strFromU8(inhalt);
    if (xml.includes('<CONSID>'))
      dateien[name] = strToU8(xml.replace(/<GR\.CONSID>[\s\S]*?<\/GR\.CONSID>/g, ''));
  }
  return new Uint8Array(zipSync(dateien));
}

async function dsGvoOhneArtikel() {
  const dateien = unzipSync(await readFile(join(archivordner, `${dsGvoOriginal}.fmx4`)));
  for (const [name, inhalt] of Object.entries(dateien)) {
    const xml = strFromU8(inhalt);
    if (xml.includes('<ARTICLE'))
      dateien[name] = strToU8(xml.replace(/<ARTICLE[\s\S]*?<\/ARTICLE>/g, ''));
  }
  return new Uint8Array(zipSync(dateien));
}

it.each([
  ['fehlendem Original', () => new Response(null, { status: 404 }), 'nicht-verfuegbar'],
  ['Abruffehler des Originals', () => new Response(null, { status: 503 }), 'fehler'],
  [
    // Lesbares Original mit Artikeln, aber ohne CONSID: nachweislich keine Erwägungsgründe.
    'vorhandenem Original ohne Erwägungsgründe',
    async () =>
      new Response(await dsGvoOhneErwaegungsgruende(), {
        headers: { 'content-type': 'application/zip' },
      }),
    'nicht-verfuegbar',
  ],
  [
    'Original ohne Artikel im Haupttext',
    async () =>
      new Response(await dsGvoOhneArtikel(), {
        headers: { 'content-type': 'application/zip' },
      }),
    'fehler',
  ],
  [
    'unbekannter Formex-Struktur',
    () =>
      new Response(
        new Uint8Array(
          zipSync({
            'a.xml': strToU8(
              '<UNBEKANNT><PREAMBLE/><ENACTING.TERMS><ARTICLE/></ENACTING.TERMS></UNBEKANNT>',
            ),
          }),
        ),
        { headers: { 'content-type': 'application/zip' } },
      ),
    'fehler',
  ],
  [
    'defektem Original',
    () =>
      new Response(new Uint8Array(zipSync({ 'a.xml': strToU8('<kaputt') })), {
        headers: { 'content-type': 'application/zip' },
      }),
    'fehler',
  ],
] as const)(
  'klassifiziert die Ergänzung bei %s ohne eigene Erwägungsgründe der Konsolidierung',
  async (_fall, originalantwort, kombiniertArt) => {
    await schreibeGrundbestand(['DSGVO']);
    const ergebnisse = await aktualisiereCloudEu({
      repository,
      bestand: ordner,
      ausgabe: join(ordner, 'staging'),
      jetzt: () => new Date(ersterAbruf),
      abrufen: async (url) => {
        if (String(url).includes('/sparql?')) return antwort(dsGvoKonsolidiert);
        if (String(url).endsWith(dsGvoKonsolidiert)) return formex(dsGvoKonsolidiert);
        return originalantwort();
      },
    });
    const art = (fassung: string) => ergebnisse.find((e) => e.fassung === fassung)?.art;
    expect(art('konsolidiert')).toBe('neu');
    expect(art(kombiniert)).toBe(kombiniertArt);
    if (kombiniertArt === 'nicht-verfuegbar' && _fall === 'fehlendem Original')
      expect(art('original')).toBe('nicht-verfuegbar');
  },
);

async function formexMitAenderung(kennung: string, suchmuster: RegExp) {
  const dateien = unzipSync(await readFile(join(archivordner, `${kennung}.fmx4`)));
  const treffer = Object.entries(dateien)
    .map(([name, inhalt]) => ({ name, xml: strFromU8(inhalt) }))
    .find(({ xml }) => suchmuster.test(xml));
  if (!treffer) throw new Error('Das zu ändernde Formex-Element fehlt.');
  dateien[treffer.name] = strToU8(treffer.xml.replace(suchmuster, '$1 Geänderter Text. '));
  return new Response(new Uint8Array(zipSync(dateien)), {
    headers: { 'content-type': 'application/zip' },
  });
}

it('prüft Zeitstände je Angebot und aktualisiert nach Ausfällen nur bestätigte Änderungen', async () => {
  await schreibeGrundbestand(['DSGVO']);
  const pfad = (fassung: 'original' | 'konsolidiert' | typeof kombiniert) =>
    datenbankGesetzespfad('eu', 'DSGVO', fassung);
  const indexpfad = 'datenbankindex.xml';
  const angebot = (index: string, fassung: string) =>
    index.match(new RegExp(`<angebot fassung="${fassung}"[^>]*>[\\s\\S]*?</angebot>`))?.[0];
  const originaleAenderung = () =>
    formexMitAenderung(
      dsGvoOriginal,
      /(<CONSID(?:\s[^>]*)?>\s*<NP(?:\s[^>]*)?>[\s\S]*?<TXT(?:\s[^>]*)?>)/,
    );
  const konsolidierteAenderung = () => formexMitAenderung(dsGvoKonsolidiert, /(<ALINEA>)(?=[^<])/);

  let bestand = ordner;
  async function pruefeLauf(
    name: string,
    zeit: string,
    original: () => Promise<Response>,
    konsolidierung: () => Promise<Response>,
  ) {
    const ausgabe = join(ordner, name);
    const abrufe: string[] = [];
    let uhrzeit = new Date(zeit);
    const ergebnisse = await aktualisiereCloudEu({
      repository,
      bestand,
      ausgabe,
      jetzt: () => uhrzeit,
      abrufen: async (url) => {
        abrufe.push(String(url));
        if (String(url).includes('/sparql?')) return antwort(dsGvoKonsolidiert);
        if (String(url).endsWith(dsGvoKonsolidiert)) return konsolidierung();
        uhrzeit = new Date(uhrzeit.getTime() + 1000);
        return original();
      },
    });
    expect(abrufe).toHaveLength(3);
    expect(new Set(abrufe).size).toBe(3);
    const index = await lies(ausgabe, indexpfad);
    return { ausgabe, ergebnisse, index };
  }

  const erster = await pruefeLauf(
    'erster',
    ersterAbruf,
    () => formex(dsGvoOriginal),
    () => formex(dsGvoKonsolidiert),
  );
  expect(angebot(erster.index, kombiniert)).toContain(
    `<quellabrufzeit>${ersterAbruf}</quellabrufzeit>`,
  );
  expect(angebot(erster.index, kombiniert)).toContain(
    `<letzteNeuerung>${ersterAbruf}</letzteNeuerung>`,
  );
  expect(angebot(erster.index, 'konsolidiert')).toContain('2026-03-01T10:00:01Z');
  await copyFile(join(bestand, 'grundbestand.xml'), join(erster.ausgabe, 'grundbestand.xml'));
  bestand = erster.ausgabe;
  const altXML = await lies(bestand, pfad(kombiniert));

  const ausfall = await pruefeLauf(
    'http-ausfall',
    folgeabruf,
    async () => new Response(null, { status: 503 }),
    konsolidierteAenderung,
  );
  expect(ausfall.ergebnisse).toMatchObject([
    { fassung: 'original', art: 'fehler' },
    { fassung: 'konsolidiert', art: 'geaendert' },
    {
      fassung: kombiniert,
      art: 'fehler',
      meldung: expect.stringMatching(/Erwägungsgründe.*HTTP 503/),
    },
  ]);
  expect(angebot(ausfall.index, kombiniert)).toBe(angebot(erster.index, kombiniert));
  expect(await lies(bestand, pfad(kombiniert))).toBe(altXML);
  await expect(lies(ausfall.ausgabe, pfad(kombiniert))).rejects.toMatchObject({ code: 'ENOENT' });

  const formatfehler = await pruefeLauf(
    'formatfehler',
    folgeabruf,
    async () => new Response('kein ZIP', { headers: { 'content-type': 'application/zip' } }),
    konsolidierteAenderung,
  );
  expect(formatfehler.ergebnisse).toMatchObject([
    { fassung: 'original', art: 'fehler' },
    { fassung: 'konsolidiert', art: 'geaendert' },
    {
      fassung: kombiniert,
      art: 'fehler',
      meldung: expect.stringMatching(/Erwägungsgründe.*Original/),
    },
  ]);
  expect(angebot(formatfehler.index, kombiniert)).toBe(angebot(erster.index, kombiniert));

  await cp(ausfall.ausgabe, bestand, { recursive: true });
  const wieder = await pruefeLauf(
    'wieder',
    '2026-03-03T10:00:00Z',
    () => formex(dsGvoOriginal),
    konsolidierteAenderung,
  );
  expect(wieder.ergebnisse).toMatchObject([
    { fassung: 'original', art: 'unveraendert' },
    { fassung: 'konsolidiert', art: 'unveraendert' },
    { fassung: kombiniert, art: 'geaendert' },
  ]);
  expect(angebot(wieder.index, kombiniert)).toContain(
    '<letzteNeuerung>2026-03-03T10:00:00Z</letzteNeuerung>',
  );
  await cp(wieder.ausgabe, bestand, { recursive: true });

  const originalGeaendert = await pruefeLauf(
    'original-geaendert',
    '2026-03-04T10:00:00Z',
    originaleAenderung,
    konsolidierteAenderung,
  );
  expect(originalGeaendert.ergebnisse).toMatchObject([
    { fassung: 'original', art: 'geaendert' },
    { fassung: 'konsolidiert', art: 'unveraendert' },
    { fassung: kombiniert, art: 'geaendert' },
  ]);
  expect(angebot(originalGeaendert.index, 'konsolidiert')).toContain(
    '<letzteNeuerung>2026-03-02T10:00:01Z</letzteNeuerung>',
  );
}, 30_000);

it('begrenzt auch die Komponentenabrufe auf drei und liefert Ergebnisse in Grundbestandsreihenfolge', async () => {
  const titel = ['DSGVO', 'GRCh', 'Rom-I-VO', 'Rom-II-VO'];
  await schreibeGrundbestand(titel);
  const abrufe: string[] = [];
  let laufend = 0;
  let maximum = 0;
  const ergebnisse = await aktualisiereCloudEu({
    repository,
    bestand: ordner,
    ausgabe: join(ordner, 'staging'),
    jetzt: () => new Date(ersterAbruf),
    abrufen: async (url) => {
      abrufe.push(String(url));
      maximum = Math.max(maximum, ++laufend);
      await new Promise((weiter) => setTimeout(weiter, 15));
      laufend--;
      if (String(url).includes('/sparql?')) {
        return antwort(
          decodeURIComponent(String(url)).includes(dsGvoOriginal) ? dsGvoKonsolidiert : undefined,
        );
      }
      const kennung = decodeURIComponent(String(url).split('/celex/')[1] ?? '');
      return formex(kennung);
    },
  });
  expect(maximum).toBe(3);
  expect(new Set(abrufe).size).toBe(abrufe.length);
  expect(abrufe).toHaveLength(9);
  expect(ergebnisse.map(({ kurztitel, fassung }) => [kurztitel, fassung])).toEqual(
    titel.flatMap((kurztitel) => [
      [kurztitel, 'original'],
      [kurztitel, 'konsolidiert'],
      [kurztitel, kombiniert],
    ]),
  );
}, 10_000);
