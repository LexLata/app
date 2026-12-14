// @vitest-environment jsdom
// Desktop-Konfliktfenster mit echtem Import, Prüfqueue, Speicherung und Auswahl nach Aktionen.
// Gemeinsame Prüf- und Importlogik ohne Fenster: components/markierungskonfliktansicht/
// Konfliktansicht.zielkonflikte.integration.test.tsx.
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import '@/test/markierungen/desktopHilfsfensterAttrappen';
import { konfliktansichtTestAufbau } from '@/test/markierungen/konfliktansichtTestAufbau';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { ladeHilfsfensterWurzel } from '@/desktop/components/hilfsfenster/hilfsfenster.index';

const dom = domTestWurzel();
const {
  m,
  pfad,
  module,
  knopf,
  abwarten,
  textNormal,
  zeile,
  ausgewaehlteZeile,
  gespeicherteZiele,
} = konfliktansichtTestAufbau(dom);
const netz = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: netz.fetch }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ confirm: async () => true }));

/** Öffnet das Fenster über den regulären Hilfsfenster-Loader. */
async function ladeFenster() {
  const Fenster = await ladeHilfsfensterWurzel('markierungskonflikte');
  if (!Fenster)
    throw new Error('Das Markierungskonfliktfenster ist im Hilfsfenster-Loader nicht registriert.');
  return Fenster;
}

it('importiert das fehlende GG, trennt drei Zielbefunde und erhält die übrigen Ziele und die nächste Auswahl', async () => {
  expect(m.dateien.has('gesetze/GG_de-bund.xml')).toBe(false);
  m.dateien.set(
    'importindizes/de-bund.xml',
    '<importindex version="1"><infos><quellabrufzeit>2026-01-01T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-01-01T00:00:00Z</letzteNeuerung><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/></infos><inhalt><gesetz><kurztitel>GG</kurztitel><langtitel>Grundgesetz</langtitel><abrufkennung>gg</abrufkennung></gesetz></inhalt></importindex>',
  );
  const { zipSync, strToU8 } = await import('fflate');
  netz.fetch.mockImplementation(async () => {
    const xml = `<dokumente doknr="gg"><norm doknr="gg"><metadaten><jurabk>GG</jurabk><langue>Grundgesetz</langue><ausfertigung-datum>1949-05-23</ausfertigung-datum></metadaten></norm>${['10', '5', '5'].map((nr, i) => `<norm doknr="n${i}"><metadaten><enbez>Art ${nr}</enbez><titel>Aktueller Titel</titel></metadaten><textdaten><text><Content><P>Text.</P></Content></text></textdaten></norm>`).join('')}</dokumente>`;
    return { ok: true, arrayBuffer: async () => zipSync({ 'gg.xml': strToU8(xml) }).buffer };
  });
  const Fenster = await ladeFenster();
  await act(async () => dom.root.render(<Fenster />));
  const fehlend = '§ 1: Verweis auf GG: Gesetz nicht auf dem Gerät';
  await abwarten(() => expect(zeile(fehlend)).toBeDefined());
  expect(zeile(fehlend).parentElement!.querySelector('svg')).not.toBeNull();
  await act(async () => zeile(fehlend).click());
  await act(async () => knopf('Import aus dem Internet').click());
  await abwarten(() => expect(dom.host.querySelectorAll('li')).toHaveLength(3));
  expect(m.dateien.has('gesetze/GG_de-bund.xml')).toBe(true);
  expect(textNormal(ausgewaehlteZeile()?.textContent ?? '')).toBe('Art. 10 GG: Zielnorm verändert');
  await abwarten(() => expect(knopf('Mit aktueller Norm verknüpfen')?.disabled).toBe(false));
  const vorher = gespeicherteZiele().map((z) => z.outerHTML);
  await act(async () => zeile('Art. 999 GG: Zielnorm fehlt').click());
  await act(async () => knopf('Verknüpfung entfernen').click());
  await abwarten(() => expect(dom.host.querySelectorAll('li')).toHaveLength(2));
  const nachEntfernen = gespeicherteZiele();
  expect(nachEntfernen.slice(0, 2).map((z) => z.outerHTML)).toEqual(vorher.slice(0, 2));
  expect(nachEntfernen[2]!.querySelector('elementstand')).toBeNull();
  await act(async () => zeile('Art. 10 GG: Zielnorm verändert').click());
  await abwarten(() => expect(knopf('Mit aktueller Norm verknüpfen')?.disabled).toBe(false));
  await act(async () => knopf('Mit aktueller Norm verknüpfen').click());
  await abwarten(() =>
    expect(textNormal(ausgewaehlteZeile()?.textContent ?? '')).toContain(
      'Zielnorm nicht eindeutig',
    ),
  );
  const nachVerknuepfen = gespeicherteZiele();
  expect(nachVerknuepfen[0]!.outerHTML).not.toBe(vorher[0]);
  expect(nachVerknuepfen.slice(1).map((z) => z.outerHTML)).toEqual(
    nachEntfernen.slice(1).map((z) => z.outerHTML),
  );
  expect(dom.host.textContent).not.toContain('Zielnorm verändert');
  expect(dom.host.textContent).not.toContain('Zielnorm fehlt');
}, 10000);

