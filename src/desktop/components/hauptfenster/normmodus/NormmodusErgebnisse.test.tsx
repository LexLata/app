import { nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import {
  setzeSuchverzeichnisTestdaten,
  erfolgreicherSuchTestImport,
} from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
// NormmodusErgebnisse.test.tsx
// Suchnavigation, Importabschlüsse und wirkungsloses Enter ohne Treffer.
import {
  normaleNorm,
  gesetzesreferenz,
  gesetzMitNormen,
  gliederungsartikel,
} from '@/test/gesetz/gesetzFabriken';
import { act, StrictMode } from 'react';
import { useOeffnenLinkNavigation } from '@/hooks/useOeffnenLinkNavigation';
import { createRoot, type Root } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, assert, beforeEach, expect, expectTypeOf, it, vi } from 'vitest';
import type { NormmodusErgebnisseProps } from './NormmodusErgebnisse';
import { NormmodusErgebnisse } from './normmodus.index';
import type { ComponentProps, ReactElement } from 'react';
import { DREISSIG_RANGLISTENREFERENZEN } from '@/test/suchverzeichnis/suchverzeichnisFabriken';

const { importieren, indexLaden, eingabe } = vi.hoisted(() => ({
  importieren: vi.fn(),
  indexLaden: vi.fn(),
  eingabe: { aendern: (_: string) => {} },
}));
vi.mock(import('@/lib/import/gesetzesimport/gesetzesimport.index'), async (original) => ({
  ...(await original()),
  importiereGesetzesreferenz: (
    await import('@/test/import/referenzimportAttrappe')
  ).alsReferenzimport(importieren),
}));
vi.mock('@/lib/import/importindex/importindex.index', async (original) => ({
  ...(await original<typeof import('@/lib/import/importindex/importindex.index')>()),
  istImportindexSuchbestandAktuell: () => true,
  istImportindexSuchbestandVollstaendig: () => true,
  sucheKandidatenAlleQuellen: indexLaden,
}));
// Ersetzt den Suchkopf (linkedom ohne Cursor-API) durch Suchtext und Volltextmodusknopf; die
// Wechselsperre (von außen oder laufender Import) wirkt wie in der Suchansicht.
vi.mock('@/components/suchansicht/suchansicht.index', async (original) => {
  const { useState } = await import('react');
  return {
    ...(await original<typeof import('@/components/suchansicht/suchansicht.index')>()),
    Suchansicht: ({
      suchtext,
      onSuchtextAendern,
      moduswahl,
      wechselGesperrt,
      normmodusInhalt,
    }: {
      suchtext: string;
      onSuchtextAendern: (s: string) => void;
      moduswahl?: { wechseln: (ziel: unknown) => void };
      wechselGesperrt?: boolean;
      normmodusInhalt: (bedienung: {
        zumVolltext?: () => void;
        onImportLaeuft: (laeuft: boolean) => void;
      }) => ReactElement;
    }) => {
      const [importLaeuft, setImportLaeuft] = useState(false);
      const gesperrt = !!wechselGesperrt || importLaeuft;
      const zumVolltext =
        moduswahl &&
        (() => {
          if (!gesperrt) moduswahl.wechseln({ modus: 'volltextmodus', bereich: 'aktivesGesetz' });
        });
      eingabe.aendern = onSuchtextAendern;
      return (
        <>
          <span>{suchtext}</span>
          {zumVolltext && (
            <div aria-label="Suchmodus">
              <button aria-pressed="false" disabled={gesperrt} onClick={zumVolltext} />
            </div>
          )}
          {normmodusInhalt({ zumVolltext, onImportLaeuft: setImportLaeuft })}
        </>
      );
    },
  };
});
/** Trefferzeilen der gemeinsamen Ergebnisliste. */
const trefferzeilen = () => [...document.querySelectorAll<HTMLElement>('[data-idx]')];
/** Erste Angabe einer Trefferzeile (Kurztitel bzw. Normbezeichnung), ohne Umbruchschutz. */
const zeilentitel = (zeile?: Element) =>
  zeile?.querySelector('span')?.textContent?.replaceAll('\u00a0', ' ');
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));

