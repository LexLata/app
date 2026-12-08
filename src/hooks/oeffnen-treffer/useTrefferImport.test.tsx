// @vitest-environment jsdom
// Importzustand je Trefferzeile: Ladesymbol, Sperrhinweis, Fehler mit Wiederholung,
// Statusmeldung und Verwerfen abgelöster Rückmeldungen.
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, assert, beforeEach, expect, it } from 'vitest';
import { importangebotsziel, useTrefferImport } from './oeffnen-treffer.index';
import { parseSuchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';

let root: Root;
let ergebnis: ReturnType<typeof useTrefferImport>;
type TrefferImportauftrag = Parameters<
  Parameters<ReturnType<typeof useTrefferImport>['waehle']>[1]
>[0];
const auftraege: TrefferImportauftrag[] = [];

let sichtbar = ['bgb', 'stgb'];
function Probe() {
  const wert = useTrefferImport(sichtbar);
  useLayoutEffect(() => {
    ergebnis = wert;
  });
  return null;
}

beforeEach(() => {
  auftraege.length = 0;
  sichtbar = ['bgb', 'stgb'];
  alleBannerSchliessen();
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
});
afterEach(() => act(() => root.unmount()));

function waehle(schluessel: string, kurztitel = 'BGB', eingabe = kurztitel) {
  const suche = { anfrage: parseSuchanfrage(eingabe), abrufkennung: `${schluessel}.xml` };
  act(() =>
    ergebnis.waehle({ schluessel, kurztitel, suche }, (auftrag) => auftraege.push(auftrag)),
  );
  const auftrag = auftraege.at(-1);
  assert(auftrag, 'Importauftrag fehlt');
  return auftrag;
}
const verbindungsfehler = { text: 'Keine Verbindung.', wiederholbar: true, keineVerbindung: true };

it('zeigt das Ladesymbol erst mit Importbeginn und verwirft es nach der Anzeige', () => {
  const auftrag = waehle('bgb');
  expect(auftrag.ohneFortschrittsbanner).toBe(true);
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false });

  act(() => auftrag.importBeginnt());
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: true });
  expect(ergebnis.zeile('stgb')).toEqual({ wirdImportiert: false });
  expect(ergebnis.statusmeldung).toBe('„BGB" wird importiert …');

  act(() => auftrag.melden(true));
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false });
  expect(ergebnis.statusmeldung).toBe('');
});

it('zeigt beim Warten auf eine Sperre den Hinweis als zweite Zeile', () => {
  const auftrag = waehle('bgb');
  act(() => auftrag.importBeginnt());
  act(() => auftrag.beiWartenAufSperre());
  const text = '„BGB" wird gerade an anderer Stelle gespeichert. Es wird danach geöffnet …';
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: true, hinweis: text });
  expect(ergebnis.statusmeldung).toBe(text);
});

it('zeigt Fehler in der Zeile und wiederholt bei erneuter Wahl, sofern wiederholbar', () => {
  const auftrag = waehle('bgb');
  act(() => {
    auftrag.fehlerZeigen(verbindungsfehler);
    auftrag.melden(false, 'nicht-lesbar');
  });
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false, fehler: 'Keine Verbindung.' });
  expect(ergebnis.statusmeldung).toBe('Keine Verbindung.');

  const wiederholung = waehle('bgb');
  expect(auftraege).toHaveLength(2);
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false });
  act(() => wiederholung.importBeginnt());
  expect(ergebnis.zeile('bgb').wirdImportiert).toBe(true);
});

it('startet dieselbe Zeile nicht erneut, solange sie läuft oder dauerhaft fehlschlug', () => {
  const auftrag = waehle('bgb');
  act(() => auftrag.importBeginnt());
  waehle('bgb');
  expect(auftraege).toHaveLength(1);

  act(() => auftrag.fehlerZeigen({ ...verbindungsfehler, wiederholbar: false }));
  waehle('bgb');
  expect(auftraege).toHaveLength(1);
});

it('verwirft Rückmeldungen einer abgelösten Auswahl', () => {
  const erster = waehle('bgb', 'BGB');
  const zweiter = waehle('stgb', 'StGB');
  act(() => {
    erster.importBeginnt();
    erster.fehlerZeigen(verbindungsfehler);
    erster.melden(false, 'nicht-lesbar');
  });
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false });
  act(() => zweiter.importBeginnt());
  expect(ergebnis.statusmeldung).toBe('„StGB" wird importiert …');
});

