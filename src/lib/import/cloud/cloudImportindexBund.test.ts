// Prüft Cloud-Staging, Bootstrap, Grundbestandsschutz und Berichte mit lokalem TOC und ZIPs.
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { aktualisiereCloudImportindex } from './cloudImportindex';
import { aktualisiereCloudImportindexBund as aktualisiereBund } from './cloudImportindexBund';

// Ausdrücklich gewählte Originalquelle; QuantLaw (Standard) prüft cloudImportindexQuantlaw.
const aktualisiereCloudImportindexBund = (auftrag: Parameters<typeof aktualisiereBund>[0]) =>
  aktualisiereBund(auftrag, 'gesetze-im-internet').then(({ importindex }) => importindex);
import { leseDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  importindexXmlFuerReferenzen,
  parseImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { bundIndexquelle } from '@/test/import/bundTocAttrappe';
import { legeQuantlawArchivAn, quantlawOriginal } from '@/test/import/quantlawArchivAttrappe';
import { oeffneQuantlawBundQuelle } from './bund-quelle/bund-quelle.index';
import { beschreibeFehler } from './cloudErgebnisse';
import { beginneCloudErgebnisliste } from './cloudLaufbericht';
import { leseStaging } from './publikation/stagingLesen';
import { CLOUD_KONFIGURATION } from './cloudKonfiguration';

const teile = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const n = '2026-01-01T10:00:00Z';
const q = '2026-01-02T10:00:00Z';
const aktuell = '2026-01-03T10:00:00Z';
const datei = 'importindizes/de-bund.xml';
const indexdatei = 'datenbankindex.xml';
const infos = `<normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/>`;

function gesetz(teil: string) {
  return `<gesetz><kurztitel>${teil}</kurztitel><langtitel>Beispiel ${teil}</langtitel><abrufkennung>${teil.toLowerCase()}</abrufkennung></gesetz>`;
}

async function testbestand(mitBootstrap = true) {
  const basis = await mkdtemp(join(tmpdir(), 'lexlata-index-bund-'));
  const repository = join(basis, 'app');
  const bestand = join(basis, 'bestand');
  const ressourcen = join(repository, 'src-tauri/resources');
  const schema = await readFile(resolve('docs/schema/importindex.rng'), 'utf8');
  const grundbestand = (
    await readFile(resolve('docs/doku/testdaten/grundbestand.xml'), 'utf8')
  ).replace(/<de-bund>[^]*<\/de-bund>/u, '<de-bund><gesetz>A</gesetz></de-bund>');
  const inhalt = `<inhalt>${Array.from(teile, gesetz).join('')}</inhalt>`;
  await Promise.all([
    mkdir(join(ressourcen, 'importindizes'), { recursive: true }),
    mkdir(join(repository, 'docs/schema'), { recursive: true }),
    mkdir(join(bestand, 'importindizes'), { recursive: true }),
  ]);
  const cloudXML = `<importindex version="1"><infos><letzteNeuerung>${n}</letzteNeuerung>${infos}</infos>${inhalt}</importindex>`;
  const ressourcenXML = cloudXML.replace('<infos>', `<infos><quellabrufzeit>${n}</quellabrufzeit>`);
  await Promise.all([
    writeFile(join(repository, 'docs/schema/importindex.rng'), schema),
    writeFile(join(ressourcen, datei), ressourcenXML),
    writeFile(join(bestand, 'grundbestand.xml'), grundbestand),
    mitBootstrap ? writeFile(join(bestand, datei), cloudXML) : Promise.resolve(),
  ]);
  return { basis, repository, bestand, ausgabe: join(basis, 'staging'), cloudXML };
}

/** Amtliches TOC mit allen Teilen; geänderte Titel liefern ihr Original mit `kurztitel(teil)`. */
function quellen(
  geaendert: (teil: string) => boolean = () => false,
  kurztitel?: (teil: string) => string,
): typeof fetch {
  const titel = Object.fromEntries(
    Array.from(teile, (teil) => [
      teil.toLowerCase(),
      geaendert(teil) ? `Neu ${teil}` : `Beispiel ${teil}`,
    ]),
  );
  return bundIndexquelle({ titel, kurztitel: kurztitel && ((k) => kurztitel(k.toUpperCase())) });
}

afterEach(() => vi.useRealTimers());

it.each([true, false])(
  'bestätigt den Bootstrap-Inhalt mit Q bei vorhandenem Repository-Bootstrap = %s',
  async (mitBootstrap) => {
    const auftrag = await testbestand(mitBootstrap);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(q));
    const ergebnis = await aktualisiereCloudImportindexBund({ ...auftrag, abrufen: quellen() });
    expect(ergebnis).toMatchObject({
      art: 'neu',
      neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(n) },
    });
    const xml = await readFile(join(auftrag.ausgabe, indexdatei), 'utf8');
    expect(leseDatenbankindex(xml, new Date(q)).importindizes).toEqual([
      { normgeber: 'de-bund', quellabrufzeit: new Date(q), letzteNeuerung: new Date(n) },
    ]);
    const importindex = join(auftrag.ausgabe, datei);
    if (mitBootstrap) {
      await expect(readFile(importindex)).rejects.toMatchObject({ code: 'ENOENT' });
    } else {
      const staged = await readFile(importindex, 'utf8');
      expect(staged).toContain(`<letzteNeuerung>${n}</letzteNeuerung>`);
      expect(staged).toContain(`<inhalt>${Array.from(teile, gesetz).join('')}</inhalt>`);
      expect(staged).not.toMatch(/quellabrufzeit|herkunft/);
      const referenzen = parseImportindex(importindexXmlFuerReferenzen(staged), 'de-bund');
      expect(referenzen).toHaveLength(teile.length);
      expect(referenzen[0]).toMatchObject({ kurztitel: '1', abrufkennung: '1' });
      await writeFile(join(auftrag.bestand, datei), staged);
    }

    await writeFile(join(auftrag.bestand, indexdatei), xml);
    vi.setSystemTime(new Date(aktuell));
    const folge = { ...auftrag, ausgabe: join(auftrag.basis, 'folge'), abrufen: quellen() };
    expect(await aktualisiereCloudImportindexBund(folge)).toMatchObject({
      art: 'unveraendert',
      neu: { quellabrufzeit: new Date(aktuell), letzteNeuerung: new Date(n) },
    });
    expect(await readdir(folge.ausgabe)).toEqual([indexdatei]);
    expect(await readFile(join(folge.ausgabe, indexdatei), 'utf8')).toBe(
      xml.replace(
        `<quellabrufzeit>${q}</quellabrufzeit>`,
        `<quellabrufzeit>${aktuell}</quellabrufzeit>`,
      ),
    );
  },
);

