// @vitest-environment jsdom
// MobileApp.tastatur.integration.test.tsx
// Echte Mobile-Wurzel (Plan Mobile 1, Phase 1d): Hardwaretastatur-Kürzel nur in
// der aktiven Ebene bzw. unüberdeckten Textansicht (Esc, Cmd/Strg+O, vorbelegte
// Ziffer/§, Favoriten-Umschalten), Wiederholung, IME, Eingabefelder, keine
// positionsbezogenen Kürzel; Autofokus und geräteabhängige Tastatur bei Öffnen
// als Hauptansicht und Overlay, Hardwareeingabe trotz readOnly, Rückkehr zur
// unveränderten unteren Ebene.
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  setzeNativeGeraeteklasse,
  tippe,
} from '@/test/mobile/mobileAppTestumgebung';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { ladeFavoriten } from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';

// Native Grenzen: Pfade und Tiefenlinks; Persistenz über die native Attrappe.
vi.mock('@tauri-apps/api/path', () => ({
  resolveResource: async (pfad: string) => pfad,
  join: async (...teile: string[]) => teile.join('/'),
}));
const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten } = mobileAppTestumgebung(native);
const BGB = { kurztitel: 'BGB', normgeber: 'de-bund' } as const;

const breiteVorher = window.innerWidth;
beforeEach(() => void document.body.appendChild(dom.host));
afterEach(() => {
  dom.host.remove();
  window.innerWidth = breiteVorher;
});
const arten = () => offeneOverlayArten(dom.host);
const suchfeld = (bereich = '[data-overlay-art="suche"]:not([data-overlay-schliessend])') =>
  dom.host.querySelector<HTMLInputElement>(`${bereich} input`);

/** Sendet eine Taste an das fokussierte Element; liefert, ob sie beansprucht wurde. */
async function druecke(key: string, optionen: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...optionen,
  });
  // Synchron wie ein diskretes Browserereignis: Aktualisierungen werden vor
  // weiteren Aufgaben (z. B. select-Ereignissen) übernommen.
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event));
  await act(async () => {});
  return event.defaultPrevented;
}
async function tippeAn(selektor: string) {
  const el = dom.host.querySelector<HTMLElement>(selektor);
  assert(el);
  await act(async () => el.click());
}
async function starteTextansicht() {
  await starten();
  const zeile = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith('BGB'),
  );
  assert(zeile);
  await act(async () => zeile.click());
  await vi.waitFor(() =>
    expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).not.toBeNull(),
  );
  await tippeAn('[data-xml-id="p433"] .gt-klapp-zeile');
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
}

it('Esc schließt genau die oberste Ebene, nur einmal je Tastendruck und nie die Hauptansicht', async () => {
  await starteTextansicht();
  expect(await druecke('Escape')).toBe(false);

  await tippeAn('.mobile-seitenleiste [aria-label="Menü"]');
  expect(arten()).toEqual(['menue']);
  expect(await druecke('o', { metaKey: true })).toBe(false);
  expect(await druecke('Escape', { repeat: true })).toBe(true);
  expect(arten()).toEqual(['menue']);
  expect(await druecke('Escape', { isComposing: true })).toBe(false);
  expect(arten()).toEqual(['menue']);
  expect(await druecke('Escape')).toBe(true);
  expect(arten()).toEqual([]);
  expect(await druecke('Escape')).toBe(false);
  expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).not.toBeNull();
});

it('Cmd/Strg+O und Ziffer/§ öffnen aus der unüberdeckten Textansicht genau ein Suchoverlay', async () => {
  await starteTextansicht();
  expect(await druecke('o', { metaKey: true })).toBe(true);
  expect(arten()).toEqual(['suche']);
  await vi.waitFor(() => expect(document.activeElement).toBe(suchfeld()));
  expect(suchfeld()?.value).toBe('');
  // Überdeckt: kein zweites Overlay und keine Vorbelegung über die Eingabe hinaus.
  expect(await druecke('4')).toBe(false);
  expect(arten()).toEqual(['suche']);
  // Erneutes Cmd+O im wirksamen Normmodus schließt das Suchoverlay (wie Desktop).
  expect(await druecke('o', { metaKey: true })).toBe(true);
  await vi.waitFor(() => expect(arten()).toEqual([]));

  expect(await druecke('4')).toBe(true);
  expect(arten()).toEqual(['suche']);
  // Sofort fokussiert, Cursor hinter dem vorbelegten Zeichen.
  expect(document.activeElement).toBe(suchfeld());
  expect(suchfeld()?.value).toBe('4');
  expect(suchfeld()?.selectionStart).toBe(1);
  expect(await druecke('Escape')).toBe(true);

  expect(await druecke('§')).toBe(true);
  expect(suchfeld()?.value).toBe('§');
  expect(await druecke('Escape')).toBe(true);

  // Gehaltene Taste und IME-Komposition lösen nichts aus.
  expect(await druecke('5', { repeat: true })).toBe(true);
  expect(await druecke('5', { isComposing: true })).toBe(false);
  expect(arten()).toEqual([]);
});

