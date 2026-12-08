// KonfliktListe.navigation.test.tsx
// Echte Konfliktzeilen: Klick übergibt das Ziel strukturiert an die native Grenze,
// Sendefehler erscheinen an der Zeile; Auswahl und Gruppierung je Markierung.
// Übernahme und Öffnen im Hauptfenster prüft
// desktop/hooks/fenster/interneNavigation.integration.test.tsx.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InternerNavigationsauftrag } from '@/lib/domain/app/interneNavigation';
import type { AnzeigeKonfliktEintrag } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { GesetzZeile } from './KonfliktListe';
import {
  normAusgangsstelle,
  ueberschriftAusgangsstelle,
} from '@/test/markierungen/ausgangsstelleFabrik';

const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke, isTauri: () => true }));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));
vi.mock('@/hooks/stil/useTextRollen', () => ({
  useTextRollen: () => ({ standardtext: {}, standardtextBetont: {}, fehlertext: {} }),
  useIconGroessen: () => ({ status: 12 }),
}));
vi.mock('@/hooks/stil/useAbstandRollen', () => ({ useAbstandRollen: () => ({ standard: 8 }) }));
vi.mock('@/hooks/stil/useRadiusRollen', () => ({ useRadiusRollen: () => ({ standard: 4 }) }));

const ref = { kurztitel: 'X', normgeber: 'de-bund' };
const ueberschrift: InternerNavigationsauftrag = {
  gesetz: ref,
  ziel: { type: 'ueberschrift', gliederungskennzahl: '010' },
};
let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.clearAllMocks();
  native.invoke.mockResolvedValue(null);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { window } = parseHTML('<html><body></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function konfliktZeile(ueberschrift: boolean) {
  const eintrag: AnzeigeKonfliktEintrag = {
    schluessel: 'k',
    ausgangsstelle: ueberschrift ? ueberschriftAusgangsstelle('010') : normAusgangsstelle('§ 1'),
    bezeichnungAnzeige: 'Element',

    markierungstyp: 'kommentar',
    eigenerKonflikt: 'bezugstextFehltOderUnpassend',
    zielKonflikte: [],
  };
  await act(async () =>
    root.render(
      <GesetzZeile
        gesetz={{ gesetz: ref, eintraege: [eintrag] }}
        aufgeklappt
        onAufgeklapptAendern={vi.fn()}
        ausgewaehlt={null}
        onAuswaehlen={vi.fn()}
      />,
    ),
  );
  return [...container.querySelectorAll('div')].find(
    (el) => el.style.cursor === 'pointer' && el.textContent?.includes(': Kommentierter Text'),
  )!;
}
it.each([true, false])(
  'transportiert einen tatsächlichen Konfliktklick strukturiert (Überschrift: %s)',
  async (istUeberschriftfall) => {
    const zeile = await konfliktZeile(istUeberschriftfall);
    await act(async () => zeile.click());
    expect(native.invoke).toHaveBeenCalledWith('interne_navigation_senden', {
      auftrag: istUeberschriftfall
        ? ueberschrift
        : { gesetz: ref, ziel: { type: 'norm', bezeichnung: '§ 1' } },
    });
  },
);
it('zeigt einen technischen Sendefehler an der angeklickten Konfliktzeile', async () => {
  native.invoke.mockRejectedValueOnce(new Error('Fenstererzeugung fehlgeschlagen'));
  const zeile = await konfliktZeile(true);
  await act(async () => zeile.click());
  expect(container.textContent).toContain(
    'Das Ziel konnte nicht an das Hauptfenster übergeben werden.',
  );
});

it('wählt beim Zuklappen auch den gesetzesweiten Titeldateikonflikt ab', async () => {
  const auswaehlen = vi.fn();
  const aufklappen = vi.fn();
  await act(async () =>
    root.render(
      <GesetzZeile
        gesetz={{ gesetz: ref, eintraege: [], nichtamtlicheTitelXmlFehlt: true }}
        aufgeklappt
        onAufgeklapptAendern={aufklappen}
        ausgewaehlt={{ art: 'nichtamtlicheTitelXmlFehlt', gesetz: ref }}
        onAuswaehlen={auswaehlen}
      />,
    ),
  );
  const kopf = [...container.querySelectorAll('div')].find(
    (el) => el.style.cursor === 'pointer' && el.textContent === ref.kurztitel,
  )!;
  await act(async () => kopf.click());
  expect(auswaehlen).toHaveBeenCalledExactlyOnceWith(null);
  expect(aufklappen).toHaveBeenCalledExactlyOnceWith(ref, false);
});

it('trennt zwei Markierungen jeweils einmal und ihre eigenen/Zielkonflikte niemals', async () => {
  const eintrag: AnzeigeKonfliktEintrag = {
    schluessel: 'mehrere',
    ausgangsstelle: normAusgangsstelle('§ 1'),
    bezeichnungAnzeige: '§ 1',
    markierungstyp: 'verweismarkierung',
    eigenerKonflikt: 'bezugstextFehltOderUnpassend',
    zielKonflikte: [
      {
        typ: 'zielNormUnpassend',
        gesetz: ref,
        bezeichnungenAnzeige: [{ bezeichnung: '§ 2' }],
      },
      {
        typ: 'zielNormFehlt',
        gesetz: { kurztitel: 'StGB', normgeber: 'de-bund' },
        bezeichnungenAnzeige: [{ bezeichnung: '§ 3' }],
      },
    ],
  };
  const auswaehlen = vi.fn();
  await act(async () =>
    root.render(
      <GesetzZeile
        gesetz={{ gesetz: ref, eintraege: [eintrag, { ...eintrag, schluessel: 'zweite' }] }}
        aufgeklappt
        onAufgeklapptAendern={vi.fn()}
        ausgewaehlt={null}
        onAuswaehlen={auswaehlen}
      />,
    ),
  );
  expect(
    [...container.querySelectorAll('div')].filter(
      (el) => el.style.borderTop === '1px solid var(--trenner-ebene)',
    ),
  ).toHaveLength(2);
  const gruppen = [...container.querySelectorAll('ul')];
  expect(gruppen).toHaveLength(2);
  for (const [index, gruppe] of gruppen.entries()) {
    expect(gruppe.querySelectorAll('li')).toHaveLength(3);
    for (const punkt of gruppe.querySelectorAll('li')) {
      await act(async () => (punkt.querySelector('[title]') as HTMLElement).click());
      expect(auswaehlen).toHaveBeenLastCalledWith(
        expect.objectContaining({
          art: 'zeile',
          gesetz: ref,
          eintrag: expect.objectContaining({ schluessel: index === 0 ? 'mehrere' : 'zweite' }),
        }),
      );
    }
  }
});
