import { nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { setzeSuchverzeichnisTestdaten } from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
import { suchtrefferKopfangaben } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// OeffnenScreen.test.tsx
// Mobile Anzeigen schützen; Suchwert, Tastaturwert und Cursor-Messkopie bleiben original.
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { normaleNorm, gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { artikelkontextGesetz } from '@/test/gesetz/artikelkontext';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OeffnenScreenMitSuchverzeichnis as OeffnenScreen } from '@/test/suchverzeichnis/OeffnenScreenFixture';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import { mobileZielwahlFuerTest } from '@/test/suchverzeichnis/suchtrefferOeffnenFuerTest';

const mocks = vi.hoisted(() => ({
  fertigAnzeigen: false,
  kandidaten: vi.fn(),
  tastatur: vi.fn(),
  treffer: vi.fn(),
  brauchtIndex: vi.fn(),
  anfrage: {
    suchtext: undefined as string | undefined,
    artikelNummer: null as string | null,
    normNummer: null as string | null,
    erwaegungsgrundNummer: null,
    gesetzQuery: 'G',
  },
}));
vi.mock('@/lib/import/importindex/importindex.index', async (original) => ({
  ...(await original<typeof import('@/lib/import/importindex/importindex.index')>()),
  istImportindexSuchbestandAktuell: () => true,
  istImportindexSuchbestandVollstaendig: () => true,
  sucheKandidatenAlleQuellen: mocks.kandidaten,
}));
vi.mock('@/lib/domain/app/oeffnen/oeffnen.index', async (original) => ({
  ...(await original<typeof import('@/lib/domain/app/oeffnen/oeffnen.index')>()),
  // Vorschlagsvertrag über die Attrappen: Indexbedarf je Suchtext, Treffer je Index.
  berechneVorlaeufigeVorschlaege: (
    suchtext: string,
    eintraege: unknown,
    zuletzt: unknown,
    zeitpunkte: unknown,
    aktivesElementId: unknown,
  ) => ({
    suchtext,
    eintraege,
    zuletzt,
    zeitpunkte,
    aktivesElementId,
    anfrage: mocks.anfrage,
    installierteTreffer: [],
    brauchtImportindex: mocks.brauchtIndex(suchtext),
  }),
  vervollstaendigeVorschlaege: (
    v: {
      suchtext: string;
      eintraege: unknown;
      zuletzt: unknown;
      zeitpunkte: unknown;
      aktivesElementId: unknown;
    },
    index: unknown,
    eu: boolean,
  ) =>
    mocks.treffer(v.suchtext, v.eintraege, v.zuletzt, index, eu, v.zeitpunkte, v.aktivesElementId),
}));
vi.mock('@/components/oeffnen-bausteine/oeffnen-bausteine.index', async (original) => ({
  ...(await original<typeof import('@/components/oeffnen-bausteine/oeffnen-bausteine.index')>()),
  TrefferZeile: ({ onClick }: { onClick: () => void }) => (
    <button onClick={onClick}>Treffer</button>
  ),
}));
vi.mock('@/mobile/useLexLataTastatur', () => ({ useLexLataTastatur: mocks.tastatur }));
vi.mock('@/mobile/components/tastatur/LexLataTastatur', () => ({
  LexLataTastatur: ({ onFertig }: { onFertig: () => void }) =>
    mocks.fertigAnzeigen ? <button onClick={onFertig}>Fertig</button> : null,
}));
let root: Root;
let eingeben: (wert: string) => void;
let aktiverWert: string;
let cursorPosition: number;
beforeEach(() => {
  vi.useFakeTimers();
  mocks.fertigAnzeigen = false;
  Object.assign(mocks.anfrage, {
    suchtext: undefined,
    normNummer: null,
    artikelNummer: null,
    erwaegungsgrundNummer: null,
    gesetzQuery: 'G',
  });
  mocks.brauchtIndex.mockReturnValue(false);
  mocks.treffer.mockReturnValue([
    { art: 'index', eintrag: { kurztitel: 'Art. 1 Abs. 1', abrufkennung: 'original-link' } },
  ]);
  const dom = parseHTML('<html><body><main></main></body></html>');
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get: () => 0,
  });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => 200,
  });
  // Dargestellte Geometrie des Eingabefelds liefert der Browser (linkedom kennt kein Layout).
  Object.assign(dom.window, {
    getComputedStyle: () => ({ paddingLeft: '8px', paddingRight: '44px', borderLeftWidth: '1px' }),
  });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'scrollLeft', {
    configurable: true,
    writable: true,
    value: 0,
  });
  nativeAttrappeZuruecksetzen();
  setzeSuchverzeichnisTestdaten([]);
  root = createRoot(document.querySelector('main')!);
  cursorPosition = 7;
  mocks.tastatur.mockImplementation(({ wert, onWertAendern }) => {
    aktiverWert = wert;
    eingeben = onWertAendern;
    return {
      tastaturSichtbar: true,
      cursorPosition,
      inputProps: { readOnly: true },
      schliessen: vi.fn(),
    };
  });
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const leereGesetze: GesetzDarstellung[] = [];
async function rendern(gesetze = leereGesetze, onGesetzGewaehlt = vi.fn()) {
  setzeSuchverzeichnisTestdaten(gesetze);
  await act(async () =>
    root.render(
      <OeffnenScreen
        zuletztGezeigtesGesetz={null}
        {...mobileZielwahlFuerTest(gesetze, onGesetzGewaehlt)}
        lexlataTastaturAktiv
      />,
    ),
  );
}
it('misst den originalen Suchwert und erhält ihn neben der Trefferliste', async () => {
  await rendern();
  const original = '§  9999 Abs. 1\tArt. 2\n';
  act(() => eingeben(original));
  const input = document.querySelector('input')!;
  const mirror = document.querySelector<HTMLSpanElement>('span[aria-hidden]')!;
  expect(input.value).toBe(original);
  expect(input.getAttribute('readOnly')).toBe('');
  expect(aktiverWert).toBe(original);
  expect(mirror.textContent).toBe(original.slice(0, cursorPosition));
  expect(mirror.style.visibility).toBe('hidden');
  // Reale Breite wird vom Browser geliefert; hier wird deren Verbrauch geprüft.
  Object.defineProperty(mirror, 'offsetWidth', { get: () => 73 });
  Object.defineProperty(input, 'clientWidth', { get: () => 200 });
  input.scrollLeft = 0;
  cursorPosition++;
  await rendern();
  // Rahmen 1 + Innenabstand 8 + gemessene Textbreite 73.
  expect(document.querySelector<HTMLElement>('.custom-cursor')!.style.left).toBe('82px');
  expect(input.disabled).toBe(false);
  expect(input.value).toBe(original);
  expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Treffer')).toBe(
    true,
  );
});

