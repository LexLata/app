// Suche, Reihenfolge und Texte der Gesetzesübersicht beider Apps.
import { expect, it } from 'vitest';
import { bestimmeGesetzesuebersicht } from './gesetzesuebersicht';

const eintrag = (kurztitel: string, langtitel: string, normgeber = 'de-bund') => ({
  kurztitel,
  langtitel,
  normgeber,
});
const zpo = eintrag('ZPO', 'Zivilprozessordnung');
const bgbBund = eintrag('BGB', 'Bürgerliches Gesetzbuch');
const bgbBw = eintrag('BGB', 'Badisches Gesetz', 'de-bw');
const aeg = eintrag('ÄndG', 'Änderungsgesetz');
const bestand = [zpo, bgbBund, aeg, bgbBw];

it('sortiert nach Kurztitel, bei Gleichheit nach Normgeber, ohne die Eingabe zu verändern', () => {
  const kopie = [...bestand];
  const { treffer } = bestimmeGesetzesuebersicht(bestand, '', false);
  expect(treffer.map((g) => `${g.kurztitel}/${g.normgeber}`)).toEqual([
    'ÄndG/de-bund',
    'BGB/de-bw',
    'BGB/de-bund',
    'ZPO/de-bund',
  ]);
  expect(bestand).toEqual(kopie);
});

it('findet schreibungsunabhängig im Kurz- oder Langtitel', () => {
  expect(bestimmeGesetzesuebersicht(bestand, 'bgb', false).treffer).toEqual([bgbBw, bgbBund]);
  expect(bestimmeGesetzesuebersicht(bestand, 'prozess', false).treffer).toEqual([zpo]);
  expect(bestimmeGesetzesuebersicht(bestand, 'ÄNDERUNG', false).treffer).toEqual([aeg]);
});

it('nennt die Anzahl mit und ohne Suche in Singular und Plural', () => {
  expect(bestimmeGesetzesuebersicht(bestand, '', false).anzahltext).toBe('4 Gesetze');
  expect(bestimmeGesetzesuebersicht([zpo], '', false).anzahltext).toBe('1 Gesetz');
  expect(bestimmeGesetzesuebersicht(bestand, 'bgb', false).anzahltext).toBe('2 von 4 Gesetzen');
  expect(bestimmeGesetzesuebersicht([zpo], 'x', false).anzahltext).toBe('0 von 1 Gesetz');
});

it('unterscheidet Vorbereitung, leeren Bestand und fehlende Treffer', () => {
  expect(bestimmeGesetzesuebersicht([], '', true).leerhinweis).toBe(
    'Gesetzesliste wird vorbereitet …',
  );
  expect(bestimmeGesetzesuebersicht([], '', false).leerhinweis).toBe(
    'Noch keine Gesetze auf dem Gerät.',
  );
  expect(bestimmeGesetzesuebersicht(bestand, 'xyz', false).leerhinweis).toBe('Keine Treffer.');
});
