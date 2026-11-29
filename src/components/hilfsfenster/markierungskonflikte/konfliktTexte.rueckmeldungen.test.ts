// Zahlformen und tatsächliche Änderungszahlen in den Verknüpfungsrückmeldungen.
import { expect, it } from 'vitest';
import {
  entfernungsBeschriftung,
  entfernungsBestaetigung,
  formatiereEinzelVerknuepfung,
  formatiereAuswahlLoeschung,
  formatiereSammelloeschung,
  formatiereVerknuepfungsBericht,
  verknuepfungsBeschriftung,
} from './konfliktTexte';

it.each([
  [1, 'Norm', 'Verknüpfung', 'Zielnorm', 'Markierung', 'Elementstand'],
  [2, 'Normen', 'Verknüpfungen', 'Zielnormen', 'Markierungen', 'Elementstände'],
] as const)(
  'verwendet für %s Änderungen durchgehend die passende Zahlform',
  (n, norm, verknuepfung, ziel, markierung, ausgang) => {
    expect(verknuepfungsBeschriftung(n)).toBe(
      `Mit ${n === 1 ? 'aktueller' : 'aktuellen'} ${norm} verknüpfen`,
    );
    expect(entfernungsBeschriftung(n)).toBe(`${verknuepfung} entfernen`);
    const dialog = entfernungsBestaetigung(n);
    expect(dialog.titel).toBe(`${verknuepfung} entfernen`);
    expect(dialog.text).toContain(`${verknuepfung} wirklich entfernen?`);
    const zahlen = { elementstaende: n, verweisziele: n, markierungen: n };
    const ergebnis = { status: 'geaendert' as const, ergebnis: zahlen };
    expect(formatiereEinzelVerknuepfung(ergebnis, 'ziel')).toEqual({
      meldung: `${n} ${ziel} in ${n} ${markierung} neu verknüpft.`,
      fehler: null,
    });
    expect(formatiereEinzelVerknuepfung(ergebnis, 'entfernen')).toEqual({
      meldung: `${verknuepfung} zu ${n} ${ziel} in ${n} ${markierung} entfernt.`,
      fehler: null,
    });
    expect(formatiereEinzelVerknuepfung(ergebnis, 'ausgang').meldung).toBe(
      `${n} ${ausgang} in ${n} ${markierung} neu verknüpft.`,
    );
    expect(
      formatiereVerknuepfungsBericht({ zahlen, gesetze: [], fehler: [], unbearbeiteteGesetze: [] })
        .meldung,
    ).toBe(`${n} ${ausgang} und ${n} ${ziel} in ${n} ${markierung} neu verknüpft.`);
  },
);
it('überspringt unveränderte Ziele und behält Speicher- sowie Nachfehler', () => {
  const zahlen = { elementstaende: 0, verweisziele: 0, markierungen: 0 };
  expect(
    formatiereEinzelVerknuepfung({ status: 'unveraendert', ergebnis: zahlen }, 'ziel').meldung,
  ).toContain('Keine Verknüpfung geändert');
  expect(
    formatiereVerknuepfungsBericht({ zahlen, gesetze: [], fehler: [], unbearbeiteteGesetze: [] })
      .meldung,
  ).toContain('Keine Verknüpfung geändert');
  expect(
    formatiereEinzelVerknuepfung({ status: 'fehlgeschlagen', fehler: new Error() }, 'ziel'),
  ).toMatchObject({ meldung: null, fehler: expect.stringContaining('nicht gespeichert') });
  expect(
    formatiereEinzelVerknuepfung(
      {
        status: 'geaendert',
        ergebnis: { ...zahlen, verweisziele: 1, markierungen: 1 },
        nachgelagerterFehler: new Error(),
      },
      'ziel',
    ),
  ).toMatchObject({
    meldung: '1 Zielnorm in 1 Markierung neu verknüpft.',
    fehler: expect.stringContaining('Bereits gespeicherte Änderungen bleiben erhalten'),
  });
});

// Löschrückmeldungen (P7): nur bei Abweichungen, aus den tatsächlichen Ergebnissen.
const bgb = { kurztitel: 'BGB', normgeber: 'de-bund' };
const stgb = { kurztitel: 'StGB', normgeber: 'de-bund' };
const leer = {
  geloescht: 0,
  datensaetzeGeloescht: [],
  konfliktfrei: 0,
  nichtVorhanden: 0,
  gesetzVorhanden: [],
  titeldateiVorhanden: [],
};