it('aktualisiert Treffer nach dem Laden des Importindex und berechnet bei gleichem Stand nicht neu', async () => {
  mocks.brauchtIndex.mockReturnValue(true);
  let indexLiefern!: (wert: unknown) => void;
  mocks.kandidaten.mockImplementation(
    () =>
      new Promise((resolve) => {
        indexLiefern = resolve;
      }),
  );
  mocks.treffer.mockImplementation((_suchtext, _gesetze, _zuletzt, index) =>
    index
      ? index['de-bund'].map((eintrag: { kurztitel: string }) => ({ art: 'index', eintrag }))
      : [],
  );
  await rendern();
  await act(async () => vi.dynamicImportSettled());
  const vorher = mocks.treffer.mock.calls.length;
  await rendern();
  expect(mocks.treffer).toHaveBeenCalledTimes(vorher);
  expect(document.querySelectorAll('button')).toHaveLength(0);
  const bund = [{ kurztitel: 'BGB', abrufkennung: 'bgb' }];
  await act(async () => indexLiefern({ 'de-bund': bund, 'de-bw': [], eu: [] }));
  expect(mocks.treffer).toHaveBeenCalledTimes(vorher + 1);
  expect(mocks.treffer.mock.lastCall?.[3]).toEqual({ 'de-bund': bund, 'de-bw': [], eu: [] });
  expect(document.querySelectorAll('button')).toHaveLength(1);
  await rendern();
  expect(mocks.treffer).toHaveBeenCalledTimes(vorher + 1);
});

it('übergibt gemeinsame Importangebote mit stabiler Identität über Eingabewechsel hinweg', async () => {
  mocks.brauchtIndex.mockReturnValue(true);
  const bund = [{ kurztitel: 'GG', abrufkennung: 'gg' }];
  mocks.kandidaten.mockResolvedValue({
    'de-bund': bund,
    'de-bw': [{ kurztitel: 'PolG', abrufkennung: 'polg' }],
    eu: [{ kurztitel: 'DSGVO', abrufkennung: '32016R0679' }],
  });
  mocks.treffer.mockReturnValue([]);
  await rendern();
  await act(async () => vi.dynamicImportSettled());
  const erster = mocks.treffer.mock.lastCall?.[3];
  expect(erster).toEqual({
    'de-bund': bund,
    'de-bw': [{ kurztitel: 'PolG', abrufkennung: 'polg' }],
    eu: [{ kurztitel: 'DSGVO', abrufkennung: '32016R0679' }],
  });
  await act(async () => eingeben('1'));
  await act(async () => eingeben('12'));
  expect(mocks.treffer.mock.lastCall?.[0]).toBe('12');
  expect(mocks.treffer.mock.lastCall?.[3]).toBe(erster);
});

