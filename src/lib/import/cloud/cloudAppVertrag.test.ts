// @vitest-environment jsdom
// Vertrag zwischen Cloud-Ausgabe und App-Datenbankzugriff: Die App liest Index und Dateien,
// die die Cloud tatsächlich erzeugt, über ihre echten URL-, Pfad- und Prüfregeln.
// Ersetzt werden nur Originalquellen (einschließlich Browser), Tauri und die native Koordination.
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  ladeDatenbankGesetz,
  rufeDatenbankindexAb,
} from '@/lib/import/intern/datenbankzugriff/datenbankzugriff.index';
import { gleicheImportindizesMitDatenbankAb } from '@/lib/import/importindex/importindex.index';
import { aktualisiereCloudBund } from './cloudBundLauf';
import { aktualisiereCloudEu } from './cloudEuLauf';
import { aktualisiereCloudImportindexBund } from './cloudImportindexBund';
import { aktualisiereCloudImportindexBw } from './cloudImportindexBw';
import { aktualisiereCloudImportindexEu } from './cloudImportindexEu';
import { bundIndexquelle } from '@/test/import/bundTocAttrappe';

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

const app = vi.hoisted(() => {
  const stand: {
    ordner: string[];
    abrufe: string[];
    dateien: Map<string, string>;
    bw: (adresse: string) => string;
  } = {
    ordner: [],
    abrufe: [],
    // Lokaler App-Datenordner (relative Pfade) und HTML der BW-Portalseiten.
    dateien: new Map(),
    bw: () => '',
  };
  return stand;
});
const APPDATEN = '/appdaten/';
const BASIS = 'https://raw.githubusercontent.com/lexlata/gesetze/main/';

// Datenbankrepository: neueste Staging-Ausgabe zuerst, darunter der jeweils ältere Bestand.
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: async (url: string) => {
    app.abrufe.push(url);
    if (!url.startsWith(BASIS)) throw new Error(`Unerwarteter Abruf: ${url}`);
    const pfad = url.slice(BASIS.length).split('/').map(decodeURIComponent).join('/');
    for (const ordner of app.ordner) {
      try {
        return new Response(await readFile(join(ordner, pfad), 'utf8'));
      } catch {
        // In einer tieferen Ebene weitersuchen.
      }
    }
    return new Response(null, { status: 404 });
  },
}));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: async () => {}, listen: async () => () => {} }));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: async (
    befehl: string,
    argumente: { index?: unknown; relativerPfad?: string; inhalt?: string },
  ) => {
    switch (befehl) {
      case 'app_vorgang_beginnen':
        return { art: 'erworben', token: '1' };
      case 'app_vorgang_abschliessen':
        return argumente.index ?? { Err: { art: 'abbruch' } };
      case 'datenbankindex_lesen':
        return null;
      case 'datenordner_pfad':
        return APPDATEN.slice(0, -1);
      case 'importindex_existiert':
        return app.dateien.has(String(argumente.relativerPfad));
      case 'datei_sperre_erwerben':
        return 'sperre';
      case 'datei_sperre_freigeben':
        return;
      case 'atomar_datei_schreiben':
        app.dateien.set(String(argumente.relativerPfad), String(argumente.inhalt));
        return;
      default:
        throw new Error(`Unerwarteter Befehl: ${befehl}`);
    }
  },
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => `bundle:${pfad}`,
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: async () => {},
  exists: async () => false,
  readTextFile: async (pfad: string) => {
    const inhalt = app.dateien.get(pfad.replace(APPDATEN, ''));
    if (inhalt === undefined) throw new Error(`Unerwarteter Dateizugriff: ${pfad}`);
    return inhalt;
  },
}));
// BW-Portal: Jede Seite liefert dieselbe Übersicht.
vi.mock('playwright', () => ({
  chromium: {
    launch: async () => ({
      close: async () => {},
      newContext: async () => {
        let adresse = '';
        return {
          close: async () => {},
          newCDPSession: async () => ({ on: () => {}, send: async () => {} }),
          newPage: async () => ({
            setDefaultTimeout: () => {},
            goto: async (url: string) => {
              adresse = url;
              return { ok: () => true };
            },
            url: () => adresse,
            waitForFunction: async () => ({
              jsonValue: async () => app.bw(adresse),
              dispose: () => {},
            }),
          }),
        };
      },
    }),
  },
}));