it('löscht bei neuer Eingabe nur Fehler; Zurücksetzen verwirft auch laufende Anzeigen', () => {
  const erster = waehle('bgb');
  act(() => erster.importBeginnt());
  act(() => ergebnis.eingabeGeaendert());
  expect(ergebnis.zeile('bgb').wirdImportiert).toBe(true);

  act(() => erster.fehlerZeigen(verbindungsfehler));
  act(() => ergebnis.eingabeGeaendert());
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false });

  const zweiter = waehle('bgb');
  act(() => zweiter.importBeginnt());
  act(() => ergebnis.zuruecksetzen());
  act(() => zweiter.beiWartenAufSperre());
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false });
  expect(ergebnis.statusmeldung).toBe('');
});

it('ersetzt bei geänderter Normeingabe derselben Zeile den Auftrag und behält das Ladesymbol', () => {
  const erster = waehle('bgb', 'BGB', '999 BGB');
  act(() => erster.importBeginnt());
  waehle('bgb', 'BGB', '999 BGB');
  expect(auftraege).toHaveLength(1);

  const zweiter = waehle('bgb', 'BGB', '1 BGB');
  expect(auftraege).toHaveLength(2);
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: true });
  act(() => erster.fehlerZeigen(verbindungsfehler));
  act(() => erster.melden(false, 'abgebrochen'));
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: true });
  act(() => zweiter.melden(true));
  expect(ergebnis.zeile('bgb')).toEqual({ wirdImportiert: false });
});

it('zeigt den Fehler einer ausgefilterten Zeile als Banner mit Wiederholung', () => {
  const auftrag = waehle('bgb');
  act(() => auftrag.importBeginnt());
  sichtbar = ['stgb'];
  act(() => root.render(<Probe />));
  act(() => {
    auftrag.fehlerZeigen(verbindungsfehler);
    auftrag.melden(false, 'nicht-lesbar');
  });
  expect(leseBannerStand()).toEqual([
    expect.objectContaining({ text: 'Keine Verbindung.', typ: 'warnung' }),
  ]);
  // Weitertippen lässt das Banner stehen; die Wiederholung startet den Auftrag neu.
  act(() => ergebnis.eingabeGeaendert());
  expect(leseBannerStand()).toHaveLength(1);
  act(() => leseBannerStand()[0]?.aktion?.onClick());
  expect(auftraege).toHaveLength(2);
  expect(leseBannerStand()).toEqual([]);
});

it('zeigt den Fehler einer sichtbaren Zeile ohne Banner', () => {
  const auftrag = waehle('bgb');
  act(() => auftrag.fehlerZeigen(verbindungsfehler));
  expect(ergebnis.zeile('bgb').fehler).toBe('Keine Verbindung.');
  expect(leseBannerStand()).toEqual([]);
});

it.each(['neue Wahl', 'Zurücksetzen', 'Schließen'])(
  'verwirft das Fehlerbanner nach %s und zeigt für den älteren Auftrag keines mehr',
  (weg) => {
    sichtbar = [];
    const erster = waehle('bgb');
    act(() => erster.fehlerZeigen(verbindungsfehler));
    expect(leseBannerStand()).toHaveLength(1);
    const zweiter = waehle('bgb', 'BGB', '1 BGB');
    if (weg === 'neue Wahl') waehle('stgb', 'StGB');
    else if (weg === 'Zurücksetzen') act(() => ergebnis.zuruecksetzen());
    else act(() => root.unmount());
    expect(leseBannerStand()).toEqual([]);
    act(() => zweiter.fehlerZeigen(verbindungsfehler));
    expect(leseBannerStand()).toEqual([]);
    if (weg === 'Schließen') root = createRoot(document.createElement('div'));
  },
);

it.each([
  ['EMRK', 'EMRK_europarat.xml', 'europarat'],
  ['Rom I', '32008R0593', 'eu'],
  ['LBO', 'lbo', undefined],
])(
  'öffnet das Importangebot %s aus der Suchquelle eu unter dem tatsächlichen Normgeber',
  (kurztitel, abrufkennung, normgeber) => {
    const anfrage = parseSuchanfrage(`6 ${kurztitel}`);
    expect(
      importangebotsziel(
        {
          art: 'index',
          quelle: 'eu',
          eintrag: { kurztitel, langtitel: 'Titel', abrufkennung, normgeber },
          gefundenUeber: kurztitel,
        },
        anfrage,
      ),
    ).toEqual({
      gesetzesreferenz: { kurztitel, normgeber: normgeber ?? 'eu' },
      suche: { anfrage, gefundenUeber: kurztitel, abrufkennung },
    });
  },
);
