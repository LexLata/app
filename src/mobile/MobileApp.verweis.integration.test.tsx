// @vitest-environment jsdom
// Verweisformular in der mobilen App mit echtem Datei- und Schließablauf.
import { markierungsformularBedienung } from '@/test/mobile/markierungsformularBedienung';
import { act } from 'react';
import { strToU8, zipSync } from 'fflate';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { leseBannerStand } from '@/lib/banner/banner.index';
import {
  gibImportsperrenFrei,
  meldeIosMarkierungsfokus,
  mobileAppTestumgebung,
  setzeIosMarkierungsfokusAttrappe,
  kontrollierteUhr,
  warteAufRuhendeTextansicht,
} from '@/test/mobile/mobileAppTestumgebung';

const nativ = vi.hoisted(() => ({ getCurrent: vi.fn(), fetch: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: nativ.getCurrent }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: nativ.fetch }));
const { dom, starten } = mobileAppTestumgebung(nativ);
const datei = 'markierungen/BGB_de-bund-markierungen.xml';
const zpoDatei = 'gesetze/ZPO_de-bund.xml';
const zpoXml =
  '<gesetz><infos><kurztitel>ZPO</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Ziel.</text></norm></inhalt></gesetz>';

beforeEach(() => {
  initialisiereMarkierungen();
  gibImportsperrenFrei();
  io.message.mockReset();
  document.body.append(dom.host);
});
afterEach(() => {
  window.getSelection()?.removeAllRanges();
  dom.host.remove();
});

const { finde, overlay, feld, tippe, druecke, schreibe, waehleText } = markierungsformularBedienung(
  () => dom.host,
  'verweis',
);
const knopf = (text: string) =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find(
    (element) => element.textContent === text,
  );
const textbezug = () => overlay()?.querySelector<HTMLInputElement>('input[type=checkbox]');

it('speichert den Verweis aus der Auswahlleiste und bearbeitet ihn mit seinem ursprünglichen Bezug', async () => {
  await setzeIosMarkierungsfokusAttrappe();
  localStorage.setItem('lexlata.mobile.tastaturModus', 'system');
  kontrollierteUhr();
  await starten('lexlata://de-bund/bgb/1');
  await warteAufRuhendeTextansicht(dom.host);
  const textansicht = finde('[aria-label="Gesetzestext"]');
  assert(textansicht);
  textansicht.scrollTop = 90;
  await waehleText(0, 6);
  await vi.waitFor(() => expect(finde('[title="Verweis hinzufügen"]')).not.toBeNull());
  await tippe(finde('[title="Verweis hinzufügen"]'));
  expect(overlay()?.querySelector('h1')?.textContent).toBe('Verweis');
  expect(textbezug()?.checked).toBe(true);
  expect(knopf('Speichern')?.parentElement?.querySelector('h1')).not.toBeNull();
  expect(document.activeElement).toBe(feld());
  expect(feld()?.inputMode).not.toBe('none');
  expect(feld()?.getAttribute('spellcheck')).toBe('false');
  expect(feld()?.getAttribute('autocorrect')).toBe('off');
  expect(feld()?.getAttribute('autocapitalize')).toBe('off');
  expect(feld()?.getAttribute('enterkeyhint')).toBe('done');
  await schreibe('§ 433');
  expect(await druecke('Enter', { metaKey: true })).toBe(false);
  expect(io.dateien.has(datei)).toBe(false);
  await druecke('Enter');
  await vi.waitFor(() => expect(overlay()).toBeNull());
  expect(io.dateien.get(datei)?.match(/<verweismarkierung\b/g)).toHaveLength(1);
  expect(io.dateien.get(datei)).toContain('Anfang');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(textansicht);
  expect(textansicht.scrollTop).toBe(90);

  await vi.waitFor(() => expect(finde('[data-xml-id="p1"] [data-anzeigeanhang]')).not.toBeNull());
  await waehleText(1, 4);
  await vi.waitFor(() => expect(finde('[title="Normverweis bearbeiten"]')).not.toBeNull());
  await tippe(finde('[title="Normverweis bearbeiten"]'));
  expect(feld()?.value).toBe('§ 433');
  expect(overlay()?.textContent).toContain('Anfang');
  expect(document.activeElement).toBe(feld());
  expect(feld()?.selectionStart).toBe('§ 433'.length);
  expect(feld()?.selectionEnd).toBe('§ 433'.length);
  await schreibe('§ 1');
  await tippe(knopf('Speichern'));
  await vi.waitFor(() => expect(overlay()).toBeNull());
  const gespeichert = io.dateien.get(datei);
  expect(gespeichert?.match(/<verweismarkierung\b/g)).toHaveLength(1);
  expect(gespeichert).toContain('Anfang');
  expect(gespeichert).not.toContain('§ 433');
  expect(finde('.mobile-seitenleiste button[aria-label="Zurück"]')).toHaveProperty(
    'disabled',
    true,
  );
});

