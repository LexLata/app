// @vitest-environment jsdom
// Kommentar aus Auswahl und per Tastatur, mit echter Speicherung und Overlay-Steuerung.
import { markierungsformularBedienung } from '@/test/mobile/markierungsformularBedienung';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { afterEach, assert, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import {
  gibImportsperrenFrei,
  mobileAppTestumgebung,
  offeneOverlayArten,
  setzeIosMarkierungsfokusAttrappe,
  kontrollierteUhr,
  warteAufRuhendeTextansicht,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
const { dom, starten, warm } = mobileAppTestumgebung(native);
const markierungsdatei = 'markierungen/BGB_de-bund-markierungen.xml';
const auswahlTasten = { metaKey: true, shiftKey: true };

beforeEach(() => {
  initialisiereMarkierungen();
  gibImportsperrenFrei();
  document.body.append(dom.host);
  io.message.mockReset();
  window.getSelection()?.removeAllRanges();
});
afterEach(() => dom.host.remove());

const { finde, overlay, feld, tippe, druecke, schreibe, waehleText } = markierungsformularBedienung(
  () => dom.host,
  'kommentar',
);
const checkbox = () => overlay()?.querySelector<HTMLInputElement>('input[type=checkbox]');
const speichern = () =>
  [...(overlay()?.querySelectorAll('button') ?? [])].find(
    (button) => button.textContent === 'Speichern',
  );
const arten = () => offeneOverlayArten(dom.host);
async function starteGesetz() {
  await starten();
  await tippe(
    [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
      e.textContent?.startsWith('BGB'),
    ),
  );
  await vi.waitFor(() => expect(finde('[aria-label="Gesetzestext"]')).not.toBeNull());
}

it('bedient die gesetzesübergreifende Historie aus dem Menü und über die Hardwaretastatur', async () => {
  // jsdom berechnet die Lage der Normzeilen beim Scrollen nicht. Die
  // Resize-Ankerkorrektur braucht hier dieselbe Bewegung wie im Browser.
  const rechteck = HTMLElement.prototype.getBoundingClientRect;
  const geometrie = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const masse = rechteck.call(this);
      const scrollbereich =
        this.closest('[data-index]') && this.closest('[aria-label="Gesetzestext"]');
      return scrollbereich
        ? new DOMRect(masse.x, masse.y - scrollbereich.scrollTop, masse.width, masse.height)
        : masse;
    });
  onTestFinished(() => void geometrie.mockRestore());
  const historienknopf = (name: string) =>
    finde<HTMLButtonElement>(
      `[data-overlay-art="menue"]:not([data-overlay-schliessend]) button[aria-label="${name}"]`,
    );
  const rueckgaengig = () => historienknopf('Markierung rückgängig machen');
  const wiederholen = () => historienknopf('Markierung wiederholen');
  const gesetzesmenue = () => finde('.mobile-seitenleiste [aria-label="Menü"]');
  const undo = { metaKey: true };
  const hatBanner = (text: string) =>
    leseBannerStand().some((banner) => banner.art === 'erfolg' && banner.text === text);
  io.dateien.set(
    'gesetze/StGB_de-bund.xml',
    '<gesetz><infos><kurztitel>StGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Strafgesetztext</text></norm></inhalt></gesetz>',
  );
  kontrollierteUhr();
  await starteGesetz();
  await warteAufRuhendeTextansicht(dom.host);
  await tippe(gesetzesmenue());
  expect(finde('.mobile-menue')?.firstElementChild?.textContent).toBe('Markierungen');
  expect(rueckgaengig()?.disabled).toBe(true);
  expect(wiederholen()?.disabled).toBe(true);
  expect(rueckgaengig()?.parentElement).toBe(wiederholen()?.parentElement);
  expect(rueckgaengig()?.style.width).toBe('44px');
  expect(rueckgaengig()?.style.height).toBe('44px');
  await druecke('Escape');

  await tippe(finde('[data-xml-id="p433"] .gt-klapp-zeile'));
  await druecke('K', auswahlTasten);
  await schreibe('Kommentar für die Markierungshistorie');
  expect(await druecke('z', undo)).toBe(false);
  await tippe(speichern());
  await vi.waitFor(() => expect(arten()).toEqual([]));
  const gesetzestext = finde('[aria-label="Gesetzestext"]');
  assert(gesetzestext);
  await act(async () => {
    gesetzestext.scrollTop = 90;
    gesetzestext.dispatchEvent(new Event('scroll'));
  });
  expect(await druecke('z', { ...undo, isComposing: true })).toBe(false);
  expect(await druecke('z', { ...undo, repeat: true })).toBe(true);
  expect(io.dateien.get(markierungsdatei)).toContain('Kommentar für die Markierungshistorie');
  expect(await druecke('z', undo)).toBe(true);
  await vi.waitFor(() => expect(hatBanner('Markierungsänderung rückgängig gemacht')).toBe(true));
  expect(io.dateien.get(markierungsdatei)).not.toContain('Kommentar für die Markierungshistorie');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(gesetzestext);
  expect(gesetzestext.scrollTop).toBe(90);
  expect(await druecke('Z', { ...undo, shiftKey: true })).toBe(true);
  await vi.waitFor(() => expect(hatBanner('Markierungsänderung wiederholt')).toBe(true));
  expect(io.dateien.get(markierungsdatei)).toContain('Kommentar für die Markierungshistorie');

  await warm('lexlata://de-bund/stgb/1');
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Strafgesetztext'));
  const anderesGesetz = finde('[aria-label="Gesetzestext"]');
  await tippe(gesetzesmenue());
  expect(rueckgaengig()?.disabled).toBe(false);
  expect(wiederholen()?.disabled).toBe(true);
  expect(await druecke('z', undo)).toBe(false);
  await tippe(rueckgaengig());
  await vi.waitFor(() =>
    expect(hatBanner('Markierungsänderung rückgängig gemacht (BGB)')).toBe(true),
  );
  expect(arten()).toEqual([]);
  expect(io.dateien.get(markierungsdatei)).not.toContain('Kommentar für die Markierungshistorie');
  await tippe(gesetzesmenue());
  expect(rueckgaengig()?.disabled).toBe(true);
  expect(wiederholen()?.disabled).toBe(false);

  const vorher = io.invoke.getMockImplementation();
  let freigeben = () => {};
  const freigabe = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  let schreibversuche = 0;
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben' && args.relativerPfad === markierungsdatei) {
      schreibversuche++;
      await freigabe;
      throw new Error('Datei kann nicht geschrieben werden');
    }
    return vorher?.(name, args);
  });
  await tippe(wiederholen());
  await vi.waitFor(() => expect(schreibversuche).toBe(1));
  expect(rueckgaengig()?.disabled).toBe(true);
  expect(wiederholen()?.disabled).toBe(true);
  await tippe(wiederholen());
  await act(async () => freigeben());
  await vi.waitFor(() => expect(wiederholen()?.disabled).toBe(false));
  expect(schreibversuche).toBe(1);
  expect(arten()).toEqual(['menue']);
  expect(hatBanner('Markierungsänderung wiederholt (BGB)')).toBe(false);

  assert(vorher);
  const erfolgreicheFreigabe = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben' && args.relativerPfad === markierungsdatei) {
      schreibversuche++;
      await erfolgreicheFreigabe;
    }
    return vorher(name, args);
  });
  await act(async () => alleBannerSchliessen());
  await tippe(wiederholen());
  await vi.waitFor(() => expect(schreibversuche).toBe(2));
  expect(finde('[aria-label="Gesetzestext"]')).toBe(anderesGesetz);
  await warm('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Anfang de-bund'));
  expect(arten()).toEqual([]);
  await tippe(gesetzesmenue());
  await act(async () => freigeben());
  await vi.waitFor(() => expect(hatBanner('Markierungsänderung wiederholt')).toBe(true));
  expect(hatBanner('Markierungsänderung wiederholt (BGB)')).toBe(false);
  expect(arten()).toEqual(['menue']);
  expect(io.dateien.get(markierungsdatei)).toContain('Kommentar für die Markierungshistorie');
});

