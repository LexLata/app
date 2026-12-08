// @vitest-environment jsdom
// MobileApp.favoriten.integration.test.tsx
// Echte Mobile-Wurzel mit Testbestand und echter Favoritenpersistenz (nur
// native Grenzen gemockt): Teiloverlay „Favoriten“ über die Seitenleiste,
// Leerzustand, Hinzufügen der speicherbaren Norm, Liste in Desktop-Sortierung
// mit Präfix und aktiver Hervorhebung, Entfernen per Wischen und zugänglicher
// Aktion (gezielt, idempotent), Speicherfehler, Zielnavigation, Schließwege.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { assert, expect, it, vi } from 'vitest';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import {
  hinzufuegenFavoriten,
  ladeFavoriten,
} from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  sammlungszeilenVersatz,
  wischeSammlungszeile,
} from '@/test/mobile/mobileAppTestumgebung';

// Native Grenzen: Tiefenlinks und Pfade; Favoritenpersistenz läuft echt über die native Attrappe.
const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
const { dom, starten } = mobileAppTestumgebung(native);
const DATEI = 'favoriten/BGB_de-bund-favoriten.xml';
const BGB = { kurztitel: 'BGB', normgeber: 'de-bund' } as const;
const LEER = 'Speichern Sie häufig benötigte Normen dieses Gesetzes.';

const finde = <T extends HTMLElement = HTMLElement>(
  selektor: string,
  bereich: ParentNode = dom.host,
) => bereich.querySelector<T>(selektor);
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
const text = (e: Element | null | undefined = dom.host) =>
  e?.textContent?.replaceAll('\u00a0', ' ') ?? '';
const overlay = () => finde('[data-overlay-art="favoriten"]:not([data-overlay-schliessend])');
function bereitesOverlay() {
  const o = overlay();
  assert(o);
  return o;
}
const gefuellterStern = () => finde('[aria-label="Favoriten"] svg[data-gefuellt]');
const zeilen = () => [...(overlay()?.querySelectorAll<HTMLElement>('[data-sammlungszeile]') ?? [])];
function zeile(index: number) {
  const z = zeilen()[index];
  assert(z);
  return z;
}
const zeilentexte = () => zeilen().map((z) => text(z.querySelector('[role="button"]')));
const hinzufuegenKnopf = () =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find((b) => text(b).startsWith('+ '));

