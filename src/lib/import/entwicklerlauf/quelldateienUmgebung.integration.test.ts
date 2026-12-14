// quelldateienUmgebung.integration.test.ts
// Reine Bund-/BW-Beschaffung und lokale Erzeugung über den Start mit gefaktem Netz und Dateisystem.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
const extern = vi.hoisted(() => ({ invoke: vi.fn(), fetch: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(extern.invoke) }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: extern.fetch }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  async readTextFile(pfad: string) {
    if (pfad.endsWith('cache/suchverzeichnis.json'))
      return JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] });
    if (pfad.endsWith('de-bw.xml'))
      return '<importindex version="1"><infos><normgeber>de-bw</normgeber><datenquelle name="Landesrecht BW"/><quellabrufzeit>2026-10-25T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-25T00:00:00Z</letzteNeuerung></infos><inhalt><gesetz><kurztitel>LBO</kurztitel><langtitel>Landesbauordnung</langtitel><abrufkennung>lbo</abrufkennung></gesetz><gesetz><kurztitel>TestG</kurztitel><langtitel>Testgesetz</langtitel><abrufkennung>testg</abrufkennung></gesetz></inhalt></importindex>';
    if (pfad.endsWith('de-bund.xml'))
      return '<importindex version="1"><infos><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/><quellabrufzeit>2026-10-25T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-25T00:00:00Z</letzteNeuerung></infos><inhalt><gesetz><kurztitel>GG</kurztitel><langtitel>Grundgesetz</langtitel><abrufkennung>gg</abrufkennung></gesetz></inhalt></importindex>';
    throw new Error('Datei fehlt');
  },
}));
import { starteEntwicklerlauf } from './entwicklerlauf.index';
import { erzeugeTauriQuelldateienUmgebung } from './quelldateienUmgebung';
import { fuehreQuelldateienLaufAus } from './quelldateienLauf';
const quelle =
  '<dokumente doknr="G"><norm doknr="G"><metadaten><jurabk>GG</jurabk><langue>Grundgesetz</langue></metadaten></norm><norm doknr="N"><metadaten><enbez>Art 1</enbez><titel>Menschenwürde</titel></metadaten><textdaten><text><Content><P>Die Würde ist unantastbar.</P></Content></text></textdaten></norm></dokumente>';
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('window', { __TAURI_INTERNALS__: { invoke: extern.invoke } });
  extern.invoke.mockImplementation(async (befehl: string) => {
    if (befehl === 'entwicklerlauf_dateistand')
      return { quellen: [], gesetzesxml: ['GG'], original: [], konsolidiert: [] };
    if (befehl === 'entwicklerlauf_bericht_schreiben') return 'bericht.txt';
  });
  const zip = zipSync({ 'gg.xml': strToU8(quelle) });
  extern.fetch.mockResolvedValue({ ok: true, arrayBuffer: async () => zip.buffer });
});
afterEach(() => vi.unstubAllGlobals());
const auftrag = (
  normgeber: 'de-bund' | 'de-bw',
  ...kurztitel: string[]
): Extract<Parameters<typeof starteEntwicklerlauf>[0], { modus: 'quelldateien' }> => ({
  modus: 'quelldateien',
  normgeber,
  kennung: 'k',
  gesetze: kurztitel.map((k) => ({ kurztitel: k, langtitel: '', abrufkennung: k.toLowerCase() })),
});
it('P4-A4: speichert nur die entpackte Quelle; kein GesetzesXML, kein Lesen oder Löschen', async () => {
  const bericht = await fuehreQuelldateienLaufAus(
    auftrag('de-bund', 'GG'),
    erzeugeTauriQuelldateienUmgebung('de-bund'),
  );
  expect(bericht.gespeicherteGesetze).toEqual(['GG']);
  expect(
    extern.invoke.mock.calls.filter(([b]) => b.startsWith('entwicklerlauf_arbeitsdatei')),
  ).toEqual([
    ['entwicklerlauf_arbeitsdatei_schreiben', { art: 'quelle', kurztitel: 'GG', inhalt: quelle }],
  ]);
  expect(extern.invoke.mock.calls.some(([b]) => b === 'entwicklerlauf_dateistand')).toBe(false);
});
it('P4-A4: verzweigt im gemeinsamen Start ohne Referenzkontext und schreibt die Antwort', async () => {
  await starteEntwicklerlauf(auftrag('de-bund', 'GG'));
  expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_antwort_schreiben', {
    inhalt: JSON.stringify({
      kennung: 'k',
      normgeber: 'de-bund',
      abgeschlossen: true,
      bericht: { gespeicherteGesetze: ['GG'], teilerfolge: [], fehlgeschlagen: [] },
    }),
  });
  expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_beenden', { code: 0 });
  expect(
    extern.invoke.mock.calls.some(([b]) =>
      ['entwicklerlauf_datei_lesen', 'entwicklerlauf_datei_schreiben'].includes(b),
    ),
  ).toBe(false);
});

