// @vitest-environment jsdom
// useKonfliktansicht.laden.test.tsx
// Ladefehler dürfen in der Konfliktansicht keine Konfliktfreiheit vortäuschen.
// Die Ansicht läuft hier mit Liste und Aktionen wie in einem Fenster; Titelformat und
// Titelfehler des Desktop-Fensters prüft
// desktop/components/hilfsfenster/markierungskonflikte/MarkierungskonfliktFenster.titel.test.tsx.

import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { Konfliktaktioneninhalt } from './Konfliktaktioneninhalt';
import { KonfliktbestandMeldungen, Konfliktlisteninhalt } from './Konfliktlisteninhalt';
import { useKonfliktansicht } from './useKonfliktansicht';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';

const mocks = vi.hoisted(() => ({
  laden: vi.fn(),
  anzahl: vi.fn(),
  neuLaden: undefined as (() => void) | undefined,
}));
let werte = new Map<number, unknown>();
let index = 0;
let erstmals = true;
let effekte: (() => unknown)[] = [];
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
  useEffectEvent: (handler: (...args: unknown[]) => unknown) => {
    const platz = index++;
    if (!werte.has(platz)) {
      const eintrag = {
        handler,
        ereignis: (...args: unknown[]): unknown => eintrag.handler(...args),
      };
      werte.set(platz, eintrag);
    }
    const eintrag = werte.get(platz) as { handler: typeof handler; ereignis: typeof handler };
    eintrag.handler = handler;
    return eintrag.ereignis;
  },
  useState: (initial: unknown) => {
    const platz = index;
    index += 1;
    if (!werte.has(platz)) werte.set(platz, initial);
    const setzen = (naechster: unknown) =>
      werte.set(platz, typeof naechster === 'function' ? naechster(werte.get(platz)) : naechster);
    return [werte.get(platz), setzen];
  },
  useRef: (initial: unknown) => {
    const platz = index;
    index += 1;
    if (!werte.has(platz)) werte.set(platz, { current: initial });
    return werte.get(platz);
  },
  useEffect: (effekt: () => unknown) => {
    if (erstmals) effekte.push(effekt);
  },
}));
vi.mock('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index', async () => ({
  // Reine Zeilenauffächerung ohne Dateizugriff bleibt echt.
  ...(await (await import('@/test/markierungen/konfliktzeilenEcht')).konfliktzeilenEcht()),
  ladeMarkierungskonflikteFuerAnzeige: mocks.laden,
  bietetSammelverknuepfungAn: (
    await vi.importActual<
      typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index')
    >('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index')
  ).bietetSammelverknuepfungAn,
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (_name: string, callback: () => void) => {
    mocks.neuLaden = callback;
    return () => {};
  }),
}));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
}));
vi.mock('@/hooks/stil/useTextRollen', () => ({ useTextRollen: () => ({ fehlertext: {} }) }));
vi.mock('./KonfliktListe', () => ({ GesetzZeile: 'gesetz' }));
vi.mock('./Konfliktseitenleiste', () => ({ Konfliktseitenleiste: 'konfliktseitenleiste' }));

/** Fensterartige Probe: Rahmen mit Konfliktansicht, Liste und Aktionsseitenleiste. */
function Fenster() {
  return (
    <div>
      <Ansicht />
    </div>
  );
}
function Ansicht() {
  const ansicht = useKonfliktansicht(true, mocks.anzahl);
  return (
    <div>
      <Konfliktlisteninhalt ansicht={ansicht} konfliktDetail={null} />
      <Konfliktaktioneninhalt
        ansicht={ansicht}
        bereich="seitenleiste"
        offen
        ladeGesetz={undefined}
        darfAktionStarten={() => true}
        onKonfliktDetail={() => {}}
        verweisBearbeiten={async () => {}}
      />
    </div>
  );
}