it('kennt auf Mobile keine positionsbezogenen Sammlungs- oder Desktop-Kürzel', async () => {
  await starteTextansicht();
  for (const [key, optionen] of [
    ['a', {}],
    ['A', { shiftKey: true }],
    ['å', { altKey: true, code: 'KeyA' }],
    ['¡', { altKey: true, code: 'Digit1' }],
    ['1', { metaKey: true }],
    ['t', { metaKey: true }],
    ['w', { metaKey: true }],
  ] as const)
    expect(await druecke(key, optionen)).toBe(false);
  expect(arten()).toEqual([]);
});

it('Ziffern aus dem Suchfeld der Suchansicht als Hauptansicht bleiben Eingabe', async () => {
  await starten();
  const feld = suchfeld('[data-mobile-hauptansicht]');
  assert(feld);
  await vi.waitFor(() => expect(document.activeElement).toBe(feld));
  expect(await druecke('4')).toBe(false);
  expect(await druecke('o', { metaKey: true })).toBe(false);
  expect(arten()).toEqual([]);
});

it('schaltet den Favoriten der aktiven Norm um, auch im Favoriten-Overlay, nie doppelt und nicht überdeckt', async () => {
  await starteTextansicht();
  const kuerzel = { metaKey: true, shiftKey: true };
  expect(await druecke('D', kuerzel)).toBe(true);
  // Wiederholung während des Speicherns: beansprucht, keine zweite Umschaltung.
  expect(await druecke('D', { ...kuerzel, repeat: true })).toBe(true);
  await vi.waitFor(async () => expect(await ladeFavoriten(BGB)).toEqual(['§ 433']));

  await tippeAn('[aria-label="Favoriten"]');
  await vi.waitFor(() =>
    expect(dom.host.querySelectorAll('[data-sammlungszeile]')).toHaveLength(1),
  );
  expect(await druecke('D', kuerzel)).toBe(true);
  await vi.waitFor(() =>
    expect(dom.host.querySelectorAll('[data-sammlungszeile]')).toHaveLength(0),
  );
  expect(arten()).toEqual(['favoriten']);
  expect(await ladeFavoriten(BGB)).toEqual([]);
  expect(await druecke('Escape')).toBe(true);

  // Überdeckt durch das Menü: kein Umschalten.
  await tippeAn('.mobile-seitenleiste [aria-label="Menü"]');
  expect(await druecke('D', kuerzel)).toBe(false);
  expect(await ladeFavoriten(BGB)).toEqual([]);
});

it('Favoriten-Umschalten ohne Gesetzestextansicht wird nicht beansprucht', async () => {
  await starten();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  expect(await druecke('D', { metaKey: true, shiftKey: true })).toBe(false);
  expect(io.dateien.has('favoriten/BGB_de-bund-favoriten.xml')).toBe(false);
});