it('respektiert bei einem verspäteten iOS-Aufruf den bereits gesetzten Fokus und das aktuelle Overlay', async () => {
  const auftraege: string[] = [];
  await setzeIosMarkierungsfokusAttrappe((kennung) => auftraege.push(kennung));
  localStorage.setItem('lexlata.mobile.tastaturModus', 'system');
  await starten('lexlata://de-bund/bgb/1');
  await druecke('k', { metaKey: true });
  const ersterAuftrag = auftraege[0];
  assert(ersterAuftrag);
  expect(document.activeElement).not.toBe(feld());
  await tippe(overlay()?.querySelector('[aria-label="Schließen"], [aria-label="Zurück"]'));
  await vi.waitFor(() => expect(overlay()).toBeNull());

  await druecke('k', { metaKey: true });
  const zweiterAuftrag = auftraege[1];
  assert(zweiterAuftrag);
  await act(async () => meldeIosMarkierungsfokus(ersterAuftrag));
  expect(document.activeElement).not.toBe(feld());

  const schliessen = overlay()?.querySelector<HTMLButtonElement>(
    '[aria-label="Schließen"], [aria-label="Zurück"]',
  );
  assert(schliessen);
  schliessen.focus();
  await act(async () => meldeIosMarkierungsfokus(zweiterAuftrag));
  expect(document.activeElement).toBe(schliessen);
});

