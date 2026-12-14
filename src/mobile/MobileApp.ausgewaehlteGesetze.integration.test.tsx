// @vitest-environment jsdom
// MobileApp.ausgewaehlteGesetze.integration.test.tsx
// Echte Mobile-Wurzel mit Testbestand und echter Persistenz (nur native
// Grenzen gemockt), Plan Mobile 1, Phase 5: Teiloverlay „Ausgewählte Gesetze“
// über die Seitenleiste, alphabetische Liste mit Normgeber-Unterscheidung,
// Hinzufügen und Entfernen, Leistenstatus, Zielnavigation mit Startelement,
// Favoritenstern mit Unteransicht im selben Overlay und gezählte Zugriffe.
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  sammlungszeilenVersatz,
  wischeSammlungszeile,
} from '@/test/mobile/mobileAppTestumgebung';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { STARTAUFGABEN_ANZAHL } from '@/hooks/app-start/app-start.index';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import {
  importiereAusgewaehlteGesetze,
  ladeAusgewaehlteGesetze,
} from '@/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher';
import { ladeFavoriten } from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';

// Android: System-Zurück ist angemeldet, solange ein Overlay offen ist.
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'android' }));
vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: async (pfad: string) => pfad,
  join: async (...teile: string[]) => teile.join('/'),
}));
const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten } = mobileAppTestumgebung(native);
const DATEI = 'ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml';
const ZPO_FAVORITEN = 'favoriten/ZPO_de-bund-favoriten.xml';
const BGB_FAVORITEN = 'favoriten/BGB_de-bund-favoriten.xml';
const LEER = 'Speichern Sie Gesetze für den schnellen Zugriff.';
const FAVORITEN_LEER = 'Speichern Sie häufig benötigte Normen dieses Gesetzes.';

const ZPO = 'gesetze/ZPO_de-bund.xml';
beforeEach(() => {
  io.dateien.set(
    ZPO,
    `<gesetz><infos><kurztitel>ZPO</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Zuständigkeit</text></norm><norm id="p253"><bezeichnung>§ 253</bezeichnung><text>Klageschrift</text></norm></inhalt></gesetz>`,
  );
  document.body.append(dom.host);
});
afterEach(() => {
  dom.host.remove();
  io.vorLesen = () => undefined;
  io.vorAuflisten = () => undefined;
});

