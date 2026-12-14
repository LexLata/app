// @vitest-environment jsdom
import {
  bereiteImportindexDateienVor,
  importindexAnsichtNativ,
} from '@/test/import/importindexAnsichtUmgebung';
import { act, useLayoutEffect } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { useVolltextsuche, type VolltextSuchstand } from './volltextsuch-steuerung.index';

const dom = domTestWurzel();
const suchverzeichnis = alsSuchverzeichniseintraege([gesetzDarstellung()]);
const referenz = { kurztitel: 'TestG', normgeber: 'de-bund' };
const volltext = ['n1', 'n2'].map((xmlId) => ({
  gesetz: referenz,
  norm: { xmlId, bezeichnung: `§ ${xmlId}` },
  volltext: 'VersammlG 433',
}));
const fertig = { gesamt: 1, erledigt: 1, vollstaendig: true, eintraege: volltext };
let ergebnis: ReturnType<typeof useVolltextsuche>;

function Probe({
  text,
  aktiv,
  suchstand,
}: {
  text: string;
  aktiv: boolean;
  suchstand: VolltextSuchstand;
}) {
  const aktuell = useVolltextsuche(
    { suchstand },
    {
      sucheingabe: { suchtext: text, setSuchtext: () => {} },
      wechselangebot: aktiv ? { suchverzeichnis } : undefined,
    },
  );
  useLayoutEffect(() => {
    ergebnis = aktuell;
  });
  return null;
}

function zeige(text: string, suchstand = fertig, aktiv = true, schluessel = 'suche') {
  return act(async () =>
    dom.root.render(<Probe key={schluessel} text={text} suchstand={suchstand} aktiv={aktiv} />),
  );
}
const indexLesungen = () =>
  importindexAnsichtNativ.lesen.mock.calls.filter(([pfad]) =>
    String(pfad).startsWith('importindizes/'),
  );
const arten = () => ergebnis.zeilen.map((zeile) => zeile.art);
function auswahl() {
  const zeile = ergebnis.liesWaehlbareZeile(ergebnis.markierterIndex);
  return zeile?.art === 'treffer' ? zeile.treffer.norm.xmlId : zeile?.art;
}
function indexAendern(kurztitel: string) {
  importindexAnsichtNativ.lokal.set(
    'importindizes/de-bund.xml',
    importindexFixture(
      'de-bund',
      `<gesetz><kurztitel>${kurztitel}</kurztitel><langtitel>Versammlungen</langtitel><abrufkennung>versammlung</abrufkennung></gesetz>`,
    ),
  );
  importindexAnsichtNativ.listener.get('importindex-geaendert')?.({
    payload: { kategorie: 'de-bund', inhaltGeaendert: true, absender: 'anderes-fenster' },
  });
}

beforeEach(() => {
  bereiteImportindexDateienVor();
  indexAendern('VersammlG');
});

it('ermittelt den Index nur bei Bedarf, lässt Treffer währenddessen bedienbar und übernimmt den Zwischenspeicher', async () => {
  await zeige('   ');
  await zeige('VersammlG', fertig, false);
  expect(arten()).toEqual(['treffer', 'treffer']);
  await zeige('433');
  expect(auswahl()).toBe('n1');
  expect(arten()).toEqual(['oeffnen', 'treffer', 'treffer']);
  await zeige(' bGb ');
  expect(auswahl()).toBe('oeffnen');
  expect(indexLesungen()).toHaveLength(0);

  const lesen = importindexAnsichtNativ.lesen.getMockImplementation();
  assert(lesen);
  let freigeben!: () => void;
  const blockiert = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  importindexAnsichtNativ.lesen.mockImplementation(async (pfad: string) => {
    if (pfad.startsWith('importindizes/')) await blockiert;
    return lesen(pfad);
  });
  await zeige('Vers');
  await vi.waitFor(() => expect(indexLesungen().length).toBeGreaterThan(0));
  const anzahl = indexLesungen().length;
  await zeige('Versa');
  await zeige('VersammlG');
  expect(indexLesungen()).toHaveLength(anzahl);
  expect(arten()).toEqual(['treffer', 'treffer']);
  expect(auswahl()).toBe('n1');
  await act(async () => ergebnis.markiereZeile(1));
  expect(auswahl()).toBe('n2');

  await act(async () => freigeben());
  expect(arten()).toEqual(['oeffnen', 'treffer', 'treffer']);
  expect(auswahl()).toBe('n2');
  const vorher = indexLesungen().length;
  await zeige('VersammlG', fertig, true, 'neue-suche');
  expect(auswahl()).toBe('n1');
  expect(arten()).toEqual(['oeffnen', 'treffer', 'treffer']);
  expect(indexLesungen()).toHaveLength(vorher);
  expect(importindexAnsichtNativ.netz).not.toHaveBeenCalled();
});

it('entwertet eine manuelle Aktion sofort und akzeptiert bekannte Titel aus einem Teilergebnis', async () => {
  const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    importindexAnsichtNativ.fehler = true;
    await zeige('VersammlG');
    await act(async () => {
      await vi.waitFor(() => expect(arten()[0]).toBe('oeffnen'));
    });
    await act(async () => ergebnis.markiereZeile(0));
    expect(auswahl()).toBe('oeffnen');

    await act(async () => {
      indexAendern('VersG');
      expect(auswahl()).toBeUndefined();
    });
    expect(arten()).toEqual(['treffer', 'treffer']);
    expect(auswahl()).toBe('n1');
    await zeige('VersG');
    await act(async () => {
      await vi.waitFor(() => expect(auswahl()).toBe('oeffnen'));
    });
    expect(ergebnis.hinweise.fortschritt).toBeNull();
    expect(importindexAnsichtNativ.netz).not.toHaveBeenCalled();
  } finally {
    fehler.mockRestore();
  }
});

it('wartet bei erfolgloser unvollständiger Suche auf Treffer und bewahrt eine bewusst gewählte Zeile', async () => {
  const unvollstaendig = { ...fertig, erledigt: 0, vollstaendig: false, eintraege: [] };
  await zeige('433', unvollstaendig);
  expect(arten()).toEqual(['oeffnen']);
  expect(auswahl()).toBeUndefined();
  expect(ergebnis.hinweise.keinTreffer).toBeNull();
  await zeige('433');
  expect(auswahl()).toBe('n1');
  await act(async () => ergebnis.verschiebeMarkierung(-1));
  expect(auswahl()).toBe('oeffnen');
  await zeige('433', unvollstaendig);
  expect(auswahl()).toBe('oeffnen');
  await zeige(' 433', unvollstaendig);
  expect(auswahl()).toBeUndefined();
  await zeige(' 433', { ...fertig, eintraege: [] });
  expect(ergebnis.hinweise.keinTreffer).toBeTruthy();
  expect(auswahl()).toBe('oeffnen');
});
