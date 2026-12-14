// @vitest-environment jsdom
// OeffnenTrefferZeile.zeile.test.tsx
// Öffnen-Treffer auf der gemeinsamen Zeilengrundlage: Desktop-Darstellung und
// Maus-Bedienung unverändert, mobile Touchfläche, Drücken und wachsende Zeile.
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { stilBuehne } from '@/test/stil/stilBuehne';
import type { Plattformart } from '@/lib/plattform/plattformart';
import { TrefferZeile } from './OeffnenTrefferZeile';

vi.mock('@/hooks/utils/usePlattform', () => ({ usePlattform: () => ({ istMac: false }) }));

const { rendere: rendereElement, finde, zeiger } = stilBuehne();

const onClick = vi.fn();
const onMausBewegung = vi.fn();

async function rendere(faktor: number, plattformart: Plattformart, markiert = false) {
  onClick.mockClear();
  onMausBewegung.mockClear();
  await rendereElement(
    <TrefferZeile
      idx={0}
      treffer={{
        art: 'index',
        quelle: 'de-bund',
        eintrag: {
          kurztitel: 'BGB',
          langtitel: 'Bürgerliches Gesetzbuch mit einem sehr langen Titel',
          abrufkennung: 'bgb.xml',
        },
      }}
      markiert={markiert}
      onClick={onClick}
      onMausBewegung={onMausBewegung}
    />,
    faktor,
    plattformart,
  );
  return finde('[data-idx="0"]', HTMLDivElement);
}

it('behält am Desktop Abstand, Markierung und Mausbedienung bei', async () => {
  const zeile = await rendere(1, 'desktop', true);
  expect(zeile.style.padding).toBe('10px 20px');
  expect(zeile.style.minHeight).toBe('');
  expect(zeile.style.height).toBe('');
  expect(zeile.style.background).toContain('color-mix');
  expect(zeile.style.cursor).toBe('pointer');
  // Maus-Drücken ändert die Fläche nicht.
  const ohneMarkierung = await rendere(1, 'desktop');
  await zeiger(ohneMarkierung, 'pointerdown', 'mouse');
  expect(ohneMarkierung.style.background).toBe('transparent');
  await act(async () => {
    ohneMarkierung.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    ohneMarkierung.click();
  });
  expect(onMausBewegung).toHaveBeenCalledOnce();
  expect(onClick).toHaveBeenCalledOnce();
  // Zeile ist kein verschachtelter Button und nimmt keinen Fokus.
  expect(zeile.querySelector('button')).toBeNull();
  expect(zeile.tabIndex).toBe(-1);
});

it.each([
  [1, 44, '10px 16px'],
  [1.15, 51, '12px 18px'],
])('Mobile Faktor %s: Mindesthöhe %s, wächst mit Inhalt', async (faktor, flaeche, padding) => {
  const zeile = await rendere(faktor, 'mobile');
  expect(zeile.style.minHeight).toBe(`${flaeche}px`);
  expect(zeile.style.height).toBe('');
  expect(zeile.style.padding).toBe(padding);
  // Textspalte darf in schmaler Breite schrumpfen (Kürzung statt Überbreite).
  const text = finde(':scope > div', HTMLDivElement, zeile);
  expect(text.style.minWidth).toBe('0px');
  expect(text.style.flex).toContain('1');
  await zeiger(zeile, 'pointerdown', 'touch');
  expect(zeile.style.background).toBe('var(--hover)');
  await zeiger(zeile, 'pointerup', 'touch');
  expect(zeile.style.background).toBe('transparent');
  await act(async () => zeile.click());
  expect(onClick).toHaveBeenCalledOnce();
});

// P9-A1: Bei Platzmangel kürzt sich nur der Langtitel; Normbezeichnung und
// Kurztitel bleiben ungekürzt (solange sie allein in die Zeile passen).
async function rendereMitNorm(plattformart: Plattformart) {
  await rendereElement(
    <TrefferZeile
      idx={0}
      treffer={{
        art: 'installiert',
        gesetzesreferenz: { kurztitel: 'EGBGB', normgeber: 'de-bund' },
        langtitel: 'Einführungsgesetz zum Bürgerlichen Gesetzbuche mit sehr langem Titel',
      }}
      markiert={false}
      zielnorm="§ 3"
      artikelNummer="229"
      onClick={onClick}
    />,
    1,
    plattformart,
  );
  const zeile = finde('[data-idx="0"]', HTMLDivElement);
  const teil = (text: string) => {
    const el = [...zeile.querySelectorAll<HTMLElement>('span, div')].find(
      (e) => e.textContent?.replace(/\s+/g, ' ') === text && e.style.whiteSpace === 'nowrap',
    );
    if (!el) throw new Error(`Teil „${text}" fehlt`);
    return el;
  };
  return {
    teil,
    langtitel: teil('Einführungsgesetz zum Bürgerlichen Gesetzbuche mit sehr langem Titel'),
  };
}

it.each(['desktop', 'mobile'] as const)(
  '%s: nur der Langtitel wird bei Platzmangel gekürzt',
  async (plattformart) => {
    const { teil, langtitel } = await rendereMitNorm(plattformart);
    expect(langtitel.style.overflow).toBe('hidden');
    expect(langtitel.style.textOverflow).toBe('ellipsis');
    const primaer = ['Art. 229', '§ 3', 'EGBGB'].map(teil);
    const gruppe = primaer[0]?.parentElement;
    if (!gruppe) throw new Error('Primärgruppe fehlt');
    expect(primaer.every((el) => el.parentElement === gruppe)).toBe(true);
    // Langtitel steht nicht in der Gruppe der primären Teile.
    expect(gruppe.contains(langtitel)).toBe(false);
    if (plattformart === 'mobile') {
      // Einzeilig: Primärgruppe schrumpft nicht, Langtitel darf bis 0 schrumpfen.
      expect(gruppe.style.flexShrink).toBe('0');
      expect(langtitel.style.minWidth).toBe('0px');
      expect(langtitel.parentElement?.style.display).toBe('flex');
    } else {
      // Zweizeilig: Langtitel in eigener Zeile, primäre Teile werden nicht gekürzt.
      expect(langtitel.parentElement?.style.display).toBe('');
      for (const el of primaer) expect(el.style.textOverflow).toBe('');
    }
  },
);
