import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
// @vitest-environment jsdom
// favoritAktionen.test.ts
// Gemeinsame Favoritensteuerung beider Apps an echter Persistenz und echten Bannern;
// nur native Grenzen sind Attrappen.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  gesetzDarstellung,
  gesetzMitNormen,
  gliederungsartikel,
  normaleNorm,
} from '@/test/gesetz/gesetzFabriken';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import {
  pruefeSpeicherbarkeit,
  schreibeSpeicherbareNorm,
} from '@/lib/domain/aktives-element/aktives-element.index';
import {
  ersetzeFavoritenDatei,
  ladeFavoriten,
  pruefeFavoritenImport,
} from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';
import {
  ersetzeLesezeichenDatei,
  ladeLesezeichen,
  pruefeLesezeichenImport,
} from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { favoritEntfernen, favoritHinzufuegen, favoritUmschalten } from './favoritAktionen';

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
type Gesetz = ReturnType<typeof gesetzDarstellung>;
const aktiv = (id: string, g: Gesetz = gesetz) => {
  const el = g.elemente.find((e) => e.data.id === id);
  if (!el) throw new Error(`Element ${id} fehlt in der Fixture.`);
  return pruefeSpeicherbarkeit(g, el);
};
const letzterBanner = () => leseBannerStand().at(-1);

beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  alleBannerSchliessen();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => schreibeSpeicherbareNorm(null));

it('schaltet den Favoriten der aktiven Norm mit voller Bezeichnung an und wieder aus', async () => {
  expect(await favoritUmschalten(aktiv('n'))).toBe(true);
  expect(
    [...io.dateien.values()].some((xml) => xml.includes('<bezeichnung>Art. 1</bezeichnung>')),
  ).toBe(true);
  expect(await ladeFavoriten(gesetz)).toEqual(['Art. 1']);
  expect(await favoritUmschalten(aktiv('n'))).toBe(true);
  expect(await ladeFavoriten(gesetz)).toEqual([]);
});

it('weist Überschriften und kollidierende Kurzformen mit Hinweis ab', async () => {
  expect(await favoritUmschalten(aktiv('u'))).toBe(false);
  expect(letzterBanner()).toMatchObject({
    typ: 'warnung',
    text: 'Überschriften können nicht als Favoriten gespeichert werden.',
  });
  expect(await favoritUmschalten(aktiv('a'))).toBe(false);
  expect(letzterBanner()?.text).toBe(
    'Anhang 1 kann nicht als Favorit gespeichert werden: Die Bezeichnung „1“ führt zu Art. 1.',
  );
  expect(io.schreiben).not.toHaveBeenCalled();
  expect(await favoritUmschalten(null)).toBe(false);
  expect(leseBannerStand()).toHaveLength(2);
});

it('speichert §§ 1 und 2 trotz gleich nummerierter Anlagen und benennt echte Mehrdeutigkeit', async () => {
  const g = gesetzMitNormen(['§ 1', '§ 2', 'Anlage 1', 'Anlage 2'], { kurztitel: 'BGB' });
  for (const id of ['0', '1']) expect(await favoritUmschalten(aktiv(id, g))).toBe(true);
  expect(await ladeFavoriten(g)).toEqual(['§ 1', '§ 2']);
  const mehrdeutig = {
    ...g,
    elemente: [
      ...g.elemente,
      {
        typ: 'norm' as const,
        data: gliederungsartikel({ id: 'artikel', xmlId: 'artikel', bezeichnung: 'Art. 1' }),
      },
    ],
  };
  expect(await favoritUmschalten(aktiv('0', mehrdeutig))).toBe(false);
  expect(letzterBanner()?.text).toBe(
    '§ 1 kann nicht als Favorit gespeichert werden: Die Bezeichnung „1“ passt zu mehreren Normen und ist nicht eindeutig.',
  );
});

it('meldet Speicherfehler je Richtung laut Favoritenstatus im Stand', async () => {
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  expect(await favoritUmschalten(aktiv('n'))).toBe(false);
  expect(letzterBanner()).toMatchObject({
    typ: 'fehler',
    text: 'Favorit konnte nicht gespeichert werden.',
  });
  await favoritUmschalten(aktiv('n'));
  schreibeSpeicherbareNorm({ gesetz, bezeichnung: 'Art. 1', istFavorit: true });
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  expect(await favoritUmschalten(aktiv('n'))).toBe(false);
  expect(letzterBanner()?.text).toBe('Favorit konnte nicht entfernt werden.');
  alleBannerSchliessen();
  io.invoke.mockRejectedValueOnce('wartefrist');
  expect(await favoritUmschalten(aktiv('n'))).toBe(false);
  expect(leseBannerStand()).toEqual([
    expect.objectContaining({ text: 'Die Datei wird noch bearbeitet. Bitte erneut versuchen.' }),
  ]);
});

it('fügt gezielt hinzu und entfernt gezielt, ohne umzuschalten', async () => {
  await favoritHinzufuegen(gesetz, 'Art. 1');
  await favoritHinzufuegen(gesetz, 'Art. 1');
  expect(await ladeFavoriten(gesetz)).toEqual(['Art. 1']);
  expect(await favoritEntfernen(gesetz, 'Art. 1')).toBe(true);
  expect(await favoritEntfernen(gesetz, 'Art. 1')).toBe(true);
  expect(await ladeFavoriten(gesetz)).toEqual([]);
  expect(leseBannerStand()).toEqual([]);
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  await favoritHinzufuegen(gesetz, 'Art. 1');
  expect(letzterBanner()?.text).toBe('Favorit konnte nicht gespeichert werden.');
  await favoritHinzufuegen(gesetz, 'Art. 1');
  io.schreiben.mockRejectedValueOnce(new Error('Schreiben fehlgeschlagen'));
  expect(await favoritEntfernen(gesetz, 'Art. 1')).toBe(false);
  expect(letzterBanner()?.text).toBe('Favorit konnte nicht entfernt werden.');
});

it('übernimmt importierte volle Bezeichnungen auch bei gleicher Kurzform ohne Verlust', async () => {
  const eintraege = ['§ 1', 'Anlage 1'];
  const infos = '<infos><gesetz normgeber="de-bund">BGB</gesetz></infos>';
  const favoriten = `<favoriten version="1">${infos}<inhalt>${eintraege.map((b) => `<eintrag><bezeichnung>${b}</bezeichnung></eintrag>`).join('')}</inhalt></favoriten>`;
  const lesezeichen = `<lesezeichen version="1"><infos/><inhalt>${eintraege.map((b) => `<eintrag><bezeichnung>${b}</bezeichnung><gesetz normgeber="de-bund">BGB</gesetz></eintrag>`).join('')}</inhalt></lesezeichen>`;
  const referenz = { kurztitel: 'BGB', normgeber: 'de-bund' };
  const meldungen: unknown[] = [];
  expect(pruefeFavoritenImport(favoriten, referenz, (m) => meldungen.push(m))).toBe(2);
  expect(pruefeLesezeichenImport(lesezeichen, (m) => meldungen.push(m))).toBe(2);
  await ersetzeFavoritenDatei(referenz, favoriten);
  await ersetzeLesezeichenDatei(lesezeichen);
  expect(await ladeFavoriten(referenz)).toEqual(eintraege);
  expect((await ladeLesezeichen()).map((e) => e.bezeichnung)).toEqual(eintraege);
  expect(meldungen).toEqual([]);
});
