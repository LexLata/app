// GesetzTextScreen.test.tsx
// Prüft Verweisklicks am gerenderten Mobil-Screen mit echtem React-Zustand.
import { gesetzesreferenz, gesetzDarstellung, gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { Verweisziel } from '@/lib/markierungen/markierungsmodell.types';
import { GESETZ_TEXT_SCREEN_TESTPROPS } from '@/test/mobile/gesetzTextScreenTestprops';
import { GesetzTextScreen } from './GesetzTextScreen';
import type { AuswahlFehler } from '@/lib/domain/textpfad/textpfad.index';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';

vi.mock('@/components/gesetzestextansicht/gesetzestextansicht.index', () => ({
  Gesetzestextansicht: (
    props: ComponentProps<
      typeof import('@/components/gesetzestextansicht/gesetzestextansicht.index').Gesetzestextansicht
    >,
  ) => (
    <div
      data-ziel={props.initialNorm ?? ''}
      data-auswahl={JSON.stringify({
        deaktiviert: props.markierungenDeaktiviert,
        bedienbar: props.auswahlBedienbar,
        direkt: [props.onUnterstreichen, props.onHervorheben, props.onMarkierungLoeschen].map(
          Boolean,
        ),
        // Verweis/Kommentar folgen in späteren Phasen; keine leeren Handler.
        formulare: [
          props.onVerweismarkierungAnfrage,
          props.onVerweisBearbeiten,
          props.onKommentarAnfrage,
          props.onKommentarKlick,
        ].some(Boolean),
      })}
    >
      <button data-aktion="u" onClick={() => props.onUnterstreichen?.(erfassteAuswahl)} />
      <button data-aktion="h" onClick={() => props.onHervorheben?.(erfassteAuswahl)} />
      <button data-aktion="x" onClick={() => props.onMarkierungLoeschen?.('n1', kommentar)} />
      <button onClick={() => props.onVerweisKlick?.('start', verweis, false)}>Verweis</button>
    </div>
  ),
}));
const erfassteAuswahl: AuswahlFehler = { fehler: 'ueberspannt-mehrere' };
const kommentar = markierungsEintrag({ typ: 'kommentar' });
vi.mock('@/mobile/components/MobileSeitenleiste', () => ({ MobileSeitenleiste: () => null }));

const gesetz: GesetzDarstellung = gesetzMitNormen(['§ 312', '§ 31a', '§ 31', 'Art. 31'], {
  kurztitel: 'G',
  langtitel: 'G',
  kennung: (i) => `n${i}`,
});
let root: Root;
let verweis: Verweisziel;
let props: ComponentProps<typeof GesetzTextScreen>;
beforeEach(() => {
  vi.useFakeTimers();
  const dom = parseHTML('<html><body><main></main></body></html>');
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.querySelector('main')!);
  verweis = verweisziel({
    typ: 'zielnormOhneElementstand',
    bezeichnung: '§ 31',
    verweistextZeichenbereich: [0, 5],
  });
  props = {
    gesetz,

    initialNorm: 'start',
    seitenleistenGroesse: 36,
    seitenleisteLinks: false,
    ...GESETZ_TEXT_SCREEN_TESTPROPS,
    onVerweisZiel: vi.fn(),
  };
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function klicken() {
  act(() => root.render(<GesetzTextScreen {...props} />));
  act(() => document.querySelector<HTMLButtonElement>('button:last-child')!.click());
}
// Die Auflösung (eigenes/fremdes Gesetz, fehlende Norm) liegt in der
// Zielnavigation (MobileApp.zielnavigation.integration.test.tsx).
it('reicht Verweise ohne Gesetzesangabe mit dem eigenen Gesetz an die Zielnavigation', () => {
  klicken();
  expect(props.onVerweisZiel).toHaveBeenCalledExactlyOnceWith({
    gesetzesreferenz: { kurztitel: 'G', normgeber: 'de-bund' },
    bezeichnung: '§ 31',
    ausgangsVerlaufEintrag: {
      gesetzesreferenz: { kurztitel: 'G', normgeber: 'de-bund' },
      xmlId: 'start',
    },
  });
  expect(document.querySelector('[data-ziel]')?.getAttribute('data-ziel')).toBe('start');
});
it('reicht ein fremdes, auch ungeladenes Zielgesetz unverändert weiter', () => {
  verweis.gesetz = gesetzesreferenz({ kurztitel: 'Fehlt' });
  klicken();
  expect(props.onVerweisZiel).toHaveBeenCalledExactlyOnceWith({
    gesetzesreferenz: { kurztitel: 'Fehlt', normgeber: 'de-bund' },
    bezeichnung: '§ 31',
    ausgangsVerlaufEintrag: {
      gesetzesreferenz: { kurztitel: 'G', normgeber: 'de-bund' },
      xmlId: 'start',
    },
  });
});
it('bindet die direkten Markierungsaktionen an den gemeinsamen Kern, ohne Formularaktionen freizuschalten', () => {
  const lesen = () =>
    JSON.parse(document.querySelector('[data-auswahl]')?.getAttribute('data-auswahl') ?? 'null');
  const markieren = vi.fn(async () => {});
  const loeschen = vi.fn(async () => {});
  props.markierungsaktionen = { ...props.markierungsaktionen, markieren, loeschen };
  act(() => root.render(<GesetzTextScreen {...props} />));
  expect(lesen()).toEqual({
    deaktiviert: false,
    bedienbar: true,
    direkt: [true, true, true],
    formulare: false,
  });
  const tippe = (aktion: string) =>
    act(() => document.querySelector<HTMLButtonElement>(`[data-aktion="${aktion}"]`)?.click());
  tippe('u');
  tippe('h');
  tippe('x');
  expect(markieren.mock.calls).toEqual([
    [gesetz, erfassteAuswahl, 'unterstreichung'],
    [gesetz, erfassteAuswahl, 'hervorhebung'],
  ]);
  expect(loeschen).toHaveBeenCalledExactlyOnceWith(gesetz, kommentar);
  act(() => root.render(<GesetzTextScreen {...props} bedienbar={false} />));
  expect(lesen().bedienbar).toBe(false);
});
it('schützt Normangaben im mobilen Kurztitel', () => {
  props.gesetz = gesetzDarstellung({ ...gesetz, kurztitel: 'Art. 1 Abs. 1' });
  klicken();
  expect(document.body.textContent).toContain('Art.\u00a01 Abs.\u00a01');
});

it('erhält alle Aktionen und ihre barrierefreien Namen in der mobilen Seitenleiste', async () => {
  const { MobileSeitenleiste } = await vi.importActual<
    typeof import('@/mobile/components/MobileSeitenleiste')
  >('@/mobile/components/MobileSeitenleiste');
  const suche = vi.fn();
  const einstellungen = vi.fn();
  const favoriten = vi.fn();
  const lesezeichen = vi.fn();
  const ausgewaehlte = vi.fn();
  act(() =>
    root.render(
      <MobileSeitenleiste
        verlaufPfeile={GESETZ_TEXT_SCREEN_TESTPROPS.verlaufPfeile}
        navigiereImVerlauf={GESETZ_TEXT_SCREEN_TESTPROPS.navigiereImVerlauf}
        groesse={44}
        onOeffnenOverlayOeffnen={suche}
        onMenueOeffnen={einstellungen}
        onFavoritenOeffnen={favoriten}
        onLesezeichenOeffnen={lesezeichen}
        onAusgewaehlteGesetzeOeffnen={ausgewaehlte}
        istFavorit={false}
        istAusgewaehltesGesetz={false}
        istLesezeichen={false}
      />,
    ),
  );
  act(() => document.querySelector<HTMLButtonElement>('[aria-label="Favoriten"]')?.click());
  act(() => document.querySelector<HTMLButtonElement>('[aria-label="Lesezeichen"]')?.click());
  act(() =>
    document.querySelector<HTMLButtonElement>('[aria-label="Ausgewählte Gesetze"]')?.click(),
  );
  act(() => document.querySelector<HTMLButtonElement>('[aria-label="Menü"]')!.click());
  act(() =>
    document.querySelector<HTMLButtonElement>('[aria-label="Gesetz oder Norm öffnen"]')!.click(),
  );
  expect(einstellungen).toHaveBeenCalledTimes(1);
  expect(suche).toHaveBeenCalledTimes(1);
  expect(favoriten).toHaveBeenCalledTimes(1);
  expect(lesezeichen).toHaveBeenCalledTimes(1);
  expect(ausgewaehlte).toHaveBeenCalledTimes(1);
  // Alle Aktionen sind reine Symbolknöpfe; ihr Name kommt aus aria-label.
  expect(document.body.textContent).toBe('§');
  const viewport = document.querySelector('.mobile-seitenleiste-scroll');
  expect(viewport?.firstElementChild?.children).toHaveLength(5);
  const knoepfe = [...document.querySelectorAll<HTMLButtonElement>('button')];
  expect(knoepfe.map((knopf) => knopf.getAttribute('aria-label'))).toEqual([
    'Menü',
    'Favoriten',
    'Lesezeichen',
    'Ausgewählte Gesetze',
    'Ausklappen',
    'Einklappen',
    'Gesetz oder Norm öffnen',
    'Zurück',
    'Vorwärts',
  ]);
  expect(
    knoepfe.filter((knopf) => knopf.disabled).map((knopf) => knopf.getAttribute('aria-label')),
  ).toEqual(['Ausklappen', 'Einklappen', 'Zurück', 'Vorwärts']);
  expect(document.querySelectorAll('button svg[aria-hidden="true"]')).toHaveLength(8);
  expect(knoepfe[6]?.querySelector('[aria-hidden="true"]')?.textContent).toBe('§');
  expect(knoepfe[4]?.querySelector('svg path')?.getAttribute('d')).toBe('M4 5.5l4-3 4 3');
  expect(knoepfe[5]?.querySelector('svg path')?.getAttribute('d')).toBe('M4 2.5l4 3 4-3');
});