let root: Root;
beforeEach(() => {
  vi.resetAllMocks();
  indexLaden.mockResolvedValue({
    'de-bund': [
      { kurztitel: 'BGB', langtitel: 'Bürgerliches Gesetzbuch', abrufkennung: 'bgb.xml' },
    ],
    'de-bw': [],
    eu: [],
  });
  const dom = parseHTML('<html><body><main></main></body></html>');
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  nativeAttrappeZuruecksetzen();
  setzeSuchverzeichnisTestdaten([]);
  root = createRoot(document.querySelector('main')!);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function taste(key: string, altKey = false, ctrlKey = false) {
  const event = new window.Event('keydown', { cancelable: true });
  Object.assign(event, { key, altKey, metaKey: false, ctrlKey });
  await act(async () => {
    window.dispatchEvent(event);
  });
  return event;
}
it.each(['Erfolg', 'Fehlerergebnis', 'Ausnahme'])(
  'erhält den Importabschluss %s ohne Schließen durch Alt+Leertaste',
  async (abschluss) => {
    indexLaden.mockResolvedValueOnce({
      'de-bund': [
        { kurztitel: 'BGB § 9999', langtitel: 'Bürgerliches Gesetzbuch', abrufkennung: 'bgb.xml' },
      ],
      'de-bw': [],
      eu: [],
    });
    let fertig!: () => void;
    importieren.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          fertig = () => {
            if (abschluss === 'Ausnahme') reject(new Error('§ 9999 fehlt'));
            else
              resolve({
                erfolgreiche:
                  abschluss === 'Erfolg' ? [gesetzesreferenz({ kurztitel: 'BGB § 9999' })] : [],
                fehlgeschlagene: [{ fehler: { meldung: '§ 9999 fehlt' } }],
              });
          };
        }),
    );
    const schliessen = vi.fn();
    const oeffnen = vi.fn();
    await act(async () =>
      root.render(
        <NormmodusSuchProbe
          gesetze={[]}
          aktivesGesetz={null}
          initialInput="BGB"
          onSchliessen={schliessen}
          onGesetzOeffnen={oeffnen}
          onNeuenTabOeffnen={vi.fn()}
          onInstalliertOeffnen={suchtrefferOeffnenFuerTest([], oeffnen, vi.fn())}
        />,
      ),
    );
    await taste('Enter');
    expect(importieren).toHaveBeenCalledOnce();
    expect(document.body.textContent).toContain('„BGB §\u00a09999“ wird importiert …');
    await taste(' ', true);
    await taste('\u00a0', true);
    expect(schliessen).not.toHaveBeenCalled();
    await act(async () => {
      fertig();
    });
    expect(oeffnen).toHaveBeenCalledTimes(abschluss === 'Erfolg' ? 1 : 0);
    if (abschluss !== 'Erfolg')
      expect(document.body.textContent).toContain('Das Gesetz konnte nicht importiert werden.');
    schliessen.mockClear();
    await taste(' ', true);
    await taste('\u00a0', true);
    expect(schliessen).not.toHaveBeenCalled();
  },
);
it('behandelt Alt+Leertaste auch vor einem Import nicht mehr', async () => {
  const schliessen = vi.fn();
  await act(async () =>
    root.render(
      <NormmodusSuchProbe
        gesetze={[]}
        aktivesGesetz={null}
        onSchliessen={schliessen}
        onGesetzOeffnen={vi.fn()}
        onNeuenTabOeffnen={vi.fn()}
        onInstalliertOeffnen={suchtrefferOeffnenFuerTest([], vi.fn(), vi.fn())}
      />,
    ),
  );
  expect((await taste(' ', true)).defaultPrevented).toBe(false);
  expect((await taste('\u00a0', true)).defaultPrevented).toBe(false);
  expect(schliessen).not.toHaveBeenCalled();
});

import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { suchtrefferOeffnenFuerTest } from '@/test/suchverzeichnis/suchtrefferOeffnenFuerTest';
import { NormmodusSuchProbe } from '@/test/suchverzeichnis/NormmodusSuchProbe';
import { useOeffnenLinkSteuerung } from '@/test/suchverzeichnis/oeffnenLinkSteuerung';
const g = (kurztitel: string): GesetzDarstellung => ({
  kurztitel,
  langtitel: kurztitel,
  normgeber: 'de-bund',
  elemente: [],
  hatGliederungsartikel: false,
});
async function anzeigen(initialInput: string, gesetze = [g('EGStGB'), g('BGB')]) {
  setzeSuchverzeichnisTestdaten(gesetze);
  const oeffnen = vi.fn();
  await act(async () =>
    root.render(
      <NormmodusSuchProbe
        gesetze={gesetze}
        aktivesGesetz={null}
        initialInput={initialInput}
        onSchliessen={vi.fn()}
        onGesetzOeffnen={oeffnen}
        onNeuenTabOeffnen={vi.fn()}
        onInstalliertOeffnen={suchtrefferOeffnenFuerTest(gesetze, oeffnen, vi.fn())}
      />,
    ),
  );
  return oeffnen;
}
it('zeigt den Wechsel erst nach vollständiger Indexprüfung und nie während eines Imports', async () => {
  let indexBereit!: (v: unknown) => void;
  indexLaden.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        indexBereit = resolve;
      }),
  );
  const wechseln = vi.fn();
  const oeffnen = vi.fn();
  const starten = vi.fn<NormmodusErgebnisseProps['onImportangebotOeffnen']>(() => vi.fn());
  const wechselangebot = () => document.querySelector<HTMLElement>('[role="button"][data-idx="0"]');
  await act(async () =>
    root.render(
      <NormmodusSuchProbe
        suchverzeichnis={{
          eintraege: [],
          gelesen: true,
          wirdVorbereitet: false,
          vorbereitungsText: '',
        }}
        gesetze={[]}
        aktivesGesetz={null}
        initialInput="Treu und Glauben"
        onSchliessen={vi.fn()}
        onVolltextWechseln={wechseln}
        onInstalliertOeffnen={oeffnen}
        onImportangebotOeffnen={starten}
      />,
    ),
  );
  expect(wechselangebot()).toBeNull();
  await taste('Enter');
  expect(wechseln).not.toHaveBeenCalled();
  await act(async () =>
    indexBereit({
      'de-bund': [{ kurztitel: 'StGB', langtitel: 'Strafgesetzbuch', abrufkennung: 'stgb.xml' }],
      eu: [],
      'de-bw': [],
    }),
  );
  expect(wechselangebot()?.textContent).toContain('im Volltext suchen');
  expect(starten).not.toHaveBeenCalled();
  expect(indexLaden).toHaveBeenCalledOnce();
  await act(async () => eingabe.aendern('StGB'));
  expect(wechselangebot()).toBeNull();
  await taste('Enter');
  expect(starten).toHaveBeenCalledOnce();
  const auftrag = starten.mock.calls[0]?.[1];
  assert(auftrag);
  await act(async () => auftrag.importBeginnt?.());
  await act(async () => eingabe.aendern('Treu und Glauben'));
  expect(wechselangebot()).toBeNull();
  const volltextKnopf = document.querySelector<HTMLButtonElement>(
    '[aria-label="Suchmodus"] button[aria-pressed="false"]',
  );
  expect(volltextKnopf?.disabled).toBe(true);
  await act(async () => volltextKnopf?.click());
  await taste('Enter');
  expect(wechseln).not.toHaveBeenCalled();
  expect(oeffnen).not.toHaveBeenCalled();
  expect(indexLaden).toHaveBeenCalledOnce();
});