type Eintrag = [kurztitel: string, normgeber: string];
function ausgewaehlteXml(...eintraege: Eintrag[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><ausgewaehlteGesetze version="1"><infos><verarbeitungszeit>2026-01-01T00:00:00Z</verarbeitungszeit></infos><inhalt>${eintraege
    .map(([k, n]) => `<gesetz normgeber="${n}">${k}</gesetz>`)
    .join('')}</inhalt></ausgewaehlteGesetze>`;
}
function favoritenXml(kurztitel: string, ...bezeichnungen: string[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><favoriten version="1"><infos><gesetz normgeber="de-bund">${kurztitel}</gesetz></infos><inhalt>${bezeichnungen.map((b) => `<eintrag><bezeichnung>${b}</bezeichnung></eintrag>`).join('')}</inhalt></favoriten>`;
}

const finde = (selektor: string, bereich: ParentNode = dom.host) =>
  bereich.querySelector<HTMLElement>(selektor);
/** Tippt ein Element an (Klick innerhalb von act). */
async function klicke(ziel: Element | null | undefined) {
  if (!(ziel instanceof HTMLElement)) throw new Error('Element fehlt');
  await act(async () => ziel.click());
}
const text = (e: Element | null | undefined = dom.host) =>
  e?.textContent?.replaceAll(' ', ' ') ?? '';
const overlay = () =>
  finde('[data-overlay-art="ausgewaehlteGesetze"]:not([data-overlay-schliessend])');
const titel = () => text(overlay()?.querySelector('h1'));
const zeilen = () => [...(overlay()?.querySelectorAll<HTMLElement>('[data-sammlungszeile]') ?? [])];
function zeile(i: number) {
  const z = zeilen()[i];
  assert(z);
  return z;
}
const zeilentexte = () => zeilen().map((z) => text(finde('[role="button"]', z)));
const knopf = (beschriftung: string) =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find(
    (b) => b.getAttribute('aria-label')?.replaceAll(' ', ' ') === beschriftung,
  );
const hinzufuegenKnopf = () =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find((b) => text(b).startsWith('+ '));
const sterne = () => [...(overlay()?.querySelectorAll('[data-favoriten-stern]') ?? [])];
const leistenIcon = () => finde('[aria-label="Ausgewählte Gesetze"] svg');
const angezeigtesGesetz = () => text(finde('[aria-label="Gesetzestext"]'));

async function oeffneBgb() {
  const z = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith('BGB'),
  );
  await klicke(z);
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
}
async function oeffneAusgewaehlte() {
  await klicke(finde('[aria-label="Ausgewählte Gesetze"]'));
  await vi.waitFor(() => expect(overlay()).not.toBeNull());
}
async function starteMitBgb(...eintraege: Eintrag[]) {
  await starten();
  // Erst nach den Startaufgaben anlegen: Die Startbereinigung entfernt sonst absichtlich
  // eingetragene, nicht installierte Gesetze.
  await vi.waitFor(() => expect(io.startschritte()).toBe(STARTAUFGABEN_ANZAHL));
  if (eintraege.length) {
    io.dateien.set(DATEI, ausgewaehlteXml(...eintraege));
    await melde('ausgewaehlte-gesetze-geaendert');
  }
  await oeffneBgb();
}
async function druecke(key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event));
  await act(async () => {});
}
async function systemZurueck() {
  await vi.waitFor(() => expect(io.zurueckHandler.size).toBe(1));
  const handler = [...io.zurueckHandler];
  await act(async () => handler.forEach((h) => h()));
  await act(async () => {});
}
async function melde(ereignis: string) {
  await act(async () => {
    for (const callback of io.listener.get(ereignis) ?? []) callback({ payload: null });
  });
}
/** Zählt Lese- und Auflistungszugriffe ab jetzt. */
function zaehleZugriffe() {
  const gelesen: string[] = [];
  const aufgelistet: string[] = [];
  io.vorLesen = (pfad) => void gelesen.push(pfad.replace('/daten/LexLata/', ''));
  io.vorAuflisten = (pfad) => void aufgelistet.push(pfad.replace('/daten/LexLata/', ''));
  return { gelesen, aufgelistet };
}

it('zeigt Leerhinweis und Hinzufügen-Button, speichert das angezeigte Gesetz und füllt das Leistenicon', async () => {
  await starteMitBgb();
  expect(leistenIcon()?.hasAttribute('data-gefuellt')).toBe(false);
  await oeffneAusgewaehlte();
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);
  expect(finde('[role="dialog"]', overlay() ?? dom.host)?.className).toBe('mobile-overlay-teil');
  expect(titel()).toBe('Ausgewählte Gesetze');
  await vi.waitFor(() => expect(text(overlay())).toContain(LEER));
  expect(text(hinzufuegenKnopf())).toBe('+ BGB hinzufügen');

  await klicke(hinzufuegenKnopf());
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['BGB']));
  expect(hinzufuegenKnopf()).toBeUndefined();
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);
  expect(await ladeAusgewaehlteGesetze()).toEqual([{ kurztitel: 'BGB', normgeber: 'de-bund' }]);
  const aktiv = finde('[role="button"]', zeile(0));
  expect(aktiv?.getAttribute('aria-current')).toBe('true');
  expect(finde('span', aktiv ?? dom.host)?.style.color).toBe('var(--akzent)');
  await vi.waitFor(() => expect(leistenIcon()?.getAttribute('data-gefuellt')).toBe('true'));
});