it('zeigt auf einem Handy auch bei breitem Viewport die LexLata-Tastatur im fokussierten Suchfeld und nimmt Hardwareeingaben an', async () => {
  setzeNativeGeraeteklasse('handy');
  window.innerWidth = 820;
  await starteTextansicht();
  await vi.waitFor(async () => {
    await act(async () => {});
    const textbereich = dom.host.querySelector<HTMLElement>('[aria-label="Gesetzestext"]');
    expect(textbereich?.style.visibility).toBe('visible');
  });
  const vorher = dom.host.querySelector('[data-mobile-hauptansicht]')?.innerHTML;
  expect(await druecke('§')).toBe(true);
  const feld = suchfeld();
  assert(feld);
  expect(feld.readOnly).toBe(true);
  await vi.waitFor(() =>
    expect(
      dom.host.querySelector('[data-overlay-art="suche"] .lexlata-tastatur-taste'),
    ).not.toBeNull(),
  );
  // Nur die Tastatur der aktiven Ebene ist sichtbar.
  expect(dom.host.querySelectorAll('.lexlata-tastatur-taste').length).toBeGreaterThan(0);
  expect(dom.host.querySelector('[data-mobile-hauptansicht] .lexlata-tastatur-taste')).toBeNull();

  for (const key of [' ', '4', '3', '3']) {
    expect(await druecke(key)).toBe(true);
  }
  expect(feld.value).toBe('§ 433');
  expect(await druecke('Backspace')).toBe(true);
  expect(feld.value).toBe('§ 43');
  expect(await druecke('v', { metaKey: true })).toBe(false);
  expect(await druecke('x', { isComposing: true })).toBe(false);
  expect(feld.value).toBe('§ 43');

  // Rückkehr zur unveränderten Textansicht.
  expect(await druecke('Escape')).toBe(true);
  expect(arten()).toEqual([]);
  expect(dom.host.querySelector('[data-mobile-hauptansicht]')?.innerHTML).toBe(vorher);
  expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433');
});

it('Hardware-Enter löst bei LexLata-Tastatur genau die Aktion der Fertig-Taste aus', async () => {
  setzeNativeGeraeteklasse('handy');
  await starteTextansicht();
  await tippeAn('[data-xml-id="p1"] .gt-klapp-zeile');
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).not.toBe('§ 433'));
  expect(await druecke('§')).toBe(true);
  for (const key of [' ', '4', '3', '3']) await druecke(key);
  expect(suchfeld()?.value).toBe('§ 433');
  // Komposition und gehaltenes Enter lösen nichts aus.
  expect(await druecke('Enter', { isComposing: true })).toBe(false);
  expect(await druecke('Enter', { repeat: true })).toBe(true);
  expect(arten()).toEqual(['suche']);
  expect(await druecke('Enter')).toBe(true);
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
  await vi.waitFor(() => expect(arten()).toEqual([]));
});

it.each([
  ['tablet', false],
  [null, false],
  ['unbekannter Wert', false],
  [null, true],
])('verwendet bei Geräteklasse %s (Fehler: %s) die Systemtastatur', async (klasse, fehler) => {
  setzeNativeGeraeteklasse(klasse, fehler);
  window.innerWidth = 390;
  await starten();
  const feld = suchfeld('[data-mobile-hauptansicht]');
  assert(feld);
  await vi.waitFor(() => expect(document.activeElement).toBe(feld));
  expect(feld.readOnly).toBe(false);
  expect(dom.host.querySelector('.lexlata-tastatur-taste')).toBeNull();

  await act(async () => {
    window.innerWidth = 820;
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('orientationchange'));
  });
  expect(feld.readOnly).toBe(false);
  expect(
    io.invoke.mock.calls.filter(([name]) => name === 'mobile_geraeteklasse_lesen'),
  ).toHaveLength(1);
  expect(localStorage.getItem('lexlata.mobile.tastaturModus')).toBeNull();
});

it.each([
  ['tablet', 'lexlata', true],
  ['handy', 'system', false],
  ['handy', 'ungültig', true],
])('wertet die gespeicherte Auswahl %s / %s aus', async (klasse, gespeichert, lexLata) => {
  setzeNativeGeraeteklasse(klasse);
  localStorage.setItem('lexlata.mobile.tastaturModus', gespeichert);
  await starten();
  const feld = suchfeld('[data-mobile-hauptansicht]');
  assert(feld);
  await vi.waitFor(() => expect(document.activeElement).toBe(feld));
  expect(feld.readOnly).toBe(lexLata);
  expect(localStorage.getItem('lexlata.mobile.tastaturModus')).toBe(gespeichert);
});

it('verwendet ohne Segmenter die Systemtastatur und behält die gespeicherte Wahl', async () => {
  const segmenter = Object.getOwnPropertyDescriptor(Intl, 'Segmenter');
  Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: undefined });
  try {
    setzeNativeGeraeteklasse('handy');
    localStorage.setItem('lexlata.mobile.tastaturModus', 'lexlata');
    await starten();
    const feld = suchfeld('[data-mobile-hauptansicht]');
    assert(feld);
    await vi.waitFor(() => expect(document.activeElement).toBe(feld));
    expect(feld.readOnly).toBe(false);
    expect(dom.host.querySelector('.lexlata-tastatur-taste')).toBeNull();
    expect(localStorage.getItem('lexlata.mobile.tastaturModus')).toBe('lexlata');
  } finally {
    if (segmenter) Object.defineProperty(Intl, 'Segmenter', segmenter);
  }
});