it('wartet auf exakten Indexvorschlag und importiert erst nach tatsächlicher Auswahl', async () => {
  let fertig!: (v: unknown) => void;
  indexLaden.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        fertig = resolve;
      }),
  );
  const oeffnen = await anzeigen('StGB');
  await taste('Enter');
  expect(oeffnen).not.toHaveBeenCalled();
  importieren.mockResolvedValue({ erfolgreiche: [g('StGB')], fehlgeschlagene: [] });
  await act(async () =>
    fertig({
      'de-bund': [{ kurztitel: 'StGB', langtitel: 'Strafgesetzbuch', abrufkennung: 'stgb.xml' }],
      eu: [],
      'de-bw': [],
    }),
  );
  expect(trefferzeilen().map(zeilentitel)).toEqual(['StGB', 'EGStGB']);
  await taste('Enter');
  expect(importieren).toHaveBeenCalledWith(
    {
      referenz: { kurztitel: 'StGB', normgeber: 'de-bund' },
      eingabe: { kurztitel: 'StGB', abrufkennung: 'stgb.xml' },
    },
    { meldungEmpfangen: expect.any(Function), beiWartenAufSperre: expect.any(Function) },
  );
  expect(oeffnen).toHaveBeenCalledWith(g('StGB'), undefined);
});
it('behält aktuelle Eingabe und Auswahl, wenn alte Indexprüfung erst später endet', async () => {
  let fertig!: (v: unknown) => void;
  indexLaden.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        fertig = resolve;
      }),
  );
  const oeffnen = await anzeigen('StGB');
  await act(async () => eingabe.aendern(''));
  expect(trefferzeilen().map(zeilentitel)).toEqual(['BGB', 'EGStGB']);
  await taste('ArrowDown');
  await act(async () =>
    fertig({
      'de-bund': [{ kurztitel: 'StGB', langtitel: 'Strafgesetzbuch', abrufkennung: 'stgb.xml' }],
      eu: [],
      'de-bw': [],
    }),
  );
  await taste('Enter');
  expect(oeffnen).toHaveBeenCalledExactlyOnceWith(g('EGStGB'), undefined);
  expect(indexLaden).toHaveBeenCalledOnce();
});
it('verwendet verzögerten Sitzungsindex bei Wechsel zu anderer Gesetzeseingabe', async () => {
  let fertig!: (v: unknown) => void;
  indexLaden.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        fertig = resolve;
      }),
  );
  const oeffnen = await anzeigen('StGB', [g('EGStGB'), g('AEUV')]);
  await act(async () => eingabe.aendern('EUV'));
  const euv: GesetzDarstellung = { ...g('EUV'), normgeber: 'eu' };
  importieren.mockResolvedValue({ erfolgreiche: [euv], fehlgeschlagene: [] });
  await act(async () =>
    fertig({
      'de-bund': [],
      eu: [{ kurztitel: 'EUV', langtitel: 'Vertrag', abrufkennung: 'euv.xml' }],
      'de-bw': [],
    }),
  );
  await taste('Enter');
  expect(importieren).toHaveBeenCalledWith(
    {
      referenz: { kurztitel: 'EUV', normgeber: 'eu' },
      eingabe: { kurztitel: 'EUV', abrufkennung: 'euv.xml' },
    },
    { meldungEmpfangen: expect.any(Function), beiWartenAufSperre: expect.any(Function) },
  );
  await act(async () => vi.waitFor(() => expect(oeffnen).toHaveBeenCalledWith(euv, undefined)));
});
it('fängt Indexablehnung ab und lässt installierte Treffer weiterhin auswählen', async () => {
  indexLaden.mockRejectedValueOnce(new Error('Index unlesbar'));
  const oeffnen = await anzeigen('StGB');
  await taste('Enter');
  expect(oeffnen).toHaveBeenCalledWith(g('EGStGB'), undefined);
});
const mitNormen = (kurztitel: string): GesetzDarstellung => ({
  ...g(kurztitel),
  elemente: [
    { typ: 'norm', data: normaleNorm({ id: 'p433', xmlId: 'p433', bezeichnung: '§ 433' }) },
    { typ: 'norm', data: normaleNorm({ id: 'p433a', xmlId: 'p433a', bezeichnung: '§ 433a' }) },
  ],
});
it.each(['433', '433a'])(
  'lädt bei reiner Norm %s mit installiertem Treffer keinen Index und wählt sofort',
  async (text) => {
    const oeffnen = await anzeigen(text, [mitNormen('TestG')]);
    expect(indexLaden).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain('Importangebote werden geladen');
    await taste('Enter');
    expect(oeffnen).toHaveBeenCalledWith(mitNormen('TestG'), `p${text}`);
  },
);
it('lädt bei leerer Eingabe mit 30 installierten Gesetzen der Rangliste keinen Index', async () => {
  const gesetze = DREISSIG_RANGLISTENREFERENZEN.map(({ kurztitel, normgeber }) => ({
    ...g(kurztitel),
    normgeber,
  }));
  const oeffnen = await anzeigen('', gesetze);
  expect(indexLaden).not.toHaveBeenCalled();
  expect(trefferzeilen()).toHaveLength(30);
  await taste('Enter');
  expect(oeffnen).toHaveBeenCalledWith(gesetze[0], undefined);
});
it.each(['', '§', '§ ', '9999', '229 3'])(
  'fordert bei %s ohne ausreichende installierte Treffer den Index an und sperrt die Auswahl bis dahin',
  async (text) => {
    let fertig!: (v: unknown) => void;
    indexLaden.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          fertig = resolve;
        }),
    );
    const oeffnen = await anzeigen(text, [g('BGB')]);
    expect(indexLaden).toHaveBeenCalledOnce();
    expect(document.body.textContent).toContain('Importangebote werden geladen');
    await taste('Enter');
    expect(oeffnen).not.toHaveBeenCalled();
    expect(importieren).not.toHaveBeenCalled();
    await act(async () =>
      fertig({
        'de-bund': [
          { kurztitel: 'GG', langtitel: 'Grundgesetz', abrufkennung: 'gg.xml' },
          { kurztitel: 'BGB', langtitel: 'Bürgerliches Gesetzbuch', abrufkennung: 'bgb.xml' },
        ],
        eu: [],
        'de-bw': [],
      }),
    );
    // Leer (auch „§“): installiertes BGB aus der Gesetzesrangliste vor dem Importangebot GG;
    // ohne Normtreffer nur GG.
    const leer = text.replace('§', '').trim() === '';
    expect(trefferzeilen().map(zeilentitel)).toEqual(leer ? ['BGB', 'GG'] : ['GG']);
    if (leer) return;
    // Importangebot ohne Normnummer: bestehender Import, fehlende Norm öffnet das Gesetz ohne Norm.
    importieren.mockResolvedValue({ erfolgreiche: [g('GG')], fehlgeschlagene: [] });
    await taste('Enter');
    expect(importieren).toHaveBeenCalledWith(
      {
        referenz: { kurztitel: 'GG', normgeber: 'de-bund' },
        eingabe: { kurztitel: 'GG', abrufkennung: 'gg.xml' },
      },
      { meldungEmpfangen: expect.any(Function), beiWartenAufSperre: expect.any(Function) },
    );
    expect(oeffnen).toHaveBeenCalledWith(g('GG'), undefined);
  },
);

