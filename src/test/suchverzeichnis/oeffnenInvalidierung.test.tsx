// @vitest-environment jsdom
// Offene Desktop-/mobile Suche über echte Ansichten und Importmodule aktualisieren.
import {
  alsSuchverzeichniseintraege,
  suchverzeichnisTestdatei,
  DREISSIG_RANGLISTENREFERENZEN,
} from './suchverzeichnisFabriken';
import {
  importindexAnsichtNativ,
  bereiteImportindexDateienVor,
} from '@/test/import/importindexAnsichtUmgebung';
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OeffnenScreenFixture } from '@/test/suchverzeichnis/OeffnenScreenFixture';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { useImportindizesBereithalten } from '@/desktop/hooks/useImportindizesBereithalten';
import {
  leseImportindexZwischenspeicher,
  uebernehmeImportindexDatei,
  sucheKandidatenAlleQuellen,
} from '@/lib/import/importindex/importindex.index';
import { erzeugeSuchmessungBestand } from '@/test/import/suchmessungBestand';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { suchtrefferOeffnenFuerTest } from '@/test/suchverzeichnis/suchtrefferOeffnenFuerTest';
import { erstelleSpeicherbericht } from '@/lib/utils/speicherMessung';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { OeffnenOverlayProbe } from '@/test/suchverzeichnis/OeffnenOverlayProbe';

