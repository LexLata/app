// @vitest-environment jsdom
// MobileNormmodusErgebnisse.overlayFokus.test.tsx
// Autofokus des Suchfelds nur in der aktiven Overlay-Ebene: über die echte
// Overlay-Steuerung liegt eine zweite Ebene über „Öffnen“; das Suchfeld erhält
// dann weder Fokus noch Eingaben, nach dem Schließen wieder.
import { act, useLayoutEffect, type ReactElement } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { setzeSuchverzeichnisTestdaten } from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { MobileOverlayHost } from '@/mobile/overlay/MobileOverlayHost';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import {
  useOverlaySteuerung,
  type OverlaySteuerung,
} from '@/mobile/overlay/stapel/useOverlaySteuerung';
import { MobileNormmodusErgebnisseMitSuchverzeichnis as MobileNormmodusErgebnisse } from '@/test/suchverzeichnis/MobileNormmodusErgebnisseFixture';

const DARSTELLUNG = { suche: 'vollbild', darueber: 'teiloverlay' } as const;
type Art = keyof typeof DARSTELLUNG;
const dom = domTestWurzel();
let steuerung: OverlaySteuerung<Art>;
let tastaturAktiv: boolean;
let vorbelegung: string;
const gewaehlt = vi.fn<(kurztitel: string) => void>();

function Pruefling() {
  const eigene = useOverlaySteuerung(DARSTELLUNG);
  useLayoutEffect(() => {
    steuerung = eigene;
  });
  return (
    <UiGroesseProvider plattformart="mobile">
      <MobileOverlayHost
        steuerung={eigene}
        rendereInhalt={(ebene): ReactElement =>
          ebene.art === 'suche' ? (
            <MobileNormmodusErgebnisse
              alsOverlay
              vorbelegung={ebene.oberflaeche?.suchtext ?? vorbelegung}
              zuletztGezeigtesGesetz={null}
              onTrefferGewaehlt={(treffer) => {
                if (treffer.art === 'installiert') gewaehlt(treffer.gesetzesreferenz.kurztitel);
              }}
              onImportangebotOeffnen={() => {}}
              lexlataTastaturAktiv={tastaturAktiv}
            />
          ) : (
            <MobileOverlayRahmen titel="Darüber">
              <button type="button">
                <TextAnzeige text="Inhalt" />
              </button>
            </MobileOverlayRahmen>
          )
        }
      />
    </UiGroesseProvider>
  );
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  nativeAttrappeZuruecksetzen();
  gewaehlt.mockClear();
  tastaturAktiv = false;
  vorbelegung = '';
  setzeSuchverzeichnisTestdaten([gesetzDarstellung({ kurztitel: 'BGB', elemente: [] })]);
  document.body.appendChild(dom.host);
  await act(async () => dom.root.render(<Pruefling />));
});
afterEach(() => {
  vi.useRealTimers();
  dom.host.remove();
});

const warte = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

it('fokussiert das Suchfeld nur, solange Öffnen die aktive Ebene ist', async () => {
  await act(async () => void steuerung.oeffne('suche'));
  await act(async () => void steuerung.oeffne('darueber'));
  await warte(500);
  const eingabe = dom.host.querySelector<HTMLInputElement>('[data-overlay-art="suche"] input');
  assert(eingabe);
  expect(eingabe.closest('[inert]')).not.toBeNull();
  expect(document.activeElement).not.toBe(eingabe);
  // Ohne Fokus erreichen Tastatureingaben das Suchfeld nicht.
  expect(eingabe.value).toBe('');

  await act(async () => void (await steuerung.schliesseOberste()));
  await warte(500);
  expect(eingabe.closest('[inert]')).toBeNull();
  expect(document.activeElement).toBe(eingabe);
});