it.each([
  ['9999', 'p9999'],
  ['9999', undefined],
  ['9999 b', 'p9999'],
  ['9999 b', undefined],
] as const)(
  'zeigt bei %s das Importangebot ohne Normnummer und öffnet danach %s',
  async (text, xmlId) => {
    indexLaden.mockResolvedValue({
      'de-bund': [{ kurztitel: 'BGB', langtitel: 'Bürgerliches Gesetzbuch', abrufkennung: 'bgb' }],
      'de-bw': [],
      eu: [],
    });
    const bgb: GesetzDarstellung = {
      ...g('BGB'),
      elemente: xmlId
        ? [{ typ: 'norm', data: normaleNorm({ id: xmlId, xmlId, bezeichnung: '§ 9999' }) }]
        : [],
    };
    const oeffnen = await anzeigen(text, []);
    const zeilen = trefferzeilen().map(zeilentitel);
    expect(zeilen[0]).toContain('BGB');
    expect(zeilen.join(' ')).not.toMatch(/9999|§|Art\./);
    importieren.mockImplementation(async () => erfolgreicherSuchTestImport(bgb));
    await taste('Enter');
    // Fehlt die Norm, öffnet das Gesetz ohne Norm (Meldung „gewünschte Norm nicht gefunden“,
    // siehe oeffnenAbnahme.integration.test.tsx).
    expect(oeffnen).toHaveBeenCalledWith(bgb, xmlId);
  },
);

