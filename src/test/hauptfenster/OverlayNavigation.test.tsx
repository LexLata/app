// @vitest-environment jsdom
import { nativeAttrappeZuruecksetzen, io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { erzeugeGeladeneGesetze } from '@/lib/gesetz-laden/gesetz-laden.index';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { useTabGesetzBestand } from '@/desktop/hooks/tabs/useTabGesetzBestand';
import { tabFuerTest } from '@/test/tabs/tabFabriken';
import { setzeSuchverzeichnisTestdaten } from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
// OverlayNavigation.test.tsx
// Echte Overlays und Host schließen genau einmal vor der erfolgreichen Navigation.
import { normaleNorm, gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { useRef, act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { VerlaufOverlay } from '@/desktop/components/hauptfenster/verlauf-overlay/verlauf-overlay.index';
import { ungenutzteAktualisierungssteuerung } from '@/test/hauptfenster/appOverlayHostFixture';
import { OverlayHostMitSucheingabe } from '@/test/hauptfenster/OverlayHostMitSucheingabe';
import { useGesetzVerwaltung } from '@/desktop/hooks/tabs/useGesetzVerwaltung';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

const { laden, importieren } = vi.hoisted(() => ({
  laden: vi.fn(),
  importieren: vi.fn(),
}));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/gesetz/gesetz.index')>()),
  ladeAlleGesetze: laden,
}));
vi.mock('@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher', () => ({
  ladeAlleGesetzeskurzbefehle: async () => ({}),
}));
vi.mock('@/desktop/lib/plattform/menu/menu.index', () => ({ setzeAktiv: vi.fn() }));
vi.mock(import('@/lib/import/gesetzesimport/gesetzesimport.index'), async (original) => ({
  ...(await original()),
  importiereGesetzesreferenz: importieren,
}));
vi.mock('@/lib/import/importindex/importindex.index', async (original) => ({
  ...(await original<typeof import('@/lib/import/importindex/importindex.index')>()),
  istImportindexSuchbestandAktuell: () => true,
  sucheKandidatenAlleQuellen: async () => ({
    'de-bund': [
      {
        kurztitel: gesetz.kurztitel,
        langtitel: gesetz.langtitel,
        abrufkennung: `${gesetz.kurztitel}.xml`,
      },
    ],
    'de-bw': [],
    eu: [],
  }),
}));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));

