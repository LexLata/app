// Prüft Bootstrap, Folgeläufe und Abbruch der Bundesrecht-Cloud mit ausschließlich lokalen Quellen.
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { aktualisiereCloudBund as aktualisiereBund } from './cloudBundLauf';
import { oeffneCloudBundQuelle, oeffneQuantlawBundQuelle } from './bund-quelle/bund-quelle.index';
import {
  legeQuantlawArchivAn,
  quantlawOriginal,
  type QuantlawArchivstand,
} from '@/test/import/quantlawArchivAttrappe';

// Die meisten Fälle prüfen nur die Gesetzesergebnisse über die ausdrücklich gewählte
// Originalquelle (Standard ist QuantLaw); der Herkunftsnachweis hat eigene Fälle.
const aktualisiereCloudBund = (auftrag: Parameters<typeof aktualisiereBund>[0]) =>
  aktualisiereBund({
    oeffneQuelle: (kontext) => oeffneCloudBundQuelle('gesetze-im-internet', kontext),
    ...auftrag,
  }).then(({ ergebnisse }) => ergebnisse);

let ordner: string;
const repository = process.cwd();
const titel = ['HGB', 'BGB', 'StGB', 'ZPO', 'StPO', 'GG', 'BVerfGG'];
const ersterAbruf = '2026-03-01T10:00:00Z';
const folgeabruf = '2026-03-02T10:00:00Z';

function quelltext(kurztitel: string) {
  return `<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>${kurztitel}</jurabk><langue>Testgesetz ${kurztitel}</langue></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein erster Satz. Siehe § 8 SGB VIII.</P></Content></text></textdaten></norm></dokumente>`;
}

function zip(xml: string) {
  return Uint8Array.from(zipSync({ 'gesetz.xml': strToU8(xml) })).buffer;
}

async function schreibeGrundbestand(kurztitel: string[], verzeichnis = ordner) {
  const gesetze = kurztitel.map((titel) => `<gesetz>${titel}</gesetz>`).join('');
  await writeFile(
    join(verzeichnis, 'grundbestand.xml'),
    `<grundbestand version="1"><infos><geaendert>2026-01-01T00:00:00Z</geaendert></infos><inhalt><de-bund>${gesetze}</de-bund></inhalt></grundbestand>`,
  );
}

const lies = (ordner: string, pfad: string) => readFile(join(ordner, pfad), 'utf8');
const gesetzPfad = (kurztitel: string) => `de-bund/${kurztitel}.xml`;

beforeEach(async () => {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-cloud-bund-'));
});

afterEach(async () => {
  await rm(ordner, { recursive: true, force: true });
});

