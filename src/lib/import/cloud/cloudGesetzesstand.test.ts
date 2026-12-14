// Prüft den Vergleich einer Quelldatei mit dem bestätigten Altstand.
import { assert, expect, it } from 'vitest';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { importiereBundXML } from '@/lib/import/intern/bund/bund.index';
import { bestimmeGesetzesstand } from './cloudGesetzesstand';

const quelle =
  '<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>TestG</jurabk><langue>Testgesetz</langue></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein erster Satz.</P></Content></text></textdaten></norm></dokumente>';
const eintrag = { kurztitel: 'TestG', normgeber: 'de-bund' };
const verarbeitung = {
  konvertieren: (text: string) => importiereBundXML(text, 'Gesetze im Internet', 'TestG'),
  nachbereiten: async (xml: string) => xml,
  parsen: parseGesetzesXML,
};
const ersterAbruf = new Date('2026-03-01T10:00:00Z');
const zweiterAbruf = new Date('2026-03-02T10:00:00Z');
const jetzt = () => new Date('2026-03-03T10:00:00Z');

it('bestätigt unveränderte Quellen, datiert Änderungen neu und meldet ungültige Abrufe', async () => {
  const neu = await bestimmeGesetzesstand(
    quelle,
    eintrag,
    ersterAbruf,
    undefined,
    verarbeitung,
    jetzt,
  );
  assert(neu.art === 'neu');
  expect(neu.xml).toContain('<letzteNeuerung>2026-03-01T10:00:00Z</letzteNeuerung>');
  expect(neu.xml).not.toMatch(/<(?:quellabrufzeit|importweg)>/);
  expect(neu.zeitangaben).toEqual({ quellabrufzeit: ersterAbruf, letzteNeuerung: ersterAbruf });

  const altstand = Object.freeze({ xml: neu.xml, ...neu.zeitangaben });
  const verarbeite = (text: string, abrufbeginn = zweiterAbruf) =>
    bestimmeGesetzesstand(text, eintrag, abrufbeginn, altstand, verarbeitung, jetzt);
  expect(await verarbeite(quelle)).toEqual({
    art: 'unveraendert',
    zeitangaben: { quellabrufzeit: zweiterAbruf, letzteNeuerung: ersterAbruf },
  });
  const geaendert = await verarbeite(quelle.replace('erster', 'geänderter'));
  assert(geaendert.art === 'geaendert');
  expect(geaendert.zeitangaben).toEqual({
    quellabrufzeit: zweiterAbruf,
    letzteNeuerung: zweiterAbruf,
  });
  expect(geaendert.xml).toContain('Ein geänderter Satz.');
  expect(geaendert.xml).toContain('<letzteNeuerung>2026-03-02T10:00:00Z</letzteNeuerung>');
  expect(await verarbeite('<falscheQuelle/>')).toEqual({
    art: 'fehler',
    meldung: expect.any(String),
  });
  expect(await verarbeite(quelle, new Date('2026-03-04T10:00:00Z'))).toEqual({
    art: 'fehler',
    meldung: expect.stringContaining('Zukunft'),
  });
  expect(await verarbeite(quelle, new Date('2026-02-28T10:00:00Z'))).toEqual({
    art: 'fehler',
    meldung: expect.stringContaining('Altstand'),
  });
});
