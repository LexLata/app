// @vitest-environment jsdom
// Mobile Volltextsuche mit echten Such-, Overlay- und Navigationsabläufen.
import { mobileIosStartAttrappe } from '@/test/mobile/mobileIosStartAttrappe';
import { act } from 'react';
import { europaRessourceFixture } from '@/test/import/europaImportFixtures';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  tippe,
} from '@/test/mobile/mobileAppTestumgebung';

const { dom, starten } = mobileAppTestumgebung(mobileIosStartAttrappe);

const sucheSelektor = '[data-overlay-art="suche"]:not([inert])';
const suche = () =>
  dom.host.querySelector(sucheSelektor) ?? dom.host.querySelector('[data-mobile-hauptansicht]');
const eingabe = () => {
  const feld = suche()?.querySelector('input[aria-label="Suchtext"]');
  assert(feld instanceof HTMLInputElement);
  return feld;
};
const modus = () =>
  suche()?.querySelector<HTMLButtonElement>('[role="group"] button:not([aria-pressed])');
const zeilen = () => [...(suche()?.querySelectorAll<HTMLElement>('[data-idx]') ?? [])];
const text = (e?: Element | null) => e?.textContent?.replaceAll(' ', ' ') ?? '';
async function klicke(element?: Element | null) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
async function drueckeFertig(bereich?: Element | null) {
  const knopf = [...(bereich?.querySelectorAll('[data-lexlata-taste]') ?? [])].find(
    (element) => text(element) === 'Fertig',
  );
  assert(knopf);
  await act(async () => {
    for (const typ of ['pointerdown', 'pointerup'])
      knopf.dispatchEvent(new PointerEvent(typ, { bubbles: true, cancelable: true, pointerId: 1 }));
  });
}
async function taste(key: string, optionen: KeyboardEventInit = {}, ziel = document.activeElement) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...optionen });
  await act(async () => (ziel ?? document.body).dispatchEvent(event));
  return event.defaultPrevented;
}
// Volltextsuche über die Modusleiste der vorhandenen Suche (das Menü bietet sie nicht mehr an).
async function volltextmodus(bereich: ParentNode) {
  const knopf = [...bereich.querySelectorAll('[role="group"] button')].find(
    (k) => text(k) === 'Volltextsuche',
  );
  await klicke(knopf);
}
function legeAnderesGesetzAn(normXML: string, kurztitel = 'TEST') {
  io.dateien.set(
    `gesetze/${kurztitel}_de-bund.xml`,
    `<gesetz><infos><kurztitel>${kurztitel}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt>${normXML}</inhalt></gesetz>`,
  );
}
const norm = (nummer: number, titel: string, normtext: string) =>
  `<norm id="test${nummer}"><bezeichnung>§ ${nummer}</bezeichnung><titel>${titel}</titel><text>${normtext}</text></norm>`;
const textansicht = () => dom.host.querySelector('[aria-label="Gesetzestext"]');

afterEach(() => dom.host.remove());

it('öffnet aus der Suchansicht als Hauptansicht mit festem Kopf, Gesamtbestand und Systemtastatur', async () => {
  document.body.append(dom.host);
  legeAnderesGesetzAn(norm(1, 'Eigenständiger Normtitel', 'Fundstelle nach dem Titel'));
  await starten();
  const haupt = dom.host.querySelector('[data-mobile-hauptansicht]');
  assert(haupt);
  await volltextmodus(haupt);
  // Moduswechsel in der Hauptansicht öffnet keine Ebene.
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(document.activeElement).toBe(eingabe());
  expect(modus()).toBeNull();
  expect(zeilen()).toHaveLength(0);
  expect(await taste('Enter')).toBe(false);
  await tippe(eingabe(), 'NORMTITEL Fundstelle');
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  expect(text(zeilen()[0])).toContain('§ 1TESTEigenständiger Normtitel');
  expect(zeilen()[0]?.querySelector('[style*="-webkit-line-clamp: 3"]')).toBeTruthy();

  const liste = suche()?.querySelector<HTMLElement>('.mobile-suchtreffer-scroll');
  assert(liste);
  await act(async () => {
    liste.scrollTop = 5;
    liste.dispatchEvent(new Event('scroll'));
  });
  expect(document.activeElement).toBe(eingabe());
  await act(async () => {
    liste.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 30 }));
    liste.scrollTop = 35;
    liste.dispatchEvent(new Event('scroll'));
  });
  expect(document.activeElement).toBe(document.body);
  expect(eingabe().value).toBe('NORMTITEL Fundstelle');
  await act(async () => eingabe().focus());
  expect(document.activeElement).toBe(eingabe());
});

