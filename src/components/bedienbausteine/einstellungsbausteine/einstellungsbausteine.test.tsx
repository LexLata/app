// @vitest-environment jsdom
// einstellungsbausteine.test.tsx
// Einstellungszeilen je Plattformart: Desktop-Abstände und -Höhen unverändert,
// Mobile mit einmal skaliertem Abstand, Mindestbedienfläche und Umbruch.
import { act, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { stilBuehne } from '@/test/stil/stilBuehne';
import type { Plattformart } from '@/lib/plattform/plattformart';
import {
  EinstellungenCheckboxZeile,
  EinstellungenKategorieAbschnitt,
  EinstellungenSelect,
  EinstellungenZeile,
} from './einstellungsbausteine.index';

const buehne = stilBuehne();

const aendern = vi.fn();
function Zeilen({ marginTop }: { marginTop?: number }) {
  const [checked, setzen] = useState(false);
  return (
    <EinstellungenKategorieAbschnitt id="k" titel="Kategorie">
      <div>
        <EinstellungenCheckboxZeile
          checked={checked}
          onChange={(wert) => {
            aendern(wert);
            setzen(wert);
          }}
          text="Eine Beschriftung"
          marginTop={marginTop}
        />
        <EinstellungenZeile label={<TextAnzeige text="Auswahl" />} marginTop={marginTop}>
          <EinstellungenSelect aria-label="Auswahl" value="a" onChange={() => {}}>
            <option value="a">A</option>
          </EinstellungenSelect>
        </EinstellungenZeile>
      </div>
    </EinstellungenKategorieAbschnitt>
  );
}

async function rendere(faktor: number, plattformart: Plattformart, marginTop?: number) {
  aendern.mockClear();
  await buehne.rendere(<Zeilen marginTop={marginTop} />, faktor, plattformart);
  const select = buehne.finde('select', HTMLSelectElement);
  const zeile = select.parentElement;
  if (!zeile) throw new Error('Zeile fehlt');
  return { label: buehne.finde('label', HTMLLabelElement), zeile, select };
}

it.each([1, 1.15])(
  'Desktop Faktor %s: Rohabstand 10, Checkboxzeile so hoch wie das native Select',
  async (faktor) => {
    const { label, zeile, select } = await rendere(faktor, 'desktop');
    expect(label.style.marginTop).toBe('10px');
    expect(zeile.style.marginTop).toBe('10px');
    expect(label.style.minHeight).toBe(`${Math.round(21 * faktor)}px`);
    expect(zeile.style.flexWrap).toBe('');
    expect(select.style.minHeight).toBe('');
    // Kategorie behält 14er Trennlinienabstand je Seite.
    const abschnitt = buehne.finde('section', HTMLElement);
    expect(abschnitt.style.paddingBottom).toBe(`${Math.round(14 * faktor)}px`);
  },
);

it.each([
  [0.9, 44, 9],
  [1, 44, 10],
  [1.15, 51, 12],
])('Mobile Faktor %s: Zeilen mindestens %s hoch, Abstand %s', async (faktor, flaeche, abstand) => {
  const { label, zeile, select } = await rendere(faktor, 'mobile');
  expect(label.style.minHeight).toBe(`${flaeche}px`);
  expect(select.style.minHeight).toBe(`${flaeche}px`);
  expect(label.style.marginTop).toBe(`${abstand}px`);
  expect(zeile.style.marginTop).toBe(`${abstand}px`);
  expect(zeile.style.flexWrap).toBe('wrap');
  // Ganze beschriftete Zeile schaltet genau einmal um.
  await act(async () => label.click());
  expect(aendern).toHaveBeenCalledTimes(1);
  expect(buehne.finde('input', HTMLInputElement).checked).toBe(true);
  expect(buehne.alle('input')).toHaveLength(1);
});

it('behandelt explizite Abstände als Rohwerte', async () => {
  const mobil = await rendere(1.15, 'mobile', 0);
  expect(mobil.label.style.marginTop).toBe('0px');
  const abweichend = await rendere(1.15, 'mobile', 20);
  expect(abweichend.zeile.style.marginTop).toBe('23px');
  const desktop = await rendere(1.15, 'desktop', 20);
  expect(desktop.zeile.style.marginTop).toBe('20px');
});
