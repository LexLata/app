// oeffnenImportindexMessung.test.ts
// Offline-Messung mit den mitgelieferten Ressourcen und dem echten Such- und Ladeweg.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { basename, resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
  berechneVorlaeufigeVorschlaege,
  bereiteInstallierteOeffnenSuchdatenVor,
  vervollstaendigeVorschlaege,
} from '@/lib/domain/app/oeffnen/oeffnen.index';
import {
  istImportindexSuchbestandVollstaendig,
  sucheKandidatenAlleQuellen,
} from '@/lib/import/importindex/importindex.index';
import { erzeugeSuchmessungBestand } from '@/test/import/suchmessungBestand';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';

vi.mock('@/lib/persistenz/kern/kern.index', () => ({
  appDatenLesen: (pfad: string) =>
    readFile(resolve('src-tauri/resources/importindizes', basename(pfad)), 'utf8'),
  appDatenSchreiben: vi.fn(() => {
    throw new Error('Messung darf keine App-Daten schreiben.');
  }),
  sicherstelleOrdner: vi.fn(),
}));
vi.mock('@/lib/plattform/dateipfade', () => ({
  ressourcenPfad: async (pfad: string) => resolve('src-tauri', pfad),
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: (pfad: string) => readFile(pfad, 'utf8'),
  exists: async () => true,
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }));

// LEXLATA_IMPORTINDEX_MESSUNG=baseline npx vitest run src/test/suchverzeichnis/oeffnenImportindexMessung.test.ts
const messstand = process.env.LEXLATA_IMPORTINDEX_MESSUNG;
it.skipIf(!messstand)(
  'misst warme Öffnen-Vorschläge mit den mitgelieferten Importindizes',
  async () => {
    const start = performance.now();
    const index = await sucheKandidatenAlleQuellen();
    const ladenMs = performance.now() - start;
    expect(istImportindexSuchbestandVollstaendig(index)).toBe(true);
    expect(await sucheKandidatenAlleQuellen()).toBe(index);

    const { gesetze } = erzeugeSuchmessungBestand({ gesetze: 2000, bund: 0, bw: 0, eu: 0 });
    const eintraege = alsSuchverzeichniseintraege(gesetze);
    const eingaben = [
      'a',
      'b',
      'e',
      'bg',
      'bgb',
      'datenschutz',
      'zzzxxyynirgends',
      '433',
      '433 bgb',
      'egbgb',
      'bgbeg',
      'Art. 229 § 3 BGBEG',
    ];
    const suche = (eingabe: string) =>
      vervollstaendigeVorschlaege(berechneVorlaeufigeVorschlaege(eingabe, eintraege, null), index);
    const vorbereitungsbeginn = performance.now();
    bereiteInstallierteOeffnenSuchdatenVor(eintraege);
    const installiertVorbereitenMs = performance.now() - vorbereitungsbeginn;
    const erstesSuchen = performance.now();
    suche('a');
    const ersteSucheMs = performance.now() - erstesSuchen;
    for (let i = 0; i < 7; i++) eingaben.forEach(suche);

    const messungen = eingaben.map((eingabe) => {
      const zeiten = Array.from({ length: 15 }, () => {
        const beginn = performance.now();
        suche(eingabe);
        return performance.now() - beginn;
      }).sort((a, b) => a - b);
      const treffer = suche(eingabe);
      return {
        eingabe,
        medianMs: zeiten[7],
        treffer: treffer.length,
        ergebnisHash: createHash('sha256').update(JSON.stringify(treffer)).digest('hex'),
      };
    });
    expect(suche('433')).toContainEqual(
      expect.objectContaining({
        art: 'installiert',
        gesetzesreferenz: { kurztitel: 'BGB', normgeber: 'de-bund' },
      }),
    );

    const neuerStand = eintraege.slice(1);
    const bestandswechselBeginn = performance.now();
    bereiteInstallierteOeffnenSuchdatenVor(neuerStand);
    const installiertNachBestandswechselMs = performance.now() - bestandswechselBeginn;

    const ordner = '.reports/suchoptimierung';
    await mkdir(ordner, { recursive: true });
    const stand = basename(messstand ?? 'lokal');
    await writeFile(
      `${ordner}/importindex-${stand}.json`,
      JSON.stringify(
        {
          node: process.version,
          cpu: cpus()[0]?.model,
          groessen: {
            installiert: eintraege.length,
            bund: index['de-bund'].length,
            bw: index['de-bw'].length,
            eu: index.eu.length,
          },
          ladenMs,
          ersteSucheMs,
          installiertVorbereitenMs,
          installiertNachBestandswechselMs,
          messungen,
        },
        null,
        2,
      ),
    );
  },
  120000,
);