const gesetz: GesetzDarstellung = gesetzDarstellung({
  kurztitel: 'BGB',
  langtitel: 'Bürgerliches Gesetzbuch',
  hatGliederungsartikel: false,
  elemente: [
    { typ: 'norm', data: normaleNorm({ id: 'n1', xmlId: 'p1', bezeichnung: '§ 1', absaetze: [] }) },
  ],
});
let root: Root;
let verlaufBestand: ReturnType<typeof erzeugeGeladeneGesetze>;
let ablauf: string[];
const wiederholungBeginnen = () => true;
let props: Omit<ComponentProps<typeof OverlayHostMitSucheingabe>, 'sucheingabe'> & {
  gesetze: GesetzDarstellung[];
};
beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '<main></main>';
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  nativeAttrappeZuruecksetzen();
  verlaufBestand = erzeugeGeladeneGesetze();
  verlaufBestand.uebernehmeGeladenes(gesetz);
  setzeSuchverzeichnisTestdaten([gesetz]);
  root = createRoot(document.querySelector('main')!);
  ablauf = [];
  props = {
    ladeGesetz: verlaufBestand.ladeGesetz,
    textDarstellung: {
      schriftgroesse: 19,
      silbentrennung: true,
      schriftart: 'serif',
      zeilenabstand: 1.5,
      blocksatz: false,
      satzNeuZeile: true,
    },
    aktivesOverlay: 'suche',
    onSchliessen: vi.fn(() => ablauf.push('schliessen')),
    gesetze: [gesetz],
    suchverzeichnis: {
      eintraege: alsSuchverzeichniseintraege([gesetz]),
      gelesen: true,
      wirdVorbereitet: false,
      wirdAktualisiert: false,
      vorbereitungsText: '',
    },
    aktiverTab: tabFuerTest({ id: 'tab', gesetz }),
    aktivesGesetz: gesetz,
    einklappZustandRef: { current: {} },
    gesetzeskurzbefehle: {},
    suchvorbelegung: 'BGB',
    verlauf: {
      eintraege: [
        {
          gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
          xmlId: 'p1',
        },
      ],
      position: 0,
    },
    gesetzesreferenzOeffnen: vi.fn(() => {
      ablauf.push('sofort-oeffnen');
      return () => {};
    }),
    verlaufNavigieren: vi.fn((_tabId, befehl, oeffnen) => {
      if (typeof befehl !== 'string') oeffnen(befehl, vi.fn(), wiederholungBeginnen);
    }),
    minimalistischerModus: false,
    onSuchmodusWechseln: vi.fn(),
    onLoeschen: vi.fn(),
    onUebersichtExportAktionAnmelden: () => {},
    onExportieren: vi.fn(),
    onDateienAbgelegt: vi.fn(),
    onGesetzeskurzbefehleGeaendert: vi.fn(),
    onNeuLadenNachImport: vi.fn(async () => {
      ablauf.push('neuladen');
    }),
    aktualisierungssteuerung: ungenutzteAktualisierungssteuerung,
    onDateiImportSchliessen: vi.fn(),
    onOeffnenNavigation: vi.fn(() => ablauf.push('einfuehrung')),
  };
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(async () => {
  verlaufBestand.beenden();
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
});
async function rendern() {
  setzeSuchverzeichnisTestdaten(props.gesetze);
  props.suchverzeichnis.eintraege = alsSuchverzeichniseintraege(props.gesetze);
  await act(async () => root.render(<OverlayHostMitSucheingabe {...props} />));
  if (props.aktivesOverlay === 'suche')
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(document.body.textContent).toContain('Bürgerliches Gesetzbuch');
    });
}
async function ereignis(ziel: EventTarget, typ: string, daten = {}) {
  const event = new window.Event(typ, { bubbles: true, cancelable: true });
  Object.assign(event, daten);
  await act(async () => {
    ziel.dispatchEvent(event);
  });
}
it.each([false, true])('Gesetz installiert, neuer Tab=%s', async (neu) => {
  await rendern();
  await ereignis(window, 'keydown', { key: 'Enter', ctrlKey: neu });
  expect(ablauf).toEqual(['schliessen', 'einfuehrung', 'sofort-oeffnen']);
  expect(props.gesetzesreferenzOeffnen).toHaveBeenCalledWith(
    {
      gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
      xmlId: undefined,
      nurInstalliert: true,
    },
    neu ? 'immer-neu' : 'aktiver-tab',
  );
  expect(importieren).not.toHaveBeenCalled();
});
function letzterOeffnungsaufruf() {
  const aufruf = vi.mocked(props.gesetzesreferenzOeffnen).mock.lastCall;
  assert(aufruf, 'Öffnung nicht gestartet');
  return aufruf;
}
function abschlussmeldung() {
  const melden = letzterOeffnungsaufruf()[3];
  assert(melden, 'Abschlussmeldung fehlt');
  return melden;
}
it.each([false, true])(
  'Importangebot: Öffnungssteuerung mit Zeilenanzeige, Schließen erst nach Anzeige (neuer Tab=%s)',
  async (neu) => {
    props.gesetze = [];
    await rendern();
    await ereignis(window, 'keydown', { key: 'Enter', metaKey: neu });
    expect(ablauf).toEqual(['sofort-oeffnen']);
    const aufruf = letzterOeffnungsaufruf();
    expect(aufruf.slice(0, 3)).toEqual([
      { gesetzesreferenz: { kurztitel: 'BGB', normgeber: 'de-bund' } },
      neu ? 'immer-neu' : 'aktiver-tab',
      undefined,
    ]);
    expect(aufruf[5]).toMatchObject({
      ohneFortschrittsbanner: true,
      suche: { abrufkennung: 'BGB.xml', anfrage: { suchtext: 'BGB' } },
    });
    await act(async () => abschlussmeldung()(true));
    expect(ablauf).toEqual(['sofort-oeffnen', 'einfuehrung', 'schliessen']);
    expect(importieren).not.toHaveBeenCalled();
  },
);
it.each([
  [false, 'nicht-lesbar'],
  [false, 'fehlt'],
  [false, 'abgebrochen'],
] as const)('Importangebot ohne Anzeige (%s, %s) lässt die Suche offen', async (erfolg, grund) => {
  props.gesetze = [];
  await rendern();
  await ereignis(window, 'keydown', { key: 'Enter' });
  await act(async () => abschlussmeldung()(erfolg, grund));
  expect(props.onOeffnenNavigation).not.toHaveBeenCalled();
  expect(ablauf).toEqual(['sofort-oeffnen']);
});
it('Importangebot mit fehlendem Normziel schließt nach der Anzeige', async () => {
  props.gesetze = [];
  await rendern();
  await ereignis(window, 'keydown', { key: 'Enter' });
  await act(async () => abschlussmeldung()(false, 'normziel'));
  expect(ablauf).toEqual(['sofort-oeffnen', 'einfuehrung', 'schliessen']);
});
it('Schließen während eines Imports bricht die Öffnung ab', async () => {
  props.gesetze = [];
  const abbrechen = vi.fn();
  props.gesetzesreferenzOeffnen = vi.fn(() => abbrechen);
  await rendern();
  await ereignis(window, 'keydown', { key: 'Enter' });
  await ereignis(window, 'keydown', { key: 'Escape' });
  props.aktivesOverlay = null;
  await act(async () => root.render(<OverlayHostMitSucheingabe {...props} />));
  expect(abbrechen).toHaveBeenCalledOnce();
  expect(props.onOeffnenNavigation).not.toHaveBeenCalled();
});
it.each(['dblclick', 'ctrl', 'meta', 'fehlend-dblclick', 'fehlend-ctrl'])(
  'Verlauf schließt vor Navigation: %s',
  async (weg) => {
    props.aktivesOverlay = 'verlauf';
    if (weg.startsWith('fehlend')) {
      props.gesetze = [];
      verlaufBestand.entferneGesetze([gesetz]);
    }
    await rendern();
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(document.body.textContent).toContain(
        props.gesetze.length ? '§\u00a01 BGB' : 'Eintrag nicht verfügbar BGB',
      );
    });
    const zeile = Array.from(document.querySelectorAll('span')).find(
      (el) =>
        el.textContent === (props.gesetze.length ? '§\u00a01 BGB' : 'Eintrag nicht verfügbar BGB'),
    )!.parentElement!;
    await ereignis(zeile, weg.endsWith('dblclick') ? 'dblclick' : 'mousedown', {
      ctrlKey: weg.endsWith('ctrl'),
      metaKey: weg === 'meta',
    });
    expect(ablauf).toEqual(['schliessen', 'sofort-oeffnen']);
    expect(props.gesetzesreferenzOeffnen).toHaveBeenCalledWith(
      {
        gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
        xmlId: 'p1',
        ...(weg.endsWith('dblclick') ? { ohneVerlauf: true } : {}),
      },
      weg.endsWith('dblclick') ? 'immer-aktiver-tab' : 'immer-neu',
      ...(weg.endsWith('dblclick') ? ['tab', expect.any(Function), wiederholungBeginnen] : []),
    );
  },
);
it('Verlauf-Vorschau navigiert nicht', async () => {
  props.aktivesOverlay = 'verlauf';
  await rendern();
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.body.textContent).toContain('§\u00a01 BGB');
  });
  const zeile = Array.from(document.querySelectorAll('span')).find(
    (el) => el.textContent === '§\u00a01 BGB',
  )!.parentElement!;
  await ereignis(zeile, 'click');
  expect(ablauf).toEqual([]);
});

