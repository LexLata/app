// Prüft den BW-Abgleich und sein Staging mit lokalen Portalantworten.
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aktualisiereImportindex } from '@/lib/import/importindex/importindex.index';
import {
  importindexFachinhalt,
  validiereCloudImportindex,
  validiereImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { leseDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { aktualisiereCloudImportindexBw } from './cloudImportindexBw';

// Die bisherigen Fälle prüfen die Schalterstellung „Landesrecht aktiv“; einzelne Fälle schalten es ab.
const landesrecht = vi.hoisted(() => ({ landesrechtAktiv: true }));
vi.mock('@/lib/import/cloud/cloudKonfiguration', async (importiere) => {
  const original = await importiere<typeof import('@/lib/import/cloud/cloudKonfiguration')>();
  const konfiguration = () => ({ ...original.CLOUD_KONFIGURATION, ...landesrecht });
  return {
    ...original,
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

const { starteBrowser, invoke } = vi.hoisted(() => ({ starteBrowser: vi.fn(), invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/path', () => ({ join }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir,
  readTextFile: (pfad: string) => readFile(pfad, 'utf8'),
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: () => Promise.resolve(new Response()) }));
vi.mock('playwright', () => ({ chromium: { launch: starteBrowser } }));

const n = '2026-03-01T10:00:00Z';
const q = '2026-03-02T10:00:00Z';
const folge = '2026-03-03T10:00:00Z';
const pfad = 'importindizes/de-bw.xml';
const indexpfad = 'datenbankindex.xml';
const zahlen = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];

let ordner: string;
beforeEach(async () => {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-index-bw-'));
  starteBrowser.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(q));
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(ordner, { recursive: true, force: true });
});

async function testbestand() {
  const repository = join(ordner, 'app');
  const bestand = join(ordner, 'bestand');
  const ausgabe = join(ordner, 'staging');
  const ressourcen = join(repository, 'src-tauri/resources');
  await Promise.all([
    mkdir(join(repository, 'docs/schema'), { recursive: true }),
    mkdir(join(ressourcen, 'importindizes'), { recursive: true }),
    mkdir(join(bestand, 'importindizes'), { recursive: true }),
  ]);
  const eintraege = zahlen.map(
    (zahl) =>
      `        <gesetz>
            <langtitel>Beispiel ${zahl}</langtitel>
            <kurztitel>B${zahl}</kurztitel>
            <abrufkennung>b${zahl}</abrufkennung>
        </gesetz>`,
  );
  const xml = `<importindex version="1">
    <infos>
        <quellabrufzeit>${n}</quellabrufzeit>
        <letzteNeuerung>${n}</letzteNeuerung>
        <normgeber>de-bw</normgeber>
        <datenquelle name="Landesrecht BW"/>
    </infos>
    <inhalt>
${eintraege.join('\n')}
    </inhalt>
</importindex>`;
  await Promise.all([
    copyFile('docs/schema/importindex.rng', join(repository, 'docs/schema/importindex.rng')),
    copyFile('docs/doku/testdaten/grundbestand.xml', join(bestand, 'grundbestand.xml')),
    writeFile(join(ressourcen, pfad), xml),
  ]);
  return { repository, bestand, ausgabe, ressourcen, abrufen: vi.fn<typeof fetch>() };
}

function zeile(kurztitel: string, langtitel: string, id: string) {
  return `<tr><td><a title="${kurztitel}" data-juris-link='{"linkMeta":{"docId":"${id}","part":"R"}}'></a></td><td align="left">${langtitel}</td></tr>`;
}

function link(kennung: string) {
  return `<span id="permaElgf_fixture"><span class="break-uri">https://www.landesrecht-bw.de/perma?j=${kennung}_BW</span></span>`;
}

function portal(liefereHTML: (url: URL) => string) {
  const besuche: URL[] = [];
  let aktiv = 0;
  let maximalAktiv = 0;
  const schliesseBrowser = vi.fn(async () => {});
  starteBrowser.mockImplementation(async () => ({
    close: schliesseBrowser,
    newContext: async () => {
      aktiv++;
      maximalAktiv = Math.max(maximalAktiv, aktiv);
      let adresse: URL;
      let html = '';
      return {
        close: async () => {
          aktiv--;
        },
        newCDPSession: async () => ({ on: vi.fn(), send: vi.fn() }),
        newPage: async () => ({
          setDefaultTimeout: vi.fn(),
          goto: async (url: string) => {
            adresse = new URL(url);
            besuche.push(adresse);
            html = liefereHTML(adresse);
            return { ok: () => true };
          },
          url: () => adresse.href,
          waitForFunction: async () => ({ jsonValue: async () => html, dispose: vi.fn() }),
        }),
      };
    },
  }));
  return { besuche, schliesseBrowser, maximalAktiv: () => maximalAktiv, aktiv: () => aktiv };
}

function uebersicht(anzahl: number, zusatz = '') {
  return `<table>${zahlen
    .slice(0, anzahl)
    .map((zahl) => zeile(`B${zahl}`, `Beispiel ${zahl}`, zahl))
    .join('')}${zusatz}</table>`;
}

it('bestätigt den Ressourcen-Bootstrap und schreibt bei der Folgeprüfung nur Q', async () => {
  const auftrag = await testbestand();
  const browser = portal(() => uebersicht(10));
  expect(await aktualisiereCloudImportindexBw(auftrag)).toMatchObject({
    art: 'neu',
    neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(n) },
  });
  const xml = await readFile(join(auftrag.ausgabe, pfad), 'utf8');
  expect(xml).not.toContain('quellabrufzeit');
  expect(xml).toContain(`<letzteNeuerung>${n}</letzteNeuerung>`);
  await Promise.all([
    copyFile(join(auftrag.ausgabe, pfad), join(auftrag.bestand, pfad)),
    copyFile(join(auftrag.ausgabe, indexpfad), join(auftrag.bestand, indexpfad)),
  ]);
  const ausgabe = join(ordner, 'folge');
  vi.setSystemTime(new Date(folge));
  expect(await aktualisiereCloudImportindexBw({ ...auftrag, ausgabe })).toMatchObject({
    art: 'unveraendert',
    neu: { quellabrufzeit: new Date(folge), letzteNeuerung: new Date(n) },
  });
  expect(await readdir(ausgabe)).toEqual([indexpfad]);
  expect(browser.besuche).toHaveLength(18);
  expect(browser.schliesseBrowser).toHaveBeenCalledTimes(2);
  expect(browser.maximalAktiv()).toBe(1);
  expect(browser.aktiv()).toBe(0);
});

it('hält zwei mögliche Entfernungen bei gleicher Anzahl für die manuelle Prüfung zurück', async () => {
  const auftrag = await testbestand();
  portal(() => uebersicht(8));
  const ergebnis = await aktualisiereCloudImportindexBw(auftrag);
  expect(ergebnis).toMatchObject({
    art: 'auffaellig',
    neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(q) },
    plausibilitaet: {
      anzahlAlt: 10,
      anzahlNeu: 10,
      gleicheEintraege: 8,
      neuAlsMoeglicherweiseEntferntMarkiert: 2,
      gruende: ['moeglicherweise-entfernt'],
    },
  });
  const xml = await readFile(join(auftrag.ausgabe, 'pruefung', pfad), 'utf8');
  expect(xml.match(/moeglicherweiseEntfernt=/g)).toHaveLength(2);
  const datenbankindex = await readFile(join(auftrag.ausgabe, indexpfad), 'utf8');
  expect(leseDatenbankindex(datenbankindex, new Date(q)).importindizes).toHaveLength(0);
});

it('gleicht eine weitere Fassung zum selben Permalink in App und Cloud identisch ab', async () => {
  const auftrag = await testbestand();
  const liefereHTML = (url: URL) => {
    const id = url.searchParams.get('d');
    if (id === 'neu') return link('b01');
    if (id === 'unbrauchbar') return '<p>Kein guter Permalink</p>';
    return uebersicht(
      10,
      zeile('VwG', 'Verwaltungsgesetz', 'neu') + zeile('X', 'Gesetz X', 'unbrauchbar'),
    );
  };
  const browser = portal(liefereHTML);
  const appBestand = join(ordner, 'appdaten');
  const appIndex = join(appBestand, pfad);
  await mkdir(join(appBestand, 'importindizes'), { recursive: true });
  await copyFile(join(auftrag.ressourcen, pfad), appIndex);
  invoke.mockImplementation((befehl: string, argumente: Record<string, string>) => {
    switch (befehl) {
      case 'datenordner_pfad':
        return Promise.resolve(appBestand);
      case 'lade_landesrecht_uebersichtsseite':
        return Promise.resolve(
          liefereHTML(new URL(`https://www.landesrecht-bw.de/perma?d=${argumente.dokId}`)),
        );
      case 'lade_landesrecht_dokumentseite':
        return Promise.resolve(liefereHTML(new URL(argumente.url ?? '')));
      case 'datei_sperre_erwerben':
        return Promise.resolve('token');
      case 'datei_sperre_freigeben':
        return Promise.resolve();
      case 'atomar_datei_schreiben':
        return writeFile(join(appBestand, argumente.relativerPfad ?? ''), argumente.inhalt ?? '');
      default:
        throw new Error(`Unerwarteter Tauri-Befehl: ${befehl}`);
    }
  });
  expect(await aktualisiereImportindex('de-bw')).toMatchObject({ erfolg: true, anzahl: 1 });
  const app = validiereImportindex(await readFile(appIndex, 'utf8'), 'de-bw');
  expect(await aktualisiereCloudImportindexBw(auftrag)).toMatchObject({ art: 'neu' });
  const xml = await readFile(join(auftrag.ausgabe, pfad), 'utf8');
  const cloud = validiereCloudImportindex(xml, 'de-bw');
  expect(importindexFachinhalt(cloud.doc)).toBe(importindexFachinhalt(app.doc));
  expect(app.letzteNeuerung).toEqual(new Date(q));
  expect(cloud.letzteNeuerung).toEqual(new Date(q));
  expect(xml.match(/<abrufkennung>b01<\/abrufkennung>/g)).toHaveLength(2);
  expect(xml.match(/<kurztitel[^>]*>LVG<\/kurztitel>/g)).toHaveLength(1);
  expect(xml).not.toContain('Gesetz X');
  expect(browser.besuche).toHaveLength(11);
  expect(browser.maximalAktiv()).toBe(1);
  expect(browser.aktiv()).toBe(0);
  expect(browser.schliesseBrowser).toHaveBeenCalledOnce();
});

it('erzeugt den Index ohne eine fehlgeschlagene Dokumentseite und meldet sie', async () => {
  const auftrag = await testbestand();
  const browser = portal((url) => {
    if (url.searchParams.get('d') === 'neu') throw new Error('Teststörung');
    return uebersicht(10, zeile('N', 'Neues Gesetz', 'neu'));
  });
  expect(await aktualisiereCloudImportindexBw(auftrag)).toMatchObject({
    art: 'neu',
    permalinkFehlgeschlagen: 1,
    plausibilitaet: { gruende: [], anzahlNeu: 10 },
  });
  const xml = await readFile(join(auftrag.ausgabe, pfad), 'utf8');
  expect(xml).not.toContain('Neues Gesetz');
  expect(xml.match(/<gesetz>/g)).toHaveLength(10);
  expect(browser.aktiv()).toBe(0);
});

it('hält bei großer Lücke durch fehlgeschlagene Dokumentseiten zur Prüfung zurück', async () => {
  const auftrag = await testbestand();
  const neue = zahlen.slice(3).map((zahl) => zeile(`N${zahl}`, `Neufassung ${zahl}`, `neu${zahl}`));
  portal((url) => {
    if (url.searchParams.get('d')?.startsWith('neu')) throw new Error('Teststörung');
    return uebersicht(3, neue.join(''));
  });
  expect(await aktualisiereCloudImportindexBw(auftrag)).toMatchObject({
    art: 'auffaellig',
    permalinkFehlgeschlagen: 7,
    plausibilitaet: { gruende: expect.arrayContaining(['moeglicherweise-entfernt']) },
  });
  expect(await readdir(join(auftrag.ausgabe, 'pruefung', 'importindizes'))).toEqual(['de-bw.xml']);
});

it.each(['leer', 'uebersicht', 'abbruch'] as const)(
  'bestätigt bei %s keinen Stand und schließt Chromium',
  async (art) => {
    const auftrag = await testbestand();
    const abbruch = new AbortController();
    const browser = portal(() => {
      if (art === 'abbruch') abbruch.abort(new Error('Abbruch im Test'));
      if (art === 'leer') return '<p>Leere Übersicht</p>';
      if (art === 'uebersicht') throw new Error('Teststörung');
      return uebersicht(10, zeile('N', 'Neues Gesetz', 'neu'));
    });
    const lauf = aktualisiereCloudImportindexBw({ ...auftrag, signal: abbruch.signal });
    await expect(lauf).resolves.toMatchObject({ art: 'fehler', fehler: { art } });
    await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(browser.aktiv()).toBe(0);
    expect(browser.schliesseBrowser).toHaveBeenCalledOnce();
  },
);