const repository = process.cwd();
const ersterAbruf = '2026-03-01T10:00:00Z';
const folgeabruf = '2026-03-02T10:00:00Z';
const euTitel = '2004/38/EG';
const euKonsolidierung = '02004L0038-20110616';
const formex = join(repository, 'src/lib/import/intern/eu/testdaten/formex');
let ordner: string;

const bund = { normgeber: 'de-bund', kurztitel: 'BauGB' } as const;
const eu = { normgeber: 'eu', kurztitel: euTitel } as const;

function bundquelle(): typeof fetch {
  const xml = `<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>BauGB</jurabk><langue>Baugesetzbuch</langue></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein erster Satz. Ein zweiter Satz.</P></Content></text></textdaten></norm></dokumente>`;
  return async () => new Response(Uint8Array.from(zipSync({ 'g.xml': strToU8(xml) })).buffer);
}

async function euquelle(url: string | URL | Request) {
  const adresse = String(url);
  if (adresse.includes('/sparql?'))
    return Response.json({ results: { bindings: [{ kons: { value: euKonsolidierung } }] } });
  if (adresse.endsWith(euKonsolidierung))
    return new Response(new Uint8Array(await readFile(join(formex, `${euKonsolidierung}.fmx4`))), {
      headers: { 'content-type': 'application/zip' },
    });
  return new Response(null, { status: 503 });
}

async function indexAbruf() {
  const abruf = await rufeDatenbankindexAb();
  if (abruf.art !== 'gueltig') throw new Error(`Index nicht gültig: ${JSON.stringify(abruf)}`);
  return abruf.index;
}

beforeEach(async () => {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-cloud-app-'));
  app.ordner = [];
  app.abrufe = [];
  app.dateien.clear();
});

afterEach(async () => {
  await rm(ordner, { recursive: true, force: true });
});

it('liest Index und Gesetzesdateien der Cloud-Ausgabe und übernimmt eine reine Q-Bestätigung', async () => {
  await writeFile(
    join(ordner, 'grundbestand.xml'),
    `<grundbestand version="1"><infos><geaendert>2026-01-01T00:00:00Z</geaendert></infos><inhalt><de-bund><gesetz>BauGB</gesetz></de-bund><eu><gesetz>${euTitel}</gesetz></eu></inhalt></grundbestand>`,
  );
  const stand1 = join(ordner, 'stand1');
  const stand2 = join(ordner, 'stand2');
  const stand3 = join(ordner, 'stand3');
  const jetzt = () => new Date(ersterAbruf);
  const bestand = ordner;
  await aktualisiereCloudBund({
    repository,
    bestand,
    ausgabe: stand1,
    jetzt,
    abrufen: bundquelle(),
  });
  await copyFile(join(ordner, 'grundbestand.xml'), join(stand1, 'grundbestand.xml'));
  await aktualisiereCloudEu({
    repository,
    bestand: stand1,
    ausgabe: stand2,
    jetzt,
    abrufen: euquelle,
  });
  app.ordner = [stand2, stand1];

  const index = await indexAbruf();
  const zeit = new Date(ersterAbruf);
  const bundDatei = await ladeDatenbankGesetz(index, bund);
  expect(bundDatei).toMatchObject({ art: 'geladen', quellabrufzeit: zeit, letzteNeuerung: zeit });
  // Pfad mit Schrägstrich im Kurztitel; Original fehlt, die Konsolidierung dient beiden Pfaden.
  for (const fassung of ['konsolidiert', 'konsolidiert-mit-erwaegungsgruenden'] as const) {
    expect(await ladeDatenbankGesetz(index, eu, fassung)).toMatchObject({
      art: 'geladen',
      quellabrufzeit: zeit,
      letzteNeuerung: zeit,
    });
  }
  expect(await ladeDatenbankGesetz(index, eu, 'original')).toEqual({ art: 'nicht_verfuegbar' });

  // Unveränderter Folgelauf: nur der Index trägt die neue Q, die Datei bleibt dieselbe.
  await aktualisiereCloudBund({
    repository,
    bestand: stand1,
    ausgabe: stand3,
    jetzt: () => new Date(folgeabruf),
    abrufen: bundquelle(),
  });
  app.ordner = [stand3, stand1];
  const folgeindex = await indexAbruf();
  const zweite = await ladeDatenbankGesetz(folgeindex, bund);
  expect(zweite).toMatchObject({
    art: 'geladen',
    quellabrufzeit: new Date(folgeabruf),
    letzteNeuerung: zeit,
  });
  expect(zweite.art === 'geladen' && bundDatei.art === 'geladen' && zweite.xml).toBe(
    bundDatei.art === 'geladen' && bundDatei.xml,
  );
  expect(app.abrufe.every((url) => url.startsWith(BASIS))).toBe(true);
}, 20_000);

