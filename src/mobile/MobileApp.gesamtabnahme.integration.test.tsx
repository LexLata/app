// @vitest-environment jsdom
// MobileApp.gesamtabnahme.integration.test.tsx
// Gesamtabnahme Mobile 3 als zusammenhängende Kette der echten Mobile-Wurzel:
// Import eines fehlenden EU-Gesetzes mit Normwunsch über Öffnen, Norm-Fallback mit
// kurzem Banner, Volltextsuche im neuen Bestand, Trefferwahl aus dem verschachtelten
// Stapel und gemeinsamer Verlauf. Der Bundesimport prüft zusätzlich den Wechsel aus
// der Volltextsuche. Ersetzt sind nur Tauri-Aufrufe, Dateisystem und Netz.
// Eigene Datei, weil der fensterlokale Importindex-Zwischenspeicher je Modulstand nur einmal lädt.
// Die native Attrappe muss vor den App-Modulen geladen werden.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { leseBannerStand } from '@/lib/banner/banner.index';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import {
  mobileAppTestumgebung,
  mobileImportTestvorbereitung,
  offeneOverlayArten,
  tippe,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn(), fetch: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: native.fetch }));
const { dom, starten } = mobileAppTestumgebung(native);
const bundabrufe = mobileImportTestvorbereitung(native, ['VersammlG']);

/** Mitgeliefertes, bereits vorverarbeitetes GesetzesXML des EU-Importangebots. */
const NEU_EU = `<gesetz><infos><kurztitel>NeuEU</kurztitel><langtitel>Neue Verordnung</langtitel><normgeber>eu</normgeber><quellabrufzeit>2026-10-01T00:00:00Z</quellabrufzeit></infos><inhalt><norm id="art1"><bezeichnung>Art. 1</bezeichnung><text>Anfang NeuEU</text></norm><norm id="art2"><bezeichnung>Art. 2</bezeichnung><text>Fundstelle Schlussbestimmung</text></norm></inhalt></gesetz>`;

beforeEach(() => {
  const eu = importindexFixture(
    'eu',
    '<gesetz typ="verordnung"><kurztitel>NeuEU</kurztitel><langtitel>Neue Verordnung</langtitel><abrufkennung>NeuEU_eu.xml</abrufkennung></gesetz>',
  );
  io.dateien.set('importindizes/eu.xml', eu);
  io.dateien.set('resources/importindizes/eu.xml', eu);
  io.dateien.set('resources/europa/NeuEU_eu.xml', NEU_EU);
});

const finde = (selektor: string) => dom.host.querySelector<HTMLElement>(selektor);
const text = (e: Element | null = dom.host) => e?.textContent?.replaceAll(' ', ' ') ?? '';
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
const eingabe = (bereich: string) => {
  const feld = finde(`${bereich} input:not([type="checkbox"])`);
  assert(feld instanceof HTMLInputElement);
  return feld;
};
const verlaufspfeil = (name: 'Zurück' | 'Vorwärts') =>
  dom.host.querySelector<HTMLButtonElement>(`.mobile-seitenleiste [aria-label="${name}"]`);
const oeffnen = '[data-overlay-art="suche"]:not([inert])';
const volltext = '[data-overlay-art="suche"]:not([inert])';

// Volltextsuche über die Modusleiste der vorhandenen Suche (das Menü bietet sie nicht mehr an).
async function volltextmodus(bereich: string) {
  await klicke(
    [...dom.host.querySelectorAll(`${bereich} [role="group"] button`)].find(
      (knopf) => text(knopf) === 'Volltextsuche',
    ),
  );
}