it('öffnet in beiden Öffnen-Ansichten den markierten sichtbaren Treffer einmal per Enter', async () => {
  await starten();
  const feld = suchfeld('[data-mobile-hauptansicht]');
  assert(feld);
  await vi.waitFor(() => expect(document.activeElement).toBe(feld));
  await tippe(feld, 'xohnetreffer');
  expect(dom.host.querySelector('[data-idx]')).toBeNull();
  expect(await druecke('ArrowDown')).toBe(false);
  expect(await druecke('Enter')).toBe(false);
  expect(suchfeld('[data-mobile-hauptansicht]')).toBe(feld);
  await tippe(feld, 'BGB');
  expect(await druecke('ArrowDown')).toBe(true);
  expect(await druecke('Enter')).toBe(true);
  await vi.waitFor(() =>
    expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).not.toBeNull(),
  );

  expect(await druecke('4')).toBe(true);
  const overlayFeld = suchfeld();
  assert(overlayFeld);
  expect(overlayFeld.value).toBe('4');
  await tippe(overlayFeld, '433 BGB');
  expect(await druecke('ArrowDown')).toBe(true);
  expect(await druecke('Enter', { repeat: true })).toBe(true);
  expect(arten()).toEqual(['suche']);
  expect(await druecke('Enter')).toBe(true);
  await vi.waitFor(() => expect(arten()).toEqual([]));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
});

it.each([
  ['system', false],
  ['normeingaben', false],
  ['lexlata', true],
])(
  'wendet %s auf die Volltextsuche an und blendet beim tatsächlichen Listenscrollen aus',
  async (modus, lexLata) => {
    localStorage.setItem('lexlata.mobile.tastaturModus', modus);
    await starteTextansicht();
    expect(await druecke('f', { metaKey: true })).toBe(true);
    const bereich = '[data-overlay-art="suche"]:not([data-overlay-schliessend])';
    const feld = suchfeld(bereich);
    assert(feld);
    const tastatur = () => dom.host.querySelector(`${bereich} .lexlata-tastatur-taste`);
    const cursor = () => dom.host.querySelector(`${bereich} .custom-cursor`);
    await vi.waitFor(() => expect(document.activeElement).toBe(feld));
    expect(feld.readOnly).toBe(lexLata);
    expect(Boolean(tastatur())).toBe(lexLata);
    expect(Boolean(cursor())).toBe(lexLata);
    if (lexLata) {
      for (const zeichen of 'Anfang') expect(await druecke(zeichen)).toBe(true);
    } else {
      await tippe(feld, 'Anfang');
    }
    expect(feld.value).toBe('Anfang');
    const liste = dom.host.querySelector<HTMLElement>(`${bereich} .mobile-suchtreffer-scroll`);
    assert(liste);
    await act(async () => {
      liste.scrollTop = 10;
      liste.dispatchEvent(new Event('scroll'));
    });
    expect(document.activeElement).toBe(feld);
    await act(async () => {
      liste.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 15 }));
      liste.scrollTop = 25;
      liste.dispatchEvent(new Event('scroll'));
    });
    expect(document.activeElement).not.toBe(feld);
    expect(tastatur()).toBeNull();
    expect(feld.value).toBe('Anfang');
    await act(async () => feld.focus());
    expect(Boolean(tastatur())).toBe(lexLata);
    expect(feld.value).toBe('Anfang');
  },
);

it('übernimmt beim Moduswechsel im fokussierten Suchfeld die native Cursorposition', async () => {
  await starten();
  const feld = suchfeld('[data-mobile-hauptansicht]');
  assert(feld);
  await vi.waitFor(() => expect(document.activeElement).toBe(feld));
  await tippe(feld, 'ABC');
  feld.setSelectionRange(1, 1);
  await act(async () =>
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'lexlata.mobile.tastaturModus',
        newValue: 'lexlata',
      }),
    ),
  );
  expect(document.activeElement).toBe(feld);
  expect(feld.selectionStart).toBe(1);
  expect(await druecke('X')).toBe(true);
  expect(feld.value).toBe('AXBC');
  expect(feld.selectionStart).toBe(2);
});
