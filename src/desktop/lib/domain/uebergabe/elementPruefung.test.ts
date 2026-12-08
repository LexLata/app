// elementPruefung.test.ts
// Die Elementprüfung der Fensterübergabe lässt geparste Normen zu und verwirft ungültige Zusatztextlisten.
import { expect, it } from 'vitest';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { istUebertragenesElement } from './elementPruefung';

function geparsteNorm() {
  const g = parseGesetzesXML(
    '<gesetz version="1"><infos><kurztitel>TestG</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz>A</absatz><tabelle>x y</tabelle><absatz>B</absatz></text></norm></inhalt></gesetz>',
  );
  const e = g?.elemente[0];
  if (e?.typ !== 'norm') throw Error('Norm fehlt');
  return e.data;
}

it('prüft die optionale Zusatztextliste', () => {
  const norm = geparsteNorm();
  expect(istUebertragenesElement(norm)).toBe(true);
  for (const zusatztexte of [
    null,
    {},
    [{ text: 1, nachAbsatz: 1 }],
    [{ text: 'x', nachAbsatz: -1 }],
    [{ text: 'x', nachAbsatz: 3 }],
    [{ text: 'x', nachAbsatz: 0.5 }],
  ]) {
    expect(istUebertragenesElement({ ...norm, zusatztexte })).toBe(false);
  }
});
