// @vitest-environment jsdom
// MobileApp.lesezeichen.integration.test.tsx
// Echte Mobile-Wurzel mit Testbestand und echter Lesezeichenpersistenz (nur
// native Grenzen gemockt), Plan Mobile 1, Phase 4: Teiloverlay „Lesezeichen“
// über die Seitenleiste, Leerzustand, zweispaltige gruppierte Liste,
// Hinzufügen der speicherbaren Norm, Entfernen per Wischen und zugänglicher
// Aktion, Sammellöschung mit Bestätigung, Leistenstatus, gesetzesübergreifende
// Zielnavigation und Tastenkürzel.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import { ladeLesezeichen } from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  sammlungszeilenVersatz,
  wischeSammlungszeile,
} from '@/test/mobile/mobileAppTestumgebung';

// Native Grenzen: Pfade und Tiefenlinks; Lesezeichenpersistenz über die native Attrappe.
vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: async (pfad: string) => pfad,
  join: async (...teile: string[]) => teile.join('/'),
}));
const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten, warm } = mobileAppTestumgebung(native);
const DATEI = 'lesezeichen/lesezeichen.xml';
const LEER = 'Merken Sie sich Normen aus verschiedenen Gesetzen.';
const LANG = 'Sehr langer Kurztitel eines Landesgesetzes zur Erprobung';

beforeEach(() => {
  document.body.append(dom.host);
  io.dateien.set(
    'gesetze/ZPO_de-bund.xml',
    `<gesetz><infos><kurztitel>ZPO</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Zuständigkeit</text></norm><norm id="p253"><bezeichnung>§ 253</bezeichnung><text>Klageschrift</text></norm></inhalt></gesetz>`,
  );
});
afterEach(() => {
  dom.host.remove();
  io.vorLesen = () => undefined;
});