it.each([false, true])(
  'wählt sichtbare Treffer nur aktiv und respektiert IME (LexLata-Tastatur: %s)',
  async (lexlataTastaturAktiv) => {
    tastaturAktiv = lexlataTastaturAktiv;
    setzeSuchverzeichnisTestdaten(
      ['BGB', 'EGBGB'].map((kurztitel) =>
        gesetzDarstellung({ kurztitel, langtitel: '', elemente: [] }),
      ),
    );
    await act(async () => bereichOeffnen('suche'));
    await warte(150);
    const eingabe = sucheingabe();
    const taste = (key: string, optionen: KeyboardEventInit = {}) =>
      act(
        async () =>
          void eingabe.dispatchEvent(
            new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...optionen }),
          ),
      );
    await taste('ArrowDown');
    await taste('ArrowDown');
    expect(dom.host.querySelector('[aria-current="true"]')?.textContent).toBe('EGBGB');
    await taste('Enter', { isComposing: true });
    await taste('Enter', { repeat: true });
    await taste('Enter', { metaKey: true });
    expect(gewaehlt).not.toHaveBeenCalled();

    await act(async () => bereichOeffnen('darueber'));
    await taste('Enter');
    expect(gewaehlt).not.toHaveBeenCalled();
    await act(async () => void (await steuerung.schliesseOberste()));
    await warte(150);
    await taste('ArrowUp');
    expect(dom.host.querySelector('[aria-current="true"]')?.textContent).toBe('BGB');
    await taste('Enter');
    expect(gewaehlt.mock.calls.flat()).toEqual(['BGB']);

    if (lexlataTastaturAktiv) {
      await act(async () => eingabe.focus());
      const fertig = [...dom.host.querySelectorAll<HTMLButtonElement>('button')].find(
        (knopf) => knopf.textContent === 'Fertig',
      );
      assert(fertig);
      fertig.setPointerCapture = () => {};
      for (const typ of ['pointerdown', 'pointerup']) {
        await act(async () => {
          const e = new MouseEvent(typ, { bubbles: true });
          Object.assign(e, { pointerId: 1, pointerType: 'touch', isPrimary: true });
          fertig.dispatchEvent(e);
        });
      }
      expect(gewaehlt.mock.calls.flat()).toEqual(['BGB', 'BGB']);
    }
  },
);

it('bewegt Markierung und Fokus per Pfeiltaste auch aus einer fokussierten Trefferzeile', async () => {
  setzeSuchverzeichnisTestdaten(
    ['BGB', 'EGBGB'].map((kurztitel) =>
      gesetzDarstellung({ kurztitel, langtitel: '', elemente: [] }),
    ),
  );
  await act(async () => bereichOeffnen('suche'));
  await warte(150);
  const zeilen = [
    ...dom.host.querySelectorAll<HTMLElement>('[data-overlay-art="suche"] [data-idx]'),
  ];
  expect(zeilen.map((zeile) => zeile.textContent)).toEqual(['BGB', 'EGBGB']);
  const [bgb, egbgb] = zeilen;
  assert(bgb && egbgb);
  // Die erste Zeile ist vorab markiert.
  expect(dom.host.querySelectorAll('[aria-current="true"]')).toEqual(
    expect.objectContaining({ length: 1 }),
  );
  expect(bgb.getAttribute('aria-current')).toBe('true');
  const taste = async (key: string) => {
    const ereignis = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    await act(async () => void document.activeElement?.dispatchEvent(ereignis));
    return ereignis.defaultPrevented;
  };
  // Ausgang ist die fokussierte zweite Zeile, nicht die vorab markierte erste.
  await act(async () => egbgb.focus());
  expect(await taste('ArrowDown')).toBe(true);
  expect(document.activeElement).toBe(egbgb);
  expect(egbgb.getAttribute('aria-current')).toBe('true');
  expect(await taste('ArrowUp')).toBe(true);
  expect(document.activeElement).toBe(bgb);
  expect(bgb.getAttribute('aria-current')).toBe('true');
  expect(gewaehlt).not.toHaveBeenCalled();
  expect(await taste('Enter')).toBe(true);
  expect(gewaehlt.mock.calls.flat()).toEqual(['BGB']);

  // Ein anderer fokussierter Bedienknopf behält seine Pfeiltasten.
  const menue = dom.host.querySelector<HTMLElement>('[data-overlay-art="suche"] button');
  assert(menue && !menue.hasAttribute('data-idx'));
  await act(async () => menue.focus());
  expect(document.activeElement).toBe(menue);
  expect(await taste('ArrowDown')).toBe(false);
  expect(bgb.getAttribute('aria-current')).toBe('true');
});