const quelle = (abrufen: typeof fetch) => abrufen;

// Je Normgeber: Bootstrap-Einträge, Quellen der Cloud mit genau einer Titeländerung und Datenquelle.
const indexquellen = {
  'de-bund': (() => {
    const teile = Array.from('123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    return {
      datenquelle: 'Gesetze im Internet',
      eintraege: teile.map(
        (teil) =>
          `<gesetz><kurztitel>${teil}</kurztitel><langtitel>Beispiel ${teil}</langtitel><abrufkennung>${teil.toLowerCase()}</abrufkennung></gesetz>`,
      ),
      abrufen: quelle(
        bundIndexquelle({
          titel: Object.fromEntries(
            teile.map((teil) => [teil.toLowerCase(), teil === 'A' ? 'Neu A' : `Beispiel ${teil}`]),
          ),
        }),
      ),
      geaendert: 'Neu A',
    };
  })(),
  'de-bw': (() => {
    const zahlen = Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, '0'));
    const zeile = (kurztitel: string, langtitel: string, id: string) =>
      `<tr><td><a title="${kurztitel}" data-juris-link='{"linkMeta":{"docId":"${id}","part":"R"}}'></a></td><td align="left">${langtitel}</td></tr>`;
    // Ein neues Gesetz; seine Dokumentseite liefert den Permalink.
    app.bw = (adresse) =>
      new URL(adresse).searchParams.get('d') === 'neu'
        ? '<span id="permaElgf_fixture"><span class="break-uri">https://www.landesrecht-bw.de/perma?j=VwG_BW</span></span>'
        : `<table>${zahlen.map((zahl) => zeile(`B${zahl}`, `Beispiel ${zahl}`, zahl)).join('')}${zeile('VwG', 'Verwaltungsgesetz', 'neu')}</table>`;
    return {
      datenquelle: 'Landesrecht BW',
      eintraege: zahlen.map(
        (zahl) =>
          `<gesetz><langtitel>Beispiel ${zahl}</langtitel><kurztitel>B${zahl}</kurztitel><abrufkennung>b${zahl}</abrufkennung></gesetz>`,
      ),
      abrufen: quelle(async () => new Response(null, { status: 503 })),
      geaendert: 'Verwaltungsgesetz',
    };
  })(),
  eu: (() => {
    const zeilen = Array.from({ length: 1000 }, (_, i) => ({
      celex: `32016R${String(i + 1).padStart(4, '0')}`,
      kurztitel: `VO 2016/${i + 1}`,
      alt: `Verordnung ${i + 1}`,
      titel: i === 0 ? 'Neue Verordnung 1' : `Verordnung ${i + 1}`,
    }));
    const bindings = zeilen.map(({ celex, titel }) => ({
      celex: { value: celex },
      typ: { value: 'http://publications.europa.eu/resource/authority/resource-type/REG' },
      titel: { value: titel },
    }));
    return {
      datenquelle: 'EUR-Lex',
      eintraege: [...zeilen]
        .sort((a, b) => a.kurztitel.localeCompare(b.kurztitel, 'de'))
        .map(
          ({ celex, kurztitel, alt }) =>
            `<gesetz typ="verordnung"><kurztitel>${kurztitel}</kurztitel><langtitel>${alt}</langtitel><abrufkennung>${celex}</abrufkennung></gesetz>`,
        ),
      abrufen: quelle(async () => Response.json({ results: { bindings } })),
      geaendert: 'Neue Verordnung 1',
    };
  })(),
} as const;