it('importiert ein fehlendes EU-Gesetz mit Normwunsch, findet es per Volltextsuche und führt einen gemeinsamen Verlauf', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));

  // Öffnen: Importangebot mit nicht vorhandener Norm wählen.
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  await tippe(eingabe(oeffnen), '999 NeuEU');
  let angebot: Element | undefined;
  await vi.waitFor(async () => {
    await act(async () => {});
    angebot = [...dom.host.querySelectorAll(`${oeffnen} [data-idx]`)].find((zeile) =>
      text(zeile).startsWith('NeuEU'),
    );
    expect(angebot).toBeDefined();
  });
  await klicke(angebot);

  // Norm-Fallback: das importierte Gesetz öffnet ohne Norm, ein kurzer Hinweis erklärt das.
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('NeuEU'));
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(io.dateien.get('gesetze/NeuEU_eu.xml')).toContain('Fundstelle Schlussbestimmung');
  await vi.waitFor(() =>
    expect(text(finde('[data-mobile-bannerhost]'))).toContain(
      'die gewünschte Norm im importierten Gesetz nicht gefunden wurde',
    ),
  );
  const hinweis = leseBannerStand().find((banner) => banner.text.includes('gewünschten Norm'));
  expect(hinweis?.art).toBe('bedienhinweis');
  expect(hinweis?.aktion).toBeUndefined();
  const fallbackNorm = liesSpeicherbareNorm()?.bezeichnung;
  expect(fallbackNorm).not.toBe('Art. 2');

  // Volltextsuche per Moduswechsel aus Öffnen findet den neuen Bestand.
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  await volltextmodus(oeffnen);
  expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
  const suchbereich = () => finde(`${volltext} [role="group"] button:not([aria-pressed])`);
  // Die Gesamtsuche muss den neu importierten Bestand enthalten.
  expect(text(suchbereich())).toBe('Alle Gesetze');
  await klicke(suchbereich());
  expect(text(suchbereich())).toBe('Nur NeuEU');
  await tippe(eingabe(volltext), 'Schlussbestimmung');
  await vi.waitFor(() => {
    const zeilen = [...dom.host.querySelectorAll(`${volltext} [data-idx]`)];
    expect(zeilen).toHaveLength(1);
    expect(text(zeilen[0])).toContain('NeuEU');
  });

  // Treffer wählen: der gesamte Stapel schließt, die Zielnorm ist aktiv.
  await klicke(finde(`${volltext} [data-idx]`));
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('Art. 2'));
  expect(liesSpeicherbareNorm()?.gesetz).toMatchObject({ kurztitel: 'NeuEU', normgeber: 'eu' });

  // Gemeinsamer Verlauf aus Ausgangsnorm, importiertem Gesetz und Volltexttreffer.
  expect(verlaufspfeil('Vorwärts')?.disabled).toBe(true);
  await klicke(verlaufspfeil('Zurück'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe(fallbackNorm));
  expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('NeuEU');
  await klicke(verlaufspfeil('Zurück'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
  expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
  expect(verlaufspfeil('Zurück')?.disabled).toBe(true);
  await klicke(verlaufspfeil('Vorwärts'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('NeuEU'));
  await klicke(verlaufspfeil('Vorwärts'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('Art. 2'));
  expect(verlaufspfeil('Vorwärts')?.disabled).toBe(true);
});

it.each([
  ['VersammlG', false],
  ['10 VersammlG', true],
] as const)(
  'wechselt mit %s aus dem Volltext, importiert erst nach Auswahl und öffnet das Bundesgesetz',
  async (suchtext, normFehlt) => {
    await starten('lexlata://de-bund/bgb/433');
    await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
    native.fetch.mockClear();
    const datei = 'gesetze/VersammlG_de-bund.xml';
    const abrufe = () =>
      native.fetch.mock.calls.filter(([url]) => url !== 'https://www.landesrecht-bw.de/');

    await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
    await volltextmodus(oeffnen);
    await tippe(eingabe(volltext), suchtext);
    const wechsel = () => finde(`${volltext} [data-idx]`);
    await vi.waitFor(() => expect(text(wechsel())).toContain('Gesetz oder Norm öffnen'));
    expect(abrufe()).toHaveLength(0);
    expect(io.dateien.has(datei)).toBe(false);

    await klicke(wechsel());
    expect(eingabe(oeffnen).value).toBe(suchtext);
    const angebot = () => finde(`${oeffnen} [data-idx]`);
    await vi.waitFor(() => expect(text(angebot())).toContain('VersammlG'));
    expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
    expect(abrufe()).toHaveLength(0);
    expect(io.dateien.has(datei)).toBe(false);

    await klicke(angebot());
    await vi.waitFor(() => expect(bundabrufe.has('VersammlG')).toBe(true));
    expect(abrufe()).toHaveLength(1);
    const abruf = bundabrufe.get('VersammlG');
    assert(abruf);
    await act(async () => abruf.abschliessen(true));
    await vi.waitFor(() => {
      expect(liesSpeicherbareNorm()).toMatchObject({
        gesetz: { kurztitel: 'VersammlG', normgeber: 'de-bund' },
        bezeichnung: '§ 1',
      });
      expect(offeneOverlayArten(dom.host)).toEqual([]);
    });
    expect(io.dateien.get(datei)).toContain('Inhalt VersammlG');
    const fallback = 'die gewünschte Norm im importierten Gesetz nicht gefunden wurde';
    if (normFehlt) {
      await vi.waitFor(() => expect(text(finde('[data-mobile-bannerhost]'))).toContain(fallback));
    } else {
      expect(text(finde('[data-mobile-bannerhost]'))).not.toContain(fallback);
    }
  },
);
