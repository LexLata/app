// Bundes-Importindex aus amtlichem XML-Inhaltsverzeichnis, Altindex und Original-Metadaten.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { verarbeiteBundImportindex } from './importindex-erstellung.index';

const TOC = readFileSync(resolve(__dirname, 'testdaten/gii-toc.xml'), 'utf8');
const TOC_URL = 'https://www.gesetze-im-internet.de/gii-toc.xml';

function gesetz(kurztitel: string, langtitel: string, kennung: string, original?: string) {
  const attribut = original ? ` kurztitelOriginal="${original}"` : '';
  return `<gesetz><kurztitel${attribut}>${kurztitel}</kurztitel><langtitel>${langtitel}</langtitel><abrufkennung>${kennung}</abrufkennung></gesetz>`;
}

function altindex(...gesetze: string[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><importindex version="1"><infos><quellabrufzeit>2026-01-01T10:00:00Z</quellabrufzeit><letzteNeuerung>2026-01-01T10:00:00Z</letzteNeuerung><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/></infos><inhalt>${gesetze.join('')}</inhalt></importindex>`;
}

const ALT = altindex(
  gesetz('BGB', 'Bürgerliches Gesetzbuch', 'bgb'),
  gesetz('BauGB', 'Baugesetzbuch', 'bbaug'),
  gesetz('EGZPO', 'Gesetz, betreffend die Einführung der Zivilprozeßordnung', 'zpoeg', 'ZPOEG'),
  gesetz('WegG', 'Verschwundenes Gesetz', 'wegg'),
);

interface Kopf {
  doknr?: string;
  amtabk?: string[];
  jurabk?: string[];
  kurzue?: string;
  langue?: string;
}

function original({ doknr = 'BJNR000000000', amtabk = [], jurabk = [], kurzue, langue }: Kopf) {
  const meta = [
    ...jurabk.map((wert) => `<jurabk>${wert}</jurabk>`),
    ...amtabk.map((wert) => `<amtabk>${wert}</amtabk>`),
    '<ausfertigung-datum manuell="ja">1960-06-23</ausfertigung-datum>',
    kurzue === undefined ? '' : `<kurzue>${kurzue}</kurzue>`,
    langue === undefined ? '' : `<langue>${langue}</langue>`,
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8" ?><!DOCTYPE dokumente SYSTEM "http://www.gesetze-im-internet.de/dtd/1.01/gii-norm.dtd"><dokumente builddate="20240101000000" doknr="${doknr}"><norm builddate="20240101000000" doknr="${doknr}"><metadaten>${meta}</metadaten></norm><norm doknr="BJNE000100000"><metadaten><jurabk>Falsch</jurabk><amtabk>Falsch</amtabk></metadaten></norm></dokumente>`;
}

function zip(dateien: Record<string, string>) {
  const daten = zipSync(
    Object.fromEntries(Object.entries(dateien).map(([n, x]) => [n, strToU8(x)])),
  );
  return new Response(daten);
}

// Reale Kopf-Metadaten (BauGB mit Fußnotenverweis in langue, EGZPO ohne amtabk).
const ORIGINALE: Record<string, () => Response> = {
  bbaug: () =>
    zip({
      'BJNR003410960.xml': original({
        doknr: 'BJNR003410960',
        jurabk: ['BBauG'],
        amtabk: ['BauGB'],
        langue: 'Baugesetzbuch<FnR ID="F1"/>',
      }),
    }),
  zpoeg: () =>
    zip({
      'BJNR002440877.xml': original({
        doknr: 'BJNR002440877',
        jurabk: ['ZPOEG'],
        langue: 'Gesetz, betreffend die Einführung der Zivilprozeßordnung',
      }),
    }),
  bspfg: () =>
    zip({
      'BJNR111110000.xml': original({
        doknr: 'BJNR111110000',
        kurzue: 'Beispielförderungsgesetz',
        langue: 'Gesetz über die Beispielförderung &amp; Erprobung',
      }),
    }),
};

function quelle(toc = TOC, originale = ORIGINALE) {
  const urls: string[] = [];
  const abrufen = vi.fn(async (url: string) => {
    urls.push(url);
    if (url === TOC_URL) return new Response(toc);
    const kennung = /\.de\/([^/]+)\/xml\.zip$/u.exec(url)?.[1] ?? '';
    return originale[kennung]?.() ?? new Response(null, { status: 404 });
  });
  return { abrufen, urls };
}

async function lauf(
  altXML: string,
  abrufen: ReturnType<typeof quelle>['abrufen'],
  pruefeAbbruch?: () => boolean,
) {
  const speichern = vi.fn(async (xml: string) => xml);
  const ergebnis = await verarbeiteBundImportindex({ abrufen, altXML, speichern, pruefeAbbruch });
  return { ergebnis, speichern };
}

function eintraege(xml: string) {
  return Array.from(
    new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('gesetz'),
  ).map((g) => ({
    kurztitel: g.querySelector('kurztitel')?.textContent,
    original: g.querySelector('kurztitel')?.getAttribute('kurztitelOriginal') ?? undefined,
    langtitel: g.querySelector('langtitel')?.textContent,
    abrufkennung: g.querySelector('abrufkennung')?.textContent,
  }));
}

function gespeichert(speichern: { mock: { calls: unknown[][] } }): string {
  const [aufruf] = speichern.mock.calls;
  if (!aufruf) throw new Error('Nichts gespeichert.');
  return String(aufruf[0]);
}

it('erstellt aus TOC, Altindex und benötigten Originalen das bestehende Importindexformat', async () => {
  const { abrufen, urls } = quelle();
  const { ergebnis, speichern } = await lauf(ALT, abrufen);
  expect(ergebnis.erfolg).toBe(true);
  // Unveränderte BGB- und EGZPO-Zuordnungen ohne ZIP-Abruf; BauGB (Titel mit Fußnote) und neu.
  expect(urls.sort()).toEqual([
    'https://www.gesetze-im-internet.de/bbaug/xml.zip',
    'https://www.gesetze-im-internet.de/bspfg/xml.zip',
    TOC_URL,
  ]);
  expect(urls.some((url) => url.includes('Teilliste'))).toBe(false);
  expect(eintraege(gespeichert(speichern))).toEqual([
    {
      kurztitel: 'BauGB',
      langtitel: 'Baugesetzbuch *)',
      abrufkennung: 'bbaug',
      original: undefined,
    },
    {
      kurztitel: 'BGB',
      langtitel: 'Bürgerliches Gesetzbuch',
      abrufkennung: 'bgb',
      original: undefined,
    },
    {
      kurztitel: 'Beispielförderungsgesetz',
      langtitel: 'Gesetz über die Beispielförderung & Erprobung',
      abrufkennung: 'bspfg',
      original: undefined,
    },
    {
      kurztitel: 'EGZPO',
      original: 'ZPOEG',
      langtitel: 'Gesetz, betreffend die Einführung der Zivilprozeßordnung',
      abrufkennung: 'zpoeg',
    },
  ]);
});

it('bestimmt Kurztitel bei Bedarf nach amtabk, jurabk, kurzue und Langtitel ohne Alt-Vorrang', async () => {
  const toc = (titel: string) =>
    `<items><item><title>${titel}</title><link>http://www.gesetze-im-internet.de/x/xml.zip</link></item></items>`;
  const faelle: [Kopf, string][] = [
    [{ amtabk: ['AMT'], jurabk: ['JUR'], kurzue: 'Kurz' }, 'AMT'],
    [{ jurabk: ['ZPOEG'], kurzue: 'Kurz' }, 'EGZPO'],
    [{ kurzue: 'Kurz' }, 'Kurz'],
    [{}, 'Neuer Titel'],
  ];
  for (const [kopf, erwartet] of faelle) {
    const { abrufen } = quelle(toc('Neuer Titel'), {
      x: () => zip({ 'a.xml': original({ ...kopf, langue: 'Neuer Titel' }) }),
    });
    const { ergebnis, speichern } = await lauf(
      altindex(gesetz('ALT', 'Alter Titel', 'x')),
      abrufen,
    );
    expect(ergebnis.erfolg).toBe(true);
    expect(eintraege(gespeichert(speichern))[0]?.kurztitel).toBe(erwartet);
  }
});

it('übernimmt einen manuell ergänzten Kurztitel ohne erneuten Metadatenabruf', async () => {
  const { abrufen: ohneOriginal } = quelle(TOC, {
    ...ORIGINALE,
    bspfg: () => new Response(null, { status: 404 }),
  });
  const fehlschlag = await lauf(ALT, ohneOriginal);
  expect(fehlschlag.ergebnis).toEqual({
    erfolg: false,
    fehler: {
      art: 'metadaten',
      zuordnungen: [
        {
          abrufkennung: 'bspfg',
          langtitel: 'Gesetz über die Beispielförderung & Erprobung',
          anlass: 'neu',
          fehlerart: 'http',
          status: 404,
        },
      ],
    },
  });
  expect(fehlschlag.speichern).not.toHaveBeenCalled();

  const ergaenzt = altindex(
    gesetz('BGB', 'Bürgerliches Gesetzbuch', 'bgb'),
    gesetz('BauGB', 'Baugesetzbuch *)', 'bbaug'),
    gesetz('EGZPO', 'Gesetz, betreffend die Einführung der Zivilprozeßordnung', 'zpoeg', 'ZPOEG'),
    gesetz('BspFG', 'Gesetz über die Beispielförderung &amp; Erprobung', 'bspfg'),
  );
  const { abrufen, urls } = quelle(TOC, {});
  const { ergebnis, speichern } = await lauf(ergaenzt, abrufen);
  expect(ergebnis.erfolg).toBe(true);
  expect(urls).toEqual([TOC_URL]);
  expect(eintraege(gespeichert(speichern)).map((e) => e.kurztitel)).toContain('BspFG');
});

it('übernimmt einen manuell geänderten Alt-Kurztitel samt Originalkennzeichnung unverändert', async () => {
  const manuell = altindex(
    gesetz('BGB', 'Bürgerliches Gesetzbuch', 'bgb'),
    gesetz('BauGB', 'Baugesetzbuch *)', 'bbaug'),
    gesetz('ZPO-EG', 'Gesetz, betreffend die Einführung der Zivilprozeßordnung', 'zpoeg', 'ZPOEG'),
    gesetz('BspFG', 'Gesetz über die Beispielförderung &amp; Erprobung', 'bspfg'),
  );
  const { abrufen, urls } = quelle(TOC, {});
  const { ergebnis, speichern } = await lauf(manuell, abrufen);
  expect(ergebnis.erfolg).toBe(true);
  expect(urls).toEqual([TOC_URL]);
  expect(eintraege(gespeichert(speichern))).toContainEqual({
    kurztitel: 'ZPO-EG',
    original: 'ZPOEG',
    langtitel: 'Gesetz, betreffend die Einführung der Zivilprozeßordnung',
    abrufkennung: 'zpoeg',
  });
});

it('bestimmt bei geändertem Langtitel den Kurztitel neu und korrigiert ihn', async () => {
  const { abrufen, urls } = quelle();
  const geaendert = altindex(
    gesetz('BGB', 'Bürgerliches Gesetzbuch', 'bgb'),
    gesetz('BauGB', 'Baugesetzbuch *)', 'bbaug'),
    gesetz('ZPO-EG', 'Früherer Titel', 'zpoeg', 'ZPOEG'),
    gesetz('BspFG', 'Gesetz über die Beispielförderung &amp; Erprobung', 'bspfg'),
  );
  const { ergebnis, speichern } = await lauf(geaendert, abrufen);
  expect(ergebnis.erfolg).toBe(true);
  expect(urls).toContain('https://www.gesetze-im-internet.de/zpoeg/xml.zip');
  expect(eintraege(gespeichert(speichern))).toContainEqual(
    expect.objectContaining({ kurztitel: 'EGZPO', original: 'ZPOEG', abrufkennung: 'zpoeg' }),
  );
});

it.each([
  ['leeres TOC', ''],
  ['TOC ohne Einträge', '<items/>'],
  ['unerwartete Wurzel', '<liste><item/></liste>'],
  ['fehlender Link', '<items><item><title>T</title></item></items>'],
  [
    'fremder Host',
    '<items><item><title>T</title><link>http://example.org/bgb/xml.zip</link></item></items>',
  ],
  [
    'Port',
    '<items><item><title>T</title><link>http://www.gesetze-im-internet.de:8080/bgb/xml.zip</link></item></items>',
  ],
  [
    'Zugangsdaten',
    '<items><item><title>T</title><link>http://a@www.gesetze-im-internet.de/bgb/xml.zip</link></item></items>',
  ],
  [
    'Query',
    '<items><item><title>T</title><link>http://www.gesetze-im-internet.de/bgb/xml.zip?x=1</link></item></items>',
  ],
  [
    'Traversierung',
    '<items><item><title>T</title><link>http://www.gesetze-im-internet.de/%2e%2e/xml.zip</link></item></items>',
  ],
  [
    'kodierter Pfadtrenner',
    '<items><item><title>T</title><link>http://www.gesetze-im-internet.de/a%2fb/xml.zip</link></item></items>',
  ],
  [
    'verschachtelter Pfad',
    '<items><item><title>T</title><link>http://www.gesetze-im-internet.de/a/b/xml.zip</link></item></items>',
  ],
  [
    'zusätzliches Element im Eintrag',
    '<items><item><title>T</title><link>http://www.gesetze-im-internet.de/bgb/xml.zip</link><unerwartet/></item></items>',
  ],
  [
    'verschachteltes Element im Titel',
    '<items><item><title>T<b>x</b></title><link>http://www.gesetze-im-internet.de/bgb/xml.zip</link></item></items>',
  ],
  [
    'verschachteltes Element im Link',
    '<items><item><title>T</title><link><a>http://www.gesetze-im-internet.de/bgb/xml.zip</a></link></item></items>',
  ],
  [
    'Text auf Strukturebene',
    '<items>x<item><title>T</title><link>http://www.gesetze-im-internet.de/bgb/xml.zip</link></item></items>',
  ],
  [
    'Text im Eintrag',
    '<items><item>x<title>T</title><link>http://www.gesetze-im-internet.de/bgb/xml.zip</link></item></items>',
  ],
  [
    'widersprüchliche Kennung',
    '<items><item><title>A</title><link>http://www.gesetze-im-internet.de/bgb/xml.zip</link></item><item><title>B</title><link>http://www.gesetze-im-internet.de/bgb/xml.zip</link></item></items>',
  ],
])('verwirft ein ungültiges Inhaltsverzeichnis (%s) ohne Speicherung', async (_name, toc) => {
  const { abrufen, urls } = quelle(toc);
  const { ergebnis, speichern } = await lauf(ALT, abrufen);
  expect(ergebnis).toMatchObject({ erfolg: false, fehler: { art: 'toc' } });
  expect(urls).toEqual([TOC_URL]);
  expect(speichern).not.toHaveBeenCalled();
});

it('akzeptiert Leerraum, Kommentare und Entities in gültiger TOC-Struktur', async () => {
  const toc =
    '<?xml version="1.0"?>\n<!DOCTYPE items SYSTEM "gii-toc.dtd">\n<items>\n  <!-- k -->\n  <item>\n    <title>A &amp; <!-- k -->B</title>\n    <link>http://www.gesetze-im-internet.de/ab/xml.zip</link>\n  </item>\n</items>';
  const { abrufen } = quelle(toc, {});
  const { ergebnis, speichern } = await lauf(altindex(gesetz('AB', 'A &amp; B', 'ab')), abrufen);
  expect(ergebnis.erfolg).toBe(true);
  expect(eintraege(gespeichert(speichern))[0]?.langtitel).toBe('A & B');
});

it('akzeptiert erlaubte Prozentkodierungen in Abrufkennungen', async () => {
  const toc =
    '<items><item><title>Titel</title><link>http://www.gesetze-im-internet.de/b%c3%bcg/xml.zip</link></item></items>';
  const { abrufen } = quelle(toc, {});
  const { ergebnis } = await lauf(altindex(gesetz('BÜG', 'Titel', 'b%c3%bcg')), abrufen);
  expect(ergebnis.erfolg).toBe(true);
});

it('meldet Identitäts- und Abkürzungskonflikte sowie ZIP- und Verbindungsfehler gemeinsam', async () => {
  const toc = ['a', 'b', 'c', 'd']
    .map(
      (k) =>
        `<item><title>Titel ${k}</title><link>http://www.gesetze-im-internet.de/${k}/xml.zip</link></item>`,
    )
    .join('');
  const { abrufen } = quelle(`<items>${toc}</items>`, {
    a: () => zip({ 'a.xml': original({ amtabk: ['A1', 'A2'], langue: 'Titel a' }) }),
    b: () => zip({ 'b.xml': original({ amtabk: ['B'], langue: 'Anderes Gesetz' }) }),
    c: () => new Response('kein zip'),
    d: () => {
      throw new TypeError('fetch failed');
    },
  });
  const { ergebnis, speichern } = await lauf(altindex(gesetz('C', 'Alter Titel c', 'c')), abrufen);
  expect(ergebnis).toEqual({
    erfolg: false,
    fehler: {
      art: 'metadaten',
      zuordnungen: [
        { abrufkennung: 'a', langtitel: 'Titel a', anlass: 'neu', fehlerart: 'kurztitel' },
        { abrufkennung: 'b', langtitel: 'Titel b', anlass: 'neu', fehlerart: 'identitaet' },
        { abrufkennung: 'c', langtitel: 'Titel c', anlass: 'geaendert', fehlerart: 'zip' },
        { abrufkennung: 'd', langtitel: 'Titel d', anlass: 'neu', fehlerart: 'verbindung' },
      ],
    },
  });
  expect(speichern).not.toHaveBeenCalled();
});

it('wählt bei mehreren XML-Dateien im ZIP nur die zum doknr passende Datei', async () => {
  const toc =
    '<items><item><title>Titel</title><link>http://www.gesetze-im-internet.de/x/xml.zip</link></item></items>';
  const passend = original({ doknr: 'BJNR1', amtabk: ['RICHTIG'], langue: 'Titel' });
  const fremd = original({ doknr: 'BJNR2', amtabk: ['FALSCH'], langue: 'Titel' });
  const { abrufen } = quelle(toc, { x: () => zip({ 'anlage.xml': fremd, 'BJNR1.xml': passend }) });
  const { speichern } = await lauf(altindex(gesetz('X', 'Alt', 'x')), abrufen);
  expect(eintraege(gespeichert(speichern))[0]?.kurztitel).toBe('RICHTIG');

  const { abrufen: mehrdeutig } = quelle(toc, {
    x: () => zip({ 'BJNR2.xml': fremd, 'BJNR1.xml': passend }),
  });
  expect((await lauf(altindex(gesetz('X', 'Alt', 'x')), mehrdeutig)).ergebnis).toMatchObject({
    fehler: { art: 'metadaten', zuordnungen: [{ fehlerart: 'metadaten' }] },
  });
});

it('meldet HTTP- und Verbindungsfehler des Inhaltsverzeichnisses', async () => {
  const http = vi.fn(async () => new Response(null, { status: 503 }));
  expect((await lauf(ALT, http)).ergebnis).toEqual({
    erfolg: false,
    fehler: { art: 'http', status: 503 },
  });
  const verbindung = vi.fn(async () => {
    throw new TypeError('fetch failed');
  });
  expect((await lauf(ALT, verbindung)).ergebnis).toEqual({
    erfolg: false,
    fehler: { art: 'verbindung' },
  });
});

it('ruft höchstens zwei Originale gleichzeitig ab und bricht vor weiteren Abrufen ab', async () => {
  const kennungen = Array.from({ length: 6 }, (_, i) => `g${i}`);
  const toc = `<items>${kennungen
    .map(
      (k) =>
        `<item><title>Titel ${k}</title><link>http://www.gesetze-im-internet.de/${k}/xml.zip</link></item>`,
    )
    .join('')}</items>`;
  let aktiv = 0;
  let hoechstens = 0;
  const originale = Object.fromEntries(
    kennungen.map((k) => [
      k,
      () => zip({ 'a.xml': original({ amtabk: [k.toUpperCase()], langue: `Titel ${k}` }) }),
    ]),
  );
  const urls: string[] = [];
  const abrufen = vi.fn(async (url: string) => {
    urls.push(url);
    if (url === TOC_URL) return new Response(toc);
    aktiv++;
    hoechstens = Math.max(hoechstens, aktiv);
    await new Promise((fertig) => setTimeout(fertig, 5));
    aktiv--;
    const original = originale[/\.de\/([^/]+)\//u.exec(url)?.[1] ?? ''];
    if (!original) throw new Error(`Unerwarteter Abruf ${url}`);
    return original();
  });
  const alt = altindex(gesetz('X', 'Alt', 'x'));
  expect((await lauf(alt, abrufen)).ergebnis.erfolg).toBe(true);
  expect(hoechstens).toBe(2);
  expect(urls).toHaveLength(7);

  urls.length = 0;
  let abbruch = false;
  abrufen.mockImplementation(async (url: string) => {
    urls.push(url);
    if (url === TOC_URL) return new Response(toc);
    abbruch = true;
    return originale.g0!();
  });
  const { ergebnis, speichern } = await lauf(alt, abrufen, () => abbruch);
  expect(ergebnis).toEqual({ erfolg: false, fehler: { art: 'abbruch' } });
  expect(urls.length).toBeLessThanOrEqual(3);
  expect(speichern).not.toHaveBeenCalled();
});
