// Prüft EU-Paginierung und Staging anhand lokaler Cellar-Antworten.
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { aktualisiereCloudImportindexEu } from './cloudImportindexEu';
import { leseDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';

const datei = 'importindizes/eu.xml';
const n = '2026-01-01T10:00:00Z';
const q = '2026-01-02T10:00:00Z';
const neuQ = '2026-01-03T10:00:00Z';

function zeilen(anzahl: number) {
  return Array.from({ length: anzahl }, (_, i) => ({
    celex: { value: `32016R${String(i + 1).padStart(4, '0')}` },
    typ: { value: 'http://publications.europa.eu/resource/authority/resource-type/REG' },
    titel: { value: `Verordnung ${i + 1}` },
  }));
}

function antwort(bindings: unknown[]) {
  return Response.json({ results: { bindings } });
}

const temporaereOrdner: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    temporaereOrdner.splice(0).map((pfad) => rm(pfad, { recursive: true, force: true })),
  );
});

async function testbestand(anzahl: number) {
  const basis = await mkdtemp(join(tmpdir(), 'lexlata-index-eu-'));
  temporaereOrdner.push(basis);
  const bestand = join(basis, 'bestand');
  await mkdir(join(bestand, 'importindizes'), { recursive: true });
  const gesetze = zeilen(anzahl)
    .map(({ celex, titel }, i) => ({ celex, titel, kurztitel: `VO 2016/${i + 1}` }))
    .sort((a, b) => a.kurztitel.localeCompare(b.kurztitel, 'de'))
    .map(
      ({ celex, titel, kurztitel }) =>
        `<gesetz typ="verordnung"><kurztitel>${kurztitel}</kurztitel><langtitel>${titel.value}</langtitel><abrufkennung>${celex.value}</abrufkennung></gesetz>`,
    );
  const xml = `<importindex version="1"><infos><letzteNeuerung>${n}</letzteNeuerung><normgeber>eu</normgeber><datenquelle name="EUR-Lex"/></infos><inhalt>${gesetze.join('')}</inhalt></importindex>`;
  await writeFile(join(bestand, datei), xml);
  await writeFile(
    join(bestand, 'grundbestand.xml'),
    await readFile('docs/doku/testdaten/grundbestand.xml', 'utf8'),
  );
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(q));
  return { basis, bestand, repository: process.cwd(), ausgabe: join(basis, 'staging'), xml };
}

it('bestätigt die Ressource aus zwei Cellar-Seiten und aktualisiert im Folgelauf nur Q', async () => {
  const auftrag = await testbestand(5001);
  const quelle = zeilen(5001);
  const abrufen = vi.fn<typeof fetch>().mockImplementation(async (url, optionen) => {
    expect(new Headers(optionen?.headers).get('Accept')).toBe('application/sparql-results+json');
    const abfrage = new URL(String(url)).searchParams.get('query');
    return antwort(
      abfrage?.includes('> "32016R5000"') ? quelle.slice(5000) : quelle.slice(0, 5000),
    );
  });
  const ergebnis = await aktualisiereCloudImportindexEu({ ...auftrag, abrufen });
  expect(ergebnis).toMatchObject({
    art: 'neu',
    neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(n) },
  });
  expect(abrufen).toHaveBeenCalledTimes(2);
  expect(await readdir(auftrag.ausgabe)).toEqual(['datenbankindex.xml']);
  const index = await readFile(join(auftrag.ausgabe, 'datenbankindex.xml'), 'utf8');
  await writeFile(join(auftrag.bestand, 'datenbankindex.xml'), index);
  vi.setSystemTime(new Date(neuQ));
  const ausgabe = join(auftrag.basis, 'folge');
  expect(await aktualisiereCloudImportindexEu({ ...auftrag, ausgabe, abrufen })).toMatchObject({
    art: 'unveraendert',
    neu: { quellabrufzeit: new Date(neuQ), letzteNeuerung: new Date(n) },
  });
  expect(await readdir(ausgabe)).toEqual(['datenbankindex.xml']);
  expect(await readFile(join(ausgabe, 'datenbankindex.xml'), 'utf8')).toBe(
    index.replace(
      `<quellabrufzeit>${q}</quellabrufzeit>`,
      `<quellabrufzeit>${neuQ}</quellabrufzeit>`,
    ),
  );
});

it.each([
  { name: 'leere erste Seite', abrufen: async () => antwort([]), art: 'unvollstaendig' },
  { name: 'unlesbare Teilliste', abrufen: async () => antwort([{}]), art: 'antwort' },
  {
    name: 'unvollständige Teilliste mit einzelner ungültiger Zeile',
    abrufen: async () => {
      const liste = zeilen(1001);
      return antwort(
        liste.map((zeile, i) => (i === 42 ? { ...zeile, titel: { value: '' } } : zeile)),
      );
    },
    art: 'antwort',
  },
  { name: 'wiederholte Seite', abrufen: async () => antwort(zeilen(5000)), art: 'seitenfolge' },
  { name: 'HTTP-Fehler', abrufen: async () => new Response(null, { status: 503 }), art: 'http' },
])('erhält den Bestand bei $name', async ({ abrufen, art }) => {
  const auftrag = await testbestand(1000);
  const ergebnis = await aktualisiereCloudImportindexEu({ ...auftrag, abrufen });
  expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { art } });
  await expect(readdir(auftrag.ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(join(auftrag.bestand, datei), 'utf8')).toBe(auftrag.xml);
});

it('hält eine verkürzte Teilliste mit Plausibilitätsbefund zurück', async () => {
  const auftrag = await testbestand(2000);
  const ergebnis = await aktualisiereCloudImportindexEu({
    ...auftrag,
    abrufen: async () => antwort(zeilen(1000)),
  });
  expect(ergebnis).toMatchObject({
    art: 'auffaellig',
    plausibilitaet: { gruende: ['anzahlabweichung', 'ueberlappung'], gleicheEintraege: 1000 },
  });
  const index = await readFile(join(auftrag.ausgabe, 'datenbankindex.xml'), 'utf8');
  expect(leseDatenbankindex(index, new Date(q)).importindizes).toEqual([]);
  const pruefdatei = await readFile(join(auftrag.ausgabe, 'pruefung', datei), 'utf8');
  expect(pruefdatei).toContain(`<letzteNeuerung>${q}</letzteNeuerung>`);
  expect(pruefdatei).not.toMatch(/quellabrufzeit|herkunft/);
});
