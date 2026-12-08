import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
// @vitest-environment jsdom
// lesezeichenAktionen.test.ts
// Gemeinsame Lesezeichensteuerung beider Apps an echter Persistenz und echten Bannern;
// nur native Grenzen sind Attrappen.
import { beforeEach, expect, it, vi } from 'vitest';
import { gesetzDarstellung, normaleNorm } from '@/test/gesetz/gesetzFabriken';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { pruefeSpeicherbarkeit } from '@/lib/domain/aktives-element/aktives-element.index';
import { ladeLesezeichen } from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import {
  alleLesezeichenLoeschenNachBestaetigung,
  gruppiereLesezeichen,
  istLesezeichen,
  lesezeichenEntfernen,
  lesezeichenHinzufuegen,
  lesezeichenUmschalten,
} from './lesezeichenAktionen';

const gesetz = gesetzDarstellung({
  elemente: [
    { typ: 'norm', data: normaleNorm({ id: 'n', xmlId: 'a1', bezeichnung: 'Art. 1' }) },
    {
      typ: 'ueberschrift',
      data: {
        id: 'u',
        xmlId: 'ueberschrift:001',
        gliederungskennzahl: '001',
        ebene: 1,
        bezeichnung: 'Teil 1',
      },
    },
    { typ: 'norm', data: normaleNorm({ id: 'a', xmlId: 'anhang', bezeichnung: 'Anhang 1' }) },
  ],
});
const referenz = { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber };
const aktiv = (id: string) => {
  const el = gesetz.elemente.find((e) => e.data.id === id);
  if (!el) throw new Error(`Element ${id} fehlt in der Fixture.`);
  return pruefeSpeicherbarkeit(gesetz, el);
};
const letzterBanner = () => leseBannerStand().at(-1);

beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  alleBannerSchliessen();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('schaltet das Lesezeichen der aktiven Norm mit voller Bezeichnung an und wieder aus', async () => {
  expect(await lesezeichenUmschalten(aktiv('n'), [])).toBe(true);
  expect(
    [...io.dateien.values()].some((xml) => xml.includes('<bezeichnung>Art. 1</bezeichnung>')),
  ).toBe(true);
  const gespeichert = await ladeLesezeichen();
  expect(gespeichert).toEqual([{ gesetz: referenz, bezeichnung: 'Art. 1' }]);
  expect(await lesezeichenUmschalten(aktiv('n'), gespeichert)).toBe(true);
  expect(await ladeLesezeichen()).toEqual([]);
  expect(leseBannerStand()).toEqual([]);
});

it('weist Überschriften und kollidierende Kurzformen mit Hinweis ab und schreibt nichts', async () => {
  expect(await lesezeichenUmschalten(aktiv('u'), [])).toBe(false);
  expect(letzterBanner()).toMatchObject({
    typ: 'warnung',
    text: 'Überschriften können nicht als Lesezeichen gespeichert werden.',
  });
  expect(await lesezeichenUmschalten(aktiv('a'), [])).toBe(false);
  expect(letzterBanner()?.text).toBe(
    'Anhang 1 kann nicht als Lesezeichen gespeichert werden: Die Bezeichnung „1“ führt zu Art. 1.',
  );
  expect(
    await lesezeichenUmschalten(
      {
        speicherbar: false,
        gesetz: referenz,
        grund: 'kurzform',
        bezeichnung: '§ 9',
        pruefung: { ok: false, grund: 'nicht-aufloesbar', bezeichnung: '9' },
      },
      [],
    ),
  ).toBe(false);
  expect(letzterBanner()?.text).toBe(
    '§ 9 kann nicht als Lesezeichen gespeichert werden: Die gespeicherte Bezeichnung lässt sich nicht wiederfinden.',
  );
  expect(io.schreiben).not.toHaveBeenCalled();
});

it('bleibt ohne aktives Element still', async () => {
  expect(await lesezeichenUmschalten(null, [])).toBe(false);
  expect(leseBannerStand()).toEqual([]);
});

