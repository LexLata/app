// @vitest-environment jsdom
// Echte OeffnenLinkauswahl über native Auftragsprüfungen und erfolgreiche Indexschreibungen hinweg.
import { suchverzeichnisTestdatei } from './suchverzeichnisFabriken';
import {
  importindexAnsichtNativ,
  bereiteImportindexDateienVor,
} from '@/test/import/importindexAnsichtUmgebung';
import { act, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useOeffnenLinkNavigation } from '@/hooks/fenster/useOeffnenLinkNavigation';
import {
  leseImportindexZwischenspeicher,
  sucheKandidatenAlleQuellen,
  uebernehmeImportindexDatei,
} from '@/lib/import/importindex/importindex.index';
import { gesetzDarstellung, normaleNorm } from '@/test/gesetz/gesetzFabriken';
import { importindexFixture } from '@/test/import/europaImportFixtures';

let root: Root;
let navigieren: ReturnType<typeof useOeffnenLinkNavigation>;
const fehler = vi.fn();
const oeffnen = vi.fn();
function Host() {
  const importindexVorbereitungRef = useRef<Promise<void> | null>(Promise.resolve());
  const ausfuehren = useOeffnenLinkNavigation({
    importindexVorbereitungRef,
    zeigeSuchfehler: fehler,
  });
  useEffect(() => {
    navigieren = ausfuehren;
  }, [ausfuehren]);
  return null;
}
function bund(mitNeu: boolean) {
  return importindexFixture(
    'de-bund',
    mitNeu
      ? '<gesetz><kurztitel>NeuG</kurztitel><langtitel>Neues Gesetz</langtitel><abrufkennung>neug</abrufkennung></gesetz>'
      : '',
  );
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  bereiteImportindexDateienVor();
  importindexAnsichtNativ.lokal.set('cache/suchverzeichnis.json', suchverzeichnisTestdatei([]));
  fehler.mockReset();
  oeffnen.mockReset();
  leseImportindexZwischenspeicher();
  await vi.waitFor(() =>
    expect(importindexAnsichtNativ.listener.has('importindex-geaendert')).toBe(true),
  );
  importindexAnsichtNativ.listener.get('importindex-geaendert')?.({
    payload: { kategorie: 'de-bund', absender: 'fenster-a' },
  });
  const container = document.createElement('main');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Host />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it.each([
  { vorher: false, nachher: true, pruefung: 3 },
  { vorher: false, nachher: true, pruefung: 4 },
  { vorher: true, nachher: false, pruefung: 3 },
])(
  'entscheidet nach Indexänderung während Auftragsprüfung $pruefung mit dem aktuellen Angebot (zuvor: $vorher, danach: $nachher)',
  async ({ vorher, nachher, pruefung }) => {
    importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', bund(vorher));

    let freigeben!: () => void;
    let pruefungBegonnen!: () => void;
    const sperre = new Promise<void>((r) => {
      freigeben = r;
    });
    const begonnen = new Promise<void>((r) => {
      pruefungBegonnen = r;
    });
    let anzahl = 0;
    const istAktuell = async () => {
      if (++anzahl === pruefung) {
        pruefungBegonnen();
        await sperre;
      }
      return true;
    };
    const lauf = navigieren(
      { type: 'oeffnen', suchtext: 'NeuG' },

      istAktuell,
      oeffnen,
    );
    await begonnen;
    await uebernehmeImportindexDatei(bund(nachher).replace('2026-10-01', '2026-10-29'));
    const aktuell = await sucheKandidatenAlleQuellen();
    expect(aktuell['de-bund'].some((e) => e.kurztitel === 'NeuG')).toBe(nachher);
    freigeben();
    expect(await lauf).toBe(true);
    if (nachher) {
      expect(importindexAnsichtNativ.netz).toHaveBeenCalled();
      expect(fehler).not.toHaveBeenCalledWith(
        expect.objectContaining({ meldung: 'Kein Treffer für diesen Link.' }),
      );
    } else {
      expect(importindexAnsichtNativ.netz).not.toHaveBeenCalled();
      expect(fehler).toHaveBeenCalledExactlyOnceWith({
        suchtext: 'NeuG',
        meldung: 'Kein Treffer für diesen Link.',
        ohneAktivesGesetz: true,
      });
    }
    await erwarteKeineWeiterenLesungen();
  },
);

it('verwendet ein Teilergebnis einmalig ohne automatische erneute Dateilesungen', async () => {
  importindexAnsichtNativ.fehler = true;

  expect(
    await navigieren(
      { type: 'oeffnen', suchtext: 'NichtVorhanden' },

      async () => true,
      oeffnen,
    ),
  ).toBe(true);
  expect(fehler).toHaveBeenCalledExactlyOnceWith({
    suchtext: 'NichtVorhanden',
    meldung: 'Kein Treffer für diesen Link.',
    ohneAktivesGesetz: true,
  });
  expect(
    importindexAnsichtNativ.lesen.mock.calls.filter(
      ([pfad]) => !String(pfad).includes('cache/suchverzeichnis.json'),
    ),
  ).toHaveLength(9);
  expect(leseImportindexZwischenspeicher()).toBeUndefined();
  await erwarteKeineWeiterenLesungen();
});

/** Dateilesungen außer dem Suchverzeichnis-Cache. */
function importindexLesungen() {
  return (
    importindexAnsichtNativ.lesen.mock.calls.filter(
      ([pfad]) => !String(pfad).includes('cache/suchverzeichnis.json'),
    ).length + importindexAnsichtNativ.ressourcen.mock.calls.length
  );
}

/** Stellt sicher, dass nach kurzer Wartezeit keine erneuten Lesungen folgen. */
async function erwarteKeineWeiterenLesungen() {
  const lesungen = importindexLesungen();
  await new Promise((r) => setTimeout(r, 10));
  expect(importindexLesungen()).toBe(lesungen);
}

/** Hält das erste Lesen des Europa-Ordners an, bis alle Indexdateien gelesen sind. */
function halteErsteOrdnerlesung() {
  let freigeben!: () => void;
  let begonnen!: () => void;
  const sperre = new Promise<void>((r) => {
    freigeben = r;
  });
  const gesperrt = new Promise<void>((r) => {
    begonnen = r;
  });
  const ordner = importindexAnsichtNativ.ordner.getMockImplementation();
  if (!ordner) throw Error('Ordnermock fehlt');
  let erstes = true;
  importindexAnsichtNativ.ordner.mockImplementation(async (pfad: string) => {
    if (erstes) {
      erstes = false;
      begonnen();
      await sperre;
    }
    return ordner(pfad);
  });
  const start = gesperrt.then(() =>
    vi.waitFor(() =>
      expect(
        importindexAnsichtNativ.lesen.mock.calls.filter(
          ([pfad]) => !String(pfad).includes('cache/suchverzeichnis.json'),
        ).length,
      ).toBeGreaterThanOrEqual(9),
    ),
  );
  return { start, freigeben };
}

it('lädt das bereits aktuelle Teilergebnis nach Invalidierung im Ladevorgang nicht nochmals', async () => {
  importindexAnsichtNativ.fehler = true;
  const { start, freigeben } = halteErsteOrdnerlesung();

  const lauf = navigieren(
    { type: 'oeffnen', suchtext: 'NichtVorhanden' },

    async () => true,
    oeffnen,
  );
  await start;
  expect(
    importindexAnsichtNativ.lesen.mock.calls.filter(
      ([pfad]) => !String(pfad).includes('cache/suchverzeichnis.json'),
    ),
  ).toHaveLength(9);
  importindexAnsichtNativ.listener.get('importindex-geaendert')?.({
    payload: { kategorie: 'de-bund', absender: 'fenster-a' },
  });
  freigeben();
  expect(await lauf).toBe(true);
  expect(fehler).toHaveBeenCalledTimes(1);
  expect(
    importindexAnsichtNativ.lesen.mock.calls.filter(
      ([pfad]) => !String(pfad).includes('cache/suchverzeichnis.json'),
    ),
  ).toHaveLength(18);
});

it.each([false, true])(
  'verwirft eine weitere Invalidierung zwischen Ladeauflösung und Hookfortsetzung (Teilfehler: %s)',
  async (teilfehler) => {
    importindexAnsichtNativ.fehler = teilfehler;
    importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', bund(true));
    const { start, freigeben } = halteErsteOrdnerlesung();
    const laden = sucheKandidatenAlleQuellen();
    // Dieser Wartende läuft vor der bereits wartenden Hookfortsetzung.
    const invalidiert = laden.then(() => {
      importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', bund(false));
      importindexAnsichtNativ.listener.get('importindex-geaendert')?.({
        payload: { kategorie: 'de-bund', absender: 'fenster-a' },
      });
    });
    await start;

    const lauf = navigieren(
      { type: 'oeffnen', suchtext: 'NeuG' },

      async () => true,
      oeffnen,
    );
    // Native Prüfungen bis zum gemeinsamen laufenden Indexzugriff abarbeiten.
    await act(async () => {});
    freigeben();
    await invalidiert;
    expect(await lauf).toBe(true);
    expect(importindexAnsichtNativ.netz).not.toHaveBeenCalled();
    expect(fehler).toHaveBeenCalledExactlyOnceWith({
      suchtext: 'NeuG',
      meldung: 'Kein Treffer für diesen Link.',
      ohneAktivesGesetz: true,
    });
    expect(
      importindexAnsichtNativ.lesen.mock.calls.filter(
        ([pfad]) => !String(pfad).includes('cache/suchverzeichnis.json'),
      ),
    ).toHaveLength(18);
  },
);

it('öffnet beim Öffnen-Link zum exakten Gesetz die Hauptnorm vor der vorangestellten Anlage', async () => {
  const gesetz = gesetzDarstellung({
    kurztitel: 'LBO',
    elemente: [
      { typ: 'norm', data: normaleNorm({ xmlId: 'anlage', bezeichnung: 'Anlage 1' }) },
      { typ: 'norm', data: normaleNorm({ xmlId: 'paragraph', bezeichnung: '§ 1' }) },
    ],
  });
  importindexAnsichtNativ.lokal.set(
    'cache/suchverzeichnis.json',
    suchverzeichnisTestdatei([gesetz]),
  );

  expect(
    await navigieren(
      { type: 'oeffnen', suchtext: '1 LBO' },

      async () => true,
      oeffnen,
    ),
  ).toBe(true);
  expect(oeffnen).toHaveBeenCalledExactlyOnceWith({
    gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
    xmlId: 'paragraph',
    nurInstalliert: true,
  });
  expect(fehler).not.toHaveBeenCalled();
});
