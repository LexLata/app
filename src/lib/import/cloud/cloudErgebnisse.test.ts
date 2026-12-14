// Klassifikation gesetzbezogener QuantLaw-Archivfehler über den typisierten Befund.
import { expect, it } from 'vitest';
import { beschreibeArchivfehler, beschreibeFehler, cloudGesetzesergebnis } from './cloudErgebnisse';

it('klassifiziert Archivfehler unabhängig vom Wortlaut der Meldung', () => {
  const archivfehler = { art: 'groesse', abrufkennung: 'aktg' } as const;
  const [erste, zweite] = ['QuantLaw-Archiv (fehlt): x', 'Beliebig umformuliert'].map((meldung) =>
    cloudGesetzesergebnis('de-bund', 'AktG', { art: 'fehler', meldung, archivfehler }),
  );
  expect(erste).toEqual(zweite);
  expect(erste).toMatchObject({ fehlerkategorie: 'quellarchiv', archivfehler });
  // Ein bloßer Meldungstext erzeugt keinen Archivbefund.
  expect(beschreibeFehler('QuantLaw-Archiv (fehlt): Abrufkennung aktg.')).not.toMatchObject({
    kategorie: 'quellarchiv',
  });
});

it.each([
  { art: 'unbekannt', abrufkennung: 'aktg' },
  { art: 'fehlt', abrufkennung: '../x' },
  { art: 'fehlt' },
  'fehlt',
])('verwirft ungültige gespeicherte Archivbefunde (%o)', (wert) => {
  expect(beschreibeArchivfehler(wert)).toBeUndefined();
});
