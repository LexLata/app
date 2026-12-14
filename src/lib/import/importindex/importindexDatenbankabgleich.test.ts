// @vitest-environment jsdom
// Datenbankabgleich der Importindizes über native Datei-, Sperr-, Ereignis- und HTTP-Attrappen.
import { beforeEach, expect, it, vi } from 'vitest';
import { leseDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  beiImportindexGeschrieben,
  validiereImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';

const nativ = vi.hoisted(() => {
  const belegt = new Map<string, Promise<void>>();
  const freigaben = new Map<string, () => void>();
  let nummer = 0;
  return {
    dateien: new Map<string, string>(),
    abrufe: new Array<string>(),
    antworten: new Map<string, () => Promise<Response>>(),
    index: '',
    async erwerben(pfad: string) {
      const vorher = belegt.get(pfad) ?? Promise.resolve();
      let freigeben!: () => void;
      const gehalten = new Promise<void>((r) => (freigeben = r));
      belegt.set(
        pfad,
        vorher.then(() => gehalten),
      );
      await vorher;
      const token = `${++nummer}`;
      freigaben.set(token, freigeben);
      return token;
    },
    freigeben(token: string) {
      freigaben.get(token)?.();
      freigaben.delete(token);
    },
  };
});
const BASIS = '/daten/LexLata/';
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: async (name: string, args: Record<string, string> = {}) => {
    const pfad = String(args.relativerPfad);
    switch (name) {
      case 'datenordner_pfad':
        return BASIS.slice(0, -1);
      case 'importindex_existiert':
        return nativ.dateien.has(pfad);
      case 'datei_sperre_erwerben':
        return nativ.erwerben(pfad);
      case 'datei_sperre_freigeben':
        return nativ.freigeben(String(args.token));
      case 'atomar_datei_schreiben':
        nativ.dateien.set(pfad, String(args.inhalt));
        return;
      case 'app_vorgang_beginnen':
        return { art: 'erworben', token: 'vorgang' };
      case 'app_vorgang_abschliessen':
        return args.index ?? { Err: { art: 'abbruch' } };
      default:
        throw Error(`Unerwarteter Befehl ${name}`);
    }
  },
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...t: string[]) => t.join('/'),
  resolveResource: async (p: string) => `bundle:${p}`,
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: async () => {},
  listen: async () => () => {},
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: async () => {},
  exists: async () => false,
  readTextFile: async (p: string) => {
    const inhalt = nativ.dateien.get(p.replace(BASIS, ''));
    if (inhalt === undefined) throw Error(`fehlt: ${p}`);
    return inhalt;
  },
}));
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: async (url: string) => {
    nativ.abrufe.push(url);
    const antwort = nativ.antworten.get(url);
    if (antwort) return antwort();
    if (url.endsWith('/datenbankindex.xml')) return new Response(nativ.index);
    return new Response('nicht gefunden', { status: 404 });
  },
}));

type Normgeber = 'de-bund' | 'de-bw' | 'eu';
const URL_BASIS = 'https://raw.githubusercontent.com/lexlata/gesetze/main/';
const T1 = '2026-01-01T10:00:00Z';
const T2 = '2026-02-01T10:00:00Z';
const T3 = '2026-03-01T10:00:00Z';
const T4 = '2026-04-01T10:00:00Z';
const ALT =
  '<gesetz><langtitel>Altgesetz</langtitel><kurztitel>AG</kurztitel><abrufkennung>ag</abrufkennung></gesetz>';
const NEU =
  '<gesetz><langtitel>Neugesetz</langtitel><kurztitel>NG</kurztitel><abrufkennung>ng</abrufkennung></gesetz>';