it('führt den npm-Einstieg mit der Standardquelle QuantLaw aus und bestätigt anschließend nur Q', async () => {
  await schreibeGrundbestand(['BauGB']);
  // Archivierungsbeginn lokal +01:00, also Q = ersterAbruf bzw. folgeabruf (UTC).
  const archivstand = (zeit: string): QuantlawArchivstand => ({
    toc: [['bbaug', 'Baugesetzbuch *)']],
    dateien: {
      'bbaug/BJNR003410960.xml': quantlawOriginal(
        'BJNR003410960',
        'Baugesetzbuch<FnR ID="F1"/>',
        '<jurabk>BBauG</jurabk><amtabk>BauGB</amtabk>',
        'Ein erster Satz. Siehe § 8 SGB VIII.',
      ),
    },
    log: `- ${zeit}\n`,
    zeit,
  });
  const erstesArchiv = await legeQuantlawArchivAn(ordner, archivstand('2026-03-01T11:00:00'));
  // Externe Abhängigkeiten im CLI-Prozess: Git-Clone des öffentlichen Archivs auf das lokale
  // Fixture umlenken, jeden Netzabruf der Originalquelle ablehnen, Uhr festsetzen.
  const adapter = join(ordner, 'quelle.mjs');
  await writeFile(
    adapter,
    `import childProcess from 'node:child_process';
     import { syncBuiltinESMExports } from 'node:module';
     import { promisify } from 'node:util';
     const original = childProcess.execFile;
     const umlenken = (args) => Array.isArray(args)
       ? args.map((arg) => arg === 'https://github.com/QuantLaw/gesetze-im-internet.git' ? ${JSON.stringify(erstesArchiv.url)} : arg)
       : args;
     childProcess.execFile = function (datei, args, ...rest) {
       return original.call(this, datei, umlenken(args), ...rest);
     };
     childProcess.execFile[promisify.custom] = (datei, args, ...rest) =>
       promisify(original)(datei, umlenken(args), ...rest);
     syncBuiltinESMExports();
     globalThis.fetch = async (url) => { throw Error(String(url)); };
     const zeit = '2026-03-01T12:00:00Z';
     Date = class extends Date { constructor(...args) { super(...(args.length ? args : [zeit])); } };
    `,
  );
  const ersterStand = join(ordner, 'erster-stand');
  const npm = process.env.npm_execpath;
  const cliAufruf = npm
    ? [npm, '--prefix', repository, 'run', 'cloudaktualisierung:bund', '--']
    : [join(repository, 'scripts/werkzeuge/cloud/cloudLauf.mjs'), '--bund'];
  const cli = await promisify(execFile)(
    process.execPath,
    [...cliAufruf, '--ausgabe', 'erster-stand'],
    {
      cwd: ordner,
      env: {
        ...process.env,
        INIT_CWD: ordner,
        NODE_OPTIONS: `--import=${pathToFileURL(adapter).href}`,
      },
    },
  );
  expect(cli.stdout).toContain('BauGB: neu');
  expect(cli.stdout).toContain(`Bundesquelle quantlaw (Commit ${erstesArchiv.commit}`);
  expect(cli.stdout).toMatch(/Ergebnisliste: .*erster-stand[\\/]ergebnisse\.json/u);
  const liste = JSON.parse(await lies(ersterStand, 'ergebnisse.json'));
  expect(liste.herkunft).toEqual({
    datenquelle: 'quantlaw',
    status: 'bestaetigt',
    archiv: { commit: erstesArchiv.commit, archivierungsbeginn: ersterAbruf },
  });
  expect(liste.ergebnisse).toMatchObject([
    {
      datei: gesetzPfad('BauGB'),
      neu: {
        quellabrufzeit: new Date(ersterAbruf).toISOString(),
        letzteNeuerung: new Date(ersterAbruf).toISOString(),
      },
    },
  ]);
  const altXML = await lies(ersterStand, gesetzPfad('BauGB'));
  expect(altXML).toContain('gesetz="SGB 8" normgeber="de-bund" norm="§ 8"');
  expect(altXML).toContain(`<letzteNeuerung>${ersterAbruf}</letzteNeuerung>`);
  expect(altXML).not.toMatch(/<(?:quellabrufzeit|importweg)>/);
  expect(await lies(ersterStand, 'datenbankindex.xml')).toContain(
    `<quellabrufzeit>${ersterAbruf}</quellabrufzeit>`,
  );

  await copyFile(join(ordner, 'grundbestand.xml'), join(ersterStand, 'grundbestand.xml'));
  const folgearchiv = await legeQuantlawArchivAn(ordner, archivstand('2026-03-02T11:00:00'));
  const ausgabe = join(ordner, 'zweiter-lauf');
  const jetzt = () => new Date('2026-03-02T12:00:00Z');
  expect(
    await aktualisiereBund({
      repository,
      bestand: ersterStand,
      ausgabe,
      jetzt,
      abrufen: async () => {
        throw new Error('Die Originalquelle darf nicht abgefragt werden.');
      },
      oeffneQuelle: (kontext) => oeffneQuantlawBundQuelle({ ...kontext, url: folgearchiv.url }),
    }).then(({ ergebnisse }) => ergebnisse),
  ).toMatchObject([{ kurztitel: 'BauGB', art: 'unveraendert' }]);
  expect(await readdir(ausgabe)).toEqual(['datenbankindex.xml']);
  const index = await lies(ausgabe, 'datenbankindex.xml');
  expect(index).toContain(`<letzteNeuerung>${ersterAbruf}</letzteNeuerung>`);
  expect(index).toContain(`<quellabrufzeit>${folgeabruf}</quellabrufzeit>`);
  expect(await lies(ersterStand, gesetzPfad('BauGB'))).toBe(altXML);
}, 30_000);

