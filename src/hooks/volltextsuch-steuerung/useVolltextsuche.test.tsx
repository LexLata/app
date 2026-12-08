// @vitest-environment jsdom
// Gemeinsame Volltextsuche für Desktop-Overlay und mobiles Vollbildoverlay:
// Suchtext, Suchbereich, Treffergrenze, Markierung, Platzhalter und Hinweise.
import { act, useEffect } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import {
  useVolltextsuche,
  type VolltextSuchbereich,
  type VolltextSuchstand,
} from './volltextsuch-steuerung.index';

type Ergebnis = ReturnType<typeof useVolltextsuche>;
let root: Root;
let ergebnis: Ergebnis;

function Probe({ bereich }: { bereich: VolltextSuchbereich }) {
  const aktuell = useVolltextsuche(bereich);
  useEffect(() => {
    ergebnis = aktuell;
  });
  return null;
}

async function zeige(bereich: VolltextSuchbereich) {
  await act(async () => root.render(<Probe bereich={bereich} />));
}
async function tippe(suchtext: string) {
  await act(async () => ergebnis.setSuchtext(suchtext));
}
async function bewege(richtung: -1 | 1, mal = 1) {
  await act(async () => {
    for (let i = 0; i < mal; i++) ergebnis.verschiebeMarkierung(richtung);
  });
}
const treffer = () =>
  ergebnis.zeilen.flatMap((zeile) => (zeile.art === 'treffer' ? [zeile.treffer] : []));
const markiert = () => {
  const zeile = ergebnis.zeilen[ergebnis.markierterIndex];
  return zeile?.art === 'treffer' ? zeile.treffer.norm.xmlId : zeile?.art;
};
const ids = () => treffer().map((t) => `${t.gesetz.kurztitel}:${t.norm.xmlId}`);

function eintrag(kurztitel: string, xmlId: string, volltext: string) {
  return {
    gesetz: { kurztitel, normgeber: 'de-bund' },
    norm: { xmlId, bezeichnung: `§ ${xmlId}` },
    volltext,
  };
}
function stand(
  eintraege: ReturnType<typeof eintrag>[],
  erledigt: number,
  gesamt: number,
  vollstaendig = erledigt === gesamt,
): VolltextSuchstand {
  return { eintraege, erledigt, gesamt, vollstaendig };
}