function lokal(normgeber: Normgeber, q: string, n: string, inhalt = ALT, herkunft = 'nutzer') {
  return `<importindex version="1">
  <infos><normgeber>${normgeber}</normgeber><datenquelle name="Quelle"/><quellabrufzeit>${q}</quellabrufzeit><letzteNeuerung herkunft="${herkunft}">${n}</letzteNeuerung></infos>
  <inhalt>${inhalt}</inhalt>
</importindex>`;
}
function cloud(normgeber: Normgeber, n: string, inhalt = ALT) {
  return `<importindex version="1"><infos><normgeber>${normgeber}</normgeber><datenquelle name="Quelle"/><letzteNeuerung>${n}</letzteNeuerung></infos><inhalt>${inhalt}</inhalt></importindex>`;
}
function dbIndexXml(angebote: { normgeber: Normgeber; q: string; n: string }[]) {
  return `<datenbankindex version="1"><infos><verarbeitungszeit>${T4}</verarbeitungszeit></infos><inhalt>${angebote
    .map(
      ({ normgeber, q, n }) =>
        `<importindex><normgeber>${normgeber}</normgeber><quellabrufzeit>${q}</quellabrufzeit><letzteNeuerung>${n}</letzteNeuerung></importindex>`,
    )
    .join('')}</inhalt></datenbankindex>`;
}
function snapshot(angebote: Parameters<typeof dbIndexXml>[0]) {
  nativ.index = dbIndexXml(angebote);
  return leseDatenbankindex(nativ.index, new Date());
}
const pfad = (normgeber: Normgeber) => `importindizes/${normgeber}.xml`;
const url = (normgeber: Normgeber) => `${URL_BASIS}importindizes/${normgeber}.xml`;
function bietetAn(normgeber: Normgeber, xml: string) {
  nativ.antworten.set(url(normgeber), async () => new Response(xml));
}
function gespeichert(normgeber: Normgeber) {
  return validiereImportindex(nativ.dateien.get(pfad(normgeber)) ?? '', normgeber);
}

/** Ein weiteres Fenster entspricht einer neuen Modulinstanz bei gemeinsamer nativer Grenze. */
// Schreibmeldungen dieses Fensters; die Weitergabe an andere Fenster nutzt denselben Inhalt.
const geschrieben: { kategorie: string; inhaltGeaendert: boolean }[] = [];
beiImportindexGeschrieben((ereignis) => geschrieben.push(ereignis));

async function fenster(neu = false) {
  if (neu) vi.resetModules();
  return {
    ...(await import('./importindexDatenbankabgleich')),
    ...(await import('./importindex.index')),
  };
}

beforeEach(() => {
  localStorage.clear();
  nativ.dateien.clear();
  geschrieben.length = 0;
  nativ.abrufe.length = 0;
  nativ.antworten.clear();
});

it('prüft alle Normgeber unabhängig mit demselben Snapshot nach der Zeitmatrix', async () => {
  const { gleicheImportindizesMitDatenbankAb } = await fenster();
  const bundLokal = lokal('de-bund', T3, T1);
  nativ.dateien.set(pfad('de-bund'), bundLokal);
  const bwLokal = lokal('de-bw', T2, T1);
  nativ.dateien.set(pfad('de-bw'), bwLokal);
  bietetAn('eu', cloud('eu', T2, NEU));
  const index = snapshot([
    { normgeber: 'de-bund', q: T2, n: T1 },
    { normgeber: 'de-bw', q: T3, n: T1 },
    { normgeber: 'eu', q: T3, n: T2 },
  ]);

  expect(await gleicheImportindizesMitDatenbankAb(index)).toEqual([
    { kategorie: 'de-bund', art: 'nichtErforderlich' },
    { kategorie: 'de-bw', art: 'bestaetigt' },
    { kategorie: 'eu', art: 'aktualisiert' },
  ]);
  // Neuere lokale Q bleibt, gleiche N ohne Dateidownload, fehlender Index installiert.
  expect(nativ.dateien.get(pfad('de-bund'))).toBe(bundLokal);
  expect(nativ.abrufe).toEqual([url('eu')]);
  expect(gespeichert('de-bw')).toMatchObject({
    quellabrufzeit: new Date(T3),
    letzteNeuerung: new Date(T1),
    herkunft: 'datenbank',
  });
  expect(nativ.dateien.get(pfad('de-bw'))).toBe(
    bwLokal
      .replace(`<quellabrufzeit>${T2}`, `<quellabrufzeit>${T3}`)
      .replace('"nutzer"', '"datenbank"'),
  );
  expect(gespeichert('eu')).toMatchObject({
    quellabrufzeit: new Date(T3),
    letzteNeuerung: new Date(T2),
    herkunft: 'datenbank',
  });
  expect(nativ.dateien.get(pfad('eu'))).toContain('<kurztitel>NG</kurztitel>');
  expect(geschrieben).toEqual([
    { kategorie: 'de-bw', inhaltGeaendert: false },
    { kategorie: 'eu', inhaltGeaendert: true },
  ]);
});