it('übernimmt den Bezug aus der Auswahlleiste, speichert einmal und öffnet den bestehenden Kommentar per Tap', async () => {
  kontrollierteUhr();
  const fokusAufruf = await setzeIosMarkierungsfokusAttrappe();
  localStorage.setItem('lexlata.mobile.tastaturModus', 'system');
  await starteGesetz();
  await warteAufRuhendeTextansicht(dom.host);
  const gesetzestext = finde('[aria-label="Gesetzestext"]');
  assert(gesetzestext);
  gesetzestext.scrollTop = 90;
  await waehleText();
  await vi.waitFor(() => expect(finde('[title="Kommentar hinzufügen"]')).not.toBeNull());
  await tippe(finde('[title="Kommentar hinzufügen"]'));
  expect(arten()).toEqual(['kommentar']);
  expect(checkbox()?.checked).toBe(true);
  expect(overlay()?.textContent).toContain('Anfang');
  expect(fokusAufruf).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(feld());
  expect(feld()?.inputMode).not.toBe('none');
  expect(feld()?.getAttribute('spellcheck')).toBe('true');
  expect(feld()?.getAttribute('autocorrect')).toBe('on');
  expect(feld()?.getAttribute('autocapitalize')).toBe('sentences');
  expect(await druecke('Enter')).toBe(false);
  await schreibe('Zeile eins\nZeile zwei');
  expect(await druecke('Enter', { metaKey: true })).toBe(false);
  expect(io.dateien.has(markierungsdatei)).toBe(false);
  await tippe(speichern());
  await vi.waitFor(() => expect(arten()).toEqual([]));
  const gespeichert = io.dateien.get(markierungsdatei);
  expect(gespeichert).toContain('Zeile eins\nZeile zwei');
  expect(gespeichert?.match(/<kommentar\b/g)).toHaveLength(1);
  expect(gespeichert).toContain('Anfang');
  expect(finde('[aria-label="Gesetzestext"]')).toBe(gesetzestext);
  expect(gesetzestext.scrollTop).toBe(90);
  expect(finde('[data-auswahlleiste]')).toBeNull();

  const kommentarSymbol = () =>
    [...gesetzestext.querySelectorAll<HTMLElement>('[data-anzeigeanhang]')].find(
      (e) => e.textContent === 'ⓘ',
    );
  await vi.waitFor(() => expect(kommentarSymbol()).toBeDefined());
  await tippe(kommentarSymbol());
  expect(fokusAufruf).toHaveBeenCalledOnce();
  expect(feld()?.value).toBe('Zeile eins\nZeile zwei');
  expect(document.activeElement).not.toBe(feld());
  await tippe(overlay()?.querySelector('[aria-label="Zurück"]'));
  expect(arten()).toEqual([]);
  expect(io.message).not.toHaveBeenCalled();

  await tippe(kommentarSymbol());
  await schreibe('Überarbeiteter Kommentar');
  await tippe(speichern());
  await vi.waitFor(() => expect(arten()).toEqual([]));
  const bearbeitet = io.dateien.get(markierungsdatei);
  expect(bearbeitet?.match(/<kommentar\b/g)).toHaveLength(1);
  expect(bearbeitet).toContain('Überarbeiteter Kommentar');
  expect(bearbeitet).toContain('Anfang');
  expect(bearbeitet).not.toContain('Zeile eins');
  expect(gesetzestext.scrollTop).toBe(90);
});