it('folgt nur dem angetippten Verweisziel und kehrt über den Verlauf zur Ausgangsstelle zurück', async () => {
  io.dateien.set(zpoDatei, zpoXml);
  await starten('lexlata://de-bund/bgb/1');
  await waehleText(0, 6);
  await druecke('k', { metaKey: true });
  await schreibe('§ 433 BGB, ZPO');
  await tippe(knopf('Speichern'));
  await vi.waitFor(() => expect(overlay()).toBeNull());

  const zitat = () => finde('[data-xml-id="p1"] [data-anzeigeanhang]');
  const zitatteil = (inhalt: string) =>
    [...(zitat()?.querySelectorAll('span') ?? [])].find(
      (e) =>
        e.style.cursor === 'pointer' && e.textContent?.replaceAll('\u00a0', ' ').trim() === inhalt,
    );
  const ersterTeil = () =>
    [...(zitat()?.querySelectorAll('span') ?? [])].find(
      (e) => e.style.cursor === 'pointer' && e.textContent?.includes('433'),
    );
  const aktiv = (xmlId: string) =>
    finde(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`) !== null;

  await vi.waitFor(() => expect(zitatteil('ZPO')).toBeDefined());
  const basis = zitat()?.parentElement?.firstElementChild;
  assert(basis instanceof HTMLElement);
  expect(basis.textContent).toBe('Anfang');
  await tippe(basis);
  await tippe(zitat());
  expect(aktiv('p1')).toBe(true);
  expect(aktiv('p433')).toBe(false);

  await tippe(ersterTeil());
  await vi.waitFor(() => expect(aktiv('p433')).toBe(true));
  await tippe(finde('.mobile-seitenleiste button[aria-label="Zurück"]'));
  await vi.waitFor(() => expect(aktiv('p1')).toBe(true));

  await tippe(zitatteil('ZPO'));
  await vi.waitFor(() =>
    expect(finde('[aria-label="Gesetzestext"]')?.textContent).toContain('Ziel.'),
  );
  expect(leseBannerStand()).toEqual([]);
  await tippe(finde('.mobile-seitenleiste button[aria-label="Zurück"]'));
  await vi.waitFor(() => {
    expect(aktiv('p1')).toBe(true);
    expect(zitatteil('ZPO')).toBeDefined();
  });
});

it('behält alte Ziele bis zum Speichern und navigiert dann zu Artikel oder Binnenparagraph', async () => {
  io.dateien.set(
    'gesetze/EGBGB_de-bund.xml',
    '<gesetz><infos><kurztitel>EGBGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt>' +
      '<norm id="a247" gliederungskennzahl="247"><bezeichnung>Art. 247</bezeichnung></norm>' +
      '<norm id="a247p3"><bezeichnung>§ 3</bezeichnung><text>Ziel drei.</text></norm>' +
      '<norm id="a247p4"><bezeichnung>§ 4</bezeichnung><text>Ziel vier.</text></norm>' +
      '</inhalt></gesetz>',
  );
  const verweistext = 'Abs. 2, Art. 247 §§ 3, 4 EGBGB';
  const alterStand =
    '<markierungen version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt>' +
    '<verweismarkierung><bezeichnung>§ 1</bezeichnung>' +
    '<textstelle><zeichenbereich start="0" ende="6"/></textstelle><bezugstext>Anfang</bezugstext>' +
    `<verweisinhalt><verweistext>${verweistext}</verweistext><verweisziel>` +
    '<gesetz normgeber="de-bund">EGBGB</gesetz><bezeichnung>Art. 247 § 3</bezeichnung>' +
    `<verweistextZeichenbereich start="8" ende="${verweistext.length}"/><elementstand><textlaenge>10</textlaenge></elementstand>` +
    '</verweisziel></verweisinhalt><erstellt>2026-11-05T10:00:00Z</erstellt></verweismarkierung>' +
    '</inhalt></markierungen>';
  io.dateien.set(datei, alterStand);
  await starten('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(finde('[data-xml-id="p1"] [data-anzeigeanhang]')).not.toBeNull());
  expect(io.dateien.get(datei)).toBe(alterStand);

  await waehleText(1, 4);
  await vi.waitFor(() => expect(finde('[title="Normverweis bearbeiten"]')).not.toBeNull());
  await tippe(finde('[title="Normverweis bearbeiten"]'));
  expect(feld()?.value).toBe(verweistext);
  await druecke('Escape');
  await vi.waitFor(() => expect(overlay()).toBeNull());
  expect(io.dateien.get(datei)).toBe(alterStand);

  await waehleText(1, 4);
  await vi.waitFor(() => expect(finde('[title="Normverweis bearbeiten"]')).not.toBeNull());
  await tippe(finde('[title="Normverweis bearbeiten"]'));
  expect(feld()?.value).toBe(verweistext);
  await tippe(knopf('Speichern'));
  await vi.waitFor(() => expect(overlay()).toBeNull());
  expect(io.dateien.get(datei)?.match(/<verweisziel>/g)).toHaveLength(3);

  const anhang = () => finde<HTMLElement>('[data-xml-id="p1"] [data-anzeigeanhang]');
  const ziele = () =>
    [...(anhang()?.querySelectorAll<HTMLElement>('span') ?? [])].filter(
      (element) => element.style.cursor === 'pointer',
    );
  const aktiv = (xmlId: string) =>
    finde(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`) !== null;

  await vi.waitFor(() => expect(anhang()).not.toBeNull());
  expect(anhang()?.textContent?.replaceAll(' ', ' ').trim()).toBe(verweistext);
  expect(anhang()?.style.color).toBe('var(--markierungsfarbe-aktuell, var(--markierungsfarbe))');
  expect(anhang()?.querySelector('[style*="underline"]')).toBeNull();
  expect(
    ziele()
      .map((ziel) => ziel.textContent?.replaceAll(' ', ' ').trim())
      .join(' '),
  ).not.toContain('Abs.');

  for (const [teil, xmlId] of [
    [/\b247\b/, 'a247'],
    [/\b3\b/, 'a247p3'],
    [/\b4\b/, 'a247p4'],
  ] as const) {
    const ziel = ziele().find((element) => teil.test(element.textContent ?? ''));
    assert(ziel);
    await tippe(ziel);
    await vi.waitFor(() => expect(aktiv(xmlId), xmlId).toBe(true));
    await tippe(finde('.mobile-seitenleiste button[aria-label="Zurück"]'));
    await vi.waitFor(() => expect(aktiv('p1')).toBe(true));
  }
});