function rendern() {
  index = 0;
  const wurzel = Fenster() as ReactElement<{ children: ReactElement }>;
  const inhalt = wurzel.props.children;
  const baum = (inhalt.type as () => ReactElement)();
  const aktuell = effekte;
  effekte = [];
  erstmals = false;
  aktuell.forEach((effekt) => effekt());
  return baum;
}
function renderListeninhalt(knoten: unknown) {
  if (
    isValidElement<Parameters<typeof Konfliktlisteninhalt>[0]>(knoten) &&
    knoten.type === Konfliktlisteninhalt
  ) {
    return Konfliktlisteninhalt(knoten.props);
  }
}
function texte(knoten: unknown): string[] {
  if (typeof knoten === 'string') return [knoten];
  if (Array.isArray(knoten)) return knoten.flatMap(texte);
  if (!knoten || typeof knoten !== 'object' || !('props' in knoten)) return [];
  const element = knoten as ReactElement<{ children: unknown }>;
  const listeninhalt = renderListeninhalt(knoten);
  if (listeninhalt) return texte(listeninhalt);
  if (
    isValidElement<Parameters<typeof KonfliktbestandMeldungen>[0]>(knoten) &&
    knoten.type === KonfliktbestandMeldungen
  ) {
    return texte(KonfliktbestandMeldungen(knoten.props));
  }
  if (element.type === TextAnzeige)
    return texte(TextAnzeige((knoten as ReactElement<Parameters<typeof TextAnzeige>[0]>).props));
  return texte(element.props.children);
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.laden.mockReset();
  mocks.anzahl.mockReset();
  werte = new Map();
  index = 0;
  erstmals = true;
  effekte = [];
  mocks.neuLaden = undefined;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('meldet die Anzahl aller Konfliktzeilen erst nach dem Laden und aktualisiert sie beim Nachladen', async () => {
  mocks.laden
    .mockResolvedValueOnce({
      pruefstatus: 'aktuell',
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'Fehlt' }), fehlendesGesetz: true, eintraege: [] },
        {
          gesetz: gesetzesreferenz({ kurztitel: 'BGB' }),
          nichtamtlicheTitelXmlFehlt: true,
          eintraege: [
            {
              schluessel: 'm',
              ausgangsstelle: normAusgangsstelle('§ 1'),
              bezeichnungAnzeige: '§ 1',
              markierungstyp: 'verweismarkierung',
              eigenerKonflikt: 'pauschalerBezugUnpassend',
              zielKonflikte: [
                {
                  gesetz: gesetzesreferenz({ kurztitel: 'GG' }),
                  typ: 'zielNormUnpassend',
                  bezeichnungenAnzeige: [],
                },
                {
                  gesetz: gesetzesreferenz({ kurztitel: 'Ziel fehlt' }),
                  typ: 'zielGesetzFehlt',
                  bezeichnungenAnzeige: [],
                },
              ],
            },
          ],
        },
      ],
    })
    .mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  rendern();
  expect(mocks.anzahl).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(mocks.anzahl).toHaveBeenLastCalledWith(5));
  mocks.neuLaden!();
  await vi.waitFor(() => expect(mocks.anzahl).toHaveBeenLastCalledWith(0));
});

it('zeigt initialen Ladefehler und entfernt ihn nach erfolgreicher Wiederholung', async () => {
  mocks.laden
    .mockRejectedValueOnce(new Error('Keine Rechte'))
    .mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  rendern();
  await vi.waitFor(() => expect(texte(rendern()).join()).toContain('konnten nicht geladen werden'));
  expect(texte(rendern()).join()).not.toContain('Keine Markierungskonflikte vorhanden.');
  await vi.waitFor(() => expect(mocks.neuLaden).toBeTypeOf('function'));
  mocks.neuLaden!();
  await vi.waitFor(() =>
    expect(texte(rendern()).join()).toContain('Keine Markierungskonflikte vorhanden.'),
  );
  expect(texte(rendern()).join()).not.toContain('konnten nicht geladen werden');
});

it('ersetzt bei fehlgeschlagenem Neuladen den vorherigen Stand durch einen sichtbaren Fehler', async () => {
  mocks.laden
    .mockResolvedValueOnce({
      pruefstatus: 'aktuell',
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
      ],
    })
    .mockRejectedValue(new Error('Platte nicht lesbar'));
  rendern();
  await vi.waitFor(() => expect(mocks.neuLaden).toBeTypeOf('function'));
  await vi.waitFor(() => expect(mocks.laden).toHaveBeenCalledTimes(1));
  mocks.neuLaden!();
  await vi.waitFor(() => expect(texte(rendern()).join()).toContain('konnten nicht geladen werden'));
  expect(texte(rendern()).join()).not.toContain('Keine Markierungskonflikte vorhanden.');
});

