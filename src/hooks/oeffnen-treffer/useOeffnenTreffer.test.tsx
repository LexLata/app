// @vitest-environment jsdom
// Gemeinsame Vorschlagsermittlung für Suchoverlay und mobile Öffnen-Ansichten:
// Treffer, Importindex bei Bedarf, Hinweise, Auswahlprüfung und Artikelkontext.
import {
  importindexAnsichtNativ,
  bereiteImportindexDateienVor,
} from '@/test/import/importindexAnsichtUmgebung';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { artikelkontextGesetz } from '@/test/gesetz/artikelkontext';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { leseImportindexZwischenspeicher } from '@/lib/import/importindex/importindex.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { SucheTreffer } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { useOeffnenTreffer } from './useOeffnenTreffer';

type Ergebnis = ReturnType<typeof useOeffnenTreffer>;
interface Eingaben {
  suchtext: string;
  gesetze?: GesetzDarstellung[];
  aktivesGesetz?: GesetzDarstellung | null;
  aktivesElementId?: string | null;
  gelesen?: boolean;
  wirdVorbereitet?: boolean;
}

let root: Root;
let ergebnis: Ergebnis;

function Probe({
  suchtext,
  gesetze = [],
  aktivesGesetz = null,
  aktivesElementId,
  gelesen = true,
  wirdVorbereitet = false,
}: Eingaben) {
  const aktuell = useOeffnenTreffer({
    suchtext,
    suchverzeichnis: {
      eintraege: alsSuchverzeichniseintraege(gesetze),
      gelesen,
      wirdVorbereitet,
      vorbereitungsText: 'Gesetzesliste wird vorbereitet …',
    },
    aktivesGesetz,
    aktivesElementId,
  });
  useEffect(() => {
    ergebnis = aktuell;
  });
  return null;
}

async function zeige(eingaben: Eingaben) {
  await act(async () => root.render(<Probe {...eingaben} />));
}

function titel(treffer: SucheTreffer) {
  return treffer.art === 'installiert'
    ? treffer.gesetzesreferenz.kurztitel
    : treffer.eintrag.kurztitel;
}
const kurztitel = () => ergebnis.zeilen.map(({ treffer }) => titel(treffer));
const indexLesungen = () =>
  importindexAnsichtNativ.lesen.mock.calls.filter(([pfad]) =>
    String(pfad).startsWith('importindizes/'),
  );