it.each([
  [(teil: string) => teil === 'A', 'geaenderte Datei', false],
  [() => true, 'Prüfdatei', true],
] as const)(
  'legt den geänderten Stand passend zur Überlappung ab (%s, %s)',
  async (geändert, _name, auffaellig) => {
    const auftrag = await testbestand();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(q));
    const ergebnis = await aktualisiereCloudImportindexBund({
      ...auftrag,
      abrufen: quellen(geändert),
    });
    expect(ergebnis).toMatchObject({
      art: auffaellig ? 'auffaellig' : 'neu',
      neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(q) },
      plausibilitaet: { anzahlAlt: 35, anzahlNeu: 35, gleicheEintraege: auffaellig ? 0 : 34 },
    });
    const ziel = auffaellig ? join(auftrag.ausgabe, 'pruefung') : auftrag.ausgabe;
    const xml = await readFile(join(ziel, datei), 'utf8');
    expect(xml).toContain(`<letzteNeuerung>${q}</letzteNeuerung>`);
    expect(xml).not.toMatch(/quellabrufzeit|herkunft/);
    const index = await readFile(join(auftrag.ausgabe, indexdatei), 'utf8');
    expect(leseDatenbankindex(index, new Date(q)).importindizes).toHaveLength(auffaellig ? 0 : 1);
    expect(await readFile(join(auftrag.bestand, datei), 'utf8')).toBe(auftrag.cloudXML);
  },
);

it('bestätigt bei einem unlesbaren Inhaltsverzeichnis nichts und gibt den Quelltext nicht weiter', async () => {
  const auftrag = await testbestand();
  const ergebnis = await aktualisiereCloudImportindexBund({
    ...auftrag,
    abrufen: async () => new Response('Keine passende Struktur mit geheimem Fehlertext'),
  });
  expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { art: 'toc' } });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('erhält den Altindex, wenn ein Grundbestandstitel nicht mehr auflösbar wäre', async () => {
  const auftrag = await testbestand();
  const ergebnis = await aktualisiereCloudImportindexBund({
    ...auftrag,
    abrufen: quellen(
      (teil) => teil === 'A',
      () => 'AX',
    ),
  });
  expect(ergebnis).toMatchObject({
    art: 'fehler',
    fehler: { art: 'grundbestand', konflikte: [{ kurztitel: 'A', bisher: ['a'], neu: [] }] },
  });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(join(auftrag.bestand, datei), 'utf8')).toBe(auftrag.cloudXML);
});