it('verwendet den aktiven Ausgangspunkt per Kürzel und speichert über die Rückfrage', async () => {
  await starten('lexlata://de-bund/bgb/1');
  expect(await druecke('k', { metaKey: true })).toBe(true);
  expect(textbezug()).toBeNull();
  await schreibe('§ 433');
  io.message.mockResolvedValueOnce('Abbrechen');
  await druecke('Escape');
  expect(feld()?.value).toBe('§ 433');
  io.message.mockResolvedValueOnce('Speichern');
  await tippe(overlay()?.querySelector<HTMLElement>('[aria-label="Zurück"]'));
  await vi.waitFor(() => expect(overlay()).toBeNull());
  expect(io.message).toHaveBeenCalledTimes(2);
  expect(io.dateien.get(datei)?.match(/<verweismarkierung\b/g)).toHaveLength(1);
  expect(io.dateien.get(datei)).not.toContain('bezugstext');

  await tippe(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  expect(await druecke('k', { metaKey: true })).toBe(false);
  expect(overlay()).toBeNull();
});

it('setzt bei fehlenden Normen eines Gesetzes eine Aktualisierungsaktion unter die Befunde', async () => {
  await starten('lexlata://de-bund/bgb/1');
  await waehleText(0, 6);
  await druecke('k', { metaKey: true });
  expect(textbezug()?.checked).toBe(true);
  await tippe(textbezug());
  await schreibe('§§ 997, 998');
  await tippe(knopf('Speichern'));
  await vi.waitFor(() => expect(knopf('Gesetz aktualisieren')).toBeDefined());
  expect(knopf('Speichern')).toBeUndefined();
  expect(nativ.fetch).not.toHaveBeenCalled();
  const aktion = knopf('Gesetz aktualisieren');
  expect(aktion?.previousElementSibling?.textContent).toMatch(/997.*998/);
  expect(io.dateien.has(datei)).toBe(false);
  await tippe(knopf('Trotzdem speichern'));
  await vi.waitFor(() => expect(overlay()).toBeNull());
  expect(io.dateien.get(datei)).not.toContain('bezugstext');
});

it('überlässt den Dateibefund eines nicht lesbaren Zielgesetzes dem Fensterbestand', async () => {
  io.dateien.set(zpoDatei, zpoXml);
  await starten('lexlata://de-bund/bgb/1');
  io.vorLesen = async (pfad) => {
    if (pfad.endsWith(zpoDatei)) throw new Error('Zieldatei nicht lesbar');
  };
  await druecke('k', { metaKey: true });
  await schreibe('§ 1 ZPO');
  await tippe(knopf('Speichern'));
  await vi.waitFor(() =>
    expect(
      leseBannerStand().filter(
        (banner) => 'text' in banner && banner.text.includes('Zieldatei nicht lesbar'),
      ),
    ).toHaveLength(1),
  );
  expect(overlay()?.textContent).not.toContain('Zieldatei nicht lesbar');
  expect(feld()?.value).toBe('§ 1 ZPO');
});

it('meldet weiterhin den Ladefehler einer Titeldatei beim erfolgreichen Speichern', async () => {
  io.dateien.set(zpoDatei, zpoXml);
  await starten('lexlata://de-bund/bgb/1');
  const titeldatei = 'nichtamtliche-titel/ZPO_de-bund-nichtamtliche-titel.xml';
  io.dateien.set(titeldatei, '<titel/>');
  io.vorLesen = async (pfad) => {
    if (pfad.endsWith(titeldatei)) throw new Error('Titeldatei nicht lesbar');
  };
  await druecke('k', { metaKey: true });
  await schreibe('§ 1 ZPO');
  await tippe(knopf('Speichern'));
  await vi.waitFor(() => expect(overlay()).toBeNull());
  expect(io.dateien.get(datei)).toContain('ZPO');
  expect(leseBannerStand().find((banner) => banner.art === 'dateibefunde')?.text).toContain(
    'ZPO_de-bund-nichtamtliche-titel.xml konnte nicht gelesen werden.',
  );
});

function richteBundImportEin(eintrag: string) {
  const bund = importindexFixture('de-bund', eintrag);
  for (const [kategorie, xml] of [
    ['de-bund', bund],
    ['de-bw', importindexFixture('de-bw', '')],
    ['eu', importindexFixture('eu', '')],
  ] as const) {
    io.dateien.set(`importindizes/${kategorie}.xml`, xml);
    io.dateien.set(`resources/importindizes/${kategorie}.xml`, xml);
  }
  io.dateien.set('resources/europa/europaKuratiert.json', '[]');
}

it('aktualisiert das sichtbare Gesetz aus dem Verweisformular ohne Öffnungsauftrag', async () => {
  richteBundImportEin(
    '<gesetz><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><abrufkennung>bgb</abrufkennung></gesetz>',
  );
  const xml =
    '<dokumente doknr="BGB"><norm doknr="BGB"><metadaten><jurabk>BGB</jurabk><langue>Bürgerliches Gesetzbuch</langue><ausfertigung-datum>2000-01-01</ausfertigung-datum></metadaten></norm><norm doknr="p1"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Anfang</P></Content></text></textdaten></norm><norm doknr="p997"><metadaten><enbez>§ 997</enbez></metadaten><textdaten><text><Content><P>Neue Norm.</P></Content></text></textdaten></norm></dokumente>';
  nativ.fetch.mockResolvedValue({
    ok: true,
    arrayBuffer: async () => zipSync({ 'gesetz.xml': strToU8(xml) }).buffer,
  });
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (befehl, args) => {
    const ergebnis = await invoke?.(befehl, args);
    if (befehl === 'plugin:event|emit_to' && args.event === 'gesetze-geaendert')
      for (const callback of io.listener.get(args.event) ?? []) callback({ payload: args.payload });
    return ergebnis;
  });

  io.dateien.set(
    datei,
    '<markierungen version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt>' +
      '<verweismarkierung><bezeichnung>§ 1</bezeichnung>' +
      '<textstelle><zeichenbereich start="0" ende="6"/></textstelle><bezugstext>Anfang</bezugstext>' +
      '<verweisinhalt><verweistext>§ 997 BGB</verweistext><verweisziel><bezeichnung>§ 1</bezeichnung>' +
      '<verweistextZeichenbereich start="0" ende="9"/></verweisziel></verweisinhalt>' +
      '<erstellt>2026-11-05T10:00:00Z</erstellt></verweismarkierung></inhalt></markierungen>',
  );
  await starten('lexlata://de-bund/bgb/1');
  await druecke('k', { metaKey: true });
  await schreibe('§ 997');
  await tippe(knopf('Speichern'));
  await vi.waitFor(() => expect(knopf('Gesetz aktualisieren')).toBeDefined());
  await tippe(knopf('Gesetz aktualisieren'));
  await vi.waitFor(() =>
    expect(finde('[aria-label="Gesetzestext"]')?.textContent).toContain('Neue Norm.'),
  );
  await vi.waitFor(() => expect(overlay()).toBeNull());
  const gespeichert = new DOMParser().parseFromString(
    io.dateien.get(datei) ?? '',
    'application/xml',
  );
  expect(
    [...gespeichert.querySelectorAll('verweismarkierung verweisziel > bezeichnung')]
      .map((ziel) => ziel.textContent)
      .sort(),
  ).toEqual(['§ 1', '§ 997']);
});