it('listet alphabetisch mit Normgeber-Unterscheidung; Öffnen listet einmal und liest kein Gesetz je Zeile', async () => {
  await starteMitBgb(['ZPO', 'de-bund'], ['BGB', 'de-bw'], ['BGB', 'de-bund']);
  const zugriffe = zaehleZugriffe();
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(3));
  expect(zeilentexte()).toEqual(['BGB (Bund)', 'BGB (Baden-Württemberg)', 'ZPO']);
  await vi.waitFor(() => expect(zugriffe.aufgelistet).toEqual(['favoriten']));
  expect(zugriffe.gelesen.filter((p) => p.startsWith('gesetze/'))).toEqual([]);
  expect(zugriffe.gelesen.filter((p) => p.startsWith('favoriten/'))).toEqual([]);
  // Nur das angezeigte Gesetz ist hervorgehoben.
  const aktuell = zeilen().map((z) => finde('[role="button"]', z)?.getAttribute('aria-current'));
  expect(aktuell.filter((a) => a === 'true')).toHaveLength(1);
});

it('entfernt per Wischen und zugänglicher Aktion bis zum Leerzustand, Overlay bleibt offen', async () => {
  await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund']);
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
  await wischeSammlungszeile(zeile(0), -20);
  await wischeSammlungszeile(zeile(0), -300, 'pointercancel');
  await wischeSammlungszeile(zeile(0), -15, 'pointerup', 120);
  expect(sammlungszeilenVersatz(zeile(0))).toBe('translateX(0px)');
  expect(await ladeAusgewaehlteGesetze()).toHaveLength(2);
  await klicke(knopf('ZPO entfernen'));
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['BGB']));
  await wischeSammlungszeile(zeile(0), -300);
  await vi.waitFor(() => expect(text(overlay())).toContain(LEER));
  expect(io.dateien.has(DATEI)).toBe(false);
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);
  await vi.waitFor(() => expect(leistenIcon()?.hasAttribute('data-gefuellt')).toBe(false));
});

it('öffnet ein gewähltes Gesetz mit Startelement und schließt erst nach Erfolg; Ladefehler lässt das Overlay offen', async () => {
  await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund'], ['ZPO', 'land-xy']);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(3));
  // Nicht vorhandenes Gesetz: Hinweis, Ansicht und Overlay bleiben.
  await klicke(finde('[role="button"]', zeile(2)));
  await vi.waitFor(() => expect(text()).toContain('ist für den Import nicht verfügbar.'));
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);
  expect(angezeigtesGesetz()).toContain('Anfang');

  await klicke(finde('[role="button"]', zeile(1)));
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  await vi.waitFor(() => expect(angezeigtesGesetz()).toContain('Zuständigkeit'));
  await klicke(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
  expect(angezeigtesGesetz()).toContain('Anfang');
});

it('zeigt den Stern nur bei vorhandener Favoritendatei und aktualisiert ihn nach Favoritenänderung', async () => {
  await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund']);
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
  await act(async () => {});
  expect(sterne()).toHaveLength(0);
  io.dateien.set(ZPO_FAVORITEN, favoritenXml('ZPO', '§ 253'));
  await melde('favoriten-geaendert');
  await vi.waitFor(() => expect(knopf('Favoriten – ZPO')).toBeDefined());
  expect(knopf('Favoriten – BGB')).toBeUndefined();
});

it('Stern: lädt nur das gewählte Gesetz und dessen Favoriten, Unteransicht ohne Textwechsel, Normauswahl öffnet das Ziel', async () => {
  io.dateien.set(ZPO_FAVORITEN, favoritenXml('ZPO', '§ 253'));
  await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund']);
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(knopf('Favoriten – ZPO')).toBeDefined());
  const zugriffe = zaehleZugriffe();
  await klicke(knopf('Favoriten – ZPO'));
  await vi.waitFor(() => expect(titel()).toBe('Favoriten – ZPO'));
  // Keine Zeilenauswahl, kein zweites Overlay, Text unverändert.
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);
  expect(angezeigtesGesetz()).toContain('Anfang');
  expect(zugriffe.gelesen.filter((p) => /^(gesetze|favoriten)\//.test(p))).toEqual([
    ZPO,
    ZPO_FAVORITEN,
  ]);
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['§ 253']));
  // Fremdes Gesetz: kein Hinzufügen.
  expect(hinzufuegenKnopf()).toBeUndefined();

  await klicke(finde('[role="button"]', zeile(0)));
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 253'));
  await klicke(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
  expect(angezeigtesGesetz()).toContain('Anfang');
});