it('meldet fehlende benötigte Originale je Zuordnung ohne Staging', async () => {
  const auftrag = await testbestand();
  const amtlich = quellen((teil) => teil === 'B');
  const ergebnis = await aktualisiereCloudImportindexBund({
    ...auftrag,
    abrufen: async (url, init) =>
      String(url).endsWith('/b/xml.zip') ? new Response(null, { status: 404 }) : amtlich(url, init),
  });
  expect(ergebnis).toMatchObject({
    art: 'fehler',
    fehler: {
      art: 'metadaten',
      zuordnungen: [
        {
          abrufkennung: 'b',
          langtitel: 'Neu B',
          anlass: 'geaendert',
          fehlerart: 'http',
          status: 404,
        },
      ],
    },
  });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('akzeptiert eine Änderung, wenn die Vorprüfung und der Abrufbeginn in verschiedenen Sekunden liegen', async () => {
  const auftrag = await testbestand();
  const { Worker } = await import('node:worker_threads');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(q));
  // Die erste Schema-Prüfung gehört noch zur Vorprüfung des Ausgangsbestands.
  const nachricht = Worker.prototype.postMessage;
  const uhr = vi.spyOn(Worker.prototype, 'postMessage').mockImplementationOnce(function (
    this: InstanceType<typeof Worker>,
    ...argumente: Parameters<typeof nachricht>
  ) {
    vi.setSystemTime(new Date(aktuell));
    nachricht.apply(this, argumente);
  });
  try {
    await expect(
      aktualisiereCloudImportindexBund({ ...auftrag, abrufen: quellen((teil) => teil === 'A') }),
    ).resolves.toMatchObject({
      art: 'neu',
      neu: { quellabrufzeit: new Date(aktuell), letzteNeuerung: new Date(aktuell) },
    });
  } finally {
    uhr.mockRestore();
  }
});

it('trennt Quellabrufbeginn von Prüf- und Verarbeitungszeit', async () => {
  const auftrag = await testbestand();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(aktuell));
  // Ein älteres gültiges Q (z. B. Archivierungsbeginn) neben einer neueren Basis-Verarbeitungszeit.
  const ergebnis = await aktualisiereCloudImportindex(
    'de-bund',
    { ...auftrag, abrufen: vi.fn<typeof fetch>() },
    async (speichern) => ({
      erfolg: true,
      ergebnis: await speichern(
        auftrag.cloudXML.replace('<infos>', `<infos><quellabrufzeit>${q}</quellabrufzeit>`),
        new Date(q),
      ),
    }),
  );
  expect(ergebnis).toMatchObject({ art: 'neu', neu: { quellabrufzeit: new Date(q) } });
  const index = leseDatenbankindex(
    await readFile(join(auftrag.ausgabe, indexdatei), 'utf8'),
    new Date(aktuell),
  );
  expect(index.verarbeitungszeit).toEqual(new Date(aktuell));
  expect(index.importindizes).toContainEqual(
    expect.objectContaining({ quellabrufzeit: new Date(q) }),
  );
});

// QuantLaw (Standardquelle): derselbe TOC-Kern mit Archiv-TOC, Q = Archivierungsbeginn und
// lokalem Metadatenlieferanten. Archivzeit lokal +01:00, also Q = `q` (UTC).
const archivzeit = '2026-01-02T11:00:00';
const archivjetzt = () => new Date('2026-01-02T12:00:00Z');
const netzVerboten: typeof fetch = async () => {
  throw new Error('Kein Netzabruf über QuantLaw.');
};

/** Archiv mit TOC aller Teile; Originale nur für ausdrücklich angegebene Kennungen. */
async function quantlawArchiv(
  basis: string,
  {
    titel = {},
    dateien = {},
    nichtGefunden,
    zeit = archivzeit,
  }: {
    titel?: Record<string, string>;
    dateien?: Record<string, string>;
    nichtGefunden?: string[];
    zeit?: string;
  },
) {
  const toc = Object.entries({
    ...Object.fromEntries(Array.from(teile, (teil) => [teil.toLowerCase(), `Beispiel ${teil}`])),
    ...titel,
  });
  // Git führt keine leeren Verzeichnisse; `items/` existiert im echten Archiv stets.
  return legeQuantlawArchivAn(basis, {
    toc,
    dateien: { '.gitkeep': '', ...dateien },
    nichtGefunden,
    zeit,
    log: `- ${zeit}\n`,
  });
}