it('verwendet im Modus für Normeingaben die LexLata-Tastatur und führt Fertig einmal aus', async () => {
  await setzeIosMarkierungsfokusAttrappe();
  localStorage.setItem('lexlata.mobile.tastaturModus', 'normeingaben');
  await starten('lexlata://de-bund/bgb/1');
  expect(await druecke('k', { metaKey: true })).toBe(true);
  const eingabe = feld();
  assert(eingabe);
  expect(document.activeElement).toBe(eingabe);
  expect(eingabe.inputMode).toBe('none');
  expect(eingabe.readOnly).toBe(false);
  await schreibe('§ 413');
  eingabe.setSelectionRange(3, 4);
  const zeichentaste = knopf('3');
  assert(zeichentaste);
  await act(async () => {
    zeichentaste.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }),
    );
    zeichentaste.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1 }),
    );
    // WebKit kann nach dem Pointer-Tap zusätzlich Mausereignisse senden.
    // jsdom führt die Fokus-Standardaktion des mousedown nicht selbst aus.
    if (
      zeichentaste.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    )
      eingabe.blur();
    zeichentaste.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    zeichentaste.click();
  });
  expect(eingabe.value).toBe('§ 433');
  expect(eingabe.selectionStart).toBe(4);
  expect(eingabe.selectionEnd).toBe(4);
  expect(document.activeElement).toBe(eingabe);
  expect(overlay()?.contains(zeichentaste)).toBe(true);

  const fertig = knopf('Fertig');
  assert(fertig);
  expect(fertig.matches('[data-lexlata-taste]')).toBe(true);
  expect(await druecke('Enter', { isComposing: true })).toBe(false);
  expect(await druecke('Enter', { repeat: true })).toBe(true);
  expect(io.dateien.has(datei)).toBe(false);
  await act(async () => {
    for (const typ of ['pointerdown', 'pointerup'])
      fertig.dispatchEvent(
        new PointerEvent(typ, { bubbles: true, cancelable: true, pointerId: 1 }),
      );
  });
  await vi.waitFor(() => expect(overlay()).toBeNull());
  expect(io.dateien.get(datei)?.match(/<verweismarkierung\b/g)).toHaveLength(1);
  expect(
    io.invoke.mock.calls.filter(
      ([name, args]) => name === 'atomar_datei_schreiben' && args.relativerPfad === datei,
    ),
  ).toHaveLength(1);
});