it('übergibt beim exakten Zahlbeginn-Titel die richtige Abrufkennung und die ursprüngliche Anfrage', async () => {
  const { berechneTreffer, parseSuchanfrage } = await vi.importActual<
    typeof import('@/lib/domain/app/oeffnen/oeffnen.index')
  >('@/lib/domain/app/oeffnen/oeffnen.index');
  const gesetz = {
    kurztitel: '2. PKHB 2012',
    langtitel: '',
    normgeber: 'de-bund',
    hatGliederungsartikel: false,
    elemente: [
      {
        typ: 'norm' as const,
        data: normaleNorm({ id: '1', xmlId: 'ziel-1', bezeichnung: '§ 1', absaetze: [] }),
      },
    ],
  };
  Object.assign(mocks.anfrage, parseSuchanfrage('1 2. PKHB 2012'));
  mocks.brauchtIndex.mockReturnValue(true);
  mocks.kandidaten.mockResolvedValue({
    'de-bund': [
      { kurztitel: 'PKHB 2012', langtitel: '', abrufkennung: 'falsch' },
      { kurztitel: gesetz.kurztitel, langtitel: '', abrufkennung: 'richtig' },
    ],
    'de-bw': [],
    eu: [],
  });
  mocks.treffer.mockImplementation(berechneTreffer);
  const gewaehlt = vi.fn();
  await act(async () =>
    root.render(
      <OeffnenScreen
        zuletztGezeigtesGesetz={null}
        onTrefferGewaehlt={vi.fn()}
        onImportangebotOeffnen={gewaehlt}
        lexlataTastaturAktiv
      />,
    ),
  );
  await act(async () => eingeben('1 2. PKHB 2012'));
  await act(async () => document.querySelectorAll('button')[1]!.click());
  expect(gewaehlt).toHaveBeenCalledWith(
    { kurztitel: gesetz.kurztitel, normgeber: 'de-bund' },
    expect.objectContaining({
      suche: expect.objectContaining({
        abrufkennung: 'richtig',
        anfrage: parseSuchanfrage('1 2. PKHB 2012'),
      }),
    }),
  );
});

it('hält mobile namensgleiche Treffer verschiedener und fehlender Normgeber getrennt', async () => {
  const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const gesetze = ['de-bund', 'de-bw', 'unbekannt'].map((normgeber) => ({
    kurztitel: 'TestG',
    langtitel: '',
    normgeber,
    elemente: [],
    hatGliederungsartikel: false,
  }));
  mocks.treffer.mockReturnValue(
    gesetze.map((gesetz) => ({ art: 'installiert', ...suchtrefferKopfangaben(gesetz) })),
  );
  const gewaehlt = vi.fn();
  await act(async () =>
    root.render(
      <OeffnenScreen
        zuletztGezeigtesGesetz={null}
        {...mobileZielwahlFuerTest(gesetze, gewaehlt)}
        lexlataTastaturAktiv
      />,
    ),
  );
  for (let i = 0; i < gesetze.length; i++) {
    await act(async () => document.querySelectorAll('button')[i]!.click());
    expect(gewaehlt).toHaveBeenLastCalledWith(gesetze[i], undefined);
  }
  expect(fehler).not.toHaveBeenCalled();
  fehler.mockRestore();
});

it('prüft den Indexbedarf mit vollständigem Zahlentitel statt der vorläufigen Gesetzeseingabe', async () => {
  await rendern();
  act(() => eingeben('6 2004/38/EG'));
  expect(mocks.brauchtIndex).toHaveBeenLastCalledWith('6 2004/38/EG');
});

