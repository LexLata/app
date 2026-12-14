// importindexErstellungBund.test.ts
// App-Weg: amtliches Inhaltsverzeichnis, validierte lokale Grundlage, Banner-Diagnose.
import { beforeEach, expect, it, vi } from 'vitest';
import { alleBannerSchliessen } from '@/lib/banner/banner.index';

const { fetch, speichern, snapshot } = vi.hoisted(() => ({
  fetch: vi.fn(),
  speichern: vi.fn(),
  snapshot: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch }));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', async (original) => ({
  ...(await original<object>()),
  speichereImportindexAktualisierung: speichern,
  leseImportindexAbgleichsSnapshot: snapshot,
}));
import { erstelleBundesImportindex } from './importindexErstellungBund';

const TOC_URL = 'https://www.gesetze-im-internet.de/gii-toc.xml';
const ALT = `<?xml version="1.0" encoding="UTF-8"?><importindex version="1"><infos><quellabrufzeit>2025-01-01T10:00:00Z</quellabrufzeit><letzteNeuerung>2025-01-01T10:00:00Z</letzteNeuerung><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/></infos><inhalt><gesetz><kurztitel kurztitelOriginal="ZPOEG">EGZPO</kurztitel><langtitel>Gesetz, betreffend die Einführung der Zivilprozeßordnung</langtitel><abrufkennung>zpoeg</abrufkennung></gesetz><gesetz><kurztitel>ZPO</kurztitel><langtitel>Zivilprozessordnung</langtitel><abrufkennung>zpo</abrufkennung></gesetz></inhalt></importindex>`;

function toc(eintraege: [titel: string, kennung: string][]) {
  const items = eintraege
    .map(
      ([t, k]) =>
        `<item><title>${t}</title><link>http://www.gesetze-im-internet.de/${k}/xml.zip</link></item>`,
    )
    .join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8" ?><items>${items}</items>`);
}

beforeEach(() => {
  vi.resetAllMocks();
  alleBannerSchliessen();
  speichern.mockResolvedValue({ unveraendert: false });
  snapshot.mockResolvedValue({ xml: ALT, bestand: ALT });
  fetch.mockImplementation(async (url: string) =>
    url === TOC_URL
      ? toc([
          ['Gesetz, betreffend die Einführung der Zivilprozeßordnung', 'zpoeg'],
          ['Zivilprozessordnung', 'zpo'],
        ])
      : new Response(null, { status: 404 }),
  );
});

function ersterAufruf<T>(aufrufe: T[]): T {
  const [aufruf] = aufrufe;
  if (!aufruf) throw new Error('Nichts gespeichert.');
  return aufruf;
}

it('übernimmt den korrigierten Kurztitel EGZPO aus der lokalen Grundlage und speichert gegen deren Bestand', async () => {
  expect(await erstelleBundesImportindex()).toMatchObject({ erfolg: true, anzahl: 2 });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([TOC_URL]);
  const [kategorie, xml, , optionen] = ersterAufruf(speichern.mock.calls);
  expect(kategorie).toBe('de-bund');
  expect(optionen).toMatchObject({ erwarteterBestand: ALT });
  const gesetze = [
    ...new DOMParser().parseFromString(String(xml), 'application/xml').querySelectorAll('gesetz'),
  ];
  expect(
    gesetze.map((g) => [
      g.querySelector('kurztitel')?.textContent,
      g.querySelector('abrufkennung')?.textContent,
    ]),
  ).toEqual([
    ['ZPO', 'zpo'],
    ['EGZPO', 'zpoeg'],
  ]);
});

it('übergibt den Zeitpunkt vor dem Abruf des Inhaltsverzeichnisses als Abrufbeginn', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const abrufbeginn = new Date('2026-01-01T12:00:00Z');
  vi.setSystemTime(abrufbeginn);
  fetch.mockImplementationOnce(async () => {
    vi.setSystemTime(new Date('2026-01-01T12:01:00Z'));
    return toc([['Zivilprozessordnung', 'zpo']]);
  });
  try {
    expect((await erstelleBundesImportindex()).erfolg).toBe(true);
    const [, xml, zeit] = ersterAufruf(speichern.mock.calls);
    expect(zeit).toEqual(abrufbeginn);
    const kopf = new DOMParser().parseFromString(String(xml), 'application/xml');
    expect(kopf.querySelector('quellabrufzeit')?.textContent).toBe('2026-01-01T12:00:00Z');
  } finally {
    vi.useRealTimers();
  }
});

it('zeigt konkrete Diagnosen und bestätigt bei ungültigem TOC oder fehlendem Original keinen Stand', async () => {
  fetch.mockResolvedValueOnce(new Response('<items/>'));
  expect(await erstelleBundesImportindex()).toMatchObject({
    erfolg: false,
    fehler: /Inhaltsverzeichnis ungültig/,
  });
  fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await erstelleBundesImportindex()).toMatchObject({ erfolg: false, fehler: /HTTP 404/ });
  fetch.mockResolvedValueOnce(toc([['Neues Gesetz', 'neug']]));
  expect(await erstelleBundesImportindex()).toMatchObject({
    erfolg: false,
    fehler: 'Kurztitel nicht bestimmbar für neug („Neues Gesetz“, neu): HTTP 404.',
  });
  expect(speichern).not.toHaveBeenCalled();
});