let root: Root;
const oeffnen = vi.fn();
function neuerBund(kurztitel: string) {
  return importindexFixture(
    'de-bund',
    `<gesetz><kurztitel>${kurztitel}</kurztitel><langtitel>Gesetz zur Prüfung</langtitel><abrufkennung>${kurztitel}.xml</abrufkennung></gesetz>`,
  );
}
function fremd() {
  const handler = importindexAnsichtNativ.listener.get('importindex-geaendert');
  if (!handler) throw Error('Ereignisanmeldung fehlt');
  handler({ payload: { kategorie: 'de-bund', absender: 'fenster-a' } });
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  HTMLElement.prototype.scrollIntoView = vi.fn();
  bereiteImportindexDateienVor();
  importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', neuerBund('AltGesetz'));
  oeffnen.mockReset();
  leseImportindexZwischenspeicher();
  await vi.waitFor(() =>
    expect(importindexAnsichtNativ.listener.has('importindex-geaendert')).toBe(true),
  );
  fremd();
  const container = document.createElement('main');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function anzeigen(mobil: boolean) {
  await act(async () =>
    root.render(
      mobil ? (
        <OeffnenScreenFixture onGesetzGewaehlt={oeffnen} />
      ) : (
        <OeffnenOverlayProbe
          gesetze={[]}
          aktivesGesetz={null}
          onSchliessen={() => {}}
          onGesetzOeffnen={oeffnen}
          onNeuenTabOeffnen={oeffnen}
          onInstalliertOeffnen={suchtrefferOeffnenFuerTest([], oeffnen, oeffnen)}
        />
      ),
    ),
  );
}
function eingeben(wert: string) {
  const input = document.querySelector('input');
  if (!input) throw Error('Suchfeld fehlt');
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (!setzen) throw Error('Browser-Eingabeschnittstelle fehlt');
  setzen.call(input, wert);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
async function suche(wert = 'Gesetz') {
  await act(async () => eingeben(wert));
}
function angebot() {
  const zeile = document.querySelector<HTMLElement>('[data-idx="0"]');
  if (!zeile) throw Error('Treffer fehlt');
  return zeile;
}
async function warteAuf(text: string) {
  await act(async () => {
    await vi.waitFor(() => expect(document.body.textContent).toContain(text));
  });
}
const ansichten = [false, true];
it.each(ansichten)(
  'aktualisiert eine offene Suche mit unverändertem Text (mobil: %s)',
  async (mobil) => {
    await anzeigen(mobil);
    await suche();
    await warteAuf('AltGesetz');
    importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', neuerBund('NeuGesetz'));
    await act(async () => fremd());
    await warteAuf('NeuGesetz');
    expect(document.body.textContent).not.toContain('AltGesetz');
    expect(document.querySelector('input')?.value).toBe('Gesetz');
  },
);
it.each(ansichten)(
  'sperrt alte Auswahl unmittelbar nach einem Signal vor Reacts Darstellung (mobil: %s)',
  async (mobil) => {
    await anzeigen(mobil);
    await suche();
    await warteAuf('AltGesetz');
    const alt = angebot();
    let freigeben!: () => void;
    const sperre = new Promise<void>((r) => {
      freigeben = r;
    });
    const lesen = importindexAnsichtNativ.lesen.getMockImplementation();
    if (!lesen) throw Error('Dateileser fehlt');
    importindexAnsichtNativ.lesen.mockImplementation(async (p: string) => {
      await sperre;
      return lesen(p);
    });
    await act(async () => {
      fremd();
      alt.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(document.body.textContent).not.toContain('AltGesetz');
    expect(document.body.textContent).not.toContain('wird importiert');
    expect(importindexAnsichtNativ.netz).not.toHaveBeenCalled();
    expect(oeffnen).not.toHaveBeenCalled();
    importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', neuerBund('NeuGesetz'));
    await act(async () => freigeben());
    await warteAuf('NeuGesetz');
  },
);
it.each(ansichten)(
  'übernimmt bei Invalidierung während des Ladens nur aktuelle Angebote (mobil: %s)',
  async (mobil) => {
    let freigeben!: () => void;
    const sperre = new Promise<void>((r) => {
      freigeben = r;
    });
    const lesen = importindexAnsichtNativ.lesen.getMockImplementation();
    if (!lesen) throw Error('Dateileser fehlt');
    let erster = true;
    importindexAnsichtNativ.lesen.mockImplementation(async (p: string) => {
      if (erster && p === 'importindizes/de-bw.xml') {
        erster = false;
        await sperre;
      }
      return lesen(p);
    });
    await anzeigen(mobil);
    await suche();
    await vi.waitFor(() => expect(erster).toBe(false));
    importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', neuerBund('NeuGesetz'));
    await act(async () => fremd());
    await warteAuf('NeuGesetz');
    await act(async () => freigeben());
    expect(document.body.textContent).not.toContain('AltGesetz');
    expect(document.body.textContent).toContain('NeuGesetz');
  },
);
it.each(ansichten)(
  'öffnet mit vollständigem Bestand erneut ohne Lesen oder Ladehinweis (mobil: %s)',
  async (mobil) => {
    await anzeigen(mobil);
    await suche();
    await warteAuf('AltGesetz');
    await act(async () => root.render(null));
    const lesungen = indexLesungen().length + importindexAnsichtNativ.ressourcen.mock.calls.length;
    await anzeigen(mobil);
    await suche();
    expect(document.body.textContent).toContain('AltGesetz');
    expect(document.body.textContent).not.toContain('werden geladen');
    expect(indexLesungen().length + importindexAnsichtNativ.ressourcen.mock.calls.length).toBe(
      lesungen,
    );
  },
);
it.each(ansichten)(
  'behält Teilergebnisse ohne Wiederholen beim Tippen; neuer Bedarf und erneutes Öffnen erlauben einen Versuch (mobil: %s)',
  async (mobil) => {
    importindexAnsichtNativ.fehler = true;
    // Ein installierter Normtreffer macht die reine Normeingabe „1“ indexfrei.
    importindexAnsichtNativ.lokal.set(
      'cache/suchverzeichnis.json',
      suchverzeichnisTestdatei([gesetzMitNormen(['§ 1'])]),
    );
    await anzeigen(mobil);
    await suche();
    await warteAuf('AltGesetz');
    expect(leseImportindexZwischenspeicher()).toBeUndefined();
    const lesungen = indexLesungen().length;
    await suche('Geset');
    await suche('Gesetz');
    expect(indexLesungen()).toHaveLength(lesungen);
    await suche('1');
    await warteAuf('TestG');
    await suche();
    await warteAuf('AltGesetz');
    expect(indexLesungen()).toHaveLength(lesungen + 9);
    await act(async () => root.render(null));
    await anzeigen(mobil);
    await suche();
    await warteAuf('AltGesetz');
    expect(indexLesungen()).toHaveLength(lesungen + 18);
    await act(async () => fremd());
    await warteAuf('AltGesetz');
    expect(indexLesungen()).toHaveLength(lesungen + 27);
  },
);
it('lädt ohne Indexbedarf nach einem Signal erst beim späteren Bedarf', async () => {
  // 30 installierte Gesetze der Rangliste füllen die leere Eingabe ohne Importangebote.
  importindexAnsichtNativ.lokal.set(
    'cache/suchverzeichnis.json',
    suchverzeichnisTestdatei(
      DREISSIG_RANGLISTENREFERENZEN.map(({ kurztitel, normgeber }) =>
        gesetzMitNormen(['§ 1'], { kurztitel, normgeber }),
      ),
    ),
  );
  const lesungen = indexLesungen().length;
  await anzeigen(false);
  await warteAuf('VwGO');
  expect(document.querySelectorAll('[data-idx]')).toHaveLength(30);
  expect(document.body.textContent).not.toContain('werden geladen');
  expect(indexLesungen()).toHaveLength(lesungen);
  await act(async () => fremd());
  expect(indexLesungen()).toHaveLength(lesungen);
  await suche();
  await warteAuf('AltGesetz');
});
it('aktualisiert die gemeinsamen Quellangebote auch in der mobilen Suche', async () => {
  await anzeigen(true);
  await suche('PolG');
  await warteAuf('Polizeigesetz');
  importindexAnsichtNativ.lokal.set(
    'importindizes/de-bw.xml',
    importindexFixture(
      'de-bw',
      '<gesetz><kurztitel>PolG</kurztitel><langtitel>Neues Polizeirecht</langtitel><abrufkennung>polg</abrufkennung></gesetz>',
    ),
  );
  await act(async () => fremd());
  await warteAuf('Neues Polizeirecht');
  expect(document.body.textContent).not.toContain('Polizeigesetz');
  await suche('DSGVO');
  await warteAuf('DSGVO');
});

function Bereithalten({
  start,
  vorbereitung,
}: {
  start: boolean;
  vorbereitung: React.RefObject<Promise<void> | null>;
}) {
  useImportindizesBereithalten(start, vorbereitung);
  return null;
}
it('hält erst nach beiden Startbarrieren einmalig und teilt einen bereits laufenden Suchzugriff', async () => {
  vi.useFakeTimers();
  let freigeben!: () => void;
  const vorbereitung = {
    current: new Promise<void>((r) => {
      freigeben = r;
    }),
  };
  await act(async () => root.render(<Bereithalten start={false} vorbereitung={vorbereitung} />));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(importindexAnsichtNativ.lesen).not.toHaveBeenCalled();
  await act(async () => root.render(<Bereithalten start vorbereitung={vorbereitung} />));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(importindexAnsichtNativ.lesen).not.toHaveBeenCalled();
  await act(async () => freigeben());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(249);
  });
  expect(importindexAnsichtNativ.lesen).not.toHaveBeenCalled();
  let ladefreigabe!: () => void;
  const sperre = new Promise<void>((r) => {
    ladefreigabe = r;
  });
  const lesen = importindexAnsichtNativ.lesen.getMockImplementation();
  if (!lesen) throw Error('Dateileser fehlt');
  importindexAnsichtNativ.lesen.mockImplementation(async (p: string) => {
    await sperre;
    return lesen(p);
  });
  const frueheSuche = sucheKandidatenAlleQuellen();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(indexLesungen()).toHaveLength(3);
  ladefreigabe();
  await act(async () => {
    await frueheSuche;
  });
  expect(indexLesungen()).toHaveLength(9);
  const lesungen = indexLesungen().length;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000);
  });
  expect(indexLesungen()).toHaveLength(lesungen);
  const posten = erstelleSpeicherbericht().posten.find((p) => p.name.startsWith('Importindizes'));
  expect(posten?.zeichen).toBeGreaterThan(0);
});
it.each(['Abbau', 'Teilfehler'])('wiederholt Bereithalten nicht nach %s', async (fall) => {
  vi.useFakeTimers();
  importindexAnsichtNativ.fehler = fall === 'Teilfehler';
  const vorbereitung = { current: Promise.resolve() };
  await act(async () => root.render(<Bereithalten start vorbereitung={vorbereitung} />));
  if (fall === 'Abbau') await act(async () => root.render(null));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(indexLesungen()).toHaveLength(fall === 'Abbau' ? 0 : 9);
  const lesungen = indexLesungen().length;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000);
  });
  expect(indexLesungen()).toHaveLength(lesungen);
});