it.each([false, true])('Verlauf übernimmt das Schließen selbst, neuer Tab=%s', async (neu) => {
  await act(async () =>
    root.render(
      <VerlaufOverlay
        textDarstellung={props.textDarstellung}
        ladeGesetz={verlaufBestand.ladeGesetz}
        verlauf={props.verlauf!}
        onSchliessen={props.onSchliessen}
        onOeffnen={() => ablauf.push('aktiver-tab')}
        onNeuenTabOeffnen={() => ablauf.push('immer-neu')}
      />,
    ),
  );
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.body.textContent).toContain('§\u00a01 BGB');
  });
  const zeile = Array.from(document.querySelectorAll('span')).find(
    (el) => el.textContent === '§\u00a01 BGB',
  )!.parentElement!;
  await ereignis(zeile, neu ? 'mousedown' : 'dblclick', { ctrlKey: neu });
  expect(ablauf).toEqual(['schliessen', neu ? 'immer-neu' : 'aktiver-tab']);
});

it('Anwendungspfad: Abgleich ersetzt den Sammellauf und schließt einmal vor Navigation', async () => {
  io.dateien.set(
    'gesetze/BGB_de-bund.xml',
    '<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz>Text</absatz></text></norm></inhalt></gesetz>',
  );
  importieren.mockResolvedValue({ erfolgreiche: [gesetz], fehlgeschlagene: [] });
  laden.mockResolvedValueOnce([gesetz]).mockRejectedValueOnce(new Error('Lesefehler'));
  let verwaltung!: ReturnType<typeof useGesetzVerwaltung>;
  function Anwendungspfad() {
    const tabsRef = useRef([]);
    verwaltung = useGesetzVerwaltung({
      ...useTabGesetzBestand(tabsRef),
      gesetzeTabsSchliessen: vi.fn(),
    });
    return (
      <OverlayHostMitSucheingabe {...props} onNeuLadenNachImport={verwaltung.gleicheGesetzeAb} />
    );
  }
  await act(async () => root.render(<Anwendungspfad />));
  await act(async () => {
    await verwaltung.gleicheGesetzeAb();
  });
  await act(async () => {
    await verwaltung.gleicheGesetzeAb();
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.querySelector('[data-idx="0"]')?.textContent).toContain('BGB');
  });
  await ereignis(window, 'keydown', { key: 'Enter' });
  expect(laden).not.toHaveBeenCalled();
  expect(ablauf).toEqual(['schliessen', 'einfuehrung', 'sofort-oeffnen']);
  expect(props.onSchliessen).toHaveBeenCalledOnce();
  expect(props.gesetzesreferenzOeffnen).toHaveBeenCalledWith(
    expect.objectContaining({
      gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
      nurInstalliert: true,
    }),
    'aktiver-tab',
  );
});

// Bestehende Szenarioattrappe des früheren Sammelwegs nur im Testzugang.
vi.mock('@/test/tabs/gesetzSpeicherTestzugang', async (original) => ({
  ...(await original<typeof import('@/test/tabs/gesetzSpeicherTestzugang')>()),
  ladeAlleGesetze: laden,
}));