it('Unteransicht des eigenen Gesetzes: Hinzufügen, Entfernen bis leer ohne Rücksprung, Rückkehr mit Fokus auf den Stern', async () => {
  await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund']);
  await klicke(finde('[data-xml-id="p1"] .gt-klapp-zeile'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1'));
  io.dateien.set(BGB_FAVORITEN, favoritenXml('BGB', '§ 433'));
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(knopf('Favoriten – BGB')).toBeDefined());
  await klicke(knopf('Favoriten – BGB'));
  await vi.waitFor(() => expect(titel()).toBe('Favoriten – BGB'));
  expect(text(hinzufuegenKnopf())).toBe('+ § 1 hinzufügen');
  await klicke(hinzufuegenKnopf());
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['§ 1', '§ 433']));
  expect(await ladeFavoriten({ kurztitel: 'BGB', normgeber: 'de-bund' })).toEqual(['§ 1', '§ 433']);
  await wischeSammlungszeile(zeile(0), -300);
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  await wischeSammlungszeile(zeile(0), -300);
  await vi.waitFor(() => expect(text(overlay())).toContain(FAVORITEN_LEER));
  expect(titel()).toBe('Favoriten – BGB');

  // Zurück-Pfeil: zur Liste; ohne Favoritendatei kein Stern mehr.
  await klicke(knopf('Zurück'));
  await vi.waitFor(() => expect(titel()).toBe('Ausgewählte Gesetze'));
  await vi.waitFor(() => expect(knopf('Favoriten – BGB')).toBeUndefined());
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);
});

it('Zurück-Pfeil und System-Zurück kehren zur Liste zurück (Fokus auf dem Stern); Kreuz, Außentippen und Esc schließen alles', async () => {
  io.dateien.set(ZPO_FAVORITEN, favoritenXml('ZPO', '§ 253'));
  await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund']);
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(knopf('Favoriten – ZPO')).toBeDefined());
  const unteransicht = async () => {
    await klicke(knopf('Favoriten – ZPO'));
    await vi.waitFor(() => expect(titel()).toBe('Favoriten – ZPO'));
  };
  await unteransicht();
  await klicke(knopf('Zurück'));
  await vi.waitFor(() => expect(titel()).toBe('Ausgewählte Gesetze'));
  expect(document.activeElement).toBe(knopf('Favoriten – ZPO'));

  await unteransicht();
  await systemZurueck();
  await vi.waitFor(() => expect(titel()).toBe('Ausgewählte Gesetze'));
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);

  await unteransicht();
  await klicke(knopf('Schließen'));
  expect(offeneOverlayArten(dom.host)).toEqual([]);

  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(knopf('Favoriten – ZPO')).toBeDefined());
  await unteransicht();
  await klicke(finde('[data-overlay-hintergrund]', overlay() ?? dom.host));
  expect(offeneOverlayArten(dom.host)).toEqual([]);

  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(knopf('Favoriten – ZPO')).toBeDefined());
  await unteransicht();
  await druecke('Escape');
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
});

it('Ladefehler beim Stern lässt die Liste stehen', async () => {
  io.dateien.set(ZPO_FAVORITEN, favoritenXml('ZPO', '§ 253'));
  await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund']);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(knopf('Favoriten – ZPO')).toBeDefined());
  io.dateien.delete(ZPO);
  await klicke(knopf('Favoriten – ZPO'));
  await vi.waitFor(() =>
    expect(text()).toMatch(
      /Gesetz nicht mehr vorhanden\.|Das Gesetz konnte nicht verlässlich geladen werden\./,
    ),
  );
  expect(titel()).toBe('Ausgewählte Gesetze');
  expect(offeneOverlayArten(dom.host)).toEqual(['ausgewaehlteGesetze']);
});