function FruehesSignal() {
  useLayoutEffect(() => {
    importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', neuerBund('NeuGesetz'));
    fremd();
    angebot().click();
  }, []);
  return null;
}
it('erkennt auch ein Signal zwischen erstem Rendern und Anmeldung der Ansicht', async () => {
  await sucheKandidatenAlleQuellen();
  await act(async () =>
    root.render(
      <>
        <FruehesSignal />
        <OeffnenOverlayProbe
          gesetze={[]}
          aktivesGesetz={null}
          initialInput="Gesetz"
          onSchliessen={() => {}}
          onGesetzOeffnen={oeffnen}
          onNeuenTabOeffnen={oeffnen}
          onInstalliertOeffnen={suchtrefferOeffnenFuerTest([], oeffnen, oeffnen)}
        />
      </>,
    ),
  );
  await warteAuf('NeuGesetz');
  expect(document.body.textContent).not.toContain('AltGesetz');
});

it('aktualisiert die offene Suche auch nach einer echten lokalen Dateiübernahme', async () => {
  await anzeigen(false);
  await suche();
  await warteAuf('AltGesetz');
  await act(async () => {
    await uebernehmeImportindexDatei(neuerBund('NeuGesetz').replace('2026-10-01', '2026-10-29'));
  });
  await warteAuf('NeuGesetz');
  expect(document.body.textContent).not.toContain('AltGesetz');
});

