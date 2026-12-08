const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { normaleNorm, gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
// useMarkierungenAnzeige.test.ts
// Prüft die Zuordnung geladener Markierungen über den tatsächlichen Ladeeffekt.
// React und Datei-I/O werden ersetzt; die Bezeichnungsauflösung bleibt echt.

import { elementstand as testElementstand } from '@/test/markierungen/elementstandFabrik';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { useMarkierungenAnzeige } from './useMarkierungenAnzeige';
import {
  normAusgangsstelle,
  ueberschriftAusgangsstelle,
} from '@/test/markierungen/ausgangsstelleFabrik';

type Anzeigestand =
  (ReturnType<typeof useMarkierungenAnzeige> & { gesetzSchluessel: string }) | null;

const { effekte, setMarkierungen, leseDatei } = vi.hoisted(() => ({
  effekte: [] as Array<() => void | (() => void)>,
  setMarkierungen: vi.fn<(stand: Anzeigestand) => void>(),
  leseDatei: vi.fn(),
}));
vi.mock('react', () => ({
  useEffectEvent: (handler: unknown) => handler,
  useEffect: (effekt: () => void | (() => void)) => effekte.push(effekt),
  useState: (wert: unknown) => {
    if (wert !== null) return [wert, vi.fn()];
    let stand: Anzeigestand = null;
    const setzeStand = (neu: Anzeigestand | ((vorher: Anzeigestand) => Anzeigestand)) => {
      stand = typeof neu === 'function' ? neu(stand) : neu;
      setMarkierungen(stand);
    };
    return [stand, setzeStand];
  },
}));
vi.mock('@tauri-apps/api/core', async (original) => {
  const kern = await original<typeof import('@tauri-apps/api/core')>();
  return { ...kern, invoke: mitDatenordner(kern.invoke, '/test/LexLata') };
});
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...segmente: string[]) => segmente.join('/'),
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: leseDatei,
  readDir: async () => [],
}));

function kommentarXml(ausgangsstelleXml: string) {
  return `<markierungen version="1"><infos><gesetz normgeber="de-bund">Test</gesetz></infos><inhalt>
    <kommentar><elementstand><textlaenge>0</textlaenge></elementstand>${ausgangsstelleXml}
    <kommentartext>Notiz</kommentartext></kommentar>
    </inhalt></markierungen>`;
}

function gesetz(mitNorm: boolean): GesetzDarstellung {
  return gesetzDarstellung({
    kurztitel: 'Test',
    langtitel: 'Test',
    hatGliederungsartikel: false,
    elemente: [
      {
        typ: 'ueberschrift',
        data: {
          id: 'u',
          xmlId: 'u',
          gliederungskennzahl: '010',
          bezeichnung: 'Abschnitt 1',
          ebene: 1,
        },
      },
      ...(mitNorm
        ? [
            {
              typ: 'norm' as const,
              data: normaleNorm({ id: 'n', xmlId: 'n', bezeichnung: 'Anlage 010', absaetze: [] }),
            },
          ]
        : []),
    ],
  });
}

function TestMarkierungenAnzeige(g: GesetzDarstellung) {
  return useMarkierungenAnzeige(g);
}

async function ladeZuordnung(g: GesetzDarstellung, normsymbole?: string[], ueberschrift?: true) {
  const eintrag: MarkierungsEintrag = markierungsEintrag({
    bezug: { typ: 'pauschal' as const, elementstand: testElementstand() },
    typ: 'kommentar',
    ausgangsstelle: ueberschrift
      ? ueberschriftAusgangsstelle('010')
      : normAusgangsstelle([(normsymbole ?? ['§']).at(-1), '010'].filter(Boolean).join(' ')),

    kommentarText: 'Notiz',
  });
  const xml = ueberschrift
    ? '<gliederungskennzahl>010</gliederungskennzahl>'
    : `<bezeichnung>${[(normsymbole ?? ['§']).at(-1), '010'].filter(Boolean).join(' ')}</bezeichnung>`;
  leseDatei.mockResolvedValue(kommentarXml(xml));
  TestMarkierungenAnzeige(g);
  effekte[0]!();
  await vi.waitFor(() => expect(setMarkierungen).toHaveBeenCalledOnce());
  const stand = setMarkierungen.mock.calls[0]?.[0];
  if (!stand) throw new Error('Anzeigezuordnung wurde nicht gesetzt');
  return { map: stand.markierungenNachXmlId, eintrag };
}

beforeEach(() => {
  effekte.length = 0;
  vi.clearAllMocks();
});

describe('Zuordnung mit Ausgangspräfix', () => {
  it.each([false, true])(
    'zeigt fehlende oder umbenannte Norm nicht an der Überschrift (Norm vorhanden: %s)',
    async (mitNorm) => {
      const { map } = await ladeZuordnung(gesetz(mitNorm), ['Anhang']);
      expect(map.size).toBe(0);
    },
  );

  it('ordnet eine gefundene Norm trotz gleicher Überschriftengliederungskennzahl korrekt zu', async () => {
    const { map, eintrag } = await ladeZuordnung(gesetz(true), ['Anlage']);
    expect([...map]).toEqual([['n', [eintrag]]]);
  });

  it.each([undefined, [], ['Art.', '§']])(
    'deutet unmarkierte Kennung nicht zur Überschrift um (%j)',
    async (praefix) => {
      const { map } = await ladeZuordnung(gesetz(false), praefix);
      expect(map.size).toBe(0);
    },
  );
});

it('ordnet Gliederungskennzahl 010 der Überschrift statt § 1010 zu', async () => {
  const g = gesetz(true);
  const n = g.elemente.find((e) => e.typ === 'norm');
  if (n?.typ === 'norm') n.data.bezeichnung = '§ 1010';
  const { map, eintrag } = await ladeZuordnung(g, undefined, true);
  expect([...map]).toEqual([['u', [eintrag]]]);
});

it('blendet Markierungen bei true aus und zeigt denselben erhaltenen Bestand bei false wieder', async () => {
  const eintrag: MarkierungsEintrag = markierungsEintrag({
    bezug: { typ: 'pauschal' as const, elementstand: testElementstand() },
    typ: 'kommentar',
    ausgangsstelle: ueberschriftAusgangsstelle('010'),

    kommentarText: 'Notiz',
  });
  leseDatei.mockResolvedValue(kommentarXml('<gliederungskennzahl>010</gliederungskennzahl>'));
  useMarkierungenAnzeige(gesetz(false), true);
  effekte[0]!();
  expect(setMarkierungen).toHaveBeenCalledWith(null);
  expect(leseDatei).not.toHaveBeenCalled();
  effekte.length = 0;
  setMarkierungen.mockClear();
  useMarkierungenAnzeige(gesetz(false), false);
  effekte[0]!();
  await vi.waitFor(() =>
    expect(setMarkierungen).toHaveBeenCalledWith(
      expect.objectContaining({ markierungenNachXmlId: new Map([['u', [eintrag]]]) }),
    ),
  );
});

it('verteilt eine fachlich eindeutige Kennung bei doppelter XML-ID nicht auf mehrere Blöcke', async () => {
  const g = gesetz(true);
  g.elemente.push({
    typ: 'norm',
    data: normaleNorm({ xmlId: 'n', bezeichnung: '§ 2' }),
  });
  const { map } = await ladeZuordnung(g, ['Anlage']);
  expect(map.size).toBe(0);
});