it('öffnet mobil mit echten Treffern beim Antippen die gewählte Norm und mit Fertig die erste Norm', async () => {
  const { berechneTreffer, parseSuchanfrage } = await vi.importActual<
    typeof import('@/lib/domain/app/oeffnen/oeffnen.index')
  >('@/lib/domain/app/oeffnen/oeffnen.index');
  mocks.fertigAnzeigen = true;
  const gesetze = ['A', 'B'].map((kurztitel) =>
    gesetzDarstellung({
      kurztitel,
      elemente: [
        { typ: 'norm', data: normaleNorm({ xmlId: `ziel-${kurztitel}`, bezeichnung: '§ 1' }) },
      ],
    }),
  );
  mocks.treffer.mockImplementation(berechneTreffer);
  Object.assign(mocks.anfrage, parseSuchanfrage('1'));
  const gewaehlt = vi.fn();
  await rendern(gesetze, gewaehlt);
  act(() => eingeben('1'));
  const trefferButtons = [...document.querySelectorAll('button')].filter(
    (button) => button.textContent === 'Treffer',
  );
  act(() => trefferButtons.at(1)?.click());
  expect(gewaehlt).toHaveBeenLastCalledWith(gesetze[1], 'ziel-B');
  act(() =>
    [...document.querySelectorAll('button')]
      .find((button) => button.textContent === 'Fertig')
      ?.click(),
  );
  expect(gewaehlt).toHaveBeenLastCalledWith(gesetze[0], 'ziel-A');
});

it('zeigt mobil alle Nebennormen des exakten Gesetzes und öffnet Anlage oder Hauptnorm ohne doppelte Schlüssel', async () => {
  const { berechneTreffer, parseSuchanfrage } = await vi.importActual<
    typeof import('@/lib/domain/app/oeffnen/oeffnen.index')
  >('@/lib/domain/app/oeffnen/oeffnen.index');
  const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const gesetz = gesetzDarstellung({
    kurztitel: 'LBO',
    elemente: [
      { typ: 'norm', data: normaleNorm({ xmlId: 'anlage', bezeichnung: 'Anlage 1' }) },
      { typ: 'norm', data: normaleNorm({ xmlId: 'paragraph', bezeichnung: '§ 1' }) },
    ],
  });
  mocks.fertigAnzeigen = true;
  mocks.treffer.mockImplementation(berechneTreffer);
  Object.assign(mocks.anfrage, parseSuchanfrage('1 LBO'));
  const gewaehlt = vi.fn();
  await rendern([gesetz], gewaehlt);
  act(() => eingeben('1 LBO'));
  const treffer = [...document.querySelectorAll('button')].filter(
    (b) => b.textContent === 'Treffer',
  );
  expect(treffer).toHaveLength(2);
  act(() => treffer.at(1)?.click());
  expect(gewaehlt).toHaveBeenLastCalledWith(gesetz, 'anlage');
  act(() =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Fertig')?.click(),
  );
  expect(gewaehlt).toHaveBeenLastCalledWith(gesetz, 'paragraph');
  expect(fehler).not.toHaveBeenCalled();
  fehler.mockRestore();
});

it('richtet die Cursor-Messung bei einem Wechsel der UI-Größe nach der dargestellten Eingabeschrift aus', async () => {
  // Browserersatz: Geometrie und Textbreite folgen den tatsächlich gesetzten
  // Inline-Stilen (Schriftgröße, Innenabstand, Rahmen), nicht festen Werten.
  const px = (wert: string | undefined) => parseFloat(wert ?? '') || 0;
  Object.assign(window, {
    getComputedStyle: (el: HTMLElement) => {
      const [, horizontal] = el.style.padding.split(' ');
      return {
        paddingLeft: horizontal,
        paddingRight: el.style.paddingRight,
        borderLeftWidth: el.style.border.split(' ')[0],
      };
    },
  });
  const ZEICHENBREITE_JE_PX = 0.5;
  Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return (this.textContent ?? '').length * px(this.style.fontSize) * ZEICHENBREITE_JE_PX;
    },
  });
  const lang = 'Bürgerliches Gesetzbuch § 823 Abs. 1 Satz 2';
  cursorPosition = lang.length;
  const inGroesse = (faktor: number) =>
    act(async () =>
      root.render(
        <UiGroesseContext.Provider value={{ faktor, plattformart: 'mobile' }}>
          <OeffnenScreen
            zuletztGezeigtesGesetz={null}
            {...mobileZielwahlFuerTest([], vi.fn())}
            lexlataTastaturAktiv
          />
        </UiGroesseContext.Provider>,
      ),
    );
  const messung: number[] = [];
  for (const [faktor, schrift, innenLinks, rechts] of [
    [1, 16, 8, 44],
    // Klein: Eingabeschrift bleibt 16 px (iOS-Fokus-Zoom), nur der Innenabstand schrumpft.
    [0.9, 16, 7, 44],
    [1.15, 18, 9, 51],
  ] as const) {
    await inGroesse(faktor);
    if (faktor === 1) act(() => eingeben(lang));
    const input = document.querySelector('input') ?? fehlt();
    const mirror = document.querySelector<HTMLSpanElement>('span[aria-hidden]') ?? fehlt();
    expect(input.style.fontSize).toBe(`${schrift}px`);
    expect(mirror.style.fontSize).toBe(input.style.fontSize);
    expect(mirror.style.fontWeight).toBe(input.style.fontWeight);
    const textbreite = lang.length * schrift * ZEICHENBREITE_JE_PX;
    const sichtbar = 200 - innenLinks - rechts;
    // Lange Eingabe: Feld ist gescrollt, Cursor steht sichtbar mindestens 4 px vor dem rechten Rand.
    expect(input.scrollLeft).toBeGreaterThan(0);
    expect(textbreite - input.scrollLeft).toBeLessThanOrEqual(sichtbar - 4);
    expect(textbreite - input.scrollLeft).toBeGreaterThanOrEqual(sichtbar - 4 - 1);
    const links = 1 + innenLinks + textbreite - input.scrollLeft;
    expect((document.querySelector<HTMLElement>('.custom-cursor') ?? fehlt()).style.left).toBe(
      `${links}px`,
    );
    messung.push(input.scrollLeft);
  }
  expect(messung[2]).toBeGreaterThan(messung[0] ?? 0);
});