it.each([false, true])(
  'blendet die Tastatur erst bei tatsächlichem Listenscrollen aus (LexLata-Tastatur: %s)',
  async (lexlataTastaturAktiv) => {
    tastaturAktiv = lexlataTastaturAktiv;
    vorbelegung = 'BGB';
    await act(async () => bereichOeffnen('suche'));
    await warte(150);
    const eingabe = sucheingabe();
    const liste = dom.host.querySelector<HTMLDivElement>('.mobile-suchtreffer-scroll');
    assert(liste);
    const beruehren = (typ: string, x: number, y: number) => {
      const e = new Event(typ, { bubbles: true });
      Object.defineProperty(e, 'touches', {
        value: typ === 'touchend' ? [] : [{ identifier: 1, clientX: x, clientY: y }],
      });
      liste.dispatchEvent(e);
    };
    const scrollen = (pixel: number) => {
      liste.scrollTop = pixel;
      liste.dispatchEvent(new Event('scroll'));
    };
    const hatEigeneTastatur = () => dom.host.querySelector('.lexlata-tastatur-taste') !== null;
    expect(hatEigeneTastatur()).toBe(lexlataTastaturAktiv);
    expect(document.activeElement).toBe(eingabe);
    await act(async () => {
      beruehren('touchstart', 10, 100);
      beruehren('touchmove', 12, 96);
      beruehren('touchend', 12, 96);
      scrollen(30);
      beruehren('touchstart', 10, 100);
      beruehren('touchmove', 70, 87);
      scrollen(35);
      beruehren('touchend', 70, 87);
      beruehren('touchstart', 50, 100);
      beruehren('touchmove', 50, 80);
      scrollen(35);
    });
    expect(document.activeElement).toBe(eingabe);
    expect(hatEigeneTastatur()).toBe(lexlataTastaturAktiv);

    await act(async () => {
      beruehren('touchmove', 50, 60);
      scrollen(50);
      beruehren('touchend', 50, 60);
    });
    expect(document.activeElement).not.toBe(eingabe);
    expect(hatEigeneTastatur()).toBe(false);
    expect(eingabe.value).toBe('BGB');
    await act(async () => eingabe.focus());
    expect(document.activeElement).toBe(eingabe);
    expect(hatEigeneTastatur()).toBe(lexlataTastaturAktiv);

    await act(async () => {
      liste.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 15 }));
      scrollen(60);
    });
    expect(document.activeElement).not.toBe(eingabe);
    expect(eingabe.value).toBe('BGB');
  },
);

function sucheingabe() {
  const input = dom.host.querySelector<HTMLInputElement>('[data-overlay-art="suche"] input');
  assert(input);
  return input;
}

function bereichOeffnen(art: Art) {
  void steuerung.oeffne(art);
}

it.each([false, true])(
  'fokussiert die vorbelegte Eingabe über einer anderen Ebene mit dem passenden Tastaturmodus (%s)',
  async (lexlataTastaturAktiv) => {
    tastaturAktiv = lexlataTastaturAktiv;
    await act(async () => bereichOeffnen('darueber'));
    const text = '  BgB  ';
    await act(async () => {
      expect(steuerung.oeffne('suche', undefined, { suchtext: text })).toBe(true);
    });
    const feld = sucheingabe();
    expect(document.activeElement).toBe(feld);
    expect(feld.value).toBe(text);
    expect(feld.selectionStart).toBe(text.length);
    expect(feld.readOnly).toBe(lexlataTastaturAktiv);
    expect(dom.host.querySelector('.lexlata-tastatur-taste') !== null).toBe(lexlataTastaturAktiv);
  },
);

it('fokussiert das Suchfeld beim Öffnen sofort und danach nicht erneut', async () => {
  await act(async () => bereichOeffnen('suche'));
  const feld = sucheingabe();
  // Kein verzögerter Fokustimer: der Fokus steht schon beim Einhängen.
  expect(document.activeElement).toBe(feld);
  const fokus = vi.spyOn(feld, 'focus');
  const menue = dom.host.querySelector<HTMLElement>('[data-overlay-art="suche"] button');
  assert(menue);
  await act(async () => menue.focus());
  await warte(500);
  expect(fokus).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(menue);
});
