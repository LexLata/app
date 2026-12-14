// @vitest-environment jsdom
// P1-A6: Hinweis der Steuerung je Fehlerart des Datenbankindexabrufs. Ausnahmsweise wird
// die Sammelaktualisierung ersetzt; ihre Zuordnung der Fehlerart prüft
// gesetzAktualisierung.datenbank.test.ts.
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';

const aktualisiereGesetze = vi.hoisted(() => vi.fn());
vi.mock('@/lib/import/gesetzesimport/gesetzesimport.index', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  aktualisiereGesetze,
}));

import { useAktualisierungssteuerung, type Aktualisierungssteuerung } from './aktualisierung.index';

const dom = domTestWurzel();

function leeresErgebnis(indexfehler: 'nichtErreichbar' | 'fehlerhaft') {
  return {
    art: 'datenbankindexFehler',
    indexfehler,
    gepruefteReferenzen: [],
    uebersprungeneReferenzen: [],
    abgebrocheneReferenzen: [],
    nichtBegonneneReferenzen: [],
    aktualisierteReferenzen: [],
    unveraenderteGesetze: [],
    fehlgeschlagene: [],
    neueQuellabrufzeiten: [],
    nachricht: null,
  };
}

it.each([
  ['nichtErreichbar', 'Die LexLata-Datenbank ist derzeit nicht erreichbar.'],
  ['fehlerhaft', 'Der Index der LexLata-Datenbank ist fehlerhaft.'],
] as const)('zeigt bei Indexfehler „%s“ den passenden Hinweis', async (indexfehler, anfang) => {
  aktualisiereGesetze.mockResolvedValue(leeresErgebnis(indexfehler));
  let steuerung: Aktualisierungssteuerung | undefined;
  function Ansicht() {
    steuerung = useAktualisierungssteuerung({
      istAnsichtSichtbar: () => true,
      onInfoAktualisiert: () => {},
    });
    return null;
  }
  await act(async () => dom.root.render(<Ansicht />));
  const gesetze = alsSuchverzeichniseintraege([
    {
      kurztitel: 'A',
      langtitel: 'A',
      normgeber: 'de-bund',
      elemente: [],
      hatGliederungsartikel: false,
    },
  ]);
  await act(async () => steuerung?.gesammeltStarten(gesetze, { ueberDatenbank: true }));
  await act(async () => {});
  expect(steuerung?.abschluss).toMatch(new RegExp(`^${anfang}`));
  expect(steuerung?.abschluss).toContain(
    'entfernen Sie den Haken bei „Wenn möglich über die LexLata-Datenbank aktualisieren“',
  );
});