it('meldet bei vollständig erfolgreicher Sammellöschung nichts', () => {
  expect(formatiereSammelloeschung({ ...leer, geloescht: 90, datensaetzeGeloescht: [bgb] })).toBe(
    null,
  );
});

it.each([
  [
    { geloescht: 90, konfliktfrei: 10 },
    '90 Markierungen gelöscht. 10 Markierungen weisen keine Konflikte mehr auf und wurden nicht gelöscht.',
  ],
  [
    { konfliktfrei: 2 },
    'Keine Markierungen gelöscht, da die betreffenden Konflikte nicht mehr bestehen.',
  ],
  [
    { nichtVorhanden: 1 },
    'Keine Markierungen gelöscht. 1 Markierung ist nicht mehr eindeutig vorhanden und wurde nicht gelöscht.',
  ],
  [
    { geloescht: 1, datensaetzeGeloescht: [bgb], gesetzVorhanden: [stgb] },
    '1 Markierung gelöscht. Markierungsdatensatz zu BGB gelöscht. Der Markierungsdatensatz zu StGB wurde nicht gelöscht, da das Gesetz wieder auf dem Gerät vorhanden ist.',
  ],
  [
    { gesetzVorhanden: [bgb, stgb], titeldateiVorhanden: [bgb] },
    'Keine Markierungen gelöscht. Die Markierungsdatensätze zu BGB, StGB wurden nicht gelöscht, da die Gesetze wieder auf dem Gerät vorhanden sind. Die Markierungen nichtamtlicher Titel zu BGB wurden nicht gelöscht, da die nichtamtlichen Titel wieder auf dem Gerät vorhanden sind.',
  ],
  [{ geloescht: 5, fehler: new Error('x') }, '5 Markierungen gelöscht.'],
  [{ fehler: new Error('x') }, 'Keine Markierungen gelöscht.'],
])('formuliert das Sammelergebnis %o', (abweichung, text) => {
  expect(formatiereSammelloeschung({ ...leer, ...abweichung })).toBe(text);
});

it.each([
  [
    'konfliktEntfallen',
    'Die Markierung wurde nicht gelöscht, da der betreffende Konflikt nicht mehr besteht.',
  ],
  ['markierungFehlt', 'Die Markierung wurde nicht gelöscht, da sie nicht mehr vorhanden ist.'],
  [
    'identitaetMehrdeutig',
    'Die Markierung wurde nicht gelöscht, da sie nicht eindeutig zugeordnet werden kann.',
  ],
  [
    'gesetzFehlt',
    'Die Markierung wurde nicht gelöscht, da das Gesetz nicht mehr auf dem Gerät vorhanden ist.',
  ],
] as const)('meldet bei einer Einzelmarkierung den Grund %s', (grund, text) => {
  expect(
    formatiereAuswahlLoeschung(
      { art: 'markierung', gesetz: bgb },
      { status: 'nichtGeloescht', grund },
    ),
  ).toBe(text);
});

it.each([
  [
    'datensatz',
    'gesetzVorhanden',
    'Der Markierungsdatensatz zu BGB wurde nicht gelöscht, da das Gesetz wieder auf dem Gerät vorhanden ist.',
  ],
  [
    'nichtamtlicheTitelXmlFehlt',
    'titeldateiVorhanden',
    'Die Markierungen nichtamtlicher Titel zu BGB wurden nicht gelöscht, da die nichtamtlichen Titel wieder auf dem Gerät vorhanden sind.',
  ],
  [
    'nichtamtlicheTitelXmlFehlt',
    'keineTitelmarkierungen',
    'Keine Markierungen gelöscht, da keine Markierungen nichtamtlicher Titel zu BGB mehr vorhanden sind.',
  ],
] as const)('meldet bei %s den Grund %s', (art, grund, text) => {
  expect(
    formatiereAuswahlLoeschung({ art, gesetz: bgb }, { status: 'nichtGeloescht', grund }),
  ).toBe(text);
});

it('meldet geglückte und fehlgeschlagene Auswahllöschungen nicht zusätzlich', () => {
  expect(
    formatiereAuswahlLoeschung({ art: 'datensatz', gesetz: bgb }, { status: 'geloescht' }),
  ).toBe(null);
  expect(
    formatiereAuswahlLoeschung(
      { art: 'datensatz', gesetz: bgb },
      { status: 'fehlgeschlagen', fehler: 1 },
    ),
  ).toBe(null);
});