function quantlawLauf(
  auftrag: Awaited<ReturnType<typeof testbestand>>,
  url: string,
  ausgabe = auftrag.ausgabe,
) {
  return aktualisiereBund({
    ...auftrag,
    ausgabe,
    abrufen: netzVerboten,
    oeffneQuelle: (kontext) => oeffneQuantlawBundQuelle({ ...kontext, jetzt: archivjetzt, url }),
  });
}

const inhalt = (xml: string) => /<inhalt>[^]*<\/inhalt>/u.exec(xml)?.[0];

it('wählt QuantLaw standardmäßig und erstellt aus Archiv und Altindex denselben Inhalt wie der amtliche Weg', async () => {
  expect(CLOUD_KONFIGURATION.datenquellen['de-bund']).toBe('quantlaw');
  const auftrag = await testbestand();
  // Unveränderte Einträge brauchen kein Original: weder Datei noch `not_found.txt` stören.
  const { url, commit } = await quantlawArchiv(auftrag.basis, {
    titel: { a: 'Neu A', zz: 'Zusatzgesetz' },
    dateien: {
      'a/BJNR1.xml': quantlawOriginal('BJNR1', 'Neu A', '<amtabk>A</amtabk>'),
      'zz/BJNR2.xml': quantlawOriginal('BJNR2', 'Zusatzgesetz', '<jurabk>ZZ</jurabk>'),
    },
    nichtGefunden: ['b'],
  });
  const { importindex, herkunft } = await quantlawLauf(auftrag, url);
  expect(herkunft).toEqual({
    datenquelle: 'quantlaw',
    status: 'bestaetigt',
    archiv: { commit, archivierungsbeginn: q },
  });
  expect(importindex).toMatchObject({
    art: 'neu',
    neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(q) },
  });
  const quantlawXML = await readFile(join(auftrag.ausgabe, datei), 'utf8');
  const referenzen = parseImportindex(importindexXmlFuerReferenzen(quantlawXML), 'de-bund');
  expect(referenzen).toHaveLength(teile.length + 1);
  expect(referenzen).toContainEqual(
    expect.objectContaining({ kurztitel: 'ZZ', abrufkennung: 'zz', langtitel: 'Zusatzgesetz' }),
  );

  // Amtlicher Alternativweg mit identischem TOC, Altindex und Originalen.
  const amtlich = bundIndexquelle({
    titel: {
      ...Object.fromEntries(Array.from(teile, (teil) => [teil.toLowerCase(), `Beispiel ${teil}`])),
      a: 'Neu A',
      zz: 'Zusatzgesetz',
    },
  });
  const ausgabeAmtlich = join(auftrag.basis, 'amtlich');
  await aktualisiereBund(
    { ...auftrag, ausgabe: ausgabeAmtlich, abrufen: amtlich },
    'gesetze-im-internet',
  );
  expect(inhalt(await readFile(join(ausgabeAmtlich, datei), 'utf8'))).toBe(inhalt(quantlawXML));
});

it('verhindert die QuantLaw-Indexfortschreibung bei fehlenden benötigten Originalen und Grundbestandskonflikten', async () => {
  const auftrag = await testbestand();
  const fehlend = await quantlawArchiv(auftrag.basis, {
    titel: { b: 'Neu B', zz: 'Zusatzgesetz' },
    dateien: { 'b/BJNR1.xml': quantlawOriginal('BJNR1', 'Neu B', '<amtabk>B</amtabk>') },
    nichtGefunden: ['zz'],
  });
  const ergebnis = await quantlawLauf(auftrag, fehlend.url);
  expect(ergebnis.importindex).toMatchObject({
    art: 'fehler',
    fehler: {
      art: 'metadaten',
      zuordnungen: [
        { abrufkennung: 'zz', langtitel: 'Zusatzgesetz', anlass: 'neu', fehlerart: 'fehlt' },
      ],
    },
  });
  expect(ergebnis.herkunft).toMatchObject({ datenquelle: 'quantlaw', status: 'bestaetigt' });
  expect(beschreibeFehler(ergebnis.importindex.fehler ?? {})).toMatchObject({
    kategorie: 'metadaten',
    zuordnungen: [{ abrufkennung: 'zz', fehlerart: 'fehlt' }],
  });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });

  // Ein benötigtes Original über der Dateigrößengrenze fehlt nicht, sondern ist zu groß.
  const zuGross = await quantlawArchiv(auftrag.basis, {
    titel: { zz: 'Zusatzgesetz' },
    dateien: { 'zz/BJNR2.xml': ' '.repeat(64 * 1024 * 1024 + 1) },
  });
  const groesse = await quantlawLauf(auftrag, zuGross.url);
  expect(beschreibeFehler(groesse.importindex.fehler ?? {})).toMatchObject({
    kategorie: 'metadaten',
    zuordnungen: [{ abrufkennung: 'zz', anlass: 'neu', fehlerart: 'groesse' }],
  });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });

  const konflikt = await quantlawArchiv(auftrag.basis, {
    titel: { a: 'Neu A' },
    dateien: { 'a/BJNR1.xml': quantlawOriginal('BJNR1', 'Neu A', '<amtabk>AX</amtabk>') },
  });
  expect((await quantlawLauf(auftrag, konflikt.url)).importindex).toMatchObject({
    art: 'fehler',
    fehler: { art: 'grundbestand', konflikte: [{ kurztitel: 'A', bisher: ['a'], neu: [] }] },
  });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });

  // Ein manuell im Altindex ergänzter Kurztitel bei gleichem Langtitel wird ohne Original übernommen.
  await writeFile(
    join(auftrag.bestand, datei),
    auftrag.cloudXML.replace('<kurztitel>C</kurztitel>', '<kurztitel>CManuell</kurztitel>'),
  );
  const ohneOriginale = await quantlawArchiv(auftrag.basis, {});
  expect((await quantlawLauf(auftrag, ohneOriginale.url)).importindex).toMatchObject({
    art: 'neu',
    neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(n) },
  });
  expect(await readdir(auftrag.ausgabe)).toEqual([indexdatei]);
}, 15_000);

