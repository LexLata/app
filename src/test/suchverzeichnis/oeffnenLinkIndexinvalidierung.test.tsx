// @vitest-environment jsdom
// Echte OeffnenLinkauswahl über native Auftragsprüfungen und erfolgreiche Indexschreibungen hinweg.
import { suchverzeichnisTestdatei } from './suchverzeichnisFabriken';
import {
  importindexAnsichtNativ,
  bereiteImportindexDateienVor,
} from '@/test/import/importindexAnsichtUmgebung';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useOeffnenLinkNavigation } from '@/hooks/useOeffnenLinkNavigation';
import {
  leseImportindexZwischenspeicher,
  sucheKandidatenAlleQuellen,
  uebernehmeImportindexDatei,
} from '@/lib/import/importindex/importindex.index';
import { gesetzDarstellung, normaleNorm } from '@/test/gesetz/gesetzFabriken';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { useOeffnenLinkSteuerung } from '@/test/suchverzeichnis/oeffnenLinkSteuerung';

let root: Root;
let navigieren: ReturnType<typeof useOeffnenLinkNavigation>;
/** Öffnen über die echte Öffnungssteuerung, damit Importtreffer tatsächlich importieren. */
let steuerungOeffnen: ReturnType<typeof useOeffnenLinkSteuerung>;
const fehler = vi.fn();
const oeffnen = vi.fn();
function Host() {
  const steuerung = useOeffnenLinkSteuerung(oeffnen);
  const ausfuehren = useOeffnenLinkNavigation({
    zeigeSuchfehler: fehler,
  });
  useEffect(() => {
    navigieren = ausfuehren;
    steuerungOeffnen = steuerung;
  }, [ausfuehren, steuerung]);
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
    payload: { kategorie: 'de-bund', inhaltGeaendert: true, absender: 'fenster-a' },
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
      steuerungOeffnen,
    );
    await begonnen;
    await uebernehmeImportindexDatei(bund(nachher).replace('2026-10-01', '2026-10-29'));
    const aktuell = await sucheKandidatenAlleQuellen();
    expect(aktuell['de-bund'].some((e) => e.kurztitel === 'NeuG')).toBe(nachher);
    freigeben();
    expect(await lauf).toBe('erledigt');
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
  ).toBe('erledigt');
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

/** Hält das erste Lesen der mitgelieferten Europa-Datei an, bis alle Indexdateien gelesen sind. */
function halteErsteEuropadateilesung() {
  let freigeben!: () => void;
  let begonnen!: () => void;
  const sperre = new Promise<void>((r) => {
    freigeben = r;
  });
  const gesperrt = new Promise<void>((r) => {
    begonnen = r;
  });
  const ressource = importindexAnsichtNativ.ressourcen.getMockImplementation();
  if (!ressource) throw Error('Ressourcenmock fehlt');
  let erstes = true;
  importindexAnsichtNativ.ressourcen.mockImplementation(async (pfad: string) => {
    if (erstes && pfad.endsWith('EMRK_europarat.xml')) {
      erstes = false;
      begonnen();
      await sperre;
    }
    return ressource(pfad);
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
  const { start, freigeben } = halteErsteEuropadateilesung();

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
    payload: { kategorie: 'de-bund', inhaltGeaendert: true, absender: 'fenster-a' },
  });
  freigeben();
  expect(await lauf).toBe('erledigt');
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
    const { start, freigeben } = halteErsteEuropadateilesung();
    const laden = sucheKandidatenAlleQuellen();
    // Dieser Wartende läuft vor der bereits wartenden Hookfortsetzung.
    const invalidiert = laden.then(() => {
      importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', bund(false));
      importindexAnsichtNativ.listener.get('importindex-geaendert')?.({
        payload: { kategorie: 'de-bund', inhaltGeaendert: true, absender: 'fenster-a' },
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
    expect(await lauf).toBe('erledigt');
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

it.each([
  ['g', 'GG'],
  ['GAbc', 'GAbc'],
])('wählt bei der Gesetzeseingabe %s das Importangebot %s', async (suchtext, kurztitel) => {
  importindexAnsichtNativ.lokal.set(
    'importindizes/de-bund.xml',
    importindexFixture(
      'de-bund',
      '<gesetz><kurztitel>GAbc</kurztitel><langtitel>Gesetz A</langtitel><abrufkennung>gabc</abrufkennung></gesetz>' +
        '<gesetz><kurztitel>GG</kurztitel><langtitel>Grundgesetz</langtitel><abrufkennung>gg</abrufkennung></gesetz>',
    ),
  );
  expect(await navigieren({ type: 'oeffnen', suchtext }, async () => true, oeffnen)).toBe(
    'erledigt',
  );
  expect(oeffnen).toHaveBeenCalledTimes(1);
  expect(oeffnen).toHaveBeenCalledWith(
    { gesetzesreferenz: { kurztitel, normgeber: 'de-bund' } },
    expect.anything(),
  );
  expect(fehler).not.toHaveBeenCalled();
});

it('öffnet nach der Indexprüfung einen Importpräfix vor einem installierten Teiltreffer', async () => {
  const installiert = gesetzDarstellung({ kurztitel: 'AltNeuG' });
  importindexAnsichtNativ.lokal.set(
    'cache/suchverzeichnis.json',
    suchverzeichnisTestdatei([installiert]),
  );
  importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', bund(true));
  expect(await navigieren({ type: 'oeffnen', suchtext: 'neu' }, async () => true, oeffnen)).toBe(
    'erledigt',
  );
  expect(oeffnen).toHaveBeenCalledExactlyOnceWith(
    { gesetzesreferenz: { kurztitel: 'NeuG', normgeber: 'de-bund' } },
    expect.objectContaining({ suche: expect.objectContaining({ abrufkennung: 'neug' }) }),
  );
  expect(fehler).not.toHaveBeenCalled();
});
it.each([' § ', '99999'])('öffnet bei %j keinen bloßen Vorschlag automatisch', async (suchtext) => {
  const gesetz = gesetzDarstellung({ kurztitel: 'GG' });
  importindexAnsichtNativ.lokal.set(
    'cache/suchverzeichnis.json',
    suchverzeichnisTestdatei([gesetz]),
  );

  expect(await navigieren({ type: 'oeffnen', suchtext }, async () => true, oeffnen)).toBe(
    'erledigt',
  );
  expect(oeffnen).not.toHaveBeenCalled();
  expect(fehler).toHaveBeenCalledExactlyOnceWith({
    suchtext,
    meldung: 'Kein Treffer für diesen Link.',
    ohneAktivesGesetz: true,
  });
});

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
  ).toBe('erledigt');
  expect(oeffnen).toHaveBeenCalledExactlyOnceWith({
    gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
    xmlId: 'paragraph',
    nurInstalliert: true,
  });
  expect(fehler).not.toHaveBeenCalled();
});

it('bricht nach Fensterabbau ab, statt den Importindex endlos neu zu laden', async () => {
  window.dispatchEvent(new Event('pagehide'));
  const lauf = navigieren({ type: 'oeffnen', suchtext: 'NeuG' }, async () => true, oeffnen);
  const ergebnis = await Promise.race([
    lauf,
    new Promise((r) => setTimeout(() => r('haengt'), 1000)),
  ]);
  expect(ergebnis).toBe('unausfuehrbar');
  // Genau ein Ladevorgang: 9 Bestandslesungen (siehe oben) und 4 Ressourcen.
  expect(importindexLesungen()).toBe(13);
  expect(fehler).not.toHaveBeenCalled();
  expect(oeffnen).not.toHaveBeenCalled();
});