it.each([
  { zitat: 'ZPO', ausfall: false, trotzdem: false, schliessdialog: true },
  { zitat: '§ 1 ZPO', ausfall: true, trotzdem: false },
  { zitat: '§ 1 ZPO', ausfall: true, trotzdem: true },
])(
  'importiert beim mobilen Speichern und verarbeitet einen Netzausfall ($zitat, $ausfall, $trotzdem)',
  async ({ zitat, ausfall, trotzdem, schliessdialog }) => {
    richteBundImportEin(
      '<gesetz><kurztitel>ZPO</kurztitel><langtitel>Zivilprozessordnung</langtitel><abrufkennung>zpo</abrufkennung></gesetz>',
    );
    const xml =
      '<dokumente doknr="ZPO"><norm doknr="ZPO"><metadaten><jurabk>ZPO</jurabk><langue>Zivilprozessordnung</langue><ausfertigung-datum>2000-01-01</ausfertigung-datum></metadaten></norm><norm doknr="p1"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ziel.</P></Content></text></textdaten></norm></dokumente>';
    nativ.fetch.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => zipSync({ 'gesetz.xml': strToU8(xml) }).buffer,
    });
    if (ausfall) nativ.fetch.mockResolvedValueOnce({ ok: false, status: 503 });
    if (ausfall && !trotzdem) nativ.fetch.mockResolvedValueOnce({ ok: false, status: 503 });
    await starten('lexlata://de-bund/bgb/1');
    await waehleText(0, 6);
    await druecke('k', { metaKey: true });
    await schreibe(zitat);
    expect(nativ.fetch).not.toHaveBeenCalled();
    if (schliessdialog) {
      io.message.mockResolvedValueOnce('Speichern');
      await tippe(overlay()?.querySelector<HTMLElement>('[aria-label="Zurück"]'));
    } else {
      await tippe(knopf('Speichern'));
    }
    if (ausfall) {
      await vi.waitFor(() => expect(knopf('Gesetz importieren')?.disabled).toBe(false));
      expect(overlay()?.textContent).toContain('nicht von gesetze-im-internet.de heruntergeladen');
      expect(nativ.fetch).toHaveBeenCalledOnce();
      expect(io.dateien.has(datei)).toBe(false);
      expect(knopf('Trotzdem speichern')?.disabled).toBe(false);
      await tippe(knopf(trotzdem ? 'Trotzdem speichern' : 'Gesetz importieren'));
      if (!trotzdem) {
        await vi.waitFor(() => expect(knopf('Gesetz importieren')?.disabled).toBe(false));
        expect(nativ.fetch).toHaveBeenCalledTimes(2);
        expect(io.dateien.has(datei)).toBe(false);
        await druecke('Enter');
      }
    }
    await vi.waitFor(() => expect(overlay()).toBeNull());
    expect(nativ.fetch).toHaveBeenCalledTimes(ausfall && !trotzdem ? 3 : 1);
    expect(io.dateien.has(zpoDatei)).toBe(!trotzdem);
    expect(io.dateien.get(datei)).toContain('<verweisziel>');
  },
);