it('wählt per Klick den angeklickten Treffer statt der vorher markierten Zeile', async () => {
  const gesetze = [g('GG'), g('BGB')];
  const oeffnen = await anzeigen('', gesetze);
  await act(async () => trefferzeilen()[1]!.click());
  expect(oeffnen).toHaveBeenCalledWith(g('GG'), undefined);
});
it('übernimmt verzögerten Index auch bei StrictMode-Neuanmeldung', async () => {
  let fertig!: (v: unknown) => void;
  indexLaden.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        fertig = resolve;
      }),
  );
  const oeffnen = vi.fn();
  await act(async () =>
    root.render(
      <StrictMode>
        <NormmodusSuchProbe
          gesetze={[g('EGStGB')]}
          aktivesGesetz={null}
          initialInput="StGB"
          onSchliessen={vi.fn()}
          onGesetzOeffnen={oeffnen}
          onNeuenTabOeffnen={vi.fn()}
          onInstalliertOeffnen={suchtrefferOeffnenFuerTest([g('EGStGB')], oeffnen, vi.fn())}
        />
      </StrictMode>,
    ),
  );
  importieren.mockResolvedValue({ erfolgreiche: [g('StGB')], fehlgeschlagene: [] });
  await act(async () =>
    fertig({
      'de-bund': [{ kurztitel: 'StGB', langtitel: 'Strafgesetzbuch', abrufkennung: 'stgb.xml' }],
      eu: [],
      'de-bw': [],
    }),
  );
  await taste('Enter');
  expect(indexLaden).toHaveBeenCalledOnce();
  expect(oeffnen).toHaveBeenCalledWith(g('StGB'), undefined);
});

it('zeigt OeffnenLinkmeldung und entfernt sie bei Änderung der vorbelegten Eingabe', async () => {
  await act(async () =>
    root.render(
      <NormmodusSuchProbe
        gesetze={[]}
        aktivesGesetz={null}
        initialInput="kein Ergebnis"
        initialMeldung="Öffnen-Link fehlgeschlagen"
        onSchliessen={vi.fn()}
        onGesetzOeffnen={vi.fn()}
        onNeuenTabOeffnen={vi.fn()}
        onInstalliertOeffnen={suchtrefferOeffnenFuerTest([], vi.fn(), vi.fn())}
      />,
    ),
  );
  expect(document.body.textContent).toContain('Öffnen-Link fehlgeschlagen');
  await act(async () => eingabe.aendern('neu'));
  expect(document.body.textContent).not.toContain('Öffnen-Link fehlgeschlagen');
});

it.each(['X', ' x ', ' X '])(
  'öffnet exakt installiertes %s frisch und nach vorheriger Indexsuche per Enter',
  async (text) => {
    const installiert = g('X');
    const bw = { ...g('X'), normgeber: 'de-bw' };
    const eintraege = {
      'de-bund': [],
      eu: [],
      'de-bw': [{ kurztitel: 'X', langtitel: 'X', abrufkennung: 'x.xml' }],
    };
    indexLaden.mockResolvedValue(eintraege);
    importieren.mockResolvedValue({ erfolgreiche: [bw], fehlgeschlagene: [] });
    const oeffnen = await anzeigen(text, [installiert]);
    await taste('Enter');
    expect(oeffnen).toHaveBeenLastCalledWith(installiert, undefined);
    expect(indexLaden).toHaveBeenCalledOnce();
    expect(trefferzeilen()).toHaveLength(2);
    await act(async () => eingabe.aendern('andere Indexsuche'));
    expect(indexLaden).toHaveBeenCalledOnce();
    await act(async () => eingabe.aendern(text));
    await taste('Enter');
    expect(oeffnen).toHaveBeenCalledTimes(2);
    expect(oeffnen).toHaveBeenLastCalledWith(installiert, undefined);
    expect(importieren).not.toHaveBeenCalled();
    await act(async () => trefferzeilen()[1]!.click());
    expect(importieren).toHaveBeenCalledWith(
      {
        referenz: { kurztitel: 'X', normgeber: 'de-bw' },
        eingabe: { kurztitel: 'X', abrufkennung: 'x.xml' },
      },
      { meldungEmpfangen: expect.any(Function), beiWartenAufSperre: expect.any(Function) },
    );
    expect(oeffnen).toHaveBeenLastCalledWith(bw, undefined);
  },
);