it('meldet Speicherfehler je Richtung und schweigt bei der Wartefrist der Dateisperre', async () => {
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  expect(await lesezeichenUmschalten(aktiv('n'), [])).toBe(false);
  expect(letzterBanner()).toMatchObject({
    typ: 'fehler',
    text: 'Lesezeichen konnte nicht gespeichert werden.',
  });
  await lesezeichenUmschalten(aktiv('n'), []);
  const gespeichert = await ladeLesezeichen();
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  expect(await lesezeichenUmschalten(aktiv('n'), gespeichert)).toBe(false);
  expect(letzterBanner()).toMatchObject({
    typ: 'fehler',
    text: 'Lesezeichen konnte nicht entfernt werden.',
  });
  alleBannerSchliessen();
  io.invoke.mockRejectedValueOnce('wartefrist');
  expect(await lesezeichenUmschalten(aktiv('n'), gespeichert)).toBe(false);
  expect(leseBannerStand()).toEqual([
    expect.objectContaining({ text: 'Die Datei wird noch bearbeitet. Bitte erneut versuchen.' }),
  ]);
});

it('fügt gezielt hinzu und entfernt gezielt, ohne umzuschalten', async () => {
  const eintrag = { gesetz: referenz, bezeichnung: 'Art. 1' };
  await lesezeichenHinzufuegen(eintrag);
  await lesezeichenHinzufuegen(eintrag);
  expect(await ladeLesezeichen()).toEqual([eintrag]);
  expect(await lesezeichenEntfernen(eintrag)).toBe(true);
  expect(await lesezeichenEntfernen(eintrag)).toBe(true);
  expect(await ladeLesezeichen()).toEqual([]);
  expect(leseBannerStand()).toEqual([]);
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  await lesezeichenHinzufuegen(eintrag);
  expect(letzterBanner()?.text).toBe('Lesezeichen konnte nicht gespeichert werden.');
  await lesezeichenHinzufuegen(eintrag);
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  expect(await lesezeichenEntfernen(eintrag)).toBe(false);
  expect(letzterBanner()?.text).toBe('Lesezeichen konnte nicht entfernt werden.');
});

it('löscht alle Lesezeichen erst nach Zustimmung im nativen Dialog und meldet Fehler', async () => {
  await lesezeichenHinzufuegen({ gesetz: referenz, bezeichnung: 'Art. 1' });
  io.confirm.mockResolvedValueOnce(false);
  await alleLesezeichenLoeschenNachBestaetigung();
  expect(await ladeLesezeichen()).toHaveLength(1);
  expect(io.confirm).toHaveBeenCalledWith('Wirklich alle Lesezeichen unwiderruflich löschen?', {
    title: 'Lesezeichen löschen',
    kind: 'warning',
    okLabel: 'Löschen',
    cancelLabel: 'Abbrechen',
  });
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  await alleLesezeichenLoeschenNachBestaetigung();
  expect(letzterBanner()?.text).toBe('Lesezeichen konnten nicht gelöscht werden.');
  alleBannerSchliessen();
  io.invoke.mockRejectedValueOnce('wartefrist');
  await alleLesezeichenLoeschenNachBestaetigung();
  expect(leseBannerStand()).toEqual([
    expect.objectContaining({ text: 'Die Datei wird noch bearbeitet. Bitte erneut versuchen.' }),
  ]);
  await alleLesezeichenLoeschenNachBestaetigung();
  expect(await ladeLesezeichen()).toEqual([]);
});

it('gruppiert nach Gesetz, unterscheidet gleiche Kurztitel nach Normgeber und erkennt den Status', () => {
  const bund = { kurztitel: 'BGB', normgeber: 'de-bund' };
  const bw = { kurztitel: 'BGB', normgeber: 'de-bw' };
  const zpo = { kurztitel: 'ZPO', normgeber: 'de-bund' };
  const eintraege = [
    { gesetz: bund, bezeichnung: '§ 1' },
    { gesetz: bund, bezeichnung: '§ 2' },
    { gesetz: bw, bezeichnung: '§ 1' },
    { gesetz: zpo, bezeichnung: '§ 1' },
  ];
  expect(gruppiereLesezeichen(eintraege)).toEqual([
    { gesetz: bund, titel: 'BGB (Bund)', eintraege: eintraege.slice(0, 2) },
    { gesetz: bw, titel: 'BGB (Baden-Württemberg)', eintraege: eintraege.slice(2, 3) },
    { gesetz: zpo, titel: 'ZPO', eintraege: eintraege.slice(3) },
  ]);
  expect(istLesezeichen(eintraege, { gesetz: bw, bezeichnung: '§ 1' })).toBe(true);
  expect(istLesezeichen(eintraege, { gesetz: bw, bezeichnung: '§ 2' })).toBe(false);
  expect(istLesezeichen(eintraege, null)).toBe(false);
});