it('nimmt die Importindizes der Cloud für Bund, BW und EU im App-Abgleich an', async () => {
  const n = '2026-03-01T10:00:00Z';
  const q = '2026-03-02T10:00:00Z';
  const cloudRepository = join(ordner, 'app');
  const ressourcen = join(cloudRepository, 'src-tauri/resources/importindizes');
  await mkdir(join(cloudRepository, 'docs/schema'), { recursive: true });
  await mkdir(ressourcen, { recursive: true });
  await copyFile(
    join(repository, 'docs/schema/importindex.rng'),
    join(cloudRepository, 'docs/schema/importindex.rng'),
  );
  for (const [normgeber, { datenquelle, eintraege }] of Object.entries(indexquellen)) {
    // Repository-Bootstrap und installierter App-Stand sind derselbe ältere Index.
    // Zeilenweise wie die Ressourcen, denn der BW-Abgleich ergänzt Einträge im Roh-XML.
    const xml = `<importindex version="1">
    <infos>
        <quellabrufzeit>${n}</quellabrufzeit>
        <letzteNeuerung>${n}</letzteNeuerung>
        <normgeber>${normgeber}</normgeber>
        <datenquelle name="${datenquelle}"/>
    </infos>
    <inhalt>
${eintraege.map((eintrag) => `        ${eintrag}`).join('\n')}
    </inhalt>
</importindex>`;
    await writeFile(join(ressourcen, `${normgeber}.xml`), xml);
    app.dateien.set(`importindizes/${normgeber}.xml`, xml);
  }
  let bestand = join(ordner, 'bestand');
  await mkdir(bestand);
  // Die Bundestitel des Grundbestands müssen im Bundes-Importindex auflösbar bleiben.
  const grundbestand = await readFile(
    join(repository, 'docs/doku/testdaten/grundbestand.xml'),
    'utf8',
  );
  await writeFile(
    join(bestand, 'grundbestand.xml'),
    grundbestand.replace(/<de-bund>[^]*<\/de-bund>/u, '<de-bund><gesetz>A</gesetz></de-bund>'),
  );
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(q));
  try {
    // Die Läufe bauen aufeinander auf; die App sieht die Stufen übereinander wie im Datenrepository.
    const laeufe = [
      [
        'de-bund',
        (auftrag: Parameters<typeof aktualisiereCloudImportindexBund>[0]) =>
          aktualisiereCloudImportindexBund(auftrag).then(({ importindex }) => importindex),
      ],
      ['de-bw', aktualisiereCloudImportindexBw],
      ['eu', aktualisiereCloudImportindexEu],
    ] as const;
    for (const [normgeber, aktualisieren] of laeufe) {
      const ausgabe = join(ordner, `staging-${normgeber}`);
      const ergebnis = await aktualisieren({
        repository: cloudRepository,
        bestand,
        ausgabe,
        abrufen: indexquellen[normgeber].abrufen,
      });
      expect(ergebnis, normgeber).toMatchObject({
        art: 'neu',
        neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(q) },
      });
      app.ordner.unshift(ausgabe);
      // Folgebestand = bisheriger Bestand mit übernommener Stufe (ohne Ergebnisliste).
      const folgebestand = join(ordner, `bestand-${normgeber}`);
      await cp(bestand, folgebestand, { recursive: true });
      await cp(ausgabe, folgebestand, {
        recursive: true,
        filter: (quelle) => !quelle.endsWith('ergebnisse.json'),
      });
      bestand = folgebestand;
    }

    const index = await indexAbruf();
    expect(await gleicheImportindizesMitDatenbankAb(index)).toEqual([
      { kategorie: 'de-bund', art: 'aktualisiert' },
      { kategorie: 'de-bw', art: 'aktualisiert' },
      { kategorie: 'eu', art: 'aktualisiert' },
    ]);
    for (const [normgeber, { geaendert }] of Object.entries(indexquellen)) {
      const gespeichert = app.dateien.get(`importindizes/${normgeber}.xml`);
      expect(gespeichert, normgeber).toContain(geaendert);
      expect(gespeichert, normgeber).toContain(`<quellabrufzeit>${q}</quellabrufzeit>`);
    }
  } finally {
    vi.useRealTimers();
  }
}, 30_000);