const bwHTML = (normen: string) =>
  `<!DOCTYPE html><html><head><title>Landesrecht BW - TestG | Landesnorm Baden-Württemberg | Gesamtausgabe | Testgesetz (TestG) vom 1. Januar 2000 | gültig ab: 2000-01-01</title></head><body><div class="docLayoutText">${normen}</div></body></html>`;
it.each(['leer', 'zeitüberschreitung'])(
  'setzt BW nach %s fort und speichert das HTML unverändert ohne Konvertierung',
  async (fall) => {
    const html = bwHTML('<h4 style="font-family: Arial">§ 1 Titel</h4><p>Text.</p>');
    const leer = bwHTML('<p>Ohne Normen.</p>');
    const normal = extern.invoke.getMockImplementation();
    if (!normal) throw new Error('Externer Dateisystem-Fake fehlt.');
    extern.invoke.mockImplementation(async (befehl: string, args?: { kuerzel?: string }) => {
      if (befehl === 'lade_gesetz_html_bw') {
        if (args?.kuerzel === 'lbo') {
          if (fall === 'zeitüberschreitung') throw new Error('Tab-Link-Zeitüberschreitung');
          return leer;
        }
        return html;
      }
      return normal(befehl, args);
    });
    await starteEntwicklerlauf(auftrag('de-bw', 'LBO', 'TestG'));
    const quellen = extern.invoke.mock.calls.filter(
      ([b, args]) => b === 'entwicklerlauf_arbeitsdatei_schreiben' && args.art === 'quelle',
    );
    expect(quellen).toEqual([
      ...(fall === 'leer'
        ? [
            [
              'entwicklerlauf_arbeitsdatei_schreiben',
              { art: 'quelle', kurztitel: 'LBO', inhalt: leer },
            ],
          ]
        : []),
      [
        'entwicklerlauf_arbeitsdatei_schreiben',
        { art: 'quelle', kurztitel: 'TestG', inhalt: html },
      ],
    ]);
    // Die reine Beschaffung prüft keine Normen; erst `gesetzesxml` erkennt die leere Quelle.
    expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_beenden', {
      code: fall === 'leer' ? 0 : 1,
    });
  },
);

it.each(['de-bund', 'de-bw'] as const)(
  'erzeugt %s offline aus vorhandener Quelle und überschreibt GesetzesXML',
  async (normgeber) => {
    const normal = extern.invoke.getMockImplementation();
    if (!normal) throw new Error('Dateisystem-Fake fehlt');
    const titel = normgeber === 'de-bund' ? 'GG' : 'TestG';
    extern.invoke.mockImplementation(async (befehl: string, args?: object) => {
      if (befehl === 'entwicklerlauf_dateistand')
        return { quellen: [titel], gesetzesxml: [titel], original: [], konsolidiert: [] };
      if (befehl === 'entwicklerlauf_arbeitsdatei_lesen')
        return normgeber === 'de-bund'
          ? quelle
          : bwHTML('<h4 style="font-family: Arial">§ 1 Titel</h4><p>Text.</p>');
      return normal(befehl, args);
    });
    await starteEntwicklerlauf({
      modus: 'gesetzesxml',
      normgeber,
      kennung: 'k',
      gesetze: [{ kurztitel: titel, langtitel: '', abrufkennung: titel.toLowerCase() }],
    });
    expect(extern.fetch).not.toHaveBeenCalled();
    expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_antwort_schreiben', {
      inhalt: JSON.stringify({
        kennung: 'k',
        normgeber,
        abgeschlossen: true,
        bericht: { gespeicherteGesetze: [titel], teilerfolge: [], fehlgeschlagen: [] },
      }),
    });
    expect(
      extern.invoke.mock.calls.filter(([b]) => b === 'entwicklerlauf_arbeitsdatei_schreiben'),
    ).toEqual([
      [
        'entwicklerlauf_arbeitsdatei_schreiben',
        { art: 'gesetzesxml', kurztitel: titel, inhalt: expect.stringContaining('<gesetz') },
      ],
    ]);
    expect(
      extern.invoke.mock.calls.some(([b]) =>
        [
          'lade_gesetz_html_bw',
          'entwicklerlauf_datei_lesen',
          'entwicklerlauf_datei_schreiben',
        ].includes(b),
      ),
    ).toBe(false);
    expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_beenden', { code: 0 });
  },
);