for (const pruefstatus of ['ausstehend', 'fehlgeschlagen']) {
  it(`zeigt ${pruefstatus} auch ohne Befunde und bestätigt keine Konfliktfreiheit`, async () => {
    mocks.laden.mockResolvedValue({ pruefstatus, gesetze: [] });
    rendern();
    await vi.waitFor(() =>
      expect(texte(rendern()).join()).toContain(
        pruefstatus === 'ausstehend'
          ? 'Die Prüfung steht noch aus.'
          : 'Die Prüfung ist fehlgeschlagen.',
      ),
    );
    expect(texte(rendern()).join()).not.toContain('Keine Markierungskonflikte vorhanden.');
  });
}
it('erfolgreiches Laden nach Ladefehler erhält den gespeicherten Fehlerstatus', async () => {
  mocks.laden
    .mockRejectedValueOnce(new Error('Keine Rechte'))
    .mockResolvedValue({ pruefstatus: 'fehlgeschlagen', gesetze: [] });
  rendern();
  await vi.waitFor(() => expect(texte(rendern()).join()).toContain('konnten nicht geladen werden'));
  mocks.neuLaden!();
  await vi.waitFor(() =>
    expect(texte(rendern()).join()).toContain('Die Prüfung ist fehlgeschlagen.'),
  );
  expect(texte(rendern()).join()).not.toContain('konnten nicht geladen werden');
});

it.each(['ausstehend', 'fehlgeschlagen'] as const)(
  'zeigt %s bei Erstöffnung zusammen mit erhaltenen früheren Befunden',
  async (pruefstatus) => {
    mocks.laden.mockResolvedValue({
      pruefstatus,
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
      ],
    });
    rendern();
    await vi.waitFor(() =>
      expect(texte(rendern()).join()).toContain(
        pruefstatus === 'ausstehend'
          ? 'Die Prüfung steht noch aus.'
          : 'Die Prüfung ist fehlgeschlagen.',
      ),
    );
    function gesetze(knoten: unknown): ReactElement[] {
      if (Array.isArray(knoten)) return knoten.flatMap(gesetze);
      if (!knoten || typeof knoten !== 'object' || !('props' in knoten)) return [];
      const element = knoten as ReactElement<{ children: unknown }>;
      return [
        ...(element.type === 'gesetz' ? [element] : []),
        ...gesetze(renderListeninhalt(knoten) ?? element.props.children),
      ];
    }
    expect(gesetze(rendern())).toHaveLength(1);
  },
);

it('ersetzt Fehlerstatus und Befunde nach manueller Vollprüfung durch frisch geladenen Stand', async () => {
  mocks.laden
    .mockResolvedValueOnce({
      pruefstatus: 'fehlgeschlagen',
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
      ],
    })
    .mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  rendern();
  await vi.waitFor(() =>
    expect(texte(rendern()).join()).toContain('Die Prüfung ist fehlgeschlagen.'),
  );
  (findeElement(rendern(), 'konfliktseitenleiste')!.props.onAlleGeprueft as () => void)();
  await vi.waitFor(() =>
    expect(texte(rendern()).join()).toContain('Keine Markierungskonflikte vorhanden.'),
  );
  expect(texte(rendern()).join()).not.toContain('Die Prüfung ist fehlgeschlagen.');
  expect(mocks.laden).toHaveBeenCalledTimes(2);
});

function findeElement(
  knoten: unknown,
  typ: string,
): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(knoten)) return knoten.map((k) => findeElement(k, typ)).find(Boolean);
  if (!knoten || typeof knoten !== 'object' || !('props' in knoten)) return undefined;
  const element = knoten as ReactElement<Record<string, unknown>>;
  return element.type === typ
    ? element
    : findeElement(
        isValidElement<Parameters<typeof Konfliktaktioneninhalt>[0]>(knoten) &&
          knoten.type === Konfliktaktioneninhalt
          ? Konfliktaktioneninhalt(knoten.props)
          : (renderListeninhalt(knoten) ?? element.props.children),
        typ,
      );
}

it('behält die sichtbare Gesetzgruppe bei erneutem Ladefehler', async () => {
  mocks.laden
    .mockResolvedValueOnce({
      pruefstatus: 'aktuell',
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
      ],
    })
    .mockRejectedValue(new Error('Platte'));
  rendern();
  await vi.waitFor(() => expect(findeElement(rendern(), 'gesetz')).toBeDefined());
  mocks.neuLaden!();
  await vi.waitFor(() => expect(texte(rendern()).join()).toContain('konnten nicht geladen werden'));
  expect(findeElement(rendern(), 'gesetz')).toBeDefined();
});