it('verwendet die gemeinsame Rückfrage für Esc und Zurück und speichert aus der Rückfrage', async () => {
  await starteGesetz();
  await tippe(finde('[data-xml-id="p433"] .gt-klapp-zeile'));
  await druecke('K', auswahlTasten);
  expect(arten()).toEqual(['kommentar']);
  expect(checkbox()).toBeNull();
  await schreibe('Pauschaler Kommentar');
  io.message.mockResolvedValueOnce('Abbrechen');
  await druecke('Escape');
  expect(arten()).toEqual(['kommentar']);
  expect(feld()?.value).toBe('Pauschaler Kommentar');
  io.message.mockResolvedValueOnce('Speichern');
  await tippe(overlay()?.querySelector('[aria-label="Zurück"]'));
  await vi.waitFor(() => expect(arten()).toEqual([]));
  expect(io.message).toHaveBeenCalledTimes(2);
  const gespeichert = io.dateien.get(markierungsdatei);
  expect(gespeichert?.match(/<kommentar\b/g)).toHaveLength(1);
  expect(gespeichert).toContain('Pauschaler Kommentar');
  expect(gespeichert).not.toContain('bezugstext');
});

it('speichert einen bestätigten Kommentar einmal und folgt nur dem jüngeren Tiefenlink', async () => {
  io.dateien.set(
    'gesetze/StGB_de-bund.xml',
    '<gesetz><infos><kurztitel>StGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Strafgesetztext</text></norm></inhalt></gesetz>',
  );
  await starten('lexlata://de-bund/bgb/433');
  await druecke('K', auswahlTasten);
  await schreibe('Kommentar vor dem Zielwechsel');

  const bisher = io.invoke.getMockImplementation();
  assert(bisher);
  const schreibfreigabe = ausstehendesPromise<void>();
  const schreibaufrufe = () =>
    io.invoke.mock.calls.filter(
      ([befehl, argumente]) =>
        befehl === 'atomar_datei_schreiben' && argumente.relativerPfad === markierungsdatei,
    );
  io.invoke.mockImplementation(async (befehl, argumente) => {
    if (befehl === 'atomar_datei_schreiben' && argumente.relativerPfad === markierungsdatei)
      await schreibfreigabe.promise;
    return bisher(befehl, argumente);
  });

  try {
    io.message.mockResolvedValueOnce('Speichern');
    await warm('lexlata://de-bund/stgb/1');
    await vi.waitFor(() => expect(schreibaufrufe()).toHaveLength(1));
    await warm('lexlata://de-bund/bgb/1');
    expect(arten()).toEqual(['kommentar']);
    expect(io.dateien.has(markierungsdatei)).toBe(false);
    await act(async () => schreibfreigabe.resolve());

    const aktiveNorm = (xmlId: string) =>
      finde(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`);
    await vi.waitFor(() => {
      expect(arten()).toEqual([]);
      expect(aktiveNorm('p1')).not.toBeNull();
    });
    expect(finde('[aria-label="Gesetzestext"]')?.textContent).toContain('Anfang de-bund');
    expect(io.message).toHaveBeenCalledOnce();
    expect(schreibaufrufe()).toHaveLength(1);
    const gespeichert = io.dateien.get(markierungsdatei);
    expect(gespeichert?.match(/<kommentar\b/g)).toHaveLength(1);
    expect(gespeichert).toContain('Kommentar vor dem Zielwechsel');

    await tippe(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
    await vi.waitFor(() => expect(aktiveNorm('p433')).not.toBeNull());

    const menue = () => finde('.mobile-seitenleiste [aria-label="Menü"]');
    const rueckgaengig = () =>
      finde<HTMLButtonElement>(
        '[data-overlay-art="menue"]:not([data-overlay-schliessend]) button[aria-label="Markierung rückgängig machen"]',
      );
    await tippe(menue());
    expect(rueckgaengig()?.disabled).toBe(false);
    await tippe(rueckgaengig());
    await vi.waitFor(() => expect(arten()).toEqual([]));
    expect(io.dateien.get(markierungsdatei)).not.toContain('Kommentar vor dem Zielwechsel');
    await tippe(menue());
    expect(rueckgaengig()?.disabled).toBe(true);
  } finally {
    schreibfreigabe.resolve();
    io.invoke.mockImplementation(bisher);
  }
});

it('beachtet markierte Textstellen und sperrt das Kürzel unter einer fremden Overlay-Ebene', async () => {
  await starteGesetz();
  await waehleText();
  await druecke('K', auswahlTasten);
  expect(arten()).toEqual(['kommentar']);
  expect(checkbox()?.checked).toBe(true);
  await schreibe('Verworfener Kommentar');
  io.message.mockResolvedValueOnce('Verwerfen');
  await druecke('Escape');
  expect(arten()).toEqual([]);
  expect(io.dateien.has(markierungsdatei)).toBe(false);

  await tippe(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  expect(await druecke('K', auswahlTasten)).toBe(false);
  expect(arten()).toEqual(['menue']);
});

it('behält nach blockierter Speicherung den Entwurf für einen erneuten Versuch', async () => {
  await starteGesetz();
  await tippe(finde('[data-xml-id="p433"] .gt-klapp-zeile'));
  await druecke('K', auswahlTasten);
  await schreibe('Kommentar nach Dateifehler');
  const vorher = io.invoke.getMockImplementation();
  let freigeben = () => {};
  const freigabe = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  let blockiert = false;
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben' && args.relativerPfad === markierungsdatei) {
      blockiert = true;
      await freigabe;
      throw new Error('Datei kann nicht geschrieben werden');
    }
    return vorher?.(name, args);
  });

  await tippe(speichern());
  await vi.waitFor(() => expect(blockiert).toBe(true));
  expect(speichern()?.disabled).toBe(true);
  await tippe(overlay()?.querySelector('[aria-label="Zurück"]'));
  expect(arten()).toEqual(['kommentar']);
  expect(io.message).not.toHaveBeenCalled();
  await act(async () => freigeben());
  await vi.waitFor(() => expect(speichern()?.disabled).toBe(false));
  expect(feld()?.value).toBe('Kommentar nach Dateifehler');
  expect(io.dateien.has(markierungsdatei)).toBe(false);

  assert(vorher);
  io.invoke.mockImplementation(vorher);
  await tippe(speichern());
  await vi.waitFor(() => expect(arten()).toEqual([]));
  expect(io.dateien.get(markierungsdatei)?.match(/<kommentar\b/g)).toHaveLength(1);
});

it('legt bei einer gerade kollabierten Auswahl keinen pauschalen Kommentar an', async () => {
  await starteGesetz();
  await tippe(finde('[data-xml-id="p433"] .gt-klapp-zeile'));
  await waehleText();
  await vi.waitFor(() => expect(finde('[title="Kommentar hinzufügen"]')).not.toBeNull());
  // Die native Auswahl kann bereits kollabiert sein, bevor das DOM-Ereignis eintrifft.
  await act(async () => {
    window.getSelection()?.removeAllRanges();
    const event = new KeyboardEvent('keydown', {
      key: 'K',
      bubbles: true,
      cancelable: true,
      ...auswahlTasten,
    });
    (document.activeElement ?? document.body).dispatchEvent(event);
  });
  expect(arten()).toEqual([]);
  expect(io.dateien.has(markierungsdatei)).toBe(false);
});

it('bearbeitet die native Auswahl im mehrzeiligen Kommentar und wahrt IME und Grapheme', async () => {
  const fokusAufruf = await setzeIosMarkierungsfokusAttrappe();
  localStorage.setItem('lexlata.mobile.tastaturModus', 'lexlata');
  await starteGesetz();
  await tippe(finde('[data-xml-id="p433"] .gt-klapp-zeile'));
  await druecke('K', auswahlTasten);
  const eingabe = feld();
  assert(eingabe);
  expect(fokusAufruf).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(eingabe);
  expect(eingabe.inputMode).toBe('none');
  expect(eingabe.readOnly).toBe(false);

  const familie = '👩‍👩‍👧‍👦';
  await schreibe(`eins\n${familie}zwei\ndrei`);
  const tastaturTaste = async (label: string) => {
    const taste = [...(overlay()?.querySelectorAll('button[data-lexlata-taste]') ?? [])].find(
      (el) => (el.getAttribute('aria-label') ?? el.textContent) === label,
    );
    assert(taste);
    await act(async () => {
      for (const typ of ['pointerdown', 'pointerup'])
        taste.dispatchEvent(
          new PointerEvent(typ, { bubbles: true, cancelable: true, pointerId: 1 }),
        );
    });
  };
  eingabe.setSelectionRange(5 + familie.length, 5 + familie.length);
  await tastaturTaste('⌫');
  expect(eingabe.value).toBe('eins\nzwei\ndrei');
  expect(eingabe.selectionStart).toBe(5);

  eingabe.setSelectionRange(5, 9);
  await tastaturTaste('Zeilenumbruch');
  expect(eingabe.value).toBe('eins\n\n\ndrei');
  expect(eingabe.selectionStart).toBe(6);
  expect(eingabe.selectionEnd).toBe(6);
  expect(await druecke('Enter')).toBe(false);
  await act(async () =>
    eingabe.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })),
  );
  await tastaturTaste('Zeilenumbruch');
  expect(eingabe.value).toBe('eins\n\n\ndrei');
  await act(async () =>
    eingabe.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })),
  );
  await tastaturTaste('Zeilenumbruch');
  expect(eingabe.value).toBe('eins\n\n\n\ndrei');
  expect(io.dateien.has(markierungsdatei)).toBe(false);
  await tippe(speichern());
  await vi.waitFor(() => expect(arten()).toEqual([]));
  expect(io.dateien.get(markierungsdatei)).toContain('eins\n\n\n\ndrei');
});
