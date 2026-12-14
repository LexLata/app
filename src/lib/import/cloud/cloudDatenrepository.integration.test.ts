// Prüft einen lokal erzeugten Anfangsbestand mit der regulären Cloud-Vorprüfung.
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bereiteCloudDatenrepositoryVor } from './cloudDatenrepository';
import { liesDatenbankbestand } from './cloudBestand';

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

const normgeberListe = ['de-bund', 'de-bw', 'eu'];
const ressourcen = 'src-tauri/resources/importindizes';
const grundbestand = 'docs/doku/testdaten/grundbestand.xml';
const vorlagen = 'scripts/werkzeuge/cloud/datenrepository';
const readme = `${vorlagen}/README.md`;
const neuerung = '2026-01-01T10:00:00Z';
const inhalt =
  '<inhalt><gesetz><kurztitel>Beispiel</kurztitel><langtitel>Groß &amp; Klein</langtitel><abrufkennung>beispiel</abrufkennung></gesetz></inhalt>';

let ordner: string;
let repository: string;
let ausgabe: string;

beforeEach(async () => {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-datenrepository-'));
  repository = join(ordner, 'app');
  ausgabe = join(ordner, 'bestand');
  await Promise.all(
    ['docs/doku/testdaten', 'docs/schema', ressourcen, `${vorlagen}/workflows`].map((pfad) =>
      mkdir(join(repository, pfad), { recursive: true }),
    ),
  );
  await Promise.all([
    ...[
      grundbestand,
      readme,
      ...['gesetze', 'importindizes'].map((workflow) => `${vorlagen}/workflows/${workflow}.yml`),
      ...['grundbestand', 'datenbankindex', 'importindex'].map(
        (schema) => `docs/schema/${schema}.rng`,
      ),
    ].map((pfad) => cp(pfad, join(repository, pfad))),
    ...normgeberListe.map((normgeber) =>
      writeFile(
        join(repository, ressourcen, `${normgeber}.xml`),
        `<importindex version="1"><infos><quellabrufzeit>2026-01-02T10:00:00Z</quellabrufzeit><letzteNeuerung herkunft="standard">${neuerung}</letzteNeuerung><normgeber>${normgeber}</normgeber><datenquelle name="Beispielquelle"/></infos>${inhalt}</importindex>`,
      ),
    ),
  ]);
});

afterEach(async () => rm(ordner, { recursive: true, force: true }));

it.each([
  [false, ['de-bund', 'eu']],
  [true, normgeberListe],
])(
  'kopiert das vollständige Soll und stellt die Importindizes aktiver Normgeber bereit (Landesrecht aktiv: %s)',
  async (aktiv, erwartet) => {
    landesrecht.landesrechtAktiv = aktiv;
    await bereiteCloudDatenrepositoryVor(repository, ausgabe);

    expect((await readdir(ausgabe)).sort()).toEqual([
      '.github',
      'README.md',
      'datenbankindex.xml',
      'grundbestand.xml',
      'importindizes',
    ]);
    for (const workflow of ['gesetze', 'importindizes'])
      expect(await readFile(join(ausgabe, `.github/workflows/${workflow}.yml`))).toEqual(
        await readFile(`${vorlagen}/workflows/${workflow}.yml`),
      );
    // Der Grundbestand bleibt einschließlich der BW-Gesetze unverändert.
    expect(await readFile(join(ausgabe, 'grundbestand.xml'))).toEqual(await readFile(grundbestand));
    expect(await readFile(join(ausgabe, 'README.md'), 'utf8')).toBe(await readFile(readme, 'utf8'));
    const bestand = await liesDatenbankbestand({ repository, bestand: ausgabe }, new Date());
    expect(bestand.grundbestand.gesetze['de-bw']?.length).toBeGreaterThan(0);
    expect(bestand.index.gesetze).toEqual([]);
    expect(bestand.index.importindizes).toEqual([]);
    expect([...bestand.dateien.keys()].sort()).toEqual(
      erwartet.map((normgeber) => `importindizes/${normgeber}.xml`).sort(),
    );
    for (const xml of bestand.dateien.values()) {
      expect(xml).toContain(`<letzteNeuerung>${neuerung}</letzteNeuerung>`);
      expect(xml).toContain(inhalt);
      expect(xml).not.toMatch(/quellabrufzeit|herkunft/);
    }
    await expect(bereiteCloudDatenrepositoryVor(repository, ausgabe)).rejects.toMatchObject({
      code: 'EEXIST',
    });
  },
);

it('bricht bei einem Bestand mit Daten des deaktivierten Landesrechts mit Hinweis auf Neuinitialisierung ab', async () => {
  await bereiteCloudDatenrepositoryVor(repository, ausgabe);
  landesrecht.landesrechtAktiv = false;
  await expect(liesDatenbankbestand({ repository, bestand: ausgabe }, new Date())).rejects.toThrow(
    /deaktivierten Normgebers de-bw.*neu initialisiert oder sein Bestand bereinigt/su,
  );
  expect(await readdir(join(ausgabe, 'importindizes'))).toContain('de-bw.xml');
});

it('meldet eine fehlende Ressource mit ihrem Pfad und legt keinen Anfangsbestand an', async () => {
  await rm(join(repository, ressourcen, 'eu.xml'));

  await expect(bereiteCloudDatenrepositoryVor(repository, ausgabe)).rejects.toThrow(
    'Mitgelieferter Importindex importindizes/eu.xml',
  );
  await expect(readdir(ausgabe)).rejects.toMatchObject({ code: 'ENOENT' });
});