it('behält bei gleicher Q den Bestand und gleicht bei anderer N und gleichem Inhalt beide Zeiten an', async () => {
  const { gleicheImportindizesMitDatenbankAb } = await fenster();
  const gleichQ = lokal('de-bund', T3, T1);
  nativ.dateien.set(pfad('de-bund'), gleichQ);
  const bwLokal = lokal('de-bw', T2, T1);
  nativ.dateien.set(pfad('de-bw'), bwLokal);
  bietetAn('de-bw', cloud('de-bw', T2));
  nativ.dateien.set(pfad('eu'), lokal('eu', T2, T1));
  bietetAn('eu', cloud('eu', T3, NEU));
  const index = snapshot([
    { normgeber: 'de-bund', q: T3, n: T2 },
    { normgeber: 'de-bw', q: T3, n: T2 },
    { normgeber: 'eu', q: T4, n: T3 },
  ]);

  expect((await gleicheImportindizesMitDatenbankAb(index)).map(({ art }) => art)).toEqual([
    'nichtErforderlich',
    'bestaetigt',
    'aktualisiert',
  ]);
  expect(nativ.dateien.get(pfad('de-bund'))).toBe(gleichQ);
  // Gleicher Fachinhalt: lokale Datei bleibt bis auf Q/N/Herkunft erhalten.
  expect(nativ.dateien.get(pfad('de-bw'))).toBe(
    bwLokal
      .replace(`<quellabrufzeit>${T2}`, `<quellabrufzeit>${T3}`)
      .replace(`"nutzer">${T1}`, `"datenbank">${T2}`),
  );
  expect(gespeichert('eu')).toMatchObject({
    quellabrufzeit: new Date(T4),
    letzteNeuerung: new Date(T3),
  });
  expect(nativ.dateien.get(pfad('eu'))).toContain('<kurztitel>NG</kurztitel>');
  expect(geschrieben).toEqual([
    { kategorie: 'de-bw', inhaltGeaendert: false },
    { kategorie: 'eu', inhaltGeaendert: true },
  ]);
});

it.each([
  ['ohne Q', lokal('de-bund', T2, T1).replace(/<quellabrufzeit>.*<\/quellabrufzeit>/, '')],
  ['ohne N', lokal('de-bund', T2, T1).replace(/<letzteNeuerung.*<\/letzteNeuerung>/, '')],
  ['mit N nach Q', lokal('de-bund', T1, T2)],
  ['als defektes XML', '<importindex><inhalt>'],
  ['mit Zukunfts-Q', lokal('de-bund', '2999-01-01T00:00:00Z', T1)],
])(
  'ersetzt einen lokalen Importindex %s ohne Schutz durch das gültige Angebot',
  async (_fall, xml) => {
    const { gleicheImportindizesMitDatenbankAb } = await fenster();
    nativ.dateien.set(pfad('de-bund'), xml);
    bietetAn('de-bund', cloud('de-bund', T1));
    const [bund] = await gleicheImportindizesMitDatenbankAb(
      snapshot([{ normgeber: 'de-bund', q: T3, n: T1 }]),
    );
    expect(bund).toEqual({ kategorie: 'de-bund', art: 'aktualisiert' });
    expect(gespeichert('de-bund')).toMatchObject({
      quellabrufzeit: new Date(T3),
      letzteNeuerung: new Date(T1),
      herkunft: 'datenbank',
    });
    expect(nativ.abrufe).toEqual([url('de-bund')]);
  },
);

