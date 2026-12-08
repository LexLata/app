// @vitest-environment jsdom
// Gemeinsamer Zustand der Gesetzesübersicht: Suchtext, Auswahl und deren Wegfall,
// unterscheidbare Kurztitel.
import { act, useEffect } from 'react';
import { expect, it } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { alsSuchverzeichniseintrag } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { useGesetzesuebersicht } from './useGesetzesuebersicht';

const dom = domTestWurzel();
let ergebnis: ReturnType<typeof useGesetzesuebersicht>;

function Probe({ gesetze }: { gesetze: readonly LesbarerSuchverzeichniseintrag[] }) {
  const aktuell = useGesetzesuebersicht(gesetze, false);
  useEffect(() => {
    ergebnis = aktuell;
  });
  return null;
}
const zeige = (gesetze: readonly LesbarerSuchverzeichniseintrag[]) =>
  act(async () => dom.root.render(<Probe gesetze={gesetze} />));

const bgbBund = alsSuchverzeichniseintrag(gesetzDarstellung({ kurztitel: 'BGB' }));
const bgbBw = alsSuchverzeichniseintrag(
  gesetzDarstellung({ kurztitel: 'bgb', langtitel: 'Badisches Gesetz', normgeber: 'de-bw' }),
);
const zpo = alsSuchverzeichniseintrag(
  gesetzDarstellung({ kurztitel: 'ZPO', langtitel: 'Zivilprozessordnung' }),
);
const bestand = [bgbBund, bgbBw, zpo];
const titel = () => ergebnis.treffer.map((g) => g.kurztitel);

it('filtert nach dem Suchtext und liefert Anzahltext und Leerhinweis', async () => {
  await zeige(bestand);
  expect(ergebnis.suchtext).toBe('');
  expect(titel()).toEqual(['bgb', 'BGB', 'ZPO']);
  expect(ergebnis.anzahltext).toBe('3 Gesetze');
  await act(async () => ergebnis.setSuchtext('prozess'));
  expect(titel()).toEqual(['ZPO']);
  expect(ergebnis.anzahltext).toBe('1 von 3 Gesetzen');
  await act(async () => ergebnis.setSuchtext('xyz'));
  expect(ergebnis.treffer).toEqual([]);
  expect(ergebnis.leerhinweis).toBe('Keine Treffer.');
});

it('behält eine sichtbare Auswahl und verwirft sie, sobald die Suche sie herausfiltert', async () => {
  await zeige(bestand);
  await act(async () => ergebnis.setAuswahlSchluessel(gesetzesreferenzSchluessel(zpo)));
  expect(ergebnis.ausgewaehlt).toBe(zpo);
  await act(async () => ergebnis.setSuchtext('z'));
  expect(ergebnis.ausgewaehlt).toBe(zpo);
  await act(async () => ergebnis.setSuchtext('bgb'));
  expect(ergebnis.ausgewaehlt).toBeNull();
  expect(ergebnis.auswahlSchluessel).toBeNull();
  // Erscheint das Gesetz wieder, bleibt es unausgewählt.
  await act(async () => ergebnis.setSuchtext(''));
  expect(ergebnis.ausgewaehlt).toBeNull();
});

it('verwirft die Auswahl eines aus dem Bestand entfernten Gesetzes auch über dessen Rückkehr hinaus', async () => {
  await zeige(bestand);
  await act(async () => ergebnis.setAuswahlSchluessel(gesetzesreferenzSchluessel(bgbBw)));
  expect(ergebnis.ausgewaehlt).toBe(bgbBw);
  await zeige([bgbBund, zpo]);
  expect(ergebnis.ausgewaehlt).toBeNull();
  // Kehrt dasselbe Gesetz zurück, bleibt die Auswahl bis zur nächsten ausdrücklichen Wahl leer.
  await zeige(bestand);
  expect(ergebnis.ausgewaehlt).toBeNull();
  expect(ergebnis.auswahlSchluessel).toBeNull();
  await act(async () => ergebnis.setAuswahlSchluessel(gesetzesreferenzSchluessel(bgbBw)));
  expect(ergebnis.ausgewaehlt).toBe(bgbBw);
});

it('unterscheidet gleiche Kurztitel im ganzen Bestand über den Normgeber, auch beim Filtern', async () => {
  await zeige(bestand);
  expect(ergebnis.unterscheidbarerTitel(bgbBund)).toBe('BGB (Bund)');
  expect(ergebnis.unterscheidbarerTitel(bgbBw)).toBe('bgb (Baden-Württemberg)');
  expect(ergebnis.unterscheidbarerTitel(zpo)).toBe('ZPO');
  await act(async () => ergebnis.setSuchtext('badisch'));
  expect(ergebnis.unterscheidbarerTitel(bgbBw)).toBe('bgb (Baden-Württemberg)');
  await zeige([bgbBund, zpo]);
  expect(ergebnis.unterscheidbarerTitel(bgbBund)).toBe('BGB');
});