it('bewahrt den bestätigten Altstand bei HTTP-, ZIP- und Parsefehlern sowie fehlender Abrufkennung', async () => {
  const altTitel = titel.slice(0, 3);
  await schreibeGrundbestand(altTitel);
  const ersterStand = join(ordner, 'erster-stand');
  await aktualisiereCloudBund({
    repository,
    bestand: ordner,
    ausgabe: ersterStand,
    jetzt: () => new Date(ersterAbruf),
    abrufen: async (url) => {
      const kurztitel = altTitel.find((titel) => String(url).includes(`/${titel.toLowerCase()}/`));
      if (!kurztitel) throw new Error(String(url));
      return new Response(zip(quelltext(kurztitel)));
    },
  });
  const alteDateien = await Promise.all(
    altTitel.map((titel) => lies(ersterStand, gesetzPfad(titel))),
  );
  const alterIndex = await lies(ersterStand, 'datenbankindex.xml');
  await schreibeGrundbestand([...altTitel, 'UnbekanntG', 'ZPO', 'GG'], ersterStand);
  const ausgabe = join(ordner, 'zweiter-lauf');
  const ergebnisse = await aktualisiereCloudBund({
    repository,
    bestand: ersterStand,
    ausgabe,
    jetzt: () => new Date(folgeabruf),
    abrufen: async (url) => {
      if (String(url).includes('/hgb/')) return new Response(null, { status: 503 });
      if (String(url).includes('/bgb/')) return new Response('kaputtes ZIP');
      if (String(url).includes('/gg/')) return new Response(zip(quelltext('GG')));
      return new Response(zip('<unvollständig>'));
    },
  });
  expect(ergebnisse).toMatchObject([
    { kurztitel: 'HGB', art: 'fehler', meldung: expect.stringContaining('HTTP 503') },
    { kurztitel: 'BGB', art: 'fehler', meldung: expect.stringContaining('ZIP konnte nicht') },
    { kurztitel: 'StGB', art: 'fehler', meldung: expect.any(String) },
    { kurztitel: 'UnbekanntG', art: 'fehler', meldung: expect.stringContaining('Abrufkennung') },
    { kurztitel: 'ZPO', art: 'fehler', meldung: expect.any(String) },
    { kurztitel: 'GG', art: 'neu' },
  ]);
  expect(await readdir(join(ausgabe, 'de-bund'))).toEqual(['GG.xml']);
  const neuerIndex = await lies(ausgabe, 'datenbankindex.xml');
  const eintraege = (xml: string) => xml.match(/<gesetz>[\s\S]*?<\/gesetz>/g) ?? [];
  expect(eintraege(neuerIndex)).toEqual([
    ...eintraege(alterIndex),
    expect.stringContaining('<kurztitel>GG</kurztitel>'),
  ]);
  expect(await Promise.all(altTitel.map((titel) => lies(ersterStand, gesetzPfad(titel))))).toEqual(
    alteDateien,
  );

  await schreibeGrundbestand([...altTitel, 'hgb'], ersterStand);
  const kollisionsausgabe = join(ordner, 'kollision');
  await expect(
    aktualisiereCloudBund({
      repository,
      bestand: ersterStand,
      ausgabe: kollisionsausgabe,
      abrufen: async () => {
        throw new Error('Bestandsprüfung hätte den Abruf verhindern müssen.');
      },
    }),
  ).rejects.toThrow('Doppelter Kurztitel');
  await expect(readdir(kollisionsausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await lies(ersterStand, 'datenbankindex.xml')).toBe(alterIndex);
});

it('begrenzt parallele Abrufe auf fünf und schreibt in Grundbestandsreihenfolge', async () => {
  await schreibeGrundbestand(titel);
  const ausgabe = join(ordner, 'staging');
  let laufend = 0;
  let maximum = 0;
  const ergebnisse = await aktualisiereCloudBund({
    repository,
    bestand: ordner,
    ausgabe,
    jetzt: () => new Date(ersterAbruf),
    abrufen: async (url) => {
      const kurztitel = titel.find((titel) => String(url).includes(`/${titel.toLowerCase()}/`));
      if (!kurztitel) throw new Error(String(url));
      maximum = Math.max(maximum, ++laufend);
      await new Promise((weiter) =>
        setTimeout(weiter, (titel.length - titel.indexOf(kurztitel)) * 10),
      );
      laufend--;
      return new Response(zip(quelltext(kurztitel)));
    },
  });
  expect(maximum).toBe(5);
  expect(ergebnisse).toMatchObject(titel.map((kurztitel) => ({ kurztitel, art: 'neu' })));
  const index = await lies(ausgabe, 'datenbankindex.xml');
  expect(Array.from(index.matchAll(/<kurztitel>(.*?)<\/kurztitel>/g), (match) => match[1])).toEqual(
    titel,
  );
});

it('bricht laufende Abrufe ab und beginnt keine weiteren', async () => {
  await schreibeGrundbestand(titel);
  await mkdir(join(ordner, 'ausgaben'));
  const ausgabe = join(ordner, 'ausgaben', 'abbruch');
  const steuerung = new AbortController();
  const grund = new Error('Abbruch im Test');
  let begonnen = 0;
  let abgebrochen = 0;
  await expect(
    aktualisiereCloudBund({
      repository,
      bestand: ordner,
      ausgabe,
      signal: steuerung.signal,
      abrufen: async (_url, optionen) =>
        new Promise((_erfolg, ablehnen) => {
          const signal = optionen?.signal;
          if (!signal) throw new Error('Abruf ohne Abbruchsignal');
          signal.addEventListener(
            'abort',
            () => {
              abgebrochen++;
              ablehnen(signal.reason);
            },
            { once: true },
          );
          if (++begonnen === 5) steuerung.abort(grund);
        }),
    }),
  ).rejects.toBe(grund);
  expect(begonnen).toBe(5);
  expect(abgebrochen).toBe(5);
  expect(await readdir(join(ordner, 'ausgaben'))).toEqual([]);
});

it('hält auffällige Änderungen separat und schreibt gewöhnliche Teilresultate trotz Quellenstörung', async () => {
  await schreibeGrundbestand(['BGB', 'HGB', 'StGB']);
  const bestand = join(ordner, 'alt');
  await aktualisiereCloudBund({
    repository,
    bestand: ordner,
    ausgabe: bestand,
    jetzt: () => new Date(ersterAbruf),
    abrufen: async (url) =>
      new Response(
        zip(
          quelltext(
            String(url).includes('/bgb/') ? 'BGB' : String(url).includes('/hgb/') ? 'HGB' : 'StGB',
          ),
        ),
      ),
  });
  await schreibeGrundbestand(['BGB', 'HGB', 'StGB', 'GG'], bestand);
  const ausgabe = join(ordner, 'neu');
  const altindex = await lies(bestand, 'datenbankindex.xml');
  const ergebnisse = await aktualisiereCloudBund({
    repository,
    bestand,
    ausgabe,
    jetzt: () => new Date(folgeabruf),
    abrufen: async (url) => {
      if (String(url).includes('/bgb/'))
        return new Response(zip(quelltext('BGB').replace('Ein erster Satz.', 'Ein andrer Satz.')));
      if (String(url).includes('/gg/')) return new Response(zip(quelltext('GG')));
      throw new Error('Zugangsdaten: geheim; Datei /vertraulich');
    },
  });
  expect(ergebnisse).toMatchObject([
    {
      kurztitel: 'BGB',
      art: 'auffaellig',
      datei: gesetzPfad('BGB'),
      alt: { quellabrufzeit: new Date(ersterAbruf), letzteNeuerung: new Date(ersterAbruf) },
      neu: { quellabrufzeit: new Date(folgeabruf), letzteNeuerung: new Date(folgeabruf) },
      plausibilitaet: { gruende: ['satzueberlappung'], gleicheSaetze: 1 },
    },
    { kurztitel: 'HGB', art: 'fehler', fehlerkategorie: 'verarbeitung' },
    { kurztitel: 'StGB', art: 'fehler' },
    { kurztitel: 'GG', art: 'neu' },
  ]);
  expect(JSON.stringify(ergebnisse)).not.toMatch(/geheim|vertraulich/);
  expect(await readdir(join(ausgabe, 'de-bund'))).toEqual(['GG.xml']);
  expect(await readdir(join(ausgabe, 'pruefung', 'de-bund'))).toEqual(['BGB.xml']);
  const auszug = (xml: string) =>
    xml.match(/<gesetz>[\s\S]*?<kurztitel>BGB<\/kurztitel>[\s\S]*?<\/gesetz>/u)?.[0];
  expect(auszug(await lies(ausgabe, 'datenbankindex.xml'))).toBe(auszug(altindex));
  expect(auszug(await lies(ausgabe, 'pruefung/datenbankindex.xml'))).toContain(folgeabruf);
  expect(await lies(bestand, 'datenbankindex.xml')).toBe(altindex);
});

it('schreibt bei Strukturfehlern weder Staging noch Ergebnisliste', async () => {
  await schreibeGrundbestand(['BGB']);
  await writeFile(join(ordner, 'datenbankindex.xml'), '<nicht-portabler-bestand/>');
  const args = [
    join(repository, 'scripts/werkzeuge/cloud/cloudLauf.mjs'),
    '--bund',
    '--ausgabe',
    'neu',
  ];
  const env = { ...process.env, INIT_CWD: ordner };
  const ergebnis = await promisify(execFile)(process.execPath, args, { cwd: ordner, env }).catch(
    (fehler: Error & { code: number; stdout: string }) => fehler,
  );
  expect(ergebnis).toMatchObject({ code: 1 });
  expect(ergebnis.stdout).not.toContain('Ergebnisliste');
  await expect(readdir(join(ordner, 'neu'))).rejects.toMatchObject({ code: 'ENOENT' });
});