it('prüft bei Auswahl nach, wenn das Zielgesetz nach dem Laden der Konfliktliste unlesbar wird, und zeigt den aktuellen Befund', async () => {
  const zielpfad = 'gesetze/GG_de-bund.xml';
  m.dateien.set(
    zielpfad,
    '<gesetz><infos><kurztitel>GG</kurztitel><langtitel>Grundgesetz</langtitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="art10"><bezeichnung>Art. 10</bezeichnung><titel>Neu</titel></norm><norm id="art5a"><bezeichnung>Art. 5</bezeichnung><titel>Neu</titel></norm><norm id="art5b"><bezeichnung>Art. 5</bezeichnung><titel>Neu</titel></norm></inhalt></gesetz>',
  );
  await module.markierungen.pruefeAlleMarkierungen(() => {});
  const Fenster = await ladeFenster();
  await act(async () => dom.root.render(<Fenster />));
  const fehlendeNorm = 'Art. 999 GG: Zielnorm fehlt';
  await abwarten(() => expect(zeile(fehlendeNorm)).toBeDefined());
  await act(async () => zeile(fehlendeNorm).click());

  m.dateien.set(zielpfad, '<defekt');
  const xmlVorher = m.dateien.get(pfad);
  await act(async () => zeile('Art. 10 GG: Zielnorm verändert').click());
  await abwarten(() =>
    expect(zeile('§ 1: Verweis auf GG: Gesetz nicht auf dem Gerät')).toBeDefined(),
  );
  expect(dom.host.textContent).not.toContain('Zielnorm verändert');
  expect(knopf('Verknüpfung entfernen')).toBeUndefined();
  expect(knopf('Mit aktueller Norm verknüpfen')).toBeUndefined();
  expect(m.dateien.get('markierungskonflikte.xml')).toContain('typ="ziel-gesetz-fehlt"');
  expect(m.dateien.get(pfad)).toBe(xmlVorher);
});

it('übergibt „Verweis bearbeiten“ dem nativen Verweisfenster mit Kennzeichnung des Konfliktfensters', async () => {
  m.dateien.set(
    'gesetze/GG_de-bund.xml',
    '<gesetz><infos><kurztitel>GG</kurztitel><langtitel>Grundgesetz</langtitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="art10"><bezeichnung>Art. 10</bezeichnung><titel>Neu</titel></norm></inhalt></gesetz>',
  );
  await module.markierungen.pruefeAlleMarkierungen(() => {});
  const Fenster = await ladeFenster();
  await act(async () => dom.root.render(<Fenster />));
  const veraendert = 'Art. 10 GG: Zielnorm verändert';
  await abwarten(() => expect(zeile(veraendert)).toBeDefined());
  await act(async () => zeile(veraendert).click());
  await abwarten(() => expect(knopf('Verweis bearbeiten')?.disabled).toBe(false));
  const xmlVorher = m.dateien.get(pfad);
  m.invoke.mockClear();
  await act(async () => knopf('Verweis bearbeiten').click());
  await abwarten(() =>
    expect(m.invoke).toHaveBeenCalledWith('verweismarkierung_kontext_ablegen', expect.anything()),
  );
  const kontext = m.invoke.mock.calls.find(
    ([befehl]) => befehl === 'verweismarkierung_kontext_ablegen',
  )?.[1];
  expect(JSON.parse(kontext.payload)).toMatchObject({
    openerLabel: 'markierungskonflikte',
    ausKonfliktfenster: true,
    ausgangsstelle: normAusgangsstelle('§ 1'),
    bearbeiten: { verweistext: 'Art. 10, 5 und 999 GG' },
  });
  expect(m.dateien.get(pfad)).toBe(xmlVorher);
});