it('verbindet schnelle Eingabe, Trefferregeln und warme Zweitöffnung im echten Overlay mit dem Referenzbestand', async () => {
  const bestand = erzeugeSuchmessungBestand();
  importindexAnsichtNativ.lokal.set(
    'cache/suchverzeichnis.json',
    suchverzeichnisTestdatei(bestand.gesetze),
  );
  for (const [normgeber, eintraege] of Object.entries(bestand.importindex)) {
    const quelle = normgeber === 'eu' ? 'eu' : normgeber === 'de-bw' ? 'de-bw' : 'de-bund';
    importindexAnsichtNativ.lokal.set(
      `importindizes/${normgeber}.xml`,
      importindexFixture(
        quelle,
        eintraege
          .map(
            (e) =>
              `<gesetz${e.typ ? ` typ="${e.typ}"` : ''}><kurztitel>${e.kurztitel}</kurztitel><langtitel>${e.langtitel}</langtitel><abrufkennung>${e.abrufkennung}</abrufkennung></gesetz>`,
          )
          .join(''),
      ),
    );
  }
  const overlay = (
    <OeffnenOverlayProbe
      gesetze={bestand.gesetze}
      aktivesGesetz={null}
      onSchliessen={() => {}}
      onGesetzOeffnen={oeffnen}
      onNeuenTabOeffnen={oeffnen}
      onInstalliertOeffnen={suchtrefferOeffnenFuerTest(bestand.gesetze, oeffnen, oeffnen)}
    />
  );
  await act(async () => root.render(overlay));
  await act(async () => {
    for (const zeichen of '2301') {
      const input = document.querySelector('input');
      if (!input) throw Error('Suchfeld fehlt');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: zeichen, bubbles: true }));
      eingeben(input.value + zeichen);
    }
  });
  expect(document.querySelector('input')?.value).toBe('2301');
  expect(document.querySelectorAll('[data-idx]').length).toBeGreaterThan(0);
  const bezeichnungen = Array.from(document.querySelectorAll('[data-idx] span'), (el) =>
    el.textContent?.replaceAll('\u00a0', ' '),
  );
  for (const gesetz of bestand.gesetze.filter((_g, i) => i % 20 === 0)) {
    expect(bezeichnungen).not.toContain(gesetz.kurztitel);
  }
  await suche('2301 pkhb 2012');
  await warteAuf('PKHB 2012');
  expect(document.querySelectorAll('[data-idx]')).toHaveLength(1);
  await suche('g');
  await act(async () => {
    const geladen = await sucheKandidatenAlleQuellen();
    expect(geladen['de-bund']).toHaveLength(7000);
    expect(geladen['de-bw']).toHaveLength(1200);
    expect(geladen.eu.length).toBeGreaterThanOrEqual(1500);
  });
  expect(document.querySelectorAll('[data-idx]')).toHaveLength(30);
  await act(async () => root.render(null));
  const lesungen = indexLesungen().length + importindexAnsichtNativ.ressourcen.mock.calls.length;
  await act(async () => root.render(overlay));
  await suche('g');
  expect(document.querySelectorAll('[data-idx]')).toHaveLength(30);
  expect(document.body.textContent).not.toContain('werden geladen');
  expect(indexLesungen().length + importindexAnsichtNativ.ressourcen.mock.calls.length).toBe(
    lesungen,
  );
});