it('bestätigt mit einem älteren oder nicht bestätigten QuantLaw-Archiv nichts', async () => {
  const auftrag = await testbestand();
  // Älter als der bestätigte Altstand (Q = n).
  const aelter = await quantlawArchiv(auftrag.basis, { zeit: '2025-12-31T11:00:00' });
  const abgelehnt = await aktualisiereBund({
    ...auftrag,
    abrufen: netzVerboten,
    oeffneQuelle: (kontext) =>
      oeffneQuantlawBundQuelle({
        ...kontext,
        jetzt: () => new Date('2025-12-31T12:00:00Z'),
        url: aelter.url,
      }),
  });
  // Fachlicher Fehler bei bestätigter Herkunft: kein Öffnungsfehler, kein neues Q/N.
  expect(abgelehnt).toEqual({
    importindex: {
      normgeber: 'de-bund',
      art: 'fehler',
      alt: undefined,
      fehler: { art: 'aeltererQuellenstand' },
    },
    herkunft: {
      datenquelle: 'quantlaw',
      status: 'bestaetigt',
      archiv: { commit: aelter.commit, archivierungsbeginn: '2025-12-31T10:00:00Z' },
    },
  });
  expect(beschreibeFehler(abgelehnt.importindex.fehler ?? {})).toMatchObject({
    kategorie: 'aeltererQuellenstand',
  });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(join(auftrag.bestand, datei), 'utf8')).toBe(auftrag.cloudXML);
  // Gemeinsamer Abschluss: Ergebnisliste und Staging-Leseprüfung behalten Fehler und Herkunft.
  const kennung = { basiscommit: 'a'.repeat(40), release: 'v0.1.3' };
  await beginneCloudErgebnisliste({ ...kennung, normgeber: 'de-bund' })(
    auftrag.bestand,
    auftrag.ausgabe,
    abgelehnt,
  );
  const staging = await leseStaging({
    ...kennung,
    ordner: auftrag.ausgabe,
    workflow: 'importindizes',
    normgeber: 'de-bund',
    titel: [],
    jetzt: new Date(),
  });
  expect(staging.herkunft).toEqual(abgelehnt.herkunft);
  expect(staging.ergebnisse).toMatchObject([
    { art: 'fehler', ergebnis: { fehler: { art: 'aeltererQuellenstand' } } },
  ]);
  expect(staging.normal).toBeUndefined();
  await rm(auftrag.ausgabe, { recursive: true });

  // Mehr als 72 Stunden alt: Quellenfehler beim Öffnen, Herkunft mit Ursache, kein Staging.
  const veraltet = await quantlawArchiv(auftrag.basis, {});
  const ergebnis = await aktualisiereBund({
    ...auftrag,
    abrufen: netzVerboten,
    oeffneQuelle: (kontext) =>
      oeffneQuantlawBundQuelle({
        ...kontext,
        jetzt: () => new Date('2026-01-06T12:00:00Z'),
        url: veraltet.url,
      }),
  });
  expect(ergebnis).toMatchObject({
    importindex: { art: 'fehler', fehler: { art: 'quelle' } },
    herkunft: { datenquelle: 'quantlaw', status: 'quellenfehler', fehler: { art: 'zeit' } },
  });
  expect(ergebnis.importindex).not.toHaveProperty('neu');
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
});