function fremdeAenderung() {
  const handler = importindexAnsichtNativ.listener.get('importindex-geaendert');
  if (!handler) throw Error('Ereignisanmeldung fehlt');
  handler({ payload: { kategorie: 'de-bund', inhaltGeaendert: true, absender: 'fenster-a' } });
}
function haltebereitesLesen() {
  let freigeben!: () => void;
  const sperre = new Promise<void>((r) => {
    freigeben = r;
  });
  const lesen = importindexAnsichtNativ.lesen.getMockImplementation();
  if (!lesen) throw Error('Dateileser fehlt');
  importindexAnsichtNativ.lesen.mockImplementation(async (p: string) => {
    if (p.startsWith('importindizes/')) await sperre;
    return lesen(p);
  });
  return freigeben;
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  bereiteImportindexDateienVor();
  // Ein früher geladener Bestand dieses Fensters gilt nach der fremden Änderung als veraltet.
  leseImportindexZwischenspeicher();
  await vi.waitFor(() =>
    expect(importindexAnsichtNativ.listener.has('importindex-geaendert')).toBe(true),
  );
  fremdeAenderung();
  importindexAnsichtNativ.lesen.mockClear();
  const container = document.createElement('main');
  document.body.append(container);
  root = createRoot(container);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('liefert installierte Normtreffer ohne Importindex und lässt sie sofort wählen', async () => {
  await zeige({ suchtext: '1', gesetze: [gesetzMitNormen(['§ 1'])] });
  expect(kurztitel()).toEqual(['TestG']);
  expect(ergebnis.zeilen[0]?.schluessel).toEqual(expect.any(String));
  expect(ergebnis.hinweise).toEqual({
    vorbereitung: null,
    importindexWirdGeladen: false,
    importindexFehler: false,
    keinTreffer: false,
  });
  const [erste] = ergebnis.zeilen;
  if (!erste) throw Error('Treffer fehlt');
  expect(ergebnis.waehlbar(erste.treffer)).toBe(true);
  expect(indexLesungen()).toEqual([]);
});

it('sperrt jede Auswahl, solange der benötigte Importindex lädt, und ergänzt danach die Importangebote', async () => {
  const freigeben = haltebereitesLesen();
  await zeige({ suchtext: 'b', gesetze: [gesetzMitNormen(['§ 1'], { kurztitel: 'BauGB' })] });
  expect(ergebnis.hinweise.importindexWirdGeladen).toBe(true);
  expect(ergebnis.hinweise.keinTreffer).toBe(false);
  const installiert = ergebnis.zeilen.find(({ treffer }) => treffer.art === 'installiert');
  if (!installiert) throw Error('Installierter Treffer fehlt');
  expect(ergebnis.waehlbar(installiert.treffer)).toBe(false);

  await act(async () => freigeben());
  await act(async () => {
    await vi.waitFor(() => expect(ergebnis.hinweise.importindexWirdGeladen).toBe(false));
  });
  expect(kurztitel()).toEqual(expect.arrayContaining(['BauGB', 'BGB']));
  for (const { treffer } of ergebnis.zeilen) expect(ergebnis.waehlbar(treffer)).toBe(true);
});

it('lässt einen reinen Normtreffer während der Indexprüfung einer früheren Eingabe sofort wählen', async () => {
  const freigeben = haltebereitesLesen();
  const gesetze = [gesetzMitNormen(['§ 1'], { kurztitel: 'BauGB' })];
  try {
    await zeige({ suchtext: 'baugb', gesetze });
    expect(ergebnis.hinweise.importindexWirdGeladen).toBe(true);
    await zeige({ suchtext: '1', gesetze });
    expect(ergebnis.hinweise.importindexWirdGeladen).toBe(false);
    expect(kurztitel()).toEqual(['BauGB']);
    const [erste] = ergebnis.zeilen;
    if (!erste) throw Error('Normtreffer fehlt');
    expect(ergebnis.waehlbar(erste.treffer)).toBe(true);
  } finally {
    await act(async () => freigeben());
  }
  expect(kurztitel()).toEqual(['BauGB']);
});

it('meldet einen fehlgeschlagenen Importindex statt „Kein Treffer“ und lässt installierte Treffer wählbar', async () => {
  importindexAnsichtNativ.lesen.mockRejectedValue(Error('unlesbar'));
  importindexAnsichtNativ.ressourcen.mockRejectedValue(Error('unlesbar'));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const gesetze = [gesetzMitNormen(['§ 1'])];
  await zeige({ suchtext: 'test', gesetze });
  await act(async () => {
    await vi.waitFor(() => expect(ergebnis.hinweise.importindexFehler).toBe(true));
  });
  expect(ergebnis.hinweise.keinTreffer).toBe(false);
  expect(ergebnis.hinweise.importindexWirdGeladen).toBe(false);
  expect(kurztitel()).toEqual(['TestG']);
  const [erste] = ergebnis.zeilen;
  if (!erste) throw Error('Treffer fehlt');
  expect(ergebnis.waehlbar(erste.treffer)).toBe(true);
  await zeige({ suchtext: '1', gesetze });
  expect(ergebnis.hinweise.importindexFehler).toBe(false);
  expect(kurztitel()).toEqual(['TestG']);
  const [norm] = ergebnis.zeilen;
  if (!norm) throw Error('Normtreffer fehlt');
  expect(ergebnis.waehlbar(norm.treffer)).toBe(true);
});

it('behandelt ein ungelesenes Suchverzeichnis auch mit eingegebenem Text als unbekannt', async () => {
  await zeige({ suchtext: 'Treu und Glauben', gelesen: false });
  expect(ergebnis.hinweise.keinTreffer).toBe(false);
  expect(indexLesungen()).toEqual([]);
});

it('meldet „Kein Treffer“ erst nach geladenem Index und nie bei leerer Eingabe', async () => {
  await zeige({ suchtext: 'zzzunbekannt' });
  await act(async () => {
    await vi.waitFor(() => expect(ergebnis.hinweise.importindexWirdGeladen).toBe(false));
  });
  expect(ergebnis.zeilen).toEqual([]);
  expect(ergebnis.hinweise.keinTreffer).toBe(true);
  await zeige({ suchtext: '   ', gelesen: false });
  expect(ergebnis.hinweise.keinTreffer).toBe(false);
});

it('zeigt die Vorbereitung des Suchverzeichnisses und unterdrückt dann „Kein Treffer“', async () => {
  await zeige({ suchtext: '9999', wirdVorbereitet: true });
  expect(ergebnis.hinweise.vorbereitung).toBe('Gesetzesliste wird vorbereitet …');
  expect(ergebnis.hinweise.keinTreffer).toBe(false);
});

it.each(['index', 'installiert'] as const)(
  'sperrt einen Treffer der Art %s, sobald der dafür benötigte Index entwertet wird',
  async (art) => {
    await zeige({
      suchtext: 'bgb',
      gesetze: art === 'installiert' ? [gesetzMitNormen(['§ 1'], { kurztitel: 'BGB' })] : [],
    });
    await act(async () => {
      await vi.waitFor(() => {
        expect(kurztitel()).toContain('BGB');
        expect(ergebnis.hinweise.importindexWirdGeladen).toBe(false);
      });
    });
    const zeile = ergebnis.zeilen.find(({ treffer }) => treffer.art === art);
    if (!zeile) throw Error('Treffer fehlt');
    expect(ergebnis.waehlbar(zeile.treffer)).toBe(true);
    haltebereitesLesen();
    fremdeAenderung();
    expect(ergebnis.waehlbar(zeile.treffer)).toBe(false);
  },
);

it('hält den Artikelkontext vom ersten Aufruf fest', async () => {
  const eg = artikelkontextGesetz();
  await zeige({ suchtext: '§ 4', gesetze: [eg], aktivesGesetz: eg, aktivesElementId: '246a-3' });
  const norm = () => {
    const treffer = ergebnis.zeilen[0]?.treffer;
    return treffer?.art === 'installiert' ? treffer.norm : undefined;
  };
  expect(norm()).toMatchObject({ xmlId: '246a-4', artikelNummer: '246a' });
  await zeige({ suchtext: '§ 4', gesetze: [eg], aktivesGesetz: eg, aktivesElementId: '229' });
  expect(norm()).toMatchObject({ xmlId: '246a-4', artikelNummer: '246a' });
});

it('sucht ohne aktives Element ohne Artikelkontext', async () => {
  const eg = artikelkontextGesetz();
  await zeige({ suchtext: '§ 4', gesetze: [eg], aktivesGesetz: eg });
  const treffer = ergebnis.zeilen[0]?.treffer;
  expect(treffer?.art === 'installiert' && treffer.norm).toMatchObject({ xmlId: '4' });
});

it.each([
  [false, ['DSGVO']],
  [true, ['DSGVO', 'VO 2099/1']],
])(
  'folgt der Einstellung zu EU-Durchführungsrechtsakten (eingeschaltet: %s)',
  async (eingeschaltet, erwartet) => {
    importindexAnsichtNativ.lokal.set(
      'importindizes/eu.xml',
      importindexFixture(
        'eu',
        '<gesetz typ="verordnung"><kurztitel>DSGVO</kurztitel><langtitel>Datenschutz</langtitel><abrufkennung>32016R0679</abrufkennung></gesetz>' +
          '<gesetz typ="durchfuehrungsverordnung"><kurztitel>VO 2099/1</kurztitel><langtitel>Datenschutz Durchführung</langtitel><abrufkennung>32099R0001</abrufkennung></gesetz>',
      ),
    );
    if (eingeschaltet) localStorage.setItem('lexlata.euDurchfuehrungsaktSuche', 'true');
    await zeige({ suchtext: 'datenschutz' });
    await act(async () => {
      await vi.waitFor(() => expect(ergebnis.hinweise.importindexWirdGeladen).toBe(false));
    });
    expect(kurztitel().filter((t) => erwartet.includes(t) || t.startsWith('VO 2099'))).toEqual(
      erwartet,
    );
  },
);