it('erhält bei Fehlern und fehlendem Angebot den Altstand je Normgeber, ohne Rückfall auf Originalquellen', async () => {
  const { gleicheImportindizesMitDatenbankAb } = await fenster();
  const alt = (normgeber: Normgeber) => lokal(normgeber, T1, T1);
  for (const normgeber of ['de-bund', 'de-bw', 'eu'] as const)
    nativ.dateien.set(pfad(normgeber), alt(normgeber));
  nativ.antworten.set(url('de-bw'), async () => new Response('Fehler', { status: 500 }));
  bietetAn('eu', cloud('eu', T3, NEU));
  const index = snapshot([
    { normgeber: 'de-bw', q: T3, n: T2 },
    { normgeber: 'eu', q: T3, n: T3 },
  ]);

  const ergebnisse = await gleicheImportindizesMitDatenbankAb(index);
  expect(ergebnisse).toEqual([
    { kategorie: 'de-bund', art: 'nichtVerfuegbar', grund: 'keinAngebot' },
    { kategorie: 'de-bw', art: 'fehler', fehler: expect.objectContaining({ grund: 'download' }) },
    { kategorie: 'eu', art: 'aktualisiert' },
  ]);
  expect(nativ.dateien.get(pfad('de-bund'))).toBe(alt('de-bund'));
  expect(nativ.dateien.get(pfad('de-bw'))).toBe(alt('de-bw'));
  expect(nativ.abrufe.every((adresse) => adresse.startsWith(URL_BASIS))).toBe(true);
});

it.each([
  ['falschem Normgeber', cloud('de-bund', T2).replace('<normgeber>de-bund', '<normgeber>de-bw')],
  ['älterer N als im Index', cloud('de-bund', T1)],
  ['lokaler Q in der Cloud-Datei', lokal('de-bund', T2, T2).replace(' herkunft="nutzer"', '')],
  ['unlesbarem XML', '<importindex'],
])('übernimmt keine Datei mit %s', async (_fall, xml) => {
  const { gleicheImportindizesMitDatenbankAb } = await fenster();
  const alt = lokal('de-bund', T1, T1, NEU);
  nativ.dateien.set(pfad('de-bund'), alt);
  bietetAn('de-bund', xml);
  const [bund] = await gleicheImportindizesMitDatenbankAb(
    snapshot([{ normgeber: 'de-bund', q: T3, n: T2 }]),
  );
  expect(bund).toMatchObject({ art: 'fehler', fehler: { grund: 'format' } });
  expect(nativ.dateien.get(pfad('de-bund'))).toBe(alt);
  expect(geschrieben).toEqual([]);
});

it('ruft bei neuerer Datei den Index einmal erneut ab und übernimmt nur bestätigte Zeiten', async () => {
  const { gleicheImportindizesMitDatenbankAb } = await fenster();
  const alt = lokal('de-bund', T1, T1);
  nativ.dateien.set(pfad('de-bund'), alt);
  bietetAn('de-bund', cloud('de-bund', T3, NEU));
  const index = snapshot([{ normgeber: 'de-bund', q: T2, n: T2 }]);

  // main wurde gewechselt, der neue Index bestätigt die Datei nicht.
  expect((await gleicheImportindizesMitDatenbankAb(index))[0]).toMatchObject({
    art: 'fehler',
    fehler: { grund: 'format' },
  });
  expect(nativ.dateien.get(pfad('de-bund'))).toBe(alt);
  expect(nativ.abrufe.filter((a) => a.endsWith('datenbankindex.xml'))).toHaveLength(1);

  nativ.abrufe.length = 0;
  nativ.index = dbIndexXml([{ normgeber: 'de-bund', q: T4, n: T3 }]);
  expect((await gleicheImportindizesMitDatenbankAb(index))[0]).toMatchObject({
    art: 'aktualisiert',
  });
  expect(gespeichert('de-bund')).toMatchObject({
    quellabrufzeit: new Date(T4),
    letzteNeuerung: new Date(T3),
  });
  expect(nativ.abrufe.filter((a) => a.endsWith('datenbankindex.xml'))).toHaveLength(1);
});