it.each(['verfügbar', 'verzögert'])(
  'Öffnen-Link und Overlay ohne aktives Gesetz wählen bei %s geladenem Index denselben ersten Treffer',
  async (art) => {
    const installiert = g('X');

    const eintraege = {
      'de-bund': [],
      eu: [],
      'de-bw': [{ kurztitel: 'X', langtitel: 'X', abrufkennung: 'x.xml' }],
    };
    let fertig!: () => void;
    const indexAbschluesse: (() => void)[] = [];
    let oeffnenLinkIndexGestartet!: () => void;
    const oeffnenLinkIndexStart = new Promise<void>((resolve) => {
      oeffnenLinkIndexGestartet = resolve;
    });
    indexLaden.mockImplementation(() =>
      art === 'verfügbar'
        ? Promise.resolve(eintraege)
        : new Promise((resolve) => {
            fertig = () => resolve(eintraege);
            indexAbschluesse.push(fertig);
            if (indexAbschluesse.length === 2) oeffnenLinkIndexGestartet();
          }),
    );
    const oeffnen = await anzeigen('andere Indexsuche', [installiert]);
    await act(async () => eingabe.aendern(' x '));
    if (art === 'verzögert') await act(async () => fertig());
    await taste('Enter');
    expect(oeffnen).toHaveBeenCalledWith(installiert, undefined);

    const linkOeffnen = vi.fn();
    const fehler = vi.fn();
    let ausfuehren!: ReturnType<typeof useOeffnenLinkNavigation>;
    function OeffnenLinkAnbindung() {
      ausfuehren = useOeffnenLinkNavigation({
        zeigeSuchfehler: fehler,
      });
      return null;
    }
    await act(async () => root.render(<OeffnenLinkAnbindung />));
    await act(async () => {
      const vorgang = ausfuehren(
        { type: 'oeffnen', suchtext: ' x ' },

        async () => true,
        linkOeffnen,
      );
      if (art === 'verzögert') {
        // Der Öffnen-Link prüft seinen eigenen Index auch bei exaktem Bestandstreffer.
        await oeffnenLinkIndexStart;
        indexAbschluesse[1]!();
      }
      await vorgang;
    });
    expect(linkOeffnen).toHaveBeenCalledWith({
      gesetzesreferenz: {
        kurztitel: oeffnen.mock.calls[0]![0].kurztitel,
        normgeber: oeffnen.mock.calls[0]![0].normgeber,
      },
      xmlId: undefined,
      nurInstalliert: true,
    });
    expect(fehler).not.toHaveBeenCalled();
    expect(importieren).not.toHaveBeenCalled();
    expect(indexLaden).toHaveBeenCalledTimes(2);
  },
);

it.each([false, true])('Enter ohne Treffer lässt Suche offen (neuer Tab: %s)', async (neuerTab) => {
  const schliessen = vi.fn();
  const oeffnen = vi.fn();
  const neuenTabOeffnen = vi.fn();
  const browserOeffnen = vi.fn();
  Object.assign(window, { open: browserOeffnen });
  await act(async () =>
    root.render(
      <NormmodusSuchProbe
        gesetze={[]}
        aktivesGesetz={null}
        initialInput="unauffindbares Gesetz"
        onSchliessen={schliessen}
        onGesetzOeffnen={oeffnen}
        onNeuenTabOeffnen={neuenTabOeffnen}
        onInstalliertOeffnen={suchtrefferOeffnenFuerTest([], oeffnen, neuenTabOeffnen)}
      />,
    ),
  );
  await taste('Enter', false, neuerTab);
  expect(schliessen).not.toHaveBeenCalled();
  expect(oeffnen).not.toHaveBeenCalled();
  expect(neuenTabOeffnen).not.toHaveBeenCalled();
  expect(importieren).not.toHaveBeenCalled();
  expect(browserOeffnen).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain('Kein Treffer');
  expect(document.body.textContent).not.toContain('dejure');
});

it('springt nach dem Import bei zwei Zahlen zur ersten Norm des tatsächlichen Gesetzes', async () => {
  indexLaden.mockResolvedValue({
    'de-bund': [{ kurztitel: 'StGB', langtitel: 'StGB', abrufkennung: 'stgb' }],
    'de-bw': [],
    eu: [],
  });
  const gesetz = {
    kurztitel: 'StGB',
    langtitel: 'StGB',
    normgeber: 'de-bund',
    hatGliederungsartikel: false,
    elemente: [
      {
        typ: 'norm' as const,
        data: normaleNorm({ id: '10', xmlId: '10', bezeichnung: '§ 10', absaetze: [] }),
      },
    ],
  };
  importieren.mockImplementation(async () => erfolgreicherSuchTestImport(gesetz));
  const oeffnen = vi.fn();
  await act(async () =>
    root.render(
      <NormmodusSuchProbe
        gesetze={[]}
        aktivesGesetz={null}
        initialInput="10 5 StGB"
        onSchliessen={vi.fn()}
        onGesetzOeffnen={oeffnen}
        onNeuenTabOeffnen={vi.fn()}
        onInstalliertOeffnen={suchtrefferOeffnenFuerTest([], oeffnen, vi.fn())}
      />,
    ),
  );
  await act(async () => trefferzeilen()[0]!.click());
  expect(oeffnen).toHaveBeenCalledWith(gesetz, '10');
});