it('übernimmt Installation, Änderung, Lesbarkeit und Löschung bei offenem Overlay und hält den Fensterbestand beim Wiederöffnen', async () => {
  const bgb = gesetzMitNormen(['§ 433'], {
    kurztitel: 'BGB',
    langtitel: 'Installiertes Bürgerliches Gesetzbuch',
  });
  const bgg = gesetzMitNormen(['§ 433'], {
    kurztitel: 'BGG',
    langtitel: 'Installiertes Gleichstellungsgesetz',
  });
  const cachepfad = 'cache/suchverzeichnis.json';
  const datei = (gesetze: (typeof bgb)[]) => suchverzeichnisTestdatei(gesetze);
  const index = (langtitel: string) =>
    importindexFixture(
      'de-bund',
      `<gesetz><kurztitel>BGB</kurztitel><langtitel>${langtitel}</langtitel><abrufkennung>bgb.xml</abrufkennung></gesetz>`,
    );
  importindexAnsichtNativ.lokal.set(cachepfad, datei([bgg]));
  importindexAnsichtNativ.lokal.set(
    'importindizes/de-bund.xml',
    index('Angebotenes Bürgerliches Gesetzbuch'),
  );
  const installieren = vi.fn();
  function Fenster({ offen }: { offen: boolean }) {
    const suchverzeichnis = useSuchverzeichnis();
    return offen ? (
      <OeffnenOverlayProbe
        suchverzeichnis={suchverzeichnis}
        gesetze={[]}
        aktivesGesetz={null}
        onSchliessen={() => {}}
        onInstalliertOeffnen={installieren}
      />
    ) : null;
  }
  async function bestaetigeStand(dateiinhalt: string) {
    importindexAnsichtNativ.lokal.set(cachepfad, dateiinhalt);
    const handler = importindexAnsichtNativ.listener.get('gesetze-geaendert');
    if (!handler) throw Error('Ereignisanmeldung fehlt');
    await act(async () => handler({ payload: { kategorie: '', absender: 'fenster-a' } }));
  }
  function entern() {
    return act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
  }

  await act(async () => root.render(<Fenster offen />));
  await suche('b');
  await warteAuf('Angebotenes Bürgerliches Gesetzbuch');
  await suche('bg');
  await suche('bgb');
  expect(document.querySelectorAll('[data-idx]')).toHaveLength(1);
  const importbestand = leseImportindexZwischenspeicher();
  expect(importbestand).toBeDefined();
  const indexlesungen = indexLesungen().length;

  await bestaetigeStand(datei([bgg, bgb]));
  expect(angebot().textContent).toContain('Installiertes Bürgerliches Gesetzbuch');
  expect(document.querySelectorAll('[data-idx]')).toHaveLength(1);

  await suche('bg');
  await suche('bgg');
  await act(async () => {
    eingeben('bgb');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  });
  expect(installieren.mock.calls.every(([referenz]) => referenz.kurztitel === 'BGB')).toBe(true);
  installieren.mockClear();
  await suche('bgg');
  await entern();
  await suche('bgb');
  await entern();
  expect(installieren.mock.calls).toEqual([
    [{ kurztitel: 'BGG', normgeber: 'de-bund' }, undefined, false],
    [{ kurztitel: 'BGB', normgeber: 'de-bund' }, undefined, false],
  ]);

  const umbenannt = { ...bgb, kurztitel: 'BGX', langtitel: 'Umbenanntes Gesetz' };
  await bestaetigeStand(datei([bgg, umbenannt]));
  expect(angebot().textContent).toContain('Angebotenes Bürgerliches Gesetzbuch');
  await suche('bgx');
  expect(angebot().textContent).toContain('Umbenanntes Gesetz');
  await bestaetigeStand(datei([bgg, bgb]));
  expect(document.querySelectorAll('[data-idx]')).toHaveLength(0);
  await suche('bgb');
  expect(angebot().textContent).toContain('Installiertes Bürgerliches Gesetzbuch');
  const unlesbar = {
    status: 'nicht-lesbar',
    kurztitel: bgb.kurztitel,
    normgeber: bgb.normgeber,
    dateistempel: { groesse: '1', aenderungszeit: '2' },
  };
  await bestaetigeStand(
    JSON.stringify({
      version: 1,
      abgeglichen: true,
      eintraege: [...alsSuchverzeichniseintraege([bgg]), unlesbar],
    }),
  );
  expect(angebot().textContent).toContain('Angebotenes Bürgerliches Gesetzbuch');
  await bestaetigeStand(datei([bgg, bgb]));
  expect(angebot().textContent).toContain('Installiertes Bürgerliches Gesetzbuch');
  await bestaetigeStand(datei([bgg]));
  expect(angebot().textContent).toContain('Angebotenes Bürgerliches Gesetzbuch');
  expect(leseImportindexZwischenspeicher()).toBe(importbestand);
  expect(indexLesungen()).toHaveLength(indexlesungen);

  importindexAnsichtNativ.lokal.set(
    'importindizes/de-bund.xml',
    index('Aktualisiertes Importangebot'),
  );
  await act(async () => fremd());
  await warteAuf('Aktualisiertes Importangebot');
  expect(document.body.textContent).not.toContain('Angebotenes Bürgerliches Gesetzbuch');

  await act(async () => root.render(<Fenster offen={false} />));
  const lesungen = importindexAnsichtNativ.lesen.mock.calls.length;
  await act(async () => root.render(<Fenster offen />));
  await suche('bgb');
  expect(angebot().textContent).toContain('Aktualisiertes Importangebot');
  expect(importindexAnsichtNativ.lesen).toHaveBeenCalledTimes(lesungen);

  await act(async () => root.render(null));
  fremd();
  await act(async () => root.render(<Fenster offen />));
  await suche('bgb');
  await warteAuf('Aktualisiertes Importangebot');
  expect(importindexAnsichtNativ.lesen.mock.calls.length).toBeGreaterThan(lesungen);
});

