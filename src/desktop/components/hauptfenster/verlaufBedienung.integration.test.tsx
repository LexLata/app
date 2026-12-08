// @vitest-environment jsdom
// Echte Öffnungshooks und echte Textansicht schützen Textbedienung vor verspäteter Verlaufsnavigation.
import { tabFuerTest } from '@/test/tabs/tabFabriken';
import { stubbeBrowsergrenzenDerAnsicht } from '@/test/gesetz/gesetzestextansichtGrenzen';
import { act, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { assert, expect, it, vi } from 'vitest';
import { useAppTabs } from '@/desktop/hooks/tabs/useAppTabs';
import { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import {
  Gesetzestextansicht,
  type GesetzestextansichtProps,
} from '@/components/gesetzestextansicht/gesetzestextansicht.index';
import { gesetzOeffnenFixture } from '@/test/hauptfenster/gesetzOeffnenFixture';
import { gesetzDarstellung, normaleNorm } from '@/test/gesetz/gesetzFabriken';
import { testAbsaetze } from '@/test/gesetz/testDarstellung';
import type { Tab } from '@/lib/domain/app/appTypes';
import { einzelzugriffFuerTest } from '@/test/tabs/einzelzugriffFuerTest';

vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }));
const gesetz = gesetzDarstellung({
  elemente: [
    {
      typ: 'ueberschrift',
      data: {
        id: 'oben',
        xmlId: 'ueberschrift:001',
        gliederungskennzahl: '001',
        ebene: 1,
        bezeichnung: 'Teil',
      },
    },
    ...['A', 'B'].map((id) => ({
      typ: 'norm' as const,
      data: normaleNorm({ id, xmlId: id, bezeichnung: `§ ${id}`, absaetze: testAbsaetze }),
    })),
  ],
});
const eintrag = (xmlId: string) => ({ gesetzesreferenz: gesetz, xmlId });
it.each(['Normzeile', 'Text', 'Überschrift', 'Klappstufe', 'Tastatur'] as const)(
  '%s entwertet laufende Verlaufsnavigation auch ohne Aktivwechsel',
  async (bedienung) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    stubbeBrowsergrenzenDerAnsicht();
    const aktivesElementId = bedienung === 'Überschrift' ? 'oben' : 'A';
    const aktiv = eintrag(bedienung === 'Überschrift' ? 'ueberschrift:001' : 'A');
    let tabs!: ReturnType<typeof useAppTabs>;
    let navigation!: ReturnType<typeof useGesetzOeffnen>;
    let klappstufen!: Parameters<
      NonNullable<GesetzestextansichtProps['onKlappstufenStatusAendern']>
    >[0];
    let aktivesElementIdAnsicht: string | null = aktivesElementId;
    type Ladeergebnis = { liste: (typeof gesetz)[]; befunde: []; ordnerLesbar: boolean };
    let fertig!: (ergebnis: Ladeergebnis) => void;
    const laden = vi.fn(
      () =>
        new Promise<Ladeergebnis>((resolve) => {
          fertig = resolve;
        }),
    );
    function Ansicht({ tab }: { tab: Tab }) {
      return (
        <Gesetzestextansicht
          gesetz={gesetz}
          initialAktivesElementId={aktivesElementId}
          initialNorm={tab.initialNorm}
          markierungenDeaktiviert
          onBedienung={() => tabs.verlaufBedienung(tab.id)}
          onAktivierung={({ xmlId, art }) => tabs.verlaufAktivierung(tab.id, eintrag(xmlId), art)}
          onEinklappZustandChange={(_u, _n, aktiv) => {
            aktivesElementIdAnsicht = aktiv;
          }}
          onKlappstufenStatusAendern={(status) => {
            klappstufen = status;
          }}
        />
      );
    }
    function Probe() {
      const t = useAppTabs();
      const n = useGesetzOeffnen({
        ...gesetzOeffnenFixture(t, [gesetz]),

        ladeGesetz: einzelzugriffFuerTest(laden),
      });
      useLayoutEffect(() => {
        tabs = t;
        navigation = n;
      });
      const tab = t.tabs.find((tab) => tab.id === t.aktiverTabId);
      return t.holeTabGesetz(tab) ? <Ansicht tab={tab!} /> : null;
    }
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    try {
      await act(async () => root.render(<Probe />));
      await act(async () => tabs.setTabs([tabFuerTest({ id: 'tab', gesetz }, tabs)]));
      await act(async () => tabs.setAktiverTabId('tab'));
      await act(async () =>
        tabs.verlaufSetzen('tab', {
          eintraege: [aktiv, eintrag('B')],
          position: 0,
          aktivesElement: aktiv,
          rueckkehrmarke: { eintrag: eintrag('C'), position: 0 },
        }),
      );
      await act(async () =>
        tabs.verlaufNavigieren('tab', 'zurueck', (ziel, melden) =>
          navigation.gesetzesreferenzOeffnen(
            { ...ziel, ohneVerlauf: true },
            'immer-aktiver-tab',
            'tab',
            melden,
          ),
        ),
      );
      const ziel =
        bedienung === 'Normzeile'
          ? Array.from(host.querySelectorAll<HTMLElement>('[data-xml-id="A"] *')).find(
              (e) => e.textContent?.replaceAll('\u00a0', ' ') === '§ A',
            )
          : bedienung === 'Text'
            ? host.querySelector<HTMLElement>('[data-xml-id="A"] [data-absatz="(1)"]')
            : bedienung === 'Überschrift'
              ? host.querySelector<HTMLElement>('[data-xml-id="ueberschrift:001"]')
              : undefined;
      if (['Normzeile', 'Text', 'Überschrift'].includes(bedienung)) assert(ziel);
      await act(async () => {
        if (ziel) ziel.click();
        if (bedienung === 'Klappstufe') klappstufen.aufklappen();
        if (bedienung === 'Tastatur')
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      });
      expect(aktivesElementIdAnsicht).toBe(aktivesElementId);
      expect(tabs.verlaufLesen('tab')?.aktivesElement).toEqual(aktiv);
      const vorher = tabs.verlaufLesen('tab');
      await act(async () => fertig({ liste: [gesetz], befunde: [], ordnerLesbar: true }));
      expect(aktivesElementIdAnsicht).toBe(aktivesElementId);
      expect(tabs.verlaufLesen('tab')).toEqual(vorher);
      expect(tabs.verlaufLesen('tab')?.position).toBe(0);
    } finally {
      await act(async () => root.unmount());
      host.remove();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  },
);