it('wechselt den Suchbereich per Schaltfläche und Kürzel und navigiert aus dem verschachtelten Stapel', async () => {
  document.body.append(dom.host);
  legeAnderesGesetzAn(norm(1, 'Eigenständiger Normtitel', 'Sonstiger Zieleintrag'));
  await holePlattform();
  await starten('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(textansicht()).toBeTruthy());
  const gelesen: string[] = [];
  io.vorLesen = (pfad) => {
    if (pfad.endsWith('TEST_de-bund.xml')) gelesen.push(pfad);
    return undefined;
  };
  await klicke(dom.host.querySelector('[aria-label="Gesetz oder Norm öffnen"]'));
  const oeffnen = dom.host.querySelector<HTMLElement>(sucheSelektor);
  assert(oeffnen);
  const id = oeffnen.dataset.overlayId;
  const oeffnenEingabe = oeffnen.querySelector('input');
  assert(oeffnenEingabe);
  await tippe(oeffnenEingabe, '§ 433');
  await volltextmodus(oeffnen);
  expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
  expect(dom.host.querySelector<HTMLElement>(sucheSelektor)?.dataset.overlayId).toBe(id);
  expect(text(modus())).toBe('Alle Gesetze');
  await tippe(eingabe(), 'ZIEL');
  expect(zeilen().map(text)).toEqual(['§ 433BGB§ 433 Ziel de-bund']);
  expect(gelesen).toHaveLength(0);
  await klicke(modus());
  expect(text(modus())).toBe('Nur BGB');
  await vi.waitFor(() => expect(zeilen().some((zeile) => text(zeile).includes('TEST'))).toBe(true));
  expect(gelesen).toHaveLength(1);
  expect(await taste('f', { metaKey: true })).toBe(true);
  expect(text(modus())).toBe('Alle Gesetze');
  expect(eingabe().value).toBe('ZIEL');
  await klicke(modus());
  await tippe(eingabe(), 'Zieleintrag');
  await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
  expect(await taste('Enter', { isComposing: true })).toBe(false);
  expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
  expect(await taste('Enter')).toBe(true);
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  expect(text(textansicht())).toContain('Sonstiger Zieleintrag');
  await klicke(dom.host.querySelector('.mobile-seitenleiste [aria-label="Zurück"]'));
  await vi.waitFor(() => expect(text(textansicht())).toContain('Anfang de-bund'));
  await klicke(dom.host.querySelector('.mobile-seitenleiste [aria-label="Vorwärts"]'));
  await vi.waitFor(() => expect(text(textansicht())).toContain('Sonstiger Zieleintrag'));
});

it('begrenzt auch die Hardwareauswahl auf die 200 sichtbaren Normen', async () => {
  document.body.append(dom.host);
  legeAnderesGesetzAn(
    Array.from({ length: 199 }, (_, i) => norm(i + 1, '', 'Gemeinsam')).join(''),
    'AA',
  );
  legeAnderesGesetzAn(norm(200, '', 'Gemeinsam') + norm(201, '', 'Gemeinsam'));
  await holePlattform();
  await starten();
  expect(await taste('f', { metaKey: true })).toBe(true);
  expect(await taste('F', { metaKey: true, shiftKey: true })).toBe(true);
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(modus()).toBeNull();
  await tippe(eingabe(), 'gemeinsam');
  await vi.waitFor(() => expect(zeilen()).toHaveLength(200));
  expect(text(suche())).toContain('1 weitere Treffer – Suche verfeinern');
  const letzte = zeilen()[199];
  assert(letzte instanceof HTMLElement);
  expect(text(letzte)).toBe('§ 200TEST§ 200 Gemeinsam');
  await act(async () => letzte.focus());
  expect(await taste('ArrowDown')).toBe(true);
  expect(document.activeElement).toBe(letzte);
  expect(letzte.getAttribute('aria-current')).toBe('true');
  // Die letzte sichtbare Zeile bleibt nach Aktivierung der gültige Fokus, ein
  // wiederholtes Enter wird dabei nicht als zusätzlicher Navigationsauftrag verarbeitet.
  expect(await taste('Enter', { metaKey: true })).toBe(false);
  expect(await taste(' ', { ctrlKey: true })).toBe(false);
  expect(await taste('Process')).toBe(false);
  expect(await taste('Enter', { repeat: true })).toBe(true);
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(await taste('Enter')).toBe(true);
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  await vi.waitFor(() =>
    expect(
      dom.host.querySelector('[data-xml-id="test200"] [style*="var(--aktiv-element)"]'),
    ).toBeTruthy(),
  );
});

it.each([
  ['fehlende Norm', norm(2, 'Ersatznorm', 'Kein Ziel'), 'Norm nicht gefunden.'],
  ['fehlendes Gesetz', null, 'Gesetz nicht mehr vorhanden.'],
  ['unlesbares Gesetz', '<defekt>', 'Das Gesetz konnte nicht verlässlich geladen werden.'],
])(
  'behält Suche und Ursprung bei einem veralteten Treffer (%s)',
  async (_fall, bestand, hinweis) => {
    document.body.append(dom.host);
    legeAnderesGesetzAn(norm(1, 'Eigenständiger Normtitel', 'Fundstelle'));
    await holePlattform();
    await starten('lexlata://de-bund/bgb/1');
    expect(await taste('F', { metaKey: true, shiftKey: true })).toBe(true);
    await tippe(eingabe(), 'Fundstelle');
    await vi.waitFor(() => expect(zeilen()).toHaveLength(1));

    if (bestand === null) io.dateien.delete('gesetze/TEST_de-bund.xml');
    else if (bestand === '<defekt>') io.dateien.set('gesetze/TEST_de-bund.xml', bestand);
    else legeAnderesGesetzAn(bestand);
    await klicke(zeilen()[0]);
    await vi.waitFor(() => expect(text(dom.host)).toContain(hinweis));
    expect(text(textansicht())).toContain('Anfang de-bund');
    expect(eingabe().value).toBe('Fundstelle');
    expect(text(modus())).toBe('Nur BGB');
    expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
    await klicke(suche()?.querySelector('[aria-label="Zurück"]'));
    expect(
      dom.host
        .querySelector('.mobile-seitenleiste [aria-label="Zurück"]')
        ?.hasAttribute('disabled'),
    ).toBe(true);
  },
);

it('springt im geöffneten Gesetz wiederholt exakt zur Norm und hebt den Suchtext nur im Treffer hervor', async () => {
  document.body.append(dom.host);
  await holePlattform();
  await starten('lexlata://de-bund/bgb/1');
  for (let versuch = 0; versuch < 2; versuch++) {
    expect(await taste('f', { metaKey: true })).toBe(true);
    expect(eingabe().value).toBe('');
    await tippe(eingabe(), 'zIeL');
    expect(zeilen()).toHaveLength(1);
    const fundstelle = zeilen()[0]?.querySelector(
      '[style*="font-weight: 700"][style*="var(--text-primaer)"]',
    );
    expect(fundstelle?.textContent).toBe('Ziel');
    expect(await taste('Enter')).toBe(true);
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
    const normtext = dom.host.querySelector('[data-xml-id="p433"]');
    expect(normtext?.querySelector('[style*="var(--aktiv-element)"]')).toBeTruthy();
    expect(
      normtext?.querySelector('[style*="font-weight: 700"][style*="var(--text-primaer)"]'),
    ).toBeNull();
  }
  await klicke(dom.host.querySelector('.mobile-seitenleiste [aria-label="Zurück"]'));
  expect(dom.host.querySelector('[data-xml-id="p1"] [style*="var(--aktiv-element)"]')).toBeTruthy();
});

it.each(['volltextsuche', 'oeffnen'] as const)(
  'meldet den Fortschritt und verwirft eine laufende Trefferöffnung beim Wechsel nach %s',
  async (ziel) => {
    document.body.append(dom.host);
    legeAnderesGesetzAn(norm(1, 'Eigenständiger Normtitel', 'Fundstelle'));
    await holePlattform();
    await starten('lexlata://de-bund/bgb/1');
    let freigeben = () => {};
    const angehalten = new Promise<void>((resolve) => {
      freigeben = resolve;
    });
    let lesenAnhalten = true;
    io.vorLesen = (pfad) => {
      if (!pfad.endsWith('TEST_de-bund.xml')) return undefined;
      if (lesenAnhalten) return angehalten;
      return undefined;
    };
    expect(await taste('F', { metaKey: true, shiftKey: true })).toBe(true);
    await vi.waitFor(() =>
      expect(suche()?.querySelector('[role="status"]')?.textContent).toMatch(
        /^Durchsucht \d von \d Gesetzen …$/,
      ),
    );
    lesenAnhalten = false;
    freigeben();
    await tippe(eingabe(), 'Fundstelle');
    await vi.waitFor(() => expect(zeilen()).toHaveLength(1));
    expect(suche()?.querySelector('[role="status"]')).toBeNull();

    let oeffnungFreigeben = () => {};
    io.vorLesen = (pfad) =>
      pfad.endsWith('TEST_de-bund.xml')
        ? new Promise<void>((resolve) => {
            oeffnungFreigeben = resolve;
          })
        : undefined;
    await klicke(zeilen()[0]);
    expect(await taste(ziel === 'oeffnen' ? 'o' : 'f', { metaKey: true })).toBe(true);
    await act(async () => oeffnungFreigeben());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
    expect(text(textansicht())).toContain('Anfang de-bund');
    if (ziel === 'oeffnen') {
      const feld = dom.host.querySelector<HTMLInputElement>(
        '[data-overlay-art="suche"]:not([inert]) input',
      );
      expect(feld?.value).toBe('Fundstelle');
    } else {
      expect(text(modus())).toBe('Alle Gesetze');
      expect(eingabe().value).toBe('Fundstelle');
    }
  },
);

it('wechselt im Suchoverlay den Suchmodus mit exaktem Text und stellt beim Schließen den ursprünglichen Fokus wieder her', async () => {
  document.body.append(dom.host);
  await holePlattform();
  await starten('lexlata://de-bund/bgb/1');
  const ausloeser = dom.host.querySelector<HTMLButtonElement>(
    '[aria-label="Gesetz oder Norm öffnen"]',
  );
  assert(ausloeser);
  ausloeser.focus();
  await klicke(ausloeser);
  const oeffnenFeld = () => {
    const feld = dom.host.querySelector<HTMLInputElement>(
      '[data-overlay-art="suche"]:not([inert]) input',
    );
    assert(feld);
    return feld;
  };
  const query = '  433 BgB  ';
  await tippe(oeffnenFeld(), query);
  for (const alle of [false, true, false]) {
    expect(await taste(alle ? 'F' : 'f', { metaKey: true, shiftKey: alle })).toBe(true);
    expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
    expect(eingabe().value).toBe(query);
    expect(document.activeElement).toBe(eingabe());
    expect(text(modus())).toBe(alle ? 'Nur BGB' : 'Alle Gesetze');
    expect(await taste('o', { metaKey: true })).toBe(true);
    expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
    expect(oeffnenFeld().value).toBe(query);
    expect(document.activeElement).toBe(oeffnenFeld());
  }
  await taste('Escape');
  expect(document.activeElement).toBe(ausloeser);
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  await taste('f', { metaKey: true });
  expect(eingabe().value).toBe('');
});

it('wechselt in der Suchansicht als Hauptansicht ohne Ebene den Modus und behält den Suchtext', async () => {
  document.body.append(dom.host);
  await holePlattform();
  await starten();
  const feld = () => {
    const eingabefeld = dom.host.querySelector<HTMLInputElement>(
      '[data-mobile-hauptansicht] input',
    );
    assert(eingabefeld);
    return eingabefeld;
  };
  await tippe(feld(), '  433 BgB ');
  expect(await taste('f', { metaKey: true })).toBe(true);
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  // Ohne aktives Gesetz durchsucht die Volltextsuche alle Gesetze; kein Bereichswechsel.
  expect(modus()).toBeNull();
  expect(eingabe().value).toBe('  433 BgB ');
  expect(await taste('F', { metaKey: true, shiftKey: true })).toBe(true);
  expect(modus()).toBeNull();
  await tippe(eingabe(), '  1 BGB ');
  expect(await taste('o', { metaKey: true })).toBe(true);
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(feld().value).toBe('  1 BGB ');
  await vi.waitFor(() => expect(document.activeElement).toBe(feld()));
  expect(await taste('Enter')).toBe(true);
  await vi.waitFor(() => expect(textansicht()).toBeTruthy());
});

it.each([
  ['Hauptansicht', 'Tap'],
  ['Hauptansicht', 'Fertig'],
  ['Vollbildoverlay', 'Hardware-Enter'],
  ['Vollbildoverlay', 'Modusleiste'],
] as const)('wechselt aus der Öffnen-%s per %s ohne neuen Suchtext', async (ansicht, aktion) => {
  document.body.append(dom.host);
  for (const datei of ['EMRK_europarat.xml', 'europaKuratiert.json'])
    io.dateien.set(`resources/europa/${datei}`, europaRessourceFixture(datei));
  localStorage.setItem('lexlata.mobile.tastaturModus', aktion === 'Fertig' ? 'lexlata' : 'system');
  await starten(ansicht === 'Vollbildoverlay' ? 'lexlata://de-bund/bgb/1' : undefined);
  if (ansicht === 'Vollbildoverlay')
    await klicke(dom.host.querySelector('[aria-label="Gesetz oder Norm öffnen"]'));
  const oeffnen = () =>
    dom.host.querySelector(
      ansicht === 'Vollbildoverlay'
        ? '[data-overlay-art="suche"]:not([inert])'
        : '[data-mobile-hauptansicht]',
    );
  const feld = oeffnen()?.querySelector('input');
  assert(feld);
  const modusknopf = () => oeffnen()?.querySelector('button[aria-pressed="false"]');
  expect(text(modusknopf())).toBe('Volltextsuche');
  expect(text(oeffnen()?.querySelector('[role="group"] button[aria-pressed="true"]'))).toBe(
    'Norm öffnen',
  );

  const suchtext = '  Treu und  Glauben 😀  ';
  await tippe(feld, suchtext);
  const wechsel = () => oeffnen()?.querySelector<HTMLElement>('[role="button"][data-idx="0"]');
  await vi.waitFor(() => expect(text(wechsel())).toContain('im Volltext suchen'));
  // Das Wechselangebot ist als einzige Zeile vorab markiert.
  expect(wechsel()?.style.background).toContain('var(--akzent)');
  expect(text(oeffnen())).toContain('Keine Gesetze oder Normen gefunden');
  expect(oeffnen()?.querySelectorAll('[data-idx]')).toHaveLength(1);
  if (aktion === 'Fertig') {
    await act(async () => feld.focus());
    await drueckeFertig(oeffnen());
  } else if (aktion === 'Hardware-Enter') {
    await act(async () => feld.focus());
    expect(await taste('ArrowDown')).toBe(true);
    expect(await taste('Enter')).toBe(true);
  } else {
    await klicke(aktion === 'Tap' ? wechsel() : modusknopf());
  }
  await vi.waitFor(() =>
    expect(offeneOverlayArten(dom.host)).toEqual(ansicht === 'Vollbildoverlay' ? ['suche'] : []),
  );
  expect(eingabe().value).toBe(suchtext);
  expect(text(modus())).toBe(ansicht === 'Vollbildoverlay' ? 'Alle Gesetze' : '');
  await klicke(suche()?.querySelector('button[aria-pressed="true"]'));
  expect(offeneOverlayArten(dom.host)).toEqual(ansicht === 'Vollbildoverlay' ? ['suche'] : []);
  await klicke(suche()?.querySelector('button[aria-pressed="false"]'));
  await vi.waitFor(() => expect(oeffnen()?.querySelector('input')?.value).toBe(suchtext));
});

it.each(['Tap', 'Hardware', 'Fertig'])(
  'behält für reguläre Volltexttreffer die Vorrangwahl und wechselt per %s ohne Ausführung eines Öffnen-Treffers',
  async (bedienung) => {
    document.body.append(dom.host);
    localStorage.setItem(
      'lexlata.mobile.tastaturModus',
      bedienung === 'Fertig' ? 'lexlata' : 'system',
    );
    const datei = 'gesetze/BGB_de-bund.xml';
    const xml = io.dateien.get(datei);
    assert(xml);
    io.dateien.set(datei, xml.replace('Ziel de-bund', 'Zielnummer 433'));
    await holePlattform();
    await starten('lexlata://de-bund/bgb/1');
    await taste('f', { metaKey: true });
    await tippe(eingabe(), '433');
    expect(zeilen()).toHaveLength(2);
    expect(text(zeilen()[0])).toBe('§Gesetz oder Norm öffnen');
    expect(zeilen()[0]?.style.background).toBe('transparent');
    expect(zeilen()[1]?.getAttribute('aria-current')).toBe('true');
    if (bedienung === 'Fertig') await drueckeFertig(suche());
    else expect(await taste('Enter')).toBe(true);
    const aktiv = (xmlId: string) =>
      dom.host.querySelector(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`);
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
    expect(aktiv('p433')).toBeTruthy();
    await klicke(dom.host.querySelector('.mobile-seitenleiste [aria-label="Zurück"]'));
    await vi.waitFor(() => expect(aktiv('p1')).toBeTruthy());
    await taste('f', { metaKey: true });
    const suchtext = bedienung === 'Fertig' ? '  433 BGB  ' : '433';
    await tippe(eingabe(), suchtext);
    if (bedienung === 'Tap') {
      await klicke(zeilen()[0]);
    } else if (bedienung === 'Hardware') {
      expect(await taste('ArrowUp')).toBe(true);
      expect(zeilen()[1]?.getAttribute('aria-current')).toBeNull();
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(await taste('Enter')).toBe(true);
    } else {
      expect(zeilen()).toHaveLength(1);
      // Die Wechselzeile ist bei vollständigem Bestand ohne Treffer vorab markiert.
      expect(zeilen()[0]?.style.background).toContain('var(--akzent)');
      expect(text(suche())).toContain('Kein Treffer');
      await drueckeFertig(suche());
    }
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual(['suche']));
    const feld = dom.host.querySelector<HTMLInputElement>(
      '[data-overlay-art="suche"]:not([inert]) input',
    );
    expect(feld?.value).toBe(suchtext);
    expect(aktiv('p433')).toBeNull();
    await vi.waitFor(() =>
      expect(
        text(dom.host.querySelector('[data-overlay-art="suche"]:not([inert]) [data-idx]')),
      ).toContain('§ 433'),
    );
    await klicke(dom.host.querySelector('[data-overlay-art="suche"]:not([inert]) [data-idx]'));
    await vi.waitFor(() => expect(aktiv('p433')).toBeTruthy());
  },
);

it('wechselt Modus und Suchbereich in derselben Overlay-Ebene und schließt die Suche per Randgeste als Ganzes', async () => {
  document.body.append(dom.host);
  await holePlattform();
  await starten('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(textansicht()).toBeTruthy());
  await klicke(dom.host.querySelector('[aria-label="Gesetz oder Norm öffnen"]'));
  const ebene = () => dom.host.querySelector<HTMLElement>('[data-overlay-art]:not([inert])');
  const id = ebene()?.dataset.overlayId;
  expect(id).toBeDefined();
  const feld = () => {
    const eingabefeld = ebene()?.querySelector('input');
    assert(eingabefeld instanceof HTMLInputElement);
    return eingabefeld;
  };
  await tippe(feld(), '§ 433');
  for (const [kuerzel, optionen, bereich] of [
    ['f', { metaKey: true }, 'Alle Gesetze'],
    ['F', { metaKey: true, shiftKey: true }, 'Nur BGB'],
    ['o', { metaKey: true }, null],
    ['F', { metaKey: true, shiftKey: true }, 'Nur BGB'],
  ] as const) {
    expect(await taste(kuerzel, optionen)).toBe(true);
    expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
    expect(ebene()?.dataset.overlayId).toBe(id);
    expect(feld().value).toBe('§ 433');
    if (bereich) expect(text(modus())).toBe(bereich);
    else
      expect(ebene()?.querySelector('[role="dialog"]')?.getAttribute('aria-label')).not.toBe(
        'Volltextsuche',
      );
  }
  const flaeche = ebene()?.querySelector('[role="dialog"]');
  assert(flaeche);
  await act(async () => {
    for (const [typ, x, zeit] of [
      ['pointerdown', 8, 1000],
      ['pointermove', 70, 1300],
      ['pointermove', 130, 1600],
      ['pointermove', 200, 1900],
      ['pointerup', 260, 2200],
    ] as const) {
      const event = new MouseEvent(typ, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: 400,
      });
      Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
      Object.defineProperty(event, 'timeStamp', { value: zeit });
      flaeche.dispatchEvent(event);
    }
  });
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  expect(textansicht()).toBeTruthy();
});

it('kehrt per Volltext-Kürzel über dem Menü zur vorhandenen Suchebene zurück, ohne Suche darunter öffnet es eine neue', async () => {
  document.body.append(dom.host);
  await holePlattform();
  await starten('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(textansicht()).toBeTruthy());
  await klicke(dom.host.querySelector('[aria-label="Gesetz oder Norm öffnen"]'));
  const ebene = () => dom.host.querySelector<HTMLElement>('[data-overlay-art]:not([inert])');
  const id = ebene()?.dataset.overlayId;
  const normfeld = ebene()?.querySelector('input');
  assert(normfeld);
  await tippe(normfeld, '§ 433');
  await klicke(ebene()?.querySelector('[aria-label="Menü"]'));
  expect(offeneOverlayArten(dom.host)).toEqual(['suche', 'menue']);
  expect(await taste('f', { metaKey: true })).toBe(true);
  expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
  expect(ebene()?.dataset.overlayId).toBe(id);
  expect(text(modus())).toBe('Alle Gesetze');
  expect(eingabe().value).toBe('§ 433');

  await taste('Escape');
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
  await klicke(dom.host.querySelector('[aria-label="Menü"]'));
  expect(offeneOverlayArten(dom.host)).toEqual(['menue']);
  expect(await taste('F', { metaKey: true, shiftKey: true })).toBe(true);
  expect(offeneOverlayArten(dom.host)).toEqual(['menue', 'suche']);
  expect(text(modus())).toBe('Nur BGB');
});

it.each([
  ['Hauptansicht', 'normeingaben'],
  ['Hauptansicht', 'lexlata'],
  ['Vollbildoverlay', 'normeingaben'],
  ['Vollbildoverlay', 'system'],
] as const)(
  'behält in der %s Eingabefeld, Text, Fokus und Selektion über Moduswechsel (Tastatur: %s)',
  async (ansicht, tastaturModus) => {
    document.body.append(dom.host);
    localStorage.setItem('lexlata.mobile.tastaturModus', tastaturModus);
    await starten(ansicht === 'Vollbildoverlay' ? 'lexlata://de-bund/bgb/1' : undefined);
    if (ansicht === 'Vollbildoverlay')
      await klicke(dom.host.querySelector('[aria-label="Gesetz oder Norm öffnen"]'));
    const bereich = () =>
      dom.host.querySelector<HTMLElement>(
        ansicht === 'Vollbildoverlay' ? sucheSelektor : '[data-mobile-hauptansicht]',
      );
    const ebenenId = bereich()?.dataset.overlayId;
    const feld = bereich()?.querySelector('input');
    assert(feld);
    expect(document.activeElement).toBe(feld);
    const lexlataIn = {
      normmodus: tastaturModus !== 'system',
      volltextmodus: tastaturModus === 'lexlata',
    };
    const pruefeKopf = (modus: keyof typeof lexlataIn, beschriftung: string) => {
      expect(bereich()?.querySelector('input')).toBe(feld);
      expect(feld.getAttribute('aria-label')).toBe(beschriftung);
      expect(feld.readOnly).toBe(lexlataIn[modus]);
      expect(bereich()?.querySelector('.lexlata-tastatur-taste') !== null).toBe(lexlataIn[modus]);
      expect(bereich()?.querySelector('[aria-label="Menü"]')).not.toBeNull();
      // Zurück zum Gesetz nur im Suchoverlay über dem Gesetz.
      expect(bereich()?.querySelector('[aria-label="Zurück"]') !== null).toBe(
        ansicht === 'Vollbildoverlay',
      );
      expect(bereich()?.dataset.overlayId).toBe(ebenenId);
      expect(document.activeElement).toBe(feld);
      expect(feld.value).toBe('Treu und Glauben');
      expect([feld.selectionStart, feld.selectionEnd]).toEqual([5, 8]);
    };
    await tippe(feld, 'Treu und Glauben');
    await act(async () => feld.setSelectionRange(5, 8));
    pruefeKopf('normmodus', 'Gesetz oder Norm eingeben');

    const moduswahl = (text_: string) =>
      [...(bereich()?.querySelectorAll('[role="group"] button') ?? [])].find(
        (knopf) => text(knopf) === text_,
      );
    await klicke(moduswahl('Volltextsuche'));
    pruefeKopf('volltextmodus', 'Suchtext');
    await klicke(moduswahl('Norm öffnen'));
    pruefeKopf('normmodus', 'Gesetz oder Norm eingeben');
  },
);

it('schließt das Suchoverlay mit dem Kürzel des wirksamen Modus bzw. Bereichs, ohne doppelte Ausführung', async () => {
  document.body.append(dom.host);
  await holePlattform();
  await starten('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(textansicht()).toBeTruthy());
  expect(await taste('f', { metaKey: true })).toBe(true);
  expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
  const id = suche()?.getAttribute('data-overlay-id');
  expect(text(modus())).toBe('Alle Gesetze');
  await tippe(eingabe(), 'Ziel');
  // Anderer Bereich wechselt in derselben Ebene; eine Wiederholung führt nichts erneut aus.
  expect(await taste('f', { metaKey: true, shiftKey: true })).toBe(true);
  expect(await taste('f', { metaKey: true, shiftKey: true, repeat: true })).toBe(true);
  expect(text(modus())).toBe('Nur BGB');
  expect(suche()?.getAttribute('data-overlay-id')).toBe(id);
  expect(eingabe().value).toBe('Ziel');
  // Erneutes Kürzel des wirksamen Bereichs schließt die Suche.
  expect(await taste('f', { metaKey: true, shiftKey: true })).toBe(true);
  await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
});

it('lässt das Kürzel des wirksamen Modus in der Suchansicht als Hauptansicht wirkungslos', async () => {
  document.body.append(dom.host);
  await starten();
  const haupt = () => dom.host.querySelector('[data-mobile-hauptansicht]');
  const feld = haupt()?.querySelector('input');
  assert(feld);
  expect(await taste('o', { metaKey: true })).toBe(false);
  expect(await taste('f', { metaKey: true })).toBe(true);
  expect(feld.getAttribute('aria-label')).toBe('Suchtext');
  // Ohne aktives Gesetz gilt nur „alle Gesetze“; beide Volltextkürzel treffen das wirksame Ziel
  // und werden ohne Wirkung beansprucht.
  expect(await taste('f', { metaKey: true })).toBe(true);
  expect(await taste('f', { metaKey: true, shiftKey: true })).toBe(true);
  expect(feld.getAttribute('aria-label')).toBe('Suchtext');
  expect(offeneOverlayArten(dom.host)).toEqual([]);
  expect(haupt()?.querySelector('input')).toBe(feld);
  expect(await taste('o', { metaKey: true })).toBe(true);
  expect(feld.getAttribute('aria-label')).toBe('Gesetz oder Norm eingeben');
});
