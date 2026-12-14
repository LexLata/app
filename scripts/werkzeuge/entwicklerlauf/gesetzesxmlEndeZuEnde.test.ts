// @vitest-environment jsdom
// gesetzesxmlEndeZuEnde.test.ts
// P2-A2: `gesetzesxml` vom Aufruf bis zur Summe mit echtem App-Lauf (TypeScript) über ein
// temporäres Projektverzeichnis; ersetzt sind nur Prozessstart und native Dateibefehle.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import type { Auftragsdatei } from './gesetzePlanung';
import type { Dateiart as Arbeitsdateiart } from './gesetzeArbeitsbestand';
const nativ = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(nativ.invoke) }));
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: () => {
    throw new Error('kein Netz');
  },
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
const index = importindexFixture(
  'de-bund',
  ['GG', 'BGB']
    .map(
      (k) =>
        `<gesetz><kurztitel>${k}</kurztitel><langtitel>Gesetz ${k}</langtitel><abrufkennung>${k.toLowerCase()}</abrufkennung></gesetz>`,
    )
    .join(''),
);
vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: async () => [],
  async readTextFile(pfad: string) {
    if (pfad.endsWith('cache/suchverzeichnis.json'))
      return JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] });
    if (pfad.endsWith('europaKuratiert.json')) return '[]';
    return pfad.endsWith('de-bund.xml') ? index : importindexFixture('de-bw', '');
  },
}));
import { starteEntwicklerlauf } from '@/lib/import/entwicklerlauf/entwicklerlauf.index';
import { arbeitsdateistamm } from './gesetzeArbeitsbestand';
import { liesGesetzeAufruf } from './gesetzeArgumente';
import { loeseAuswahlAuf } from './gesetzeAuswahl';
import { erzeugeGesetzesxml, type AppStarter } from './gesetzeStart';

const quelle = (titel: string) =>
  `<dokumente doknr="G"><norm doknr="G"><metadaten><jurabk>${titel}</jurabk><langue>Gesetz</langue></metadaten></norm><norm doknr="N"><metadaten><enbez>§ 1</enbez><titel>Titel</titel></metadaten><textdaten><text><Content><P>Text.</P></Content></text></textdaten></norm></dokumente>`;
let repository: string;
const arbeitsdatei = (pfad: string) => join(repository, 'arbeitsdaten', pfad);

/** Ersetzter Appstart: Dateibefehle wie der native Teil, nur für zugeordnete Dateien des Auftrags. */
const app: AppStarter = async (auftragspfad) => {
  const auftrag = JSON.parse(readFileSync(auftragspfad, 'utf8')) as Auftragsdatei;
  const pfad = (art: Arbeitsdateiart, kurztitel: string) => {
    const name = auftrag.gesetze.find((g) => g.kurztitel === kurztitel)?.dateien[art];
    if (name === undefined) throw new Error(`nicht im Auftrag: ${art}/${kurztitel}`);
    const ordner = art === 'quelle' ? 'quelldateien/de-bund' : 'gesetzesxml/de-bund';
    return arbeitsdatei(`${ordner}/${arbeitsdateistamm(name)}.xml`);
  };
  let exitcode = -1;
  nativ.invoke.mockImplementation(async (befehl: string, args?: Record<string, string>) => {
    if (befehl === 'entwicklerlauf_arbeitsdatei_lesen') {
      try {
        return readFileSync(pfad(args?.art as Arbeitsdateiart, String(args?.kurztitel)), 'utf8');
      } catch {
        return null;
      }
    }
    if (befehl === 'entwicklerlauf_arbeitsdatei_schreiben') {
      if (args?.art !== 'gesetzesxml') throw new Error('nur GesetzesXML schreibbar');
      const ziel = pfad('gesetzesxml', String(args.kurztitel));
      mkdirSync(dirname(ziel), { recursive: true });
      writeFileSync(ziel, String(args.inhalt));
      return;
    }
    if (befehl === 'entwicklerlauf_antwort_schreiben') {
      writeFileSync(auftragspfad.replace(/\.json$/, '.antwort.json'), String(args?.inhalt));
      return;
    }
    if (befehl === 'entwicklerlauf_beenden') exitcode = Number(args?.code);
    if (befehl === 'entwicklerlauf_bericht_schreiben') return 'bericht.txt';
    if (befehl === 'app_daten_basis_pfad') return '/daten';
  });
  const { gesetze, normgeber, kennung } = auftrag;
  await starteEntwicklerlauf({
    modus: 'gesetzesxml',
    normgeber,
    kennung,
    gesetze: gesetze.map(({ kurztitel, langtitel, abrufkennung }) => ({
      kurztitel,
      langtitel,
      abrufkennung,
    })),
  });
  return exitcode;
};

beforeEach(() => {
  repository = realpathSync(mkdtempSync(join(tmpdir(), 'lexlata-gesetzesxml-e2e-')));
  mkdirSync(arbeitsdatei('quelldateien/de-bund'), { recursive: true });
  writeFileSync(arbeitsdatei('quelldateien/de-bund/gg.xml'), quelle('GG'));
  writeFileSync(arbeitsdatei('quelldateien/de-bund/BGB.xml'), '<kaputt/>');
});
afterEach(() => rmSync(repository, { recursive: true, force: true }));

it('erzeugt GesetzesXML lokal, meldet Gesetzfehler und hinterlässt keine Auftragsdateien', async () => {
  const aufruf = liesGesetzeAufruf(['gesetzesxml', 'de-bund']);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  const zeilen: string[] = [];
  const lauf = () =>
    erzeugeGesetzesxml(
      {
        ...aufruf,
        repository,
        auswahl: loeseAuswahlAuf(aufruf.auswahl, repository),
        aufrufauswahl: aufruf.auswahl,
        quellen: {
          importindexBund: index,
          importindexBW: importindexFixture('de-bw', ''),
          europaKuratiert: '[]',
        },
      },
      app,
      (z) => zeilen.push(z),
    );
  expect(await lauf()).toBe(1);
  expect(readFileSync(arbeitsdatei('gesetzesxml/de-bund/GG.xml'), 'utf8')).toContain('Text.');
  expect(readdirSync(arbeitsdatei('gesetzesxml/de-bund'))).toEqual(['GG.xml']);
  expect(readFileSync(arbeitsdatei('quelldateien/de-bund/BGB.xml'), 'utf8')).toBe('<kaputt/>');
  expect(zeilen.find((z) => z.startsWith('  nicht erzeugt: de-bund:BGB:'))).toBeDefined();
  expect(zeilen.at(-1)).toBe(
    'Ausgewählt: 2 / Vorhanden: 0 / Zurückgestellt: 0 / Gespeichert: 1 / Teilerfolge: 0 / Fehlende oder ungeeignete Eingaben: 0 / Fehlgeschlagen: 1',
  );
  expect(readdirSync(arbeitsdatei('auftraege'))).toEqual([]);
  // Wiederholung: vorhandenes GesetzesXML hat Vorrang, nur BGB wird erneut beauftragt.
  zeilen.length = 0;
  expect(await lauf()).toBe(1);
  expect(zeilen).toContain('  vorhanden: de-bund:GG');
});