it('hält Aktionen vom ausstehenden Prüfstand bis zur fertigen Anzeige gesperrt und liest Zwischenstände nicht aufwendig neu', async () => {
  const Fenster = await ladeFenster();
  await act(async () => dom.root.render(<Fenster />));
  await abwarten(() => expect(knopf('Alle Markierungen neu prüfen')?.disabled).toBe(false));
  m.lesen.mockClear();
  await act(async () =>
    m.empfang.get('markierungskonflikte-geaendert')?.({ payload: { pruefstatus: 'ausstehend' } }),
  );
  expect(knopf('Alle Markierungen neu prüfen').disabled).toBe(true);
  expect(m.lesen).not.toHaveBeenCalled();
  await act(async () => {});
  expect(knopf('Alle Markierungen neu prüfen').disabled).toBe(true);
  let freigeben!: () => void;
  const warten = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  const lesen = m.lesen.getMockImplementation();
  if (!lesen) throw new Error('Dateilesen fehlt in der nativen Attrappe.');
  m.lesen.mockImplementation(async (pfad: string) => {
    await warten;
    return lesen(pfad);
  });
  await act(async () =>
    m.empfang.get('markierungskonflikte-geaendert')?.({ payload: { pruefstatus: 'aktuell' } }),
  );
  expect(knopf('Alle Markierungen neu prüfen').disabled).toBe(true);
  await act(async () => freigeben());
  await abwarten(() => expect(knopf('Alle Markierungen neu prüfen').disabled).toBe(false));
});

it('sperrt auch nach einem Ladefehler sofort beim ausstehenden Prüfstand und erhält den Fehlerhinweis', async () => {
  const Fenster = await ladeFenster();
  await act(async () => dom.root.render(<Fenster />));
  await abwarten(() => expect(knopf('Alle Markierungen neu prüfen')?.disabled).toBe(false));
  m.lesen.mockRejectedValue(new Error('Datei nicht lesbar'));
  await act(async () =>
    m.empfang.get('markierungskonflikte-geaendert')?.({ payload: { pruefstatus: 'aktuell' } }),
  );
  await abwarten(() => expect(dom.host.textContent).toContain('Datei nicht lesbar'));
  await act(async () =>
    m.empfang.get('markierungskonflikte-geaendert')?.({ payload: { pruefstatus: 'ausstehend' } }),
  );
  expect(knopf('Alle Markierungen neu prüfen').disabled).toBe(true);
  expect(dom.host.textContent).toContain('Datei nicht lesbar');
});

it('öffnet, lädt neu und klappt Gruppen auf, ohne Gesetzes- oder Markierungsquellen zu lesen', async () => {
  await module.eintragsbearbeitung.hinzufuegenMarkierung(
    gesetzesreferenz({ kurztitel: 'BGB' }),
    markierungsEintrag({
      bezug: { typ: 'pauschal' as const, elementstand: { textlaenge: 0 } },
      typ: 'verweismarkierung',
      ausgangsstelle: normAusgangsstelle('§ 1'),
      verweisinhalt: {
        verweistext: '§ 3 ZPO',
        verweisziele: [
          verweisziel({
            typ: 'zielnorm',
            gesetz: { kurztitel: 'ZPO', normgeber: 'de-bund' },
            bezeichnung: '§ 3',
            elementstand: { textlaenge: 1 },
            verweistextZeichenbereich: [0, 7],
          }),
        ],
      },
    }),
    () => {},
  );
  await module.markierungen.pruefeAlleMarkierungen(() => {});
  m.lesen.mockClear();
  m.invoke.mockClear();
  const Fenster = await ladeFenster();
  await act(async () => dom.root.render(<Fenster />));
  await abwarten(() => expect(knopf('Alle Markierungen neu prüfen')?.disabled).toBe(false));
  const vorher = dom.host.textContent;
  expect(vorher).toContain('Verweis auf GG: Gesetz nicht auf dem Gerät');
  expect(vorher).toContain('Verweis auf ZPO: Gesetz nicht auf dem Gerät');
  await act(async () =>
    m.empfang.get('markierungskonflikte-geaendert')?.({ payload: { pruefstatus: 'aktuell' } }),
  );
  await abwarten(() => expect(knopf('Alle Markierungen neu prüfen')?.disabled).toBe(false));
  const gruppe = dom.host.querySelector<HTMLElement>('[aria-expanded]');
  expect(gruppe).not.toBeNull();
  await act(async () => gruppe?.click());
  await act(async () => gruppe?.click());
  expect(dom.host.textContent).toBe(vorher);
  const gelesen = m.lesen.mock.calls.map(([pfad]) => String(pfad));
  expect(gelesen).toContain('/daten/LexLata/markierungskonflikte.xml');
  expect(gelesen.filter((p) => /\/(gesetze|markierungen|titel)\//.test(p))).toEqual([]);
  // Keine Verifikation und keine Probeberechnung: weder Schreiben noch Quellvorgänge.
  const befehle = m.invoke.mock.calls.map(([befehl]) => befehl);
  expect(befehle).not.toContain('atomar_datei_schreiben');
  expect(befehle).not.toContain('pruefvorgang_registrieren');
});