it('ersetzt bei geänderter Normeingabe desselben Importangebots die Wahl und teilt den Abruf', async () => {
  const gesetz: GesetzDarstellung = {
    ...g('BGB'),
    elemente: [
      {
        typ: 'norm',
        data: normaleNorm({ id: '1', xmlId: 'ziel-1', bezeichnung: '§ 1', absaetze: [] }),
      },
    ],
  };
  let fertig!: () => void;
  importieren.mockImplementation(
    () =>
      new Promise((resolve) => {
        fertig = () => resolve(erfolgreicherSuchTestImport(gesetz));
      }),
  );
  const oeffnen = await anzeigen('999 BGB', []);
  await taste('Enter');
  expect(importieren).toHaveBeenCalledOnce();
  await act(async () => eingabe.aendern('1 BGB'));
  await taste('Enter');
  // Unveränderte erneute Wahl: der Auftrag läuft weiter.
  await taste('Enter');
  expect(document.body.textContent).toContain('„BGB“ wird importiert …');
  await act(async () => fertig());
  expect(importieren).toHaveBeenCalledOnce();
  expect(oeffnen).toHaveBeenCalledOnce();
  expect(oeffnen).toHaveBeenCalledWith(gesetz, 'ziel-1');
});

it('importiert den längsten exakten Zahlbeginn-Titel und öffnet dessen Norm 1', async () => {
  const gesetz: GesetzDarstellung = {
    ...g('2. PKHB 2012'),
    elemente: [
      {
        typ: 'norm',
        data: normaleNorm({ id: '1', xmlId: 'ziel-1', bezeichnung: '§ 1', absaetze: [] }),
      },
    ],
  };
  indexLaden.mockResolvedValue({
    'de-bund': [
      { kurztitel: 'PKHB 2012', langtitel: '', abrufkennung: 'falsch' },
      { kurztitel: gesetz.kurztitel, langtitel: '', abrufkennung: 'richtig' },
    ],
    'de-bw': [],
    eu: [],
  });
  importieren.mockImplementation(async () => erfolgreicherSuchTestImport(gesetz));
  const oeffnen = await anzeigen('1 2. PKHB 2012', []);
  expect(zeilentitel(trefferzeilen()[0])).toBe('2. PKHB 2012');
  await taste('Enter');
  expect(importieren).toHaveBeenCalledWith(
    {
      referenz: { kurztitel: gesetz.kurztitel, normgeber: 'de-bund' },
      eingabe: { kurztitel: gesetz.kurztitel, abrufkennung: 'richtig' },
    },
    { meldungEmpfangen: expect.any(Function), beiWartenAufSperre: expect.any(Function) },
  );
  expect(oeffnen).toHaveBeenCalledWith(gesetz, 'ziel-1');
});

it('hält namensgleiche Treffer mit verschiedenem und fehlendem Normgeber getrennt', async () => {
  indexLaden.mockResolvedValue({ 'de-bund': [], 'de-bw': [], eu: [] });
  const gesetze = ['de-bund', 'de-bw', 'unbekannt'].map((normgeber) => ({
    ...g('TestG'),
    normgeber,
  }));
  const oeffnen = await anzeigen('testg', gesetze);
  expect(trefferzeilen()).toHaveLength(3);
  for (let i = 0; i < gesetze.length; i++) {
    await act(async () => trefferzeilen()[i]!.click());
    expect(oeffnen).toHaveBeenLastCalledWith(gesetze[i], undefined);
  }
  expect(console.error).not.toHaveBeenCalled();
});

function bereiteZahlentitelImportVor() {
  const gesetz: GesetzDarstellung = {
    ...g('2004/38/EG'),
    normgeber: 'eu',
    elemente: [
      {
        typ: 'norm',
        data: normaleNorm({ id: '6', xmlId: 'artikel-6', bezeichnung: 'Art. 6', absaetze: [] }),
      },
    ],
  };
  indexLaden.mockResolvedValue({
    'de-bund': [],
    'de-bw': [],
    eu: [{ kurztitel: gesetz.kurztitel, langtitel: '', abrufkennung: '32004L0038' }],
  });
  importieren.mockImplementation(async () => erfolgreicherSuchTestImport(gesetz));
  return gesetz;
}

it.each(['2004/38/EG', '6 2004/38/EG'])(
  'lädt in frischer Sitzung den Zahlentitel bei %s und öffnet das Importziel',
  async (suchtext) => {
    const gesetz = bereiteZahlentitelImportVor();
    const oeffnen = await anzeigen(suchtext, []);
    expect(indexLaden).toHaveBeenCalledOnce();
    expect(zeilentitel(trefferzeilen()[0])).toBe(gesetz.kurztitel);
    await taste('Enter');
    expect(importieren).toHaveBeenCalledWith(
      {
        referenz: { kurztitel: gesetz.kurztitel, normgeber: 'eu' },
        eingabe: { kurztitel: gesetz.kurztitel, abrufkennung: '32004L0038' },
      },
      { meldungEmpfangen: expect.any(Function), beiWartenAufSperre: expect.any(Function) },
    );
    expect(oeffnen).toHaveBeenCalledWith(
      gesetz,
      suchtext.startsWith('6 ') ? 'artikel-6' : undefined,
    );
  },
);