it.each(
  ['Schließen', 'neuere Sternwahl', 'neuere Zeilenauswahl'].flatMap((aktion) =>
    [true, false].map((erfolg) => ({ aktion, erfolg })),
  ),
)(
  'ein abgelöster Sternauftrag bleibt nach $aktion bei Ladeerfolg=$erfolg ohne Zielhinweis und Unteransicht',
  async ({ aktion, erfolg }) => {
    io.dateien.set(ZPO_FAVORITEN, favoritenXml('ZPO', '§ 253'));
    io.dateien.set(BGB_FAVORITEN, favoritenXml('BGB', '§ 433'));
    await starteMitBgb(['BGB', 'de-bund'], ['ZPO', 'de-bund'], ['Fehlt', 'de-bund']);
    await oeffneAusgewaehlte();
    await vi.waitFor(() => expect(knopf('Favoriten – ZPO')).toBeDefined());

    const warten = ausstehendesPromise<void>();
    const liest = vi.fn();
    io.vorLesen = (pfad) => {
      if (!pfad.endsWith(ZPO)) return;
      liest();
      return warten.promise;
    };
    try {
      await klicke(knopf('Favoriten – ZPO'));
      await vi.waitFor(() => expect(liest).toHaveBeenCalled());
      if (aktion === 'Schließen') {
        await klicke(knopf('Schließen'));
        expect(offeneOverlayArten(dom.host)).toEqual([]);
      } else if (aktion === 'neuere Sternwahl') {
        await klicke(knopf('Favoriten – BGB'));
        expect(titel()).toBe('Favoriten – BGB');
      } else {
        await klicke(finde('[role="button"]', zeile(1)));
        await vi.waitFor(() => expect(text()).toContain('ist für den Import nicht verfügbar.'));
        expect(titel()).toBe('Ausgewählte Gesetze');
      }

      const beschaedigt = '<gesetz><kurztitel>ZPO</kurztitel><normgeber>de-bund</normgeber>';
      if (!erfolg) io.dateien.set(ZPO, beschaedigt);
      await act(async () => warten.resolve());
      if (!erfolg) {
        await vi.waitFor(() => expect(text()).toContain('Alle aktualisieren'));
        expect(io.dateien.get(ZPO)).toBe(beschaedigt);
      }
      expect(text()).not.toContain('Das Gesetz konnte nicht verlässlich geladen werden.');
      expect(text()).not.toContain('Favoriten – ZPO');
      if (aktion === 'neuere Sternwahl') expect(titel()).toBe('Favoriten – BGB');
      if (aktion === 'neuere Zeilenauswahl') expect(titel()).toBe('Ausgewählte Gesetze');
    } finally {
      await act(async () => warten.resolve());
    }
  },
);

it('schließt beim Entfernen von Ausgewählte Gesetze dessen offenen Ladeauftrag', async () => {
  await starteMitBgb(['ZPO', 'de-bund']);
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  const warten = ausstehendesPromise<void>();
  io.vorLesen = (pfad) => (pfad.endsWith('ZPO_de-bund.xml') ? warten.promise : undefined);
  await klicke(finde('[role="button"]', zeile(0)));
  await vi.waitFor(() => expect(text()).toContain('ZPO wird geladen'));
  await klicke(finde('[aria-label="Schließen"]', overlay() ?? dom.host));
  expect(text()).not.toContain('ZPO wird geladen');
  await act(async () => warten.resolve());
  expect(angezeigtesGesetz()).toContain('Anfang de-bund');
});

it('zeigt eine bestätigte Erstübernahme sofort im bereits geöffneten Sammlungs-Overlay', async () => {
  await starteMitBgb();
  await oeffneAusgewaehlte();
  await vi.waitFor(() => expect(text(overlay())).toContain(LEER));
  await act(async () => {
    expect(await importiereAusgewaehlteGesetze(ausgewaehlteXml(['BGB', 'de-bund']))).toBe('neu');
  });
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['BGB']));
  expect(leistenIcon()?.getAttribute('data-gefuellt')).toBe('true');
});