// Dateiaufträge ordnen die physischen Namen nativ zu (auftragsdatei.rs).
it('verwendet im Dateiauftrag gesetzesxml und praefixstrukturen konkrete Gesetzeseinträge ohne Netzabruf', async () => {
  const dateien = new Map<string, string>([['quelle/gg', quelle]]);
  let liste: string | null = null;
  extern.invoke.mockImplementation(
    async (
      befehl: string,
      args?: { art?: string; kurztitel?: string; inhalt?: string; xml?: string },
    ) => {
      const key = `${args?.art}/${args?.kurztitel}`;
      if (befehl === 'entwicklerlauf_arbeitsdatei_lesen') return dateien.get(key) ?? null;
      if (befehl === 'entwicklerlauf_arbeitsdatei_schreiben' && args?.inhalt !== undefined)
        dateien.set(key, args.inhalt);
      if (befehl === 'entwicklerlauf_datei_lesen') return liste;
      if (befehl === 'entwicklerlauf_datei_schreiben' && args?.xml !== undefined) liste = args.xml;
    },
  );
  const gesetze = [{ kurztitel: 'gg', langtitel: '', abrufkennung: 'gg' }];
  await starteEntwicklerlauf({
    modus: 'gesetzesxml',
    normgeber: 'de-bund',
    kennung: 'k1',
    gesetze,
  });
  expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_beenden', { code: 0 });
  expect(dateien.get('gesetzesxml/gg')).toContain('Die Würde ist unantastbar.');
  await starteEntwicklerlauf({
    modus: 'praefixstrukturen',
    normgeber: 'de-bund',
    kennung: 'k2',
    gesetze,
  });
  expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_beenden', { code: 0 });
  expect(liste).toContain('<gesetz praefixstruktur="artikel">gg</gesetz>');
  expect(dateien.get('quelle/gg')).toBe(quelle);
  expect(extern.fetch).not.toHaveBeenCalled();
});
it('lässt bei fehlerhafter Quelle im Dateiauftrag Quelle und altes XML unverändert', async () => {
  const dateien = new Map([
    ['quelle/GG', '<kaputt>'],
    ['gesetzesxml/GG', 'alt'],
  ]);
  extern.invoke.mockImplementation(
    async (befehl: string, args?: { art?: string; kurztitel?: string }) => {
      const key = `${args?.art}/${args?.kurztitel}`;
      if (befehl === 'entwicklerlauf_arbeitsdatei_lesen') return dateien.get(key) ?? null;
      if (befehl === 'entwicklerlauf_arbeitsdatei_loeschen') dateien.delete(key);
    },
  );
  await starteEntwicklerlauf({
    modus: 'gesetzesxml',
    normgeber: 'de-bund',
    kennung: 'k',
    gesetze: [{ kurztitel: 'GG', langtitel: '', abrufkennung: 'gg' }],
  });
  expect(dateien).toEqual(
    new Map([
      ['quelle/GG', '<kaputt>'],
      ['gesetzesxml/GG', 'alt'],
    ]),
  );
  expect(extern.invoke).toHaveBeenCalledWith('entwicklerlauf_beenden', { code: 1 });
  expect(extern.fetch).not.toHaveBeenCalled();
});