it('löst nach dem Import die Norm über eine mehrwortige Alternativbezeichnung auf', async () => {
  const gesetz: GesetzDarstellung = {
    ...g('AI Act'),
    normgeber: 'eu',
    elemente: [{ typ: 'norm', data: normaleNorm({ xmlId: 'art6', bezeichnung: 'Art. 6' }) }],
  };
  indexLaden.mockResolvedValue({
    'de-bund': [],
    'de-bw': [],
    eu: [
      {
        kurztitel: 'AI Act',
        langtitel: '',
        normgeber: 'eu',
        abrufkennung: '32024R1689',
        alternativen: ['2. Digital Services Act'],
      },
    ],
  });
  importieren.mockImplementation(async () => erfolgreicherSuchTestImport(gesetz));
  const oeffnen = await anzeigen('6 2. Digital Services Act', []);
  await taste('Enter');
  await act(async () => vi.waitFor(() => expect(oeffnen).toHaveBeenCalled()));
  expect(oeffnen).toHaveBeenCalledExactlyOnceWith(gesetz, 'art6');
});

it('lädt auch beim frischen Öffnen-Link den Zahlentitel und öffnet Artikel 6', async () => {
  const gesetz = bereiteZahlentitelImportVor();
  let ausfuehren!: ReturnType<typeof useOeffnenLinkNavigation>;
  const oeffnen = vi.fn();
  let linkOeffnen!: ReturnType<typeof useOeffnenLinkSteuerung>;
  function OeffnenLinkAnbindung() {
    ausfuehren = useOeffnenLinkNavigation({ zeigeSuchfehler: vi.fn() });
    linkOeffnen = useOeffnenLinkSteuerung(oeffnen);
    return null;
  }
  await act(async () => root.render(<OeffnenLinkAnbindung />));
  await act(async () => {
    await ausfuehren({ type: 'oeffnen', suchtext: '6 2004/38/EG' }, async () => true, linkOeffnen);
  });
  expect(indexLaden).toHaveBeenCalledOnce();
  expect(oeffnen).toHaveBeenCalledWith({ gesetz, xmlId: 'artikel-6' });
});

it('Öffnen-Link 1 LBO öffnet die Hauptnorm vor der vorherstehenden Anlage', async () => {
  const installiert = gesetzMitNormen(['Anlage 1', '§ 1'], {
    kurztitel: 'LBO',
    langtitel: 'LBO',
    kennung: (i) => `lbo-${i}`,
  });
  setzeSuchverzeichnisTestdaten([installiert]);
  indexLaden.mockResolvedValue({ 'de-bund': [], 'de-bw': [], eu: [] });
  let ausfuehren!: ReturnType<typeof useOeffnenLinkNavigation>;
  function Probe() {
    ausfuehren = useOeffnenLinkNavigation({ zeigeSuchfehler: vi.fn() });
    return null;
  }
  await act(async () => root.render(<Probe />));
  const oeffnen = vi.fn();
  await act(async () => {
    await ausfuehren({ type: 'oeffnen', suchtext: '1 LBO' }, async () => true, oeffnen);
  });
  expect(oeffnen).toHaveBeenCalledWith(expect.objectContaining({ xmlId: 'lbo-1' }));
});

it('behält den Komponentenvertrag am öffentlichen Einstieg', () => {
  expectTypeOf<
    ComponentProps<typeof NormmodusErgebnisse>
  >().toEqualTypeOf<NormmodusErgebnisseProps>();
});

it.each(['EGBGB', 'BGBEG'])(
  'importiert über %s mit der Abrufkennung bgbeg und öffnet Art. 229 § 3',
  async (name) => {
    const gesetz: GesetzDarstellung = {
      ...g('EGBGB'),
      hatGliederungsartikel: true,
      elemente: [
        {
          typ: 'norm',
          data: gliederungsartikel({ bezeichnung: 'Art. 229', id: '229', xmlId: '229' }),
        },
        { typ: 'norm', data: normaleNorm({ bezeichnung: '§ 3', id: '229-3', xmlId: '229-3' }) },
      ],
    };
    indexLaden.mockResolvedValue({
      'de-bund': [{ kurztitel: 'EGBGB', langtitel: '', abrufkennung: 'bgbeg' }],
      'de-bw': [],
      eu: [],
    });
    importieren.mockImplementation(async () => erfolgreicherSuchTestImport(gesetz));
    const oeffnen = await anzeigen(`Art. 229 § 3 ${name}`, []);
    expect(zeilentitel(trefferzeilen()[0])).toBe('EGBGB');
    await taste('Enter');
    expect(importieren).toHaveBeenCalledWith(
      {
        referenz: { kurztitel: 'EGBGB', normgeber: 'de-bund' },
        eingabe: { kurztitel: 'EGBGB', abrufkennung: 'bgbeg' },
      },
      { meldungEmpfangen: expect.any(Function), beiWartenAufSperre: expect.any(Function) },
    );
    expect(oeffnen).toHaveBeenCalledExactlyOnceWith(gesetz, '229-3');
  },
);
