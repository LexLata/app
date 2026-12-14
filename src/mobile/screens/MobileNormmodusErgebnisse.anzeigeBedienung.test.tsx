// @vitest-environment jsdom
import { setzeSuchverzeichnisTestdaten } from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
// Mobile Suche über echte Eingabe, Trefferberechnung und Trefferzeilen.
import { nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import {
  TYPOGRAFIE_FAELLE,
  TYPOGRAFIE_GESETZE,
  TYPOGRAFIE_IMPORTANGEBOT,
  pruefeTypografie,
  typografieImportindex,
} from '@/test/suchverzeichnis/normmodusTypografie';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { merkeAnzeige } from '@/lib/persistenz/nutzerdaten/zuletztAngezeigtSpeicher';
import { MobileNormmodusErgebnisseMitSuchverzeichnis as MobileNormmodusErgebnisse } from '@/test/suchverzeichnis/MobileNormmodusErgebnisseFixture';
import { mobileZielwahlFuerTest } from '@/test/suchverzeichnis/suchtrefferOeffnenFuerTest';
const dom = domTestWurzel();
const gesetze = ['GG', 'GVG', 'GmbHG', 'StGB', 'ZVG', 'ZPO'].map((kurztitel) =>
  gesetzDarstellung({
    kurztitel,
    langtitel: kurztitel === 'ZPO' ? 'Zivilprozessordnung' : kurztitel,
    elemente: [],
  }),
);
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  setzeSuchverzeichnisTestdaten(gesetze);
  localStorage.clear();
  typografieImportindex.aktiv = false;
});
async function starten() {
  for (const k of ['GG', 'StGB', 'ZVG', 'ZPO']) {
    const gesetz = gesetze.find((g) => g.kurztitel === k);
    assert(gesetz);
    merkeAnzeige(gesetz);
  }
  await einhaengen();
}
async function einhaengen() {
  await act(async () =>
    dom.root.render(
      <MobileNormmodusErgebnisse
        zuletztGezeigtesGesetz={null}
        {...mobileZielwahlFuerTest(gesetze, () => {})}
        lexlataTastaturAktiv={false}
      />,
    ),
  );
}
const zeilen = () =>
  Array.from(dom.host.querySelectorAll('[data-idx]')).map(
    (e) => gesetze.find((g) => e.textContent?.startsWith(g.kurztitel))?.kurztitel,
  );
async function eingeben(text: string) {
  const input = dom.host.querySelector('input');
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(input);
  assert(setzen);
  await act(async () => {
    setzen.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
it('ordnet bei Eingabe g nach Stufe und innerhalb der Stufe nach letzter Anzeige', async () => {
  await starten();
  await eingeben('g');
  expect(zeilen()).toEqual(['GG', 'GVG', 'GmbHG', 'ZVG', 'StGB', 'ZPO']);
});
it('zeigt bei leerer Eingabe zuletzt angezeigte Gesetze zuerst und liest beim neuen Einhängen neu', async () => {
  await starten();
  expect(zeilen()).toEqual(['ZPO', 'ZVG', 'StGB', 'GG', 'GVG', 'GmbHG']);
  const gvg = gesetze.find((g) => g.kurztitel === 'GVG');
  assert(gvg);
  merkeAnzeige(gvg);
  await eingeben('g');
  expect(zeilen()).toEqual(['GG', 'GVG', 'GmbHG', 'ZVG', 'StGB', 'ZPO']);
  await act(async () => dom.root.render(null));
  await einhaengen();
  expect(zeilen()).toEqual(['GVG', 'ZPO', 'ZVG', 'StGB', 'GG', 'GmbHG']);
});
// Importangebote nur in den Typografiefällen; sonst bleibt der Importindex leer.
vi.mock('@/lib/import/importindex/importindex.index', async (original) =>
  (await import('@/test/suchverzeichnis/normmodusTypografie')).importindexMitTypografieangebot(
    await original<object>(),
  ),
);
it.each(TYPOGRAFIE_FAELLE)(
  'zeigt „$eingabe“ einzeilig mit primärer Normbezeichnung/Kurztitel und zuerst gekürztem Langtitel',
  async (fall) => {
    setzeSuchverzeichnisTestdaten(TYPOGRAFIE_GESETZE);
    typografieImportindex.aktiv = true;
    await act(async () =>
      dom.root.render(
        <UiGroesseContext.Provider value={{ faktor: 1.5, plattformart: 'mobile' }}>
          <MobileNormmodusErgebnisse
            zuletztGezeigtesGesetz={null}
            {...mobileZielwahlFuerTest(TYPOGRAFIE_GESETZE, () => {})}
            lexlataTastaturAktiv={false}
          />
        </UiGroesseContext.Provider>,
      ),
    );
    await eingeben(fall.eingabe);
    await act(async () => {});
    const zeile = Array.from(dom.host.querySelectorAll('[data-idx]')).find((z) =>
      z.textContent?.includes(fall.langtitel),
    );
    assert(zeile, fall.eingabe);
    const lang = pruefeTypografie(zeile, fall, 1.5, 'mobile');
    // Einzeilig: Langtitel steht hinter der Bezeichnung in derselben Zeile und schrumpft
    // allein; Bezeichnung samt Quellenkasten bleibt ungekürzt.
    const reihe = lang.parentElement;
    assert(reihe);
    expect(reihe.style.display).toBe('flex');
    expect(reihe.style.overflow).toBe('hidden');
    expect(lang.style.minWidth).toBe('0px');
    const bezeichnung = reihe.firstElementChild;
    assert(bezeichnung instanceof HTMLElement);
    expect(bezeichnung).not.toBe(lang);
    expect(bezeichnung.style.flexShrink).toBe('0');
    if (fall.eingabe === TYPOGRAFIE_IMPORTANGEBOT.kurztitel)
      expect(bezeichnung.querySelector('kbd')?.textContent).toContain('gesetze-im-internet.de');
  },
);
