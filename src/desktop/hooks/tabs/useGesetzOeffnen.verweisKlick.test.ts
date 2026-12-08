// useGesetzOeffnen.verweisKlick.test.ts
// Der Klick auf ein angelegtes Verweisziel öffnet genau das Gesetz und die Norm, auf die
// Zielgesetz und Bezeichnung zeigen. Die Zielauflösung bis zu diesen Feldern prüft
// verweismarkierungAktionen.zielaufloesung.test.ts.

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { expect, it, vi } from 'vitest';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { Verweisziel } from '@/lib/markierungen/markierungsmodell.types';
import { tabImTestbestand, holeTabGesetzFuerTest } from '@/test/tabs/tabBestandFuerTest';
import { einzelzugriffFuerTest } from '@/test/tabs/einzelzugriffFuerTest';
import {
  gesetz,
  norm,
  normMitXmlId,
} from '@/test/markierungen/verweismarkierungAktionenTestAufbau';
import { elementstand } from '@/test/markierungen/elementstandFabrik';
import { verweisziel, zielnormTestdaten } from '@/test/markierungen/verweiszielFabrik';
import { useGesetzOeffnen } from './useGesetzOeffnen';

async function klicke(alle: GesetzDarstellung[], ziel: Verweisziel) {
  const dom = parseHTML('<html><body><main></main></body></html>');
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.querySelector('main')!);
  const oeffnen = vi.fn<Parameters<typeof useGesetzOeffnen>[0]['gesetzOeffnen']>(() => 'tab');
  let navigation!: ReturnType<typeof useGesetzOeffnen>;
  const tabsRef: Parameters<typeof useGesetzOeffnen>[0]['tabsRef'] = {
    current: [tabImTestbestand({ id: 'tab', gesetz: alle[0]! })],
  };
  function TestApp() {
    navigation = useGesetzOeffnen({
      holeTabGesetz: holeTabGesetzFuerTest,
      tabs: tabsRef.current,
      tabsRef,
      aktiverTabIdRef: { current: 'tab' },
      gesetzOeffnen: oeffnen,
      erstelleLeerenTab: () => {},
      sprung: vi.fn(),
      verlaufHinzufuegen: vi.fn(),
      verlaufSetzen: vi.fn(),
      ladeGesetz: einzelzugriffFuerTest(async () => ({
        liste: alle,
        befunde: [],
        ordnerLesbar: true,
      })),
    });
    return null;
  }
  try {
    await act(async () => root.render(createElement(TestApp)));
    await act(async () => navigation.handleVerweisKlick('start', ziel, false));
    expect(oeffnen).toHaveBeenCalledOnce();
    return oeffnen.mock.calls[0]?.slice(0, 2);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
}

it.each(['§31', 'Artikel31', 'Can.31', 'canon31', 'c.31'])(
  'öffnet die Norm mit kompakter Bezeichnung %s',
  async (bezeichnung) => {
    const g = gesetz('TestG', [{ typ: 'norm', data: { ...normMitXmlId('ziel'), bezeichnung } }]);
    expect(await klicke([g], zielnormTestdaten({ bezeichnung }))).toEqual([g, 'ziel']);
  },
);

it('öffnet beim gemischten Verweis genau die Norm und das ganze Gesetz', async () => {
  const ausgang = gesetz('TestG');
  const egbgb = gesetz('EGBGB', [norm('6')]);
  const gg = gesetz('GG');
  const alle = [ausgang, egbgb, gg];
  const normziel = zielnormTestdaten({
    bezeichnung: '§ 6',
    gesetz: { kurztitel: 'EGBGB', normgeber: egbgb.normgeber },
  });
  const gesetzZiel = verweisziel({
    typ: 'ganzesGesetz',
    gesetz: { kurztitel: 'GG', normgeber: gg.normgeber },
    verweistextZeichenbereich: [0, 2],
  });
  expect(await klicke(alle, normziel)).toEqual([egbgb, '6']);
  expect(await klicke(alle, gesetzZiel)).toEqual([gg, undefined]);
});

it.each(['Ausgangsgesetz', 'externes Gesetz'])('öffnet das ganze %s', async (art) => {
  const ausgang = { ...gesetz('TestG', [norm('1')]), normgeber: 'de-bund' };
  const ziel =
    art === 'Ausgangsgesetz'
      ? ausgang
      : { ...gesetz('ZielG', [norm('90')]), normgeber: 'de-bw', kurztitel: 'ZielG' };
  const alle = ziel === ausgang ? [ausgang] : [ausgang, ziel];
  const klickziel = verweisziel({
    typ: 'ganzesGesetz',
    gesetz: { kurztitel: ziel.kurztitel, normgeber: ziel.normgeber },
    verweistextZeichenbereich: [0, ziel.kurztitel.length],
  });
  expect(await klicke(alle, klickziel)).toEqual([ziel, undefined]);
});

it.each([false, true])(
  'öffnet die Ausgangsnorm ohne Zielgesetz (Elementstand=%s)',
  async (mitElementstand) => {
    const ausgang = { ...gesetz('TestG', [norm('1')]), normgeber: 'de-bund' };
    const ziel = zielnormTestdaten({
      bezeichnung: '§ 1',
      ...(mitElementstand ? { elementstand: elementstand() } : {}),
    });
    expect(await klicke([ausgang], ziel)).toEqual([ausgang, '1']);
  },
);