function favoritenXml(...bezeichnungen: string[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><favoriten version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt>${bezeichnungen.map((b) => `<eintrag><bezeichnung>${b}</bezeichnung></eintrag>`).join('')}</inhalt></favoriten>`;
}

async function oeffneBgb() {
  const zeile = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith('BGB'),
  );
  await klicke(zeile);
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
}
async function aktiviere(xmlId: string) {
  await klicke(finde(`[data-xml-id="${xmlId}"] .gt-klapp-zeile`));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe(`§ ${xmlId.slice(1)}`));
}
async function oeffneFavoriten() {
  await klicke(finde('[aria-label="Favoriten"]'));
  await vi.waitFor(() => expect(overlay()?.textContent).not.toBe(''));
}
async function starteMitBgb(...favoriten: string[]) {
  if (favoriten.length) io.dateien.set(DATEI, favoritenXml(...favoriten));
  await starten();
  await oeffneBgb();
}

const wische = wischeSammlungszeile;
const entfernenAktion = (bezeichnung: string) =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find(
    (b) => b.getAttribute('aria-label')?.replaceAll('\u00a0', ' ') === `${bezeichnung} entfernen`,
  );
const versatz = sammlungszeilenVersatz;

it('öffnet Favoriten als Teiloverlay mit Leerhinweis; Kreuz und Außentippen schließen ohne Klick durch den Hintergrund', async () => {
  await starteMitBgb();
  await aktiviere('p1');
  await oeffneFavoriten();
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
  const dialog = finde('[role="dialog"]', bereitesOverlay());
  expect(dialog?.className).toBe('mobile-overlay-teil');
  expect(dialog?.querySelector('h1')?.textContent).toBe('Favoriten');
  expect(text(overlay())).toContain(LEER);
  // Speicherbare Norm bleibt bei Überdeckung erhalten.
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
  expect(finde('[data-mobile-hauptansicht]')?.hasAttribute('inert')).toBe(true);

  await klicke(finde('[aria-label="Schließen"]', bereitesOverlay()));
  expect(offeneOverlayArten(dom.host)).toEqual([]);

  await oeffneFavoriten();
  // Der Tipp erreicht die (inerte) Hauptansicht nicht: aktive Norm unverändert.
  await klicke(finde('[data-overlay-hintergrund]', bereitesOverlay()));
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
});

it('fügt die aktive Norm direkt hinzu, blendet den Button aus und lässt das Overlay offen', async () => {
  await starteMitBgb();
  await aktiviere('p433');
  expect(gefuellterStern()).toBeNull();
  await oeffneFavoriten();
  expect(text(hinzufuegenKnopf())).toBe('+ § 433 hinzufügen');
  // Der Button liegt fest oberhalb der scrollbaren Liste.
  const liste = finde('[data-sammlung-liste]', bereitesOverlay());
  assert(liste);
  expect(liste.contains(hinzufuegenKnopf() ?? null)).toBe(false);
  expect(hinzufuegenKnopf()).toBeDefined();
  expect(liste.style.overflowY).toBe('auto');

  await klicke(hinzufuegenKnopf());
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['§ 433']));
  expect(hinzufuegenKnopf()).toBeUndefined();
  expect(text(overlay())).not.toContain(LEER);
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
  expect(await ladeFavoriten(BGB)).toEqual(['§ 433']);
  // Aktiver Favorit: Akzentfarbe und zugänglicher Zustand, keine Fläche.
  const aktiveZeile = zeile(0).querySelector<HTMLElement>('[role="button"]');
  assert(aktiveZeile);
  expect(aktiveZeile.getAttribute('aria-current')).toBe('true');
  expect(finde('span', aktiveZeile)?.style.color).toBe('var(--akzent)');
  expect(aktiveZeile.style.background).toBe('transparent');
  expect(liesSpeicherbareNorm()?.istFavorit).toBe(true);
  expect(gefuellterStern()).not.toBeNull();
});

async function druecke(key: string, optionen: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...optionen });
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event));
  await act(async () => {});
  return event.defaultPrevented;
}

it('blendet den Button ohne geeignetes aktives Element aus (Überschrift) und erklärt das Kürzel', async () => {
  await starten();
  for (const code of ['de-bund', 'bund'])
    io.dateien.set(
      `gesetze/BGB_${code}.xml`,
      `<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>${code}</normgeber></infos><inhalt><gliederung gliederungskennzahl="001"><bezeichnung>Buch 1</bezeichnung><titel>Allgemeiner Teil</titel></gliederung><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Anfang</text></norm></inhalt></gesetz>`,
    );
  await oeffneBgb();
  expect(liesSpeicherbareNorm()).toBeNull();
  // Aktive Überschrift: Kürzel beansprucht, gemeinsamer Hinweis, keine Datei.
  expect(await druecke('D', { code: 'KeyD', metaKey: true, shiftKey: true })).toBe(true);
  await vi.waitFor(() =>
    expect(text()).toContain('Überschriften können nicht als Favoriten gespeichert werden.'),
  );
  expect(io.dateien.has('favoriten/BGB_de-bund-favoriten.xml')).toBe(false);
  await oeffneFavoriten();
  expect(text(overlay())).toContain(LEER);
  expect(hinzufuegenKnopf()).toBeUndefined();
  await klicke(finde('[aria-label="Schließen"]', bereitesOverlay()));
  await aktiviere('p1');
  await oeffneFavoriten();
  expect(text(hinzufuegenKnopf())).toBe('+ § 1 hinzufügen');
});

it('zeigt die Liste in Desktop-Sortierung mit Präfix und hebt nur den aktiven Favoriten hervor', async () => {
  await starteMitBgb('§ 1', '§ 433');
  await aktiviere('p1');
  await oeffneFavoriten();
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['§ 1', '§ 433']));
  expect(zeilen().map((z) => finde('[role="button"]', z)?.getAttribute('aria-current'))).toEqual([
    'true',
    null,
  ]);
  expect(hinzufuegenKnopf()).toBeUndefined();
});

it('entfernt über die zugängliche Aktion gezielt, ohne Bestätigung, und bietet Hinzufügen wieder an', async () => {
  await starteMitBgb('§ 1', '§ 433');
  await aktiviere('p1');
  expect(gefuellterStern()).not.toBeNull();
  await oeffneFavoriten();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
  const aktion = entfernenAktion('§ 1');
  assert(aktion);
  // Fokus (Fokusnavigation/Bedienungshilfen) legt die verdeckte Aktion frei.
  document.body.append(dom.host);
  await act(async () => aktion.focus());
  expect(versatz(zeile(0))).toBe('translateX(-96px)');
  await klicke(aktion);
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['§ 433']));
  expect(io.confirm).not.toHaveBeenCalled();
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
  expect(text(hinzufuegenKnopf())).toBe('+ § 1 hinzufügen');
  expect(await ladeFavoriten(BGB)).toEqual(['§ 433']);
  await vi.waitFor(() => expect(gefuellterStern()).toBeNull());
  dom.host.remove();
});

it('legt per kurzem Linkswisch die Aktion frei, entfernt per weitem Linkswisch direkt; abgebrochene und senkrechte Gesten entfernen nichts', async () => {
  await starteMitBgb('§ 1', '§ 433');
  await oeffneFavoriten();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));

  await wische(zeile(0), -20);
  expect(versatz(zeile(0))).toBe('translateX(0px)');
  await wische(zeile(0), -300, 'pointercancel');
  expect(versatz(zeile(0))).toBe('translateX(0px)');
  await wische(zeile(0), -15, 'pointerup', 120);
  expect(versatz(zeile(0))).toBe('translateX(0px)');
  // Keine Geste hat navigiert oder entfernt.
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
  expect(await ladeFavoriten(BGB)).toEqual(['§ 1', '§ 433']);

  await wische(zeile(0), -60);
  expect(versatz(zeile(0))).toBe('translateX(-96px)');
  // Tippen auf die geöffnete Zeile schließt nur die Aktion.
  await klicke(finde('[role="button"]', zeile(0)));
  expect(versatz(zeile(0))).toBe('translateX(0px)');
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
  await wische(zeile(0), -60);
  await klicke(entfernenAktion('§ 1'));
  await vi.waitFor(() => expect(zeilentexte()).toEqual(['§ 433']));

  await wische(zeile(0), -300);
  await vi.waitFor(() => expect(zeilentexte()).toEqual([]));
  expect(text(overlay())).toContain(LEER);
  expect(io.dateien.has(DATEI)).toBe(false);
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
});

it('legt einen inzwischen anderweitig entfernten Favoriten beim Entfernen nicht neu an', async () => {
  await starteMitBgb('§ 1', '§ 433');
  await oeffneFavoriten();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
  // Konkurrierende Änderung ohne Aktualisierung der Anzeige.
  io.dateien.set(DATEI, favoritenXml('§ 433'));
  await klicke(entfernenAktion('§ 1'));
  await vi.waitFor(() =>
    expect(io.invoke).toHaveBeenCalledWith('datei_sperre_freigeben', expect.anything()),
  );
  expect(await ladeFavoriten(BGB)).toEqual(['§ 433']);
  expect(io.dateien.get(DATEI)).toBe(favoritenXml('§ 433'));
});

it('zeigt Speicherfehler beim Hinzufügen und Entfernen sichtbar und täuscht keine Änderung vor', async () => {
  await starteMitBgb('§ 433');
  await aktiviere('p1');
  await oeffneFavoriten();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  io.schreiben.mockRejectedValue(new Error('Datenträger voll'));
  vi.spyOn(console, 'error').mockImplementation(() => {});

  await klicke(hinzufuegenKnopf());
  await vi.waitFor(() => expect(text()).toContain('Favorit konnte nicht gespeichert werden.'));
  expect(zeilentexte()).toEqual(['§ 433']);
  expect(hinzufuegenKnopf()).toBeDefined();

  await wische(zeile(0), -300);
  await vi.waitFor(() => expect(text()).toContain('Favorit konnte nicht entfernt werden.'));
  expect(zeilentexte()).toEqual(['§ 433']);
  await vi.waitFor(() => expect(versatz(zeile(0))).toBe('translateX(0px)'));
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);
});

it('navigiert bei Auswahl innerhalb des Gesetzes, schließt den Stapel und funktioniert wiederholt', async () => {
  await starteMitBgb('§ 1', '§ 433');
  await aktiviere('p1');
  const textansicht = finde('[aria-label="Gesetzestext"]');
  for (let durchlauf = 0; durchlauf < 2; durchlauf++) {
    await oeffneFavoriten();
    await vi.waitFor(() => expect(zeilen()).toHaveLength(2));
    await klicke(finde('[role="button"]', zeile(1)));
    expect(offeneOverlayArten(dom.host)).toEqual([]);
    await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
    // Kein Neuladen: dieselbe Textansicht bleibt eingehängt.
    expect(finde('[aria-label="Gesetzestext"]')).toBe(textansicht);
    if (durchlauf === 0) {
      await klicke(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
      expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
    }
  }
  await oeffneFavoriten();
  await vi.waitFor(() =>
    expect(finde('[role="button"]', zeile(1))?.getAttribute('aria-current')).toBe('true'),
  );
});

it('wächst mit langen Listen bis nahezu zur vollen Höhe und scrollt innen', async () => {
  const normen = Array.from({ length: 40 }, (_, i) => i + 1);
  await starten();
  for (const code of ['de-bund', 'bund'])
    io.dateien.set(
      `gesetze/BGB_${code}.xml`,
      `<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>${code}</normgeber></infos><inhalt>${normen.map((n) => `<norm id="p${n}"><bezeichnung>§ ${n}</bezeichnung><text>Text ${n}</text></norm>`).join('')}</inhalt></gesetz>`,
    );
  io.dateien.set(DATEI, favoritenXml(...normen.map((n) => `§ ${n}`)));
  await oeffneBgb();
  await oeffneFavoriten();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(40));
  expect(zeilentexte().slice(0, 3)).toEqual(['§ 1', '§ 2', '§ 3']);
  const dialog = finde('[role="dialog"]', bereitesOverlay());
  assert(dialog);
  expect(dialog.style.height).toBe('');
  expect(dialog.style.maxHeight).toContain('calc(100%');
  const liste = finde('[data-sammlung-liste]', dialog);
  expect(liste?.style.overflowY).toBe('auto');
  expect(liste?.style.minHeight).toBe('0px');
});

it('hält Abwärts-Schließgeste und waagerechte Wischaktion der Zeilen auseinander', async () => {
  await starteMitBgb('§ 1', '§ 433');
  await oeffneFavoriten();
  const dialog = finde<HTMLElement>('[role="dialog"]', bereitesOverlay());
  const ziel = zeile(0).querySelector('[role="button"]');
  assert(dialog && ziel);
  const zug = async (punkte: [number, number][]) =>
    act(async () => {
      punkte.forEach(([x, y], i) => {
        const typ = i === 0 ? 'pointerdown' : i === punkte.length - 1 ? 'pointerup' : 'pointermove';
        const event = new MouseEvent(typ, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
        });
        Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
        Object.defineProperty(event, 'timeStamp', { value: i * 400 });
        ziel.dispatchEvent(event);
      });
    });

  // Waagerecht: legt die Entfernen-Aktion frei, die Fläche bleibt an ihrem Platz.
  await zug([
    [300, 100],
    [250, 102],
    [200, 104],
    [200, 104],
  ]);
  expect(versatz(zeile(0))).not.toBe('translateX(0px)');
  expect(dialog.style.transform).toBe('');
  expect(offeneOverlayArten(dom.host)).toEqual(['favoriten']);

  // Senkrecht bei Listenanfang: die Zeile bleibt, das Teiloverlay schließt.
  await zug([
    [300, 100],
    [302, 250],
    [304, 450],
    [304, 450],
  ]);
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(await ladeFavoriten(BGB)).toEqual(['§ 1', '§ 433']);
});

it('zeigt den Favoritenstatus nach Änderung außerhalb des Overlays und bei Normwechsel', async () => {
  await starteMitBgb();
  await aktiviere('p1');
  expect(gefuellterStern()).toBeNull();
  await act(async () => {
    await hinzufuegenFavoriten(BGB, ['§ 1']);
  });
  await vi.waitFor(() => expect(gefuellterStern()).not.toBeNull());
  await aktiviere('p433');
  expect(gefuellterStern()).toBeNull();
  await aktiviere('p1');
  expect(gefuellterStern()).not.toBeNull();
});

it('entwertet einen offenen Favoritensprung bei Entfernung des Overlays', async () => {
  await starteMitBgb('§ 433');
  await aktiviere('p1');
  await oeffneFavoriten();
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  let freigeben = () => {};
  const warten = new Promise<void>((weiter) => (freigeben = weiter));
  io.vorLesen = (pfad) => (pfad.endsWith('BGB_de-bund.xml') ? warten : undefined);
  await act(async () => {
    for (const empfangen of io.listener.get('gesetze-geaendert') ?? [])
      empfangen({ payload: [BGB] });
  });
  await klicke(finde('[role="button"]', zeile(0)));
  await vi.waitFor(() => expect(text()).toContain('BGB wird geladen'));
  await klicke(finde('[aria-label="Schließen"]', bereitesOverlay()));
  expect(text()).not.toContain('BGB wird geladen');
  await act(async () => freigeben());
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
});