it.each(['Datei-Import', 'Erstellung', 'Standard-Wiederherstellung'] as const)(
  'überschreibt keinen zwischenzeitlich in einem anderen Fenster geschriebenen Stand: %s',
  async (weg) => {
    const fensterA = await fenster(true);
    const fensterB = await fenster(true);
    const alt = lokal('de-bund', T1, T1);
    nativ.dateien.set(pfad('de-bund'), alt);
    let liefern!: () => void;
    const geliefert = new Promise<void>((r) => (liefern = r));
    let angefragt!: () => void;
    const anfrage = new Promise<void>((r) => (angefragt = r));
    nativ.antworten.set(url('de-bund'), async () => {
      angefragt();
      await geliefert;
      return new Response(cloud('de-bund', T2, NEU));
    });
    const abgleich = fensterA.gleicheImportindizesMitDatenbankAb(
      snapshot([{ normgeber: 'de-bund', q: T3, n: T2 }]),
    );
    await anfrage;
    const zwischenstand = lokal('de-bund', T2, T2, ALT + NEU);
    if (weg === 'Datei-Import') await fensterB.uebernehmeImportindexDatei(zwischenstand);
    if (weg === 'Erstellung') {
      const { speichereImportindexAktualisierung } =
        await import('@/lib/import/intern/importindexbestand/importindexbestand.index');
      await speichereImportindexAktualisierung('de-bund', zwischenstand, new Date(T2));
    }
    if (weg === 'Standard-Wiederherstellung') {
      const { stelleStandardWieder } =
        await import('@/lib/import/intern/importindexbestand/importindexbestand.index');
      nativ.dateien.set('bundle:resources/importindizes/de-bund.xml', zwischenstand);
      await stelleStandardWieder('de-bund');
    }
    const vorher = nativ.dateien.get(pfad('de-bund'));
    expect(vorher).not.toBe(alt);
    liefern();
    expect((await abgleich)[0]).toEqual({ kategorie: 'de-bund', art: 'ueberholt' });
    expect(nativ.dateien.get(pfad('de-bund'))).toBe(vorher);
  },
);

it('P29-A2: übernimmt nach Abschaltung der Datenbank während des Downloads nichts mehr', async () => {
  const { gleicheImportindizesMitDatenbankAb } = await fenster();
  const alt = (normgeber: Normgeber) => lokal(normgeber, T1, T1);
  for (const normgeber of ['de-bund', 'eu'] as const)
    nativ.dateien.set(pfad(normgeber), alt(normgeber));
  nativ.antworten.set(url('de-bund'), async () => {
    localStorage.setItem('lexlata.datenbankVerwenden', 'false');
    return new Response(cloud('de-bund', T2, NEU));
  });
  const index = snapshot([
    { normgeber: 'de-bund', q: T3, n: T2 },
    { normgeber: 'eu', q: T3, n: T2 },
  ]);

  const ergebnisse = await gleicheImportindizesMitDatenbankAb(index);
  expect(ergebnisse.find(({ kategorie }) => kategorie === 'de-bund')).toMatchObject({
    art: 'abgebrochen',
  });
  expect(nativ.dateien.get(pfad('de-bund'))).toBe(alt('de-bund'));
  expect(nativ.dateien.get(pfad('eu'))).toBe(alt('eu'));
  expect(geschrieben).toEqual([]);
});