type Eintrag = [kurztitel: string, normgeber: string, bezeichnung: string];
function lesezeichenXml(...eintraege: Eintrag[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><lesezeichen version="1"><infos><verarbeitungszeit>2026-01-01T00:00:00Z</verarbeitungszeit></infos><inhalt>${eintraege
    .map(
      ([k, n, b]) =>
        `<eintrag><bezeichnung>${b}</bezeichnung><gesetz normgeber="${n}">${k}</gesetz></eintrag>`,
    )
    .join('')}</inhalt></lesezeichen>`;
}

const finde = <T extends HTMLElement = HTMLElement>(s: string, b: ParentNode = dom.host) =>
  b.querySelector<T>(s);
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
const text = (e: Element | null | undefined = dom.host) =>
  e?.textContent?.replaceAll('\u00a0', ' ') ?? '';
const overlay = () => finde('[data-overlay-art="lesezeichen"]:not([data-overlay-schliessend])');
const zeilen = () => [...(overlay()?.querySelectorAll<HTMLElement>('[data-sammlungszeile]') ?? [])];
function zeile(i: number) {
  const z = zeilen()[i];
  assert(z);
  return z;
}
/** [linke Spalte, rechte Spalte] je Zeile. */
const spalten = () =>
  zeilen().map((z) => [...(finde('[role="button"]', z)?.children ?? [])].map((s) => text(s)));
const hinzufuegenKnopf = () =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find((b) => text(b).startsWith('+ '));
const papierkorb = () => finde<HTMLButtonElement>('[aria-label="Alle Lesezeichen löschen"]');
const leistenIcon = () => finde('[aria-label="Lesezeichen"] svg');
const entfernenAktion = (name: string) =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find(
    (b) => b.getAttribute('aria-label')?.replaceAll('\u00a0', ' ') === `${name} entfernen`,
  );

async function oeffneBgb() {
  const z = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith('BGB'),
  );
  await klicke(z);
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
}
async function aktiviere(xmlId: string) {
  await klicke(finde(`[data-xml-id="${xmlId}"] .gt-klapp-zeile`));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe(`§ ${xmlId.slice(1)}`));
}
async function oeffneLesezeichen() {
  await klicke(finde('[aria-label="Lesezeichen"]'));
  await vi.waitFor(() => expect(overlay()?.textContent).not.toBe(''));
}
async function starteMitBgb(...eintraege: Eintrag[]) {
  if (eintraege.length) io.dateien.set(DATEI, lesezeichenXml(...eintraege));
  await starten();
  await oeffneBgb();
}

const wische = wischeSammlungszeile;
const versatz = sammlungszeilenVersatz;

async function druecke(key: string, optionen: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...optionen });
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event));
  await act(async () => {});
  return event.defaultPrevented;
}
async function meldeFremdeAenderung() {
  await act(async () => {
    for (const callback of io.listener.get('lesezeichen-geaendert') ?? [])
      callback({ payload: null });
  });
}
const SAMMELLOESCHEN = { code: 'KeyD', metaKey: true, shiftKey: true, altKey: true } as const;

it('liest bestehende Dateien unverändert, zeigt den Leerzustand mit deaktiviertem Papierkorb neben dem Kreuz', async () => {
  await starteMitBgb();
  await aktiviere('p1');
  expect(leistenIcon()?.getAttribute('data-gefuellt')).toBeNull();
  await oeffneLesezeichen();
  expect(offeneOverlayArten(dom.host)).toEqual(['lesezeichen']);
  const dialog = finde('[role="dialog"]', overlay() ?? dom.host);
  expect(dialog?.className).toBe('mobile-overlay-teil');
  expect(dialog?.querySelector('h1')?.textContent).toBe('Lesezeichen');
  expect(text(overlay())).toContain(LEER);
  expect(papierkorb()?.disabled).toBe(true);
  // Papierkorb unmittelbar links neben dem Kreuz, getrennte Bedienflächen.
  const kreuz = finde('[aria-label="Schließen"]', overlay() ?? dom.host);
  expect(papierkorb()?.nextElementSibling).toBe(kreuz);
  expect(papierkorb()?.parentElement?.style.gap).not.toBe('');
  await klicke(kreuz);
  expect(offeneOverlayArten(dom.host)).toEqual([]);
});

it('fügt die speicherbare Norm direkt hinzu, blendet den Button aus, füllt das Leistenicon und lässt das Overlay offen', async () => {
  const datei = lesezeichenXml(['ZPO', 'de-bund', '§ 253']);
  await starteMitBgb(['ZPO', 'de-bund', '§ 253']);
  expect(io.dateien.get(DATEI)).toBe(datei);
  await aktiviere('p433');
  await oeffneLesezeichen();
  await vi.waitFor(() => expect(spalten()).toEqual([['ZPO', '§ 253']]));
  expect(text(hinzufuegenKnopf())).toBe('+ § 433 BGB hinzufügen');
  expect(
    finde('[data-sammlung-liste]', overlay() ?? dom.host)?.contains(hinzufuegenKnopf() ?? null),
  ).toBe(false);
  await klicke(hinzufuegenKnopf());
  await vi.waitFor(() =>
    expect(spalten()).toEqual([
      ['BGB', '§ 433'],
      ['ZPO', '§ 253'],
    ]),
  );
  expect(hinzufuegenKnopf()).toBeUndefined();
  expect(offeneOverlayArten(dom.host)).toEqual(['lesezeichen']);
  expect(leistenIcon()?.getAttribute('data-gefuellt')).toBe('true');
  // Nur die aktive Normbezeichnung in Akzentfarbe, nicht der Gruppentitel.
  const aktiv = finde('[role="button"]', zeile(0));
  assert(aktiv);
  expect(aktiv.getAttribute('aria-current')).toBe('true');
  const [titel, norm] = [...aktiv.querySelectorAll<HTMLElement>(':scope > span')];
  expect(norm?.style.color).toBe('var(--akzent)');
  expect(titel?.style.color).not.toBe('var(--akzent)');
  expect(aktiv.style.background).toBe('transparent');
  expect(finde('[role="button"]', zeile(1))?.getAttribute('aria-current')).toBeNull();
  // Neustart: Bestand aus der Datei.
  await act(async () => dom.root.render(<></>));
  await starten();
  // Kaltstart öffnet das zuletzt angezeigte Gesetz.
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
  await oeffneLesezeichen();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
});

it('gruppiert zweispaltig, unterscheidet gleiche Kurztitel verschiedener Normgeber und rückt Titel beim Entfernen nach', async () => {
  await starteMitBgb(
    ['BGB', 'de-bund', '§ 1'],
    ['BGB', 'de-bund', '§ 433'],
    ['BGB', 'de-bw', '§ 5'],
    [LANG, 'de-bw', 'Art. 3'],
    ['ZPO', 'de-bund', '§ 253'],
  );
  await oeffneLesezeichen();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(5));
  expect(spalten()).toEqual([
    ['BGB (Bund)', '§ 1'],
    ['', '§ 433'],
    ['BGB (Baden-Württemberg)', '§ 5'],
    [LANG, 'Art. 3'],
    ['ZPO', '§ 253'],
  ]);
  // Trennlinie nur zwischen Gruppen.
  expect(zeilen().map((z) => z.style.borderTop !== '')).toEqual([false, false, true, true, true]);
  // Einheitliche Spaltenbreite, Umbruch statt horizontalem Überlauf.
  const titelspalten = zeilen().map((z) => finde('[role="button"] > span', z));
  expect(new Set(titelspalten.map((s) => s?.style.flex)).size).toBe(1);
  expect(titelspalten[3]?.style.overflowWrap).toBe('anywhere');
  expect(finde('[data-sammlung-liste]', overlay() ?? dom.host)?.style.overflowX).toBe('hidden');

  // Erste Norm der Gruppe entfernt: Titel rückt nach.
  await klicke(entfernenAktion('§ 1 BGB (Bund)'));
  await vi.waitFor(() => expect(zeilen()).toHaveLength(4));
  expect(spalten()[0]).toEqual(['BGB (Bund)', '§ 433']);
  // Letzte Norm einer Gruppe entfernt: Gruppe entfällt, Unterscheidung entfällt.
  await klicke(entfernenAktion('§ 5 BGB (Baden-Württemberg)'));
  await vi.waitFor(() => expect(zeilen()).toHaveLength(3));
  expect(spalten().map(([t]) => t)).toEqual(['BGB', LANG, 'ZPO']);
  expect(io.confirm).not.toHaveBeenCalled();
});

it('Linkswisch: kurz legt frei, weit entfernt direkt, abgebrochen/senkrecht entfernt nichts', async () => {
  await starteMitBgb(['BGB', 'de-bund', '§ 1'], ['BGB', 'de-bund', '§ 433']);
  await oeffneLesezeichen();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
  await wische(zeile(0), -20);
  await wische(zeile(0), -300, 'pointercancel');
  await wische(zeile(0), -15, 'pointerup', 120);
  expect(versatz(zeile(0))).toBe('translateX(0px)');
  expect(await ladeLesezeichen()).toHaveLength(2);
  await wische(zeile(0), -60);
  expect(versatz(zeile(0))).toBe('translateX(-96px)');
  await klicke(entfernenAktion('§ 1 BGB'));
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  await wische(zeile(0), -300);
  await vi.waitFor(() => expect(text(overlay())).toContain(LEER));
  expect(io.dateien.has(DATEI)).toBe(false);
  expect(offeneOverlayArten(dom.host)).toEqual(['lesezeichen']);
});

it('legt beim Entfernen nach konkurrierender Änderung nichts neu an und zeigt Speicherfehler ohne vorgetäuschte Änderung', async () => {
  await starteMitBgb(['BGB', 'de-bund', '§ 1'], ['BGB', 'de-bund', '§ 433']);
  await aktiviere('p1');
  await oeffneLesezeichen();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
  const konkurrierend = lesezeichenXml(['BGB', 'de-bund', '§ 433']);
  io.dateien.set(DATEI, konkurrierend);
  await klicke(entfernenAktion('§ 1 BGB'));
  await vi.waitFor(() =>
    expect(io.invoke).toHaveBeenCalledWith('datei_sperre_freigeben', expect.anything()),
  );
  expect(io.dateien.get(DATEI)).toBe(konkurrierend);

  // Der konkurrierende Schreiber meldet seine Änderung.
  io.dateien.set(DATEI, lesezeichenXml(['ZPO', 'de-bund', '§ 253']));
  await meldeFremdeAenderung();
  await vi.waitFor(() => expect(spalten()).toEqual([['ZPO', '§ 253']]));
  io.schreiben.mockRejectedValue(new Error('Datenträger voll'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await klicke(hinzufuegenKnopf());
  await vi.waitFor(() => expect(text()).toContain('Lesezeichen konnte nicht gespeichert werden.'));
  expect(hinzufuegenKnopf()).toBeDefined();
  await wische(zeile(0), -300);
  await vi.waitFor(() => expect(text()).toContain('Lesezeichen konnte nicht entfernt werden.'));
  await vi.waitFor(() => expect(versatz(zeile(0))).toBe('translateX(0px)'));
  expect(io.dateien.get(DATEI)).toBe(lesezeichenXml(['ZPO', 'de-bund', '§ 253']));
});

it('navigiert innerhalb und außerhalb des Gesetzes, wiederholt, und hält den Zielvertrag ein', async () => {
  await starteMitBgb(
    ['BGB', 'de-bund', '§ 433'],
    ['BGB', 'de-bund', '§ 999'],
    ['XYZ', 'de-bund', '§ 1'],
    ['ZPO', 'de-bund', '§ 253'],
  );
  await aktiviere('p1');
  const textansicht = finde('[aria-label="Gesetzestext"]');
  for (let i = 0; i < 2; i++) {
    await oeffneLesezeichen();
    await vi.waitFor(() => expect(zeilen()).toHaveLength(4));
    await klicke(finde('[role="button"]', zeile(0)));
    expect(offeneOverlayArten(dom.host)).toEqual([]);
    await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
    expect(finde('[aria-label="Gesetzestext"]')).toBe(textansicht);
    await aktiviere('p1');
  }
  // Nicht ladbares Gesetz: Ansicht und Stapel bleiben.
  await oeffneLesezeichen();
  await klicke(finde('[role="button"]', zeile(2)));
  await vi.waitFor(() => expect(text()).toContain('‚XYZ‘ ist für den Import nicht verfügbar.'));
  expect(offeneOverlayArten(dom.host)).toEqual(['lesezeichen']);
  expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
  // Fehlende Norm im ladbaren Gesetz: Startelement, Banner, Stapel schließt.
  await klicke(finde('[role="button"]', zeile(1)));
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  expect(text(finde('[data-mobile-bannerhost]'))).toContain('Norm nicht gefunden.');
  expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
  // Fremdes Gesetz.
  await oeffneLesezeichen();
  await klicke(finde('[role="button"]', zeile(3)));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('ZPO'));
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 253');
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  await klicke(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
  expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
});

it('Sammellöschung: Bestätigung, Abbruch, Speicherfehler und Erfolg mit Leerhinweis und Leistenstatus', async () => {
  await starteMitBgb(['BGB', 'de-bund', '§ 433'], ['ZPO', 'de-bund', '§ 253']);
  await aktiviere('p433');
  await vi.waitFor(() => expect(leistenIcon()?.getAttribute('data-gefuellt')).toBe('true'));
  await oeffneLesezeichen();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
  io.confirm.mockResolvedValueOnce(false);
  await klicke(papierkorb());
  await vi.waitFor(() => expect(io.confirm).toHaveBeenCalledTimes(1));
  expect(io.confirm).toHaveBeenCalledWith(
    expect.stringMatching(/^Wirklich\salle\sLesezeichen\sunwiderruflich\slöschen\?$/),
    expect.objectContaining({ title: 'Lesezeichen löschen', okLabel: 'Löschen' }),
  );
  expect(io.dateien.has(DATEI)).toBe(true);
  expect(zeilen()).toHaveLength(2);

  io.schreiben.mockRejectedValueOnce(new Error('gesperrt'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await klicke(papierkorb());
  await vi.waitFor(() => expect(text()).toContain('Lesezeichen konnten nicht gelöscht werden.'));
  expect(io.dateien.has(DATEI)).toBe(true);
  expect(zeilen()).toHaveLength(2);

  await klicke(papierkorb());
  await vi.waitFor(() => expect(text(overlay())).toContain(LEER));
  expect(io.dateien.has(DATEI)).toBe(false);
  expect(offeneOverlayArten(dom.host)).toEqual(['lesezeichen']);
  expect(papierkorb()?.disabled).toBe(true);
  expect(leistenIcon()?.getAttribute('data-gefuellt')).toBeNull();
});

it('Cmd/Strg+D und Sammellöschkürzel wirken nur in Textansicht oder aktivem Lesezeichen-Overlay', async () => {
  await starteMitBgb();
  await aktiviere('p433');
  expect(await druecke('d', { code: 'KeyD', metaKey: true })).toBe(true);
  expect(await druecke('d', { code: 'KeyD', metaKey: true, repeat: true })).toBe(true);
  await vi.waitFor(async () => expect(await ladeLesezeichen()).toHaveLength(1));
  await vi.waitFor(() => expect(leistenIcon()?.getAttribute('data-gefuellt')).toBe('true'));

  await oeffneLesezeichen();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  expect(await druecke('d', { code: 'KeyD', metaKey: true })).toBe(true);
  await vi.waitFor(() => expect(text(overlay())).toContain(LEER));
  expect(offeneOverlayArten(dom.host)).toEqual(['lesezeichen']);
  // Leer: Sammellöschung nicht beansprucht.
  expect(await druecke('Î', SAMMELLOESCHEN)).toBe(false);
  expect(await druecke('d', { code: 'KeyD', metaKey: true })).toBe(true);
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  io.confirm.mockResolvedValueOnce(false);
  expect(await druecke('Î', SAMMELLOESCHEN)).toBe(true);
  await vi.waitFor(() => expect(io.confirm).toHaveBeenCalledTimes(1));
  expect(zeilen()).toHaveLength(1);
  expect(await druecke('Escape')).toBe(true);

  // Fremde Ebene: keine Auslösung.
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  expect(await druecke('d', { code: 'KeyD', metaKey: true })).toBe(false);
  expect(await druecke('Î', SAMMELLOESCHEN)).toBe(false);
  expect(io.confirm).toHaveBeenCalledTimes(1);
  expect(await druecke('Escape')).toBe(true);

  // Unüberdeckte Textansicht: Bestätigung (per Tastatur bestätigt) löscht.
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  expect(await druecke('Î', SAMMELLOESCHEN)).toBe(true);
  await vi.waitFor(() => expect(io.dateien.has(DATEI)).toBe(false));
  await vi.waitFor(() => expect(leistenIcon()?.getAttribute('data-gefuellt')).toBeNull());
});

it('übernimmt fremde Änderungen (lesezeichen-geaendert) in den Leistenstatus auch ohne Overlay', async () => {
  await starteMitBgb();
  await aktiviere('p433');
  expect(leistenIcon()?.getAttribute('data-gefuellt')).toBeNull();
  io.dateien.set(DATEI, lesezeichenXml(['BGB', 'de-bund', '§ 433']));
  await meldeFremdeAenderung();
  await vi.waitFor(() => expect(leistenIcon()?.getAttribute('data-gefuellt')).toBe('true'));
});

it('bietet ungeeignete (Überschrift) und mehrdeutige Normen nicht per Button an und erklärt sie beim Kürzel', async () => {
  await starten();
  for (const code of ['de-bund', 'bund'])
    io.dateien.set(
      `gesetze/BGB_${code}.xml`,
      `<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>${code}</normgeber></infos><inhalt><gliederung gliederungskennzahl="001"><bezeichnung>Buch 1</bezeichnung><titel>Allgemeiner Teil</titel></gliederung><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Anfang</text></norm><norm id="p1b"><bezeichnung>§ 1</bezeichnung><text>Doppelt</text></norm></inhalt></gesetz>`,
    );
  await oeffneBgb();
  expect(liesSpeicherbareNorm()).toBeNull();
  // Aktive Überschrift: Kürzel beansprucht, gemeinsamer Hinweis statt stiller Wirkungslosigkeit.
  expect(await druecke('d', { code: 'KeyD', metaKey: true })).toBe(true);
  await vi.waitFor(() =>
    expect(text()).toContain('Überschriften können nicht als Lesezeichen gespeichert werden.'),
  );
  await klicke(finde('[data-xml-id="p1"] .gt-klapp-zeile'));
  await act(async () => {});
  expect(liesSpeicherbareNorm()).toBeNull();
  await oeffneLesezeichen();
  expect(text(overlay())).toContain(LEER);
  expect(hinzufuegenKnopf()).toBeUndefined();
  expect(await druecke('d', { code: 'KeyD', metaKey: true })).toBe(true);
  await vi.waitFor(() =>
    expect(text()).toContain(
      '§ 1 kann nicht als Lesezeichen gespeichert werden: Die Bezeichnung „1“ passt zu mehreren Normen und ist nicht eindeutig.',
    ),
  );
  expect(io.dateien.has(DATEI)).toBe(false);
});

async function starteVerzoegertenLesezeichensprung() {
  await starteMitBgb(['ZPO', 'de-bund', '§ 253']);
  await aktiviere('p1');
  await oeffneLesezeichen();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  let freigeben = () => {};
  io.vorLesen = (pfad) =>
    pfad.endsWith('ZPO_de-bund.xml')
      ? new Promise<void>((weiter) => (freigeben = weiter))
      : undefined;
  await klicke(finde('[role="button"]', zeile(0)));
  await vi.waitFor(() => expect(text()).toContain('ZPO wird geladen'));
  return freigeben;
}

it('eine durch ein neueres Ziel abgelöste Auswahl ändert das angezeigte Gesetz nicht', async () => {
  const freigeben = await starteVerzoegertenLesezeichensprung();
  await warm('lexlata://de-bund/bgb/433');
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
  await act(async () => freigeben());
  await act(async () => {});
  expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
  expect(offeneOverlayArten(dom.host)).toEqual([]);
});

it('entwertet beim Schließen nur die ausstehende Zielwahl des Lesezeichen-Overlays', async () => {
  const freigeben = await starteVerzoegertenLesezeichensprung();
  await klicke(finde('[data-overlay-art="lesezeichen"] [aria-label="Schließen"]'));
  expect(text()).not.toContain('ZPO wird geladen');
  await act(async () => freigeben());
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
  expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
});
