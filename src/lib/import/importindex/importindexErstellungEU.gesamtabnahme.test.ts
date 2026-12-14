// importindexErstellungEU.gesamtabnahme.test.ts
// Gesamtabnahme: EU-Erstellung, gespeichertes XML, Suche und kuratierte Überlagerung.
import { kuratierteEuropaFixture } from '@/test/import/europaImportFixtures';
import { expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fuehreCloudLaufAus } from '@/lib/import/cloud/cloud.index';
import { pruefeSchema } from '@/../scripts/pruefungen/fachlogik/schema/schema-hilfe';

const m = vi.hoisted(() => ({ dateien: new Map<string, string>(), fetch: vi.fn() }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: m.fetch }));
vi.mock('@/lib/persistenz/kern/kern.index', () => ({
  mitDateiSperre: (_pfad: string, aktion: (token: string) => Promise<unknown>) => aktion('sperre'),
  appDatenImportindexExistiert: async (pfad: string) => m.dateien.has(pfad),
  appDatenLesen: async (pfad: string) => {
    const xml = m.dateien.get(pfad);
    if (xml === undefined) throw new Error(`Testdatei fehlt: ${pfad}`);
    return xml;
  },
  appDatenSchreiben: async (pfad: string, xml: string) => {
    m.dateien.set(pfad, xml);
  },
  sicherstelleOrdner: async () => {},
}));
vi.mock('@/lib/plattform/dateipfade', () => ({ ressourcenPfad: async (pfad: string) => pfad }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: async (pfad: string) => {
    if (pfad !== 'resources/europa/europaKuratiert.json')
      throw new Error(`Unerwarteter Ressourcenzugriff: ${pfad}`);
    return JSON.stringify(kuratierteEuropaFixture);
  },
}));
import { aktualisiereImportindex } from './importindex.index';
import {
  alleImportindexEintraege,
  parseImportindex,
  validiereCloudImportindex,
  leseImportindexAbgleichsSnapshot,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { berechneTreffer } from '@/lib/domain/app/oeffnen/oeffnen.index';

it('führt den erzeugten EU-Index durch Validierung, Suche und DSGVO-Überlagerung', async () => {
  // Mindestens 1.000 Basisakte passieren den echten Plausibilitätsschutz.
  const bindings = Array.from({ length: 1000 }, (_, i) => ({
    celex: { value: `32016R${String(i + 1).padStart(4, '0')}` },
    typ: { value: 'http://publications.europa.eu/resource/authority/resource-type/REG' },
    titel: {
      value: i === 678 ? 'Verordnung zum Schutz personenbezogener Daten' : `Verordnung ${i + 1}`,
    },
  }));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
  m.fetch.mockImplementationOnce(async () => {
    vi.setSystemTime(new Date('2026-01-01T12:01:00Z'));
    return Response.json({ results: { bindings } });
  });
  try {
    expect(await aktualisiereImportindex('eu')).toEqual({ erfolg: true, anzahl: 1000 });
  } finally {
    vi.useRealTimers();
  }
  const gespeichert = m.dateien.get('importindizes/eu.xml');
  expect(gespeichert).toBeDefined();
  const { xml } = await leseImportindexAbgleichsSnapshot('eu');
  expect(xml).toBe(gespeichert);
  expect(xml).toContain('<quellabrufzeit>2026-01-01T12:00:00Z</quellabrufzeit>');
  expect(xml).toContain('<letzteNeuerung herkunft="nutzer">2026-01-01T12:00:00Z</letzteNeuerung>');
  const schema = await pruefeSchema('importindex', xml);
  expect(schema.valid, JSON.stringify(schema.errors)).toBe(true);

  const rohindex = parseImportindex(xml);
  const abgeleitet = rohindex.find((e) => e.abrufkennung === '32016R0679');
  expect(abgeleitet).toMatchObject({ kurztitel: 'VO 2016/679', typ: 'verordnung' });
  expect(
    berechneTreffer('VO 2016/679', [], null, { 'de-bund': [], 'de-bw': [], eu: rohindex }),
  ).toEqual([{ art: 'index', quelle: 'eu', eintrag: abgeleitet }]);

  // Derselbe gespeicherte Index wird im regulären Leseweg kuratiert überlagert.
  const suchindex = await alleImportindexEintraege('eu');
  const datenschutz = suchindex.filter((e) => e.abrufkennung === '32016R0679');
  expect(datenschutz).toHaveLength(1);
  expect(datenschutz[0]).toMatchObject({ kurztitel: 'DSGVO', normgeber: 'eu' });
  expect(berechneTreffer('DSGVO', [], null, { 'de-bund': [], 'de-bw': [], eu: suchindex })).toEqual(
    [{ art: 'index', quelle: 'eu', eintrag: datenschutz[0] }],
  );
  expect(
    berechneTreffer('vo 2016/679', [], null, { 'de-bund': [], 'de-bw': [], eu: suchindex }),
  ).toEqual([{ art: 'index', quelle: 'eu', eintrag: datenschutz[0] }]);
  // Die Überlagerung verändert die Suchsicht, nicht das erzeugte XML.
  expect((await leseImportindexAbgleichsSnapshot('eu')).xml).toBe(xml);
  expect(m.fetch).toHaveBeenCalledOnce();

  const basis = await mkdtemp(join(tmpdir(), 'lexlata-eu-app-und-cloud-'));
  try {
    const bestand = join(basis, 'bestand');
    const ausgabe = join(basis, 'staging');
    const repository = join(basis, 'app');
    const schema = 'docs/schema/importindex.rng';
    const datei = 'importindizes/eu.xml';
    const ressourcen = join(repository, 'src-tauri', 'resources');
    await Promise.all([
      mkdir(bestand),
      mkdir(join(repository, 'docs/schema'), { recursive: true }),
      mkdir(join(ressourcen, 'importindizes'), { recursive: true }),
    ]);
    await Promise.all([
      writeFile(
        join(bestand, 'grundbestand.xml'),
        await readFile('docs/doku/testdaten/grundbestand.xml', 'utf8'),
      ),
      writeFile(join(repository, schema), await readFile(schema, 'utf8')),
      writeFile(
        join(ressourcen, datei),
        xml.replace('Verordnung zum Schutz personenbezogener Daten', 'Vorheriger Titel'),
      ),
    ]);
    const ausgaben: string[] = [];
    const exitcode = await fuehreCloudLaufAus(
      { normgeber: 'eu', importindex: true, bestand, ausgabe },
      {
        repository,
        env: {},
        abrufen: async () => Response.json({ results: { bindings } }),
        signal: new AbortController().signal,
        ausgeben: (zeile) => ausgaben.push(zeile),
        melden: (zeile) => ausgaben.push(zeile),
        erstellePruefPR: async () => {},
      },
    );
    expect(exitcode).toBe(0);
    expect(ausgaben).toContain('Importindex Europarecht: neu');
    const cloud = await readFile(join(ausgabe, datei), 'utf8');
    expect(validiereCloudImportindex(cloud, 'eu').doc.querySelector('inhalt')?.outerHTML).toBe(
      new DOMParser().parseFromString(xml, 'application/xml').querySelector('inhalt')?.outerHTML,
    );
  } finally {
    await rm(basis, { recursive: true, force: true });
  }
});