beforeEach(() => {
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

it('findet im Einzelbereich Normen mit allen Suchwörtern in Gesetzesreihenfolge, ohne Fortschrittshinweis', async () => {
  const titel = ['Kauf und Miete', 'Miete', 'KAUFVERTRAG mit Miete', 'Schenkung'];
  await zeige({
    gesetz: gesetzMitNormen(['§ 1', '§ 2', '§ 3', '§ 4'], { norm: (i) => ({ titel: titel[i] }) }),
  });
  expect(ergebnis.alleGesetze).toBe(false);
  expect(ergebnis.platzhalter).toBe('Text im geöffneten Gesetz suchen …');
  expect(ergebnis.suchtext).toBe('');
  expect(treffer()).toEqual([]);
  expect(ergebnis.hinweise).toEqual({
    fortschritt: null,
    weitereTreffer: null,
    keinTreffer: null,
  });

  await tippe('  miete   kauf ');
  expect(ids()).toEqual(['TestG:0', 'TestG:2']);
  expect(ergebnis.tokens).toEqual(['miete', 'kauf']);
  expect(ergebnis.hinweise).toEqual({
    fortschritt: null,
    weitereTreffer: null,
    keinTreffer: null,
  });

  await tippe('pacht');
  expect(treffer()).toEqual([]);
  expect(ergebnis.hinweise.keinTreffer).toBe('Kein Treffer im TestG');
});

it('zeigt höchstens 200 Treffer, nennt die weiteren und begrenzt die Markierung auf die sichtbaren', async () => {
  const bezeichnungen = Array.from({ length: 203 }, (_, i) => `§ ${i}`);
  await zeige({ gesetz: gesetzMitNormen(bezeichnungen, { norm: { titel: 'Wort' } }) });
  await tippe('wort');
  expect(treffer()).toHaveLength(200);
  expect(ergebnis.hinweise.weitereTreffer).toBe('3 weitere Treffer – Suche verfeinern');
  expect(markiert()).toBe('0');
  await bewege(-1);
  expect(markiert()).toBe('0');
  await bewege(1, 250);
  expect(ergebnis.markierterIndex).toBe(199);
  expect(markiert()).toBe('199');
  await act(async () => ergebnis.markiereZeile(5));
  expect(markiert()).toBe('5');
  await act(async () => ergebnis.markiereZeile(500));
  expect(markiert()).toBe('5');
});

it('meldet den Fortschritt der Gesamtsuche und behauptet „Kein Treffer“ erst bei vollständigem Bestand', async () => {
  const a = eintrag('A', 'a1', 'Fundstelle');
  await zeige({ suchstand: stand([], 0, 2, false) });
  expect(ergebnis.alleGesetze).toBe(true);
  expect(ergebnis.platzhalter).toBe('Text in allen Gesetzen suchen …');
  expect(ergebnis.hinweise.fortschritt).toBe('Durchsucht 0 von 2 Gesetzen …');
  await tippe('fundstelle');
  expect(ergebnis.hinweise.keinTreffer).toBeNull();

  await zeige({ suchstand: stand([a], 1, 2, false) });
  expect(ids()).toEqual(['A:a1']);
  expect(ergebnis.hinweise.fortschritt).toBe('Durchsucht 1 von 2 Gesetzen …');

  await zeige({ suchstand: stand([a], 2, 2, false) });
  expect(ergebnis.hinweise.fortschritt).toBe(
    'Durchsucht 2 von 2 Gesetzen – Suchbestand unvollständig',
  );

  await zeige({ suchstand: stand([a], 2, 2) });
  expect(ergebnis.hinweise.fortschritt).toBeNull();
  await tippe('nichts');
  expect(ergebnis.hinweise.keinTreffer).toBe('Kein Treffer');
});

it('hält die Markierung beim wachsenden Bestand am Treffer und setzt sie bei Suchtext- und Bereichswechsel zurück', async () => {
  const gesetz = gesetzMitNormen(['§ 1', '§ 2'], { kurztitel: 'G', norm: { titel: 'Wort' } });
  const b1 = eintrag('B', 'b1', 'Wort');
  const b2 = eintrag('B', 'b2', 'Wort');
  const a1 = eintrag('A', 'a1', 'Wort');
  await zeige({ suchstand: stand([b1, b2], 1, 2, false) });
  await tippe('wort');
  await bewege(1);
  expect(markiert()).toBe('b2');

  // Ein früher einsortiertes Gesetz verschiebt die Zeile, nicht die Markierung.
  await zeige({ suchstand: stand([a1, b1, b2], 2, 2) });
  expect(ids()).toEqual(['A:a1', 'B:b1', 'B:b2']);
  expect(markiert()).toBe('b2');

  // Bereichswechsel: Suchtext bleibt, Markierung beginnt oben.
  await zeige({ gesetz });
  expect(ergebnis.suchtext).toBe('wort');
  expect(ids()).toEqual(['G:0', 'G:1']);
  await bewege(1);
  expect(markiert()).toBe('1');
  await zeige({ suchstand: stand([a1, b1, b2], 2, 2) });
  expect(ergebnis.suchtext).toBe('wort');
  expect(markiert()).toBe('a1');

  await bewege(1, 2);
  expect(markiert()).toBe('b2');
  await tippe('wort ');
  expect(markiert()).toBe('a1');
});

it('trennt gleiche Norm-XML-IDs namensgleicher Gesetze verschiedener Normgeber', async () => {
  const gleichnamigeTreffer = ['de-bund', 'de-bw'].map((normgeber) => ({
    gesetz: { kurztitel: 'G', normgeber },
    norm: { xmlId: 'n1', bezeichnung: '§ 1' },
    volltext: 'Wort',
  }));
  await zeige({ suchstand: stand(gleichnamigeTreffer, 2, 2) });
  await tippe('wort');
  await bewege(1);
  expect(treffer()[ergebnis.markierterIndex]?.gesetz.normgeber).toBe('de-bw');
});
