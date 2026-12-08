import { expect, it } from 'vitest';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { bereiteKurztitelFuerWechselangebotVor, istEingabeFuerOeffnen } from './oeffnen.index';

it.each([
  '433',
  '433 BGB',
  '§ 433',
  '229 3 EGBGB',
  'Art. 229 § 3 EGBGB',
  'Art. 5 GG',
  'Artikel',
  'Paragraph 5',
  'Paragraf 5',
  'e25',
  '14 Tage',
  '2004/38/EG',
])('erkennt den normtypischen Beginn von %s ohne Bestand', (eingabe) => {
  expect(istEingabeFuerOeffnen(eingabe)).toBe(true);
});

it('erkennt nur vollständige Kurztitel aus lesbarem Bestand', () => {
  const titel = bereiteKurztitelFuerWechselangebotVor({
    suchverzeichnis: alsSuchverzeichniseintraege(
      [
        { kurztitel: ' BGB ', langtitel: 'Bürgerliches Gesetzbuch', normgeber: 'de-bund' },
        { kurztitel: 'BGB', normgeber: 'de-bw' },
        { kurztitel: 'ÄG' },
      ].map(gesetzDarstellung),
    ),
  });
  for (const eingabe of [' bGb ', 'a\u0308g'])
    expect(istEingabeFuerOeffnen(eingabe, titel)).toBe(true);
  for (const eingabe of [
    '',
    ' ',
    'Treu und Glauben',
    'BG',
    'Bürgerliches Gesetzbuch',
    'Artikelübersicht',
  ]) {
    expect(istEingabeFuerOeffnen(eingabe, titel)).toBe(false);
  }
});

it('berücksichtigt Importindex-Kurztitel auch bei Mehrfacheinträgen und EU-Suchnamen gemäß Sichtbarkeit', () => {
  const bund = { kurztitel: 'VersammlG', langtitel: 'Versammlungsgesetz', abrufkennung: 'v' };
  const importindex = {
    'de-bund': [bund, { ...bund, langtitel: 'Andere Fassung' }],
    'de-bw': [],
    eu: [
      {
        kurztitel: 'DVO A',
        langtitel: 'Durchführung zu Datenschutz',
        abrufkennung: '32016R0679',
        typ: 'durchfuehrungsverordnung',
        alternativen: ['DS Recht'],
        abgeleiteterKurztitel: 'VO A',
      },
    ],
  };
  const standard = bereiteKurztitelFuerWechselangebotVor({ importindex });
  const mitDurchfuehrungsakten = bereiteKurztitelFuerWechselangebotVor({
    importindex,
    euDurchfuehrungsaktSuche: true,
  });
  for (const eingabe of [' versammlg ', 'dvo a'])
    expect(istEingabeFuerOeffnen(eingabe, standard)).toBe(true);
  for (const eingabe of ['DS Recht', 'VO A']) {
    expect(istEingabeFuerOeffnen(eingabe, standard)).toBe(false);
    expect(istEingabeFuerOeffnen(eingabe, mitDurchfuehrungsakten)).toBe(true);
  }
  expect(istEingabeFuerOeffnen('Versammlungsgesetz', standard)).toBe(false);
});