function fehlt(): never {
  throw new Error('Element fehlt');
}

it('sperrt Antippen und Fertig, solange der benötigte Importindex lädt, auch für installierte Treffer', async () => {
  const { berechneTreffer } = await vi.importActual<
    typeof import('@/lib/domain/app/oeffnen/oeffnen.index')
  >('@/lib/domain/app/oeffnen/oeffnen.index');
  mocks.fertigAnzeigen = true;
  mocks.brauchtIndex.mockReturnValue(true);
  let indexLiefern!: (wert: unknown) => void;
  mocks.kandidaten.mockImplementation(
    () =>
      new Promise((resolve) => {
        indexLiefern = resolve;
      }),
  );
  mocks.treffer.mockImplementation(berechneTreffer);
  const gesetz = gesetzDarstellung({
    kurztitel: 'GVG',
    elemente: [{ typ: 'norm', data: normaleNorm({ xmlId: 'ziel', bezeichnung: '§ 1' }) }],
  });
  const gewaehlt = vi.fn();
  await rendern([gesetz], gewaehlt);
  act(() => eingeben('GVG'));
  expect(document.body.textContent).toContain('Importangebote werden geladen');
  const treffer = () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Treffer');
  const fertig = () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Fertig');
  act(() => treffer()?.click());
  act(() => fertig()?.click());
  expect(gewaehlt).not.toHaveBeenCalled();
  await act(async () => indexLiefern({ 'de-bund': [], 'de-bw': [], eu: [] }));
  expect(document.body.textContent).not.toContain('Importangebote werden geladen');
  act(() => treffer()?.click());
  expect(gewaehlt).toHaveBeenCalledWith(gesetz, undefined);
});

it('übergibt das beim Öffnen aktive Element als Artikelkontext an die Trefferberechnung', async () => {
  const gesetz = artikelkontextGesetz();
  setzeSuchverzeichnisTestdaten([gesetz]);
  const ansicht = (xmlId: string) => (
    <OeffnenScreen
      zuletztGezeigtesGesetz={gesetz}
      aktivesElement={{ gesetzesreferenz: gesetz, xmlId }}
      onTrefferGewaehlt={vi.fn()}
      onImportangebotOeffnen={vi.fn()}
      lexlataTastaturAktiv
    />
  );
  await act(async () => root.render(ansicht('246a-3')));
  act(() => eingeben('§ 4'));
  expect(mocks.treffer.mock.lastCall?.[6]).toBe('246a-3');
  await act(async () => root.render(ansicht('229')));
  act(() => eingeben('§ 4 '));
  expect(mocks.treffer.mock.lastCall?.[6]).toBe('246a-3');
});

it('nimmt ein aktives Element aus einem anderen Gesetz nicht als Artikelkontext', async () => {
  const gesetz = artikelkontextGesetz();
  setzeSuchverzeichnisTestdaten([gesetz]);
  await act(async () =>
    root.render(
      <OeffnenScreen
        zuletztGezeigtesGesetz={gesetz}
        aktivesElement={{
          gesetzesreferenz: { normgeber: gesetz.normgeber, kurztitel: 'BGB' },
          xmlId: '246a-3',
        }}
        onTrefferGewaehlt={vi.fn()}
        onImportangebotOeffnen={vi.fn()}
        lexlataTastaturAktiv
      />,
    ),
  );
  act(() => eingeben('§ 4'));
  expect(mocks.treffer.mock.lastCall?.[6]).toBeUndefined();
});