it.each([false, true])(
  'behält eine gültige Tastaturauswahl nach Schrumpfen und Wiederanwachsen (erneut erweitern: %s)',
  async (erweitern) => {
    const index = (titel: string[]) =>
      importindexFixture(
        'de-bund',
        titel
          .map(
            (t) =>
              `<gesetz><kurztitel>${t}</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>${t}.xml</abrufkennung></gesetz>`,
          )
          .join(''),
      );
    importindexAnsichtNativ.lokal.set(
      'importindizes/de-bund.xml',
      index(['AltGesetz', 'ZweitGesetz']),
    );
    await anzeigen(false);
    await suche();
    await warteAuf('ZweitGesetz');
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })));
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })));
    importindexAnsichtNativ.lokal.set('importindizes/de-bund.xml', index(['NeuGesetz']));
    await act(async () => fremd());
    await warteAuf('NeuGesetz');
    if (erweitern) {
      importindexAnsichtNativ.lokal.set(
        'importindizes/de-bund.xml',
        index(['NeuGesetz', 'ZweitGesetz']),
      );
      await act(async () => fremd());
      await warteAuf('ZweitGesetz');
    }
    expect(document.querySelector('input')?.value).toBe('Gesetz');
    expect(angebot().style.background).toContain('color-mix');
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
    await vi.waitFor(() => expect(importindexAnsichtNativ.netz).toHaveBeenCalled());
    expect(importindexAnsichtNativ.netz.mock.calls[0]?.[0]).toContain('neugesetz');
  },
);

function indexLesungen() {
  return importindexAnsichtNativ.lesen.mock.calls.filter(
    ([pfad]) => !String(pfad).includes('cache/suchverzeichnis.json'),
  );
}
