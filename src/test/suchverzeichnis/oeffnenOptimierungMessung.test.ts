import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// oeffnenOptimierungMessung.test.ts
// Isolierter, wiederholbarer Vergleich warmer Suchen ohne Zeitgrenzwerte.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { basename } from 'node:path';
import { expect, it } from 'vitest';
import {
  berechneTreffer,
  berechneVorlaeufigeVorschlaege,
  vervollstaendigeVorschlaege,
} from '@/lib/domain/app/oeffnen/oeffnen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { erzeugeSuchmessungBestand } from '@/test/import/suchmessungBestand';

// Messmatrix der Öffnen-Oberflächen: Vorschlagsvertrag mit warmem Index, Indexbedarf je Anfrage.
const MATRIX_RANGLISTE = [
  'GG',
  'StGB',
  'ZPO',
  'VwGO',
  'StPO',
  'HGB',
  'VwVfG',
  'GVG',
  'GBO',
  'InsO',
];
// Aufruf: npx vitest run --mode messung <diese Datei>; Bericht je Arbeitsverzeichnis.
it.skipIf(import.meta.env.MODE !== 'messung')(
  'misst die Vorschlagsmatrix der Öffnen-Oberflächen',
  async () => {
    const bestand = erzeugeSuchmessungBestand();
    const importindex = {
      ...bestand.importindex,
      'de-bund': [
        ...MATRIX_RANGLISTE.map((kurztitel, i) => ({
          kurztitel,
          langtitel: `Ranglistengesetz ${i}`,
          abrufkennung: `rang-${i}`,
          normgeber: 'de-bund',
        })),
        ...bestand.importindex['de-bund'],
      ],
    };
    const alle = alsSuchverzeichniseintraege(bestand.gesetze);
    const zeitpunkte = new Map(
      bestand.gesetze.slice(0, 30).map((g, i) => [gesetzesreferenzSchluessel(g), 1000 + i]),
    );
    const leer = alsSuchverzeichniseintraege([]);
    const faelle = [
      { fall: 'leer, kein Bestand, warmer Index', eingabe: '', eintraege: leer },
      { fall: 'leer, 30 installierte mit Historie', eingabe: '', eintraege: alle, zeitpunkte },
      { fall: 'reine Norm mit Treffern', eingabe: '§ 433', eintraege: alle },
      { fall: 'reine Norm mit Treffern', eingabe: '1', eintraege: alle },
      { fall: 'reine Norm mit Treffern', eingabe: '23', eintraege: alle },
      { fall: 'reine Norm ohne Treffer', eingabe: '987654', eintraege: alle },
      { fall: 'Gesetzeseingabe', eingabe: 'g', eintraege: alle },
      { fall: 'Gesetzeseingabe', eingabe: 'bgb', eintraege: alle },
      { fall: 'Gesetzeseingabe', eingabe: 'datenschutz', eintraege: alle },
      { fall: 'Gesetzeseingabe', eingabe: '2301 pkhb', eintraege: alle },
    ];
    const messungen = faelle.map(({ fall, eingabe, eintraege, zeitpunkte: z }) => {
      const suche = () => oberflaechenSuche(eingabe, eintraege, importindex, z);
      for (let i = 0; i < 30; i++) suche();
      const werte = Array.from({ length: 150 }, () => {
        const start = performance.now();
        suche();
        return performance.now() - start;
      }).sort((a, b) => a - b);
      const { treffer, brauchtImportindex } = suche();
      // Nur der Schritt ohne Index (Anzeige vor Eintreffen bzw. ohne Indexbedarf).
      const ohneIndex = Array.from({ length: 150 }, () => {
        const start = performance.now();
        berechneVorlaeufigeVorschlaege(eingabe, eintraege, null, z);
        return performance.now() - start;
      }).sort((a, b) => a - b);
      return {
        fall,
        eingabe,
        medianMs: Number((werte[75] ?? NaN).toFixed(3)),
        p95Ms: Number((werte[142] ?? NaN).toFixed(3)),
        ohneIndexMedianMs: Number((ohneIndex[75] ?? NaN).toFixed(3)),
        treffer: treffer.length,
        importangebote: treffer.filter((t) => t.art === 'index').length,
        brauchtImportindex,
      };
    });
    await mkdir('.reports/suchoptimierung', { recursive: true });
    await writeFile(
      `.reports/suchoptimierung/matrix-${basename(process.cwd())}.json`,
      JSON.stringify({ node: process.version, cpu: cpus()[0]?.model, messungen }, null, 2),
    );
  },
  120000,
);

function oberflaechenSuche(
  eingabe: string,
  eintraege: Parameters<typeof berechneVorlaeufigeVorschlaege>[1],
  index: NonNullable<Parameters<typeof vervollstaendigeVorschlaege>[1]>,
  zeitpunkte?: ReadonlyMap<string, number>,
) {
  const vorlaeufig = berechneVorlaeufigeVorschlaege(eingabe, eintraege, null, zeitpunkte);
  return {
    treffer: vervollstaendigeVorschlaege(vorlaeufig, index),
    brauchtImportindex: vorlaeufig.brauchtImportindex,
  };
}

it.skipIf(!process.env.LEXLATA_OPTIMIERUNG)(
  'misst dieselben warmen Suchanfragen wiederholt',
  async () => {
    const bestand = erzeugeSuchmessungBestand();
    const eintraege = alsSuchverzeichniseintraege(bestand.gesetze);
    const eingaben = [
      '1',
      '1 g',
      '§ 1',
      '2',
      '23',
      '2301',
      '§ 433',
      '229 3',
      'e25',
      'g',
      'bgb',
      'datenschutz',
      '2301 pkhb',
    ];
    const faelle: { eingabe: string; aktiv: string | null }[] = eingaben.map((eingabe) => ({
      eingabe,
      aktiv: null,
    }));
    faelle.push({ eingabe: '1', aktiv: 'BGB' }, { eingabe: '23', aktiv: 'BGB' });
    const messungen = faelle.map(({ eingabe, aktiv }) => {
      const gesetz = bestand.gesetze.find((g) => g.kurztitel === aktiv) ?? null;
      const suche = () => berechneTreffer(eingabe, eintraege, gesetz, bestand.importindex);
      for (let i = 0; i < 30; i++) suche();
      const ergebnis = JSON.stringify(suche());
      const werte = Array.from({ length: 150 }, () => {
        const start = performance.now();
        const treffer = suche();
        const ms = performance.now() - start;
        expect(treffer.length).toBeLessThanOrEqual(30);
        return ms;
      });
      const sortiert = [...werte].sort((a, b) => a - b);
      return {
        eingabe,
        aktiv,
        medianMs: sortiert[75],
        p95Ms: sortiert[142],
        werte,
        ergebnisHash: createHash('sha256').update(ergebnis).digest('hex'),
      };
    });
    await mkdir('.reports/suchoptimierung', { recursive: true });
    await writeFile(
      `.reports/suchoptimierung/${process.env.LEXLATA_OPTIMIERUNG}.json`,
      JSON.stringify(
        {
          node: process.version,
          cpu: cpus()[0]?.model,
          aufwaermen: 30,
          wiederholungen: 150,
          groessen: { gesetze: 300, bund: 7000, bw: 1200, eu: 1500 },
          hinweis:
            'Isolierter Vitest-Prozess, vorhandene objektgebundene Suchcaches warm; keine Anzeigezeitpunkte, kein aktives Element, EU-Durchführungsakte aus. Synthetischer Bestand, keine WebView-Latenz.',
          messungen,
        },
        null,
        2,
      ),
    );
  },
  120000,
);
