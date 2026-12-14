// @vitest-environment jsdom
// euBeschaffung.test.ts
// Reine EU-Beschaffung: Herkunft bestätigt erst den vollständigen Stand; kein GesetzesXML.
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import { expect, it, vi } from 'vitest';
import { beschaffeEuQuelldatei, type EuBeschaffungsUmgebung } from './euBeschaffung';
const eintrag = { kurztitel: 'DSGVO', langtitel: 'Verordnung', abrufkennung: '32016R0679' };
const archiv = (name: string) =>
  new Uint8Array(readFileSync(`src/lib/import/intern/eu/testdaten/formex/${name}.fmx4`));
/** Gültige gespeicherte Herkunft (Originalfassung) mit optionaler Originalzuordnung. */
const herkunft = (basisCelex: string, zusatz: Record<string, unknown> = {}) =>
  JSON.stringify({
    basisCelex,
    fassung: 'original',
    celex: basisCelex,
    ergaenzung: 'nicht-noetig',
    ...zusatz,
  });
function beispiel() {
  const schritte: string[] = [];
  const umgebung: EuBeschaffungsUmgebung = {
    laden: vi.fn(async () => ({
      archive: { konsolidiert: archiv('02016R0679-20160504') },
      herkunft: {
        basisCelex: eintrag.abrufkennung,
        fassung: 'konsolidiert' as const,
        celex: '02016R0679-20160504',
        datum: '2016-05-04',
        ergaenzung: 'fehlgeschlagen' as const,
      },
    })),
    leseHerkunft: async () => herkunft(eintrag.abrufkennung),
    leseOriginal: async () => archiv(eintrag.abrufkennung),
    loescheHerkunft: async () => {
      schritte.push('herkunft-loeschen');
    },
    schreibeArchiv: async (art) => {
      schritte.push(art);
    },
    schreibeHerkunft: async () => {
      schritte.push('herkunft');
    },
    pause: async () => {},
    zufall: () => 0,
  };
  return { umgebung, schritte };
}
it('verwendet ein zugeordnetes Original und schreibt Archive vor der Herkunft, kein GesetzesXML', async () => {
  const { umgebung, schritte } = beispiel();
  const ergebnis = await beschaffeEuQuelldatei(eintrag, umgebung);
  expect(ergebnis).toMatchObject({
    rueckfall: false,
    hinweis: expect.stringContaining('wiederverwendet'),
  });
  expect(ergebnis.teilerfolg).toBeUndefined();
  expect(schritte).toEqual(['herkunft-loeschen', 'konsolidiert', 'original', 'herkunft']);
});
it.each([
  ['einem anderen Gesetz zugeordnet', herkunft('32000R0001')],
  ['ungültiger Herkunft', JSON.stringify({ basisCelex: eintrag.abrufkennung })],
  ['fehlender Herkunft', null],
])('verwendet kein Original bei %s und meldet Teilerfolg', async (_fall, text) => {
  const { umgebung } = beispiel();
  umgebung.leseHerkunft = async () => text;
  umgebung.leseOriginal = vi.fn();
  expect(await beschaffeEuQuelldatei(eintrag, umgebung)).toMatchObject({
    teilerfolg: expect.stringContaining('Original'),
  });
  expect(umgebung.leseOriginal).not.toHaveBeenCalled();
});
it('bricht bei tatsächlichen Lesefehlern vor jeder Bestandsänderung ab', async () => {
  const { umgebung, schritte } = beispiel();
  umgebung.leseOriginal = async () => {
    throw Error('Lesefehler');
  };
  await expect(beschaffeEuQuelldatei(eintrag, umgebung)).rejects.toThrow('Lesefehler');
  expect(schritte).toEqual([]);
});
it.each([
  ['ungültigem Archiv', new Uint8Array([1, 2, 3])],
  [
    'ungültigem XML im Archiv',
    zipSync({
      'akt.doc.xml': strToU8('<DOC><REF.PHYS TYPE="DOC.XML" FILE="haupt.xml"/></DOC>'),
      'haupt.xml': strToU8('<ACT><unvollstaendig>'),
    }),
  ],
])('verwendet kein Alt-Original mit %s', async (_fall, inhalt) => {
  const { umgebung } = beispiel();
  umgebung.leseOriginal = async () => inhalt;
  expect(await beschaffeEuQuelldatei(eintrag, umgebung)).toMatchObject({
    teilerfolg: expect.any(String),
  });
});
it.each(['herkunft-loeschen', 'konsolidiert', 'original', 'herkunft'])(
  'bricht bei Speicherfehler nach %s ab, ohne einen gemischten Stand zu bestätigen',
  async (abbruch) => {
    const { umgebung } = beispiel();
    let gespeichert: string | null = herkunft(eintrag.abrufkennung);
    const schreiben = (schritt: string, mutation: () => void) => {
      mutation();
      if (abbruch === schritt) throw Error('Abbruch');
    };
    umgebung.loescheHerkunft = async () =>
      schreiben('herkunft-loeschen', () => (gespeichert = null));
    umgebung.schreibeArchiv = async (art) => schreiben(art, () => {});
    umgebung.schreibeHerkunft = async (_, neu) =>
      schreiben('herkunft', () => (gespeichert = JSON.stringify(neu)));
    await expect(beschaffeEuQuelldatei(eintrag, umgebung)).rejects.toThrow('Abbruch');
    if (abbruch === 'herkunft')
      expect(JSON.parse(gespeichert ?? '')).toMatchObject({ celex: '02016R0679-20160504' });
    else expect(gespeichert).toBeNull();
  },
);
it('erhält den Bestand bei fehlgeschlagenem Basisabruf und pausiert dennoch', async () => {
  const { umgebung, schritte } = beispiel();
  umgebung.laden = async () => ({ fehler: { grund: 'nichtVerfuegbar', meldung: 'Fehlt' } });
  umgebung.pause = vi.fn(async () => {});
  expect(await beschaffeEuQuelldatei(eintrag, umgebung)).toMatchObject({
    fehlerart: 'nicht-verfuegbar',
  });
  expect(schritte).toEqual([]);
  expect(umgebung.pause).toHaveBeenCalledWith(500);
});
it('erhält die Originalzuordnung bei Wechsel der Basis-CELEX und verwendet den Archivrest später nicht', async () => {
  const { umgebung } = beispiel();
  let gespeichert = '';
  umgebung.leseHerkunft = async () => herkunft('32000R0001');
  umgebung.schreibeHerkunft = async (_, neu) => {
    gespeichert = JSON.stringify(neu);
  };
  umgebung.leseOriginal = vi.fn();
  await beschaffeEuQuelldatei(eintrag, umgebung);
  expect(JSON.parse(gespeichert)).toMatchObject({
    basisCelex: eintrag.abrufkennung,
    originalBasisCelex: '32000R0001',
  });
  umgebung.leseHerkunft = async () => gespeichert;
  expect(await beschaffeEuQuelldatei(eintrag, umgebung)).toMatchObject({
    teilerfolg: expect.any(String),
  });
  expect(umgebung.leseOriginal).not.toHaveBeenCalled();
});