it('behält bei gemeldetem Nachfehler Befunde und sperrt erneutes Nachladen bis zur erfolgreichen Vollprüfung', async () => {
  const bestand = {
    pruefstatus: 'aktuell',
    gesetze: [
      { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
    ],
  };
  mocks.laden
    .mockResolvedValueOnce(bestand)
    .mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  rendern();
  await vi.waitFor(() => expect(findeElement(rendern(), 'gesetz')).toBeDefined());
  const konfliktseitenleiste = findeElement(rendern(), 'konfliktseitenleiste')!;
  expect(konfliktseitenleiste.props.aktionsAbschlussOffen).toBe(false);
  (konfliktseitenleiste.props.onAktionsNachfehler as () => void)();
  expect(findeElement(rendern(), 'konfliktseitenleiste')!.props.aktionsAbschlussOffen).toBe(true);
  mocks.neuLaden!();
  await Promise.resolve();
  expect(mocks.laden).toHaveBeenCalledTimes(1);
  expect(findeElement(rendern(), 'gesetz')).toBeDefined();
  expect(texte(rendern()).join()).toContain(
    'Nach der Aktion ist kein verlässlicher Prüfabschluss bestätigt.',
  );
  expect(texte(rendern()).join()).not.toContain('Keine Markierungskonflikte vorhanden.');
  (konfliktseitenleiste.props.onAlleGeprueft as () => void)();
  await vi.waitFor(() =>
    expect(texte(rendern()).join()).toContain('Keine Markierungskonflikte vorhanden.'),
  );
  expect(findeElement(rendern(), 'konfliktseitenleiste')!.props.aktionsAbschlussOffen).toBe(false);
});

it('übernimmt eine vor dem Nachfehler begonnene spätere Leerantwort nicht', async () => {
  let abschliessen!: (e: unknown) => void;
  mocks.laden
    .mockResolvedValueOnce({
      pruefstatus: 'aktuell',
      gesetze: [
        { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehlendesGesetz: true, eintraege: [] },
      ],
    })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          abschliessen = resolve;
        }),
    );
  rendern();
  await vi.waitFor(() => expect(findeElement(rendern(), 'gesetz')).toBeDefined());
  mocks.neuLaden!();
  (findeElement(rendern(), 'konfliktseitenleiste')!.props.onAktionsNachfehler as () => void)();
  abschliessen({ pruefstatus: 'aktuell', gesetze: [] });
  await Promise.resolve();
  expect(findeElement(rendern(), 'gesetz')).toBeDefined();
  expect(texte(rendern()).join()).not.toContain('Keine Markierungskonflikte vorhanden.');
});

it('behauptet nach einem Aktionsfehler auch bei zuvor leerer Liste keine Konfliktfreiheit', async () => {
  mocks.laden.mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  rendern();
  await vi.waitFor(() =>
    expect(texte(rendern()).join()).toContain('Keine Markierungskonflikte vorhanden.'),
  );
  (findeElement(rendern(), 'konfliktseitenleiste')!.props.onAktionsNachfehler as () => void)();
  expect(texte(rendern()).join()).not.toContain('Keine Markierungskonflikte vorhanden.');
  expect(texte(rendern()).join()).toContain('kein verlässlicher Prüfabschluss bestätigt');
});

it('behält den Listener bei Zustandsänderung und berücksichtigt den aktuellen Nachfehler', async () => {
  mocks.laden.mockResolvedValue({ pruefstatus: 'aktuell', gesetze: [] });
  rendern();
  await vi.waitFor(() => expect(mocks.neuLaden).toBeDefined());
  await vi.waitFor(() =>
    expect(texte(rendern()).join()).toContain('Keine Markierungskonflikte vorhanden.'),
  );
  const listener = mocks.neuLaden;
  (findeElement(rendern(), 'konfliktseitenleiste')!.props.onAktionsNachfehler as () => void)();
  rendern();
  listener!();
  await Promise.resolve();
  expect(mocks.neuLaden).toBe(listener);
  expect(mocks.laden).toHaveBeenCalledOnce();
  expect(texte(rendern()).join()).toContain('kein verlässlicher Prüfabschluss bestätigt');
});
