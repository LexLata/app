import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
// OeffnenLinkvorbelegung und normaler aktiver Tab im tatsächlichen Overlay-Host.
import { nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { tabFuerTest } from '@/test/tabs/tabFabriken';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { AppOverlayHost } from './OverlayHost';
import { parseSuchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { appOverlayHostFixture } from '@/test/hauptfenster/appOverlayHostFixture';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import type { OeffnenOverlay } from '@/desktop/components/hauptfenster/oeffnen-overlay/oeffnen-overlay.index';

type OeffnenOverlayProps = ComponentProps<typeof OeffnenOverlay>;

const probe = vi.hoisted(() => ({ props: null as OeffnenOverlayProps | null }));
vi.mock('@/desktop/components/hauptfenster/oeffnen-overlay/oeffnen-overlay.index', () => ({
  OeffnenOverlay: (props: OeffnenOverlayProps) => {
    probe.props = props;
    return <button onClick={props.onSchliessen}>Schließen</button>;
  },
}));
let root: Root;
let props: ComponentProps<typeof AppOverlayHost> & { gesetze: GesetzDarstellung[] };
beforeEach(async () => {
  const dom = parseHTML('<html><body><main></main></body></html>');
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('window', dom.window);
  nativeAttrappeZuruecksetzen();
  await holePlattform();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.querySelector('main')!);
  const gesetz = {
    kurztitel: 'X',
    normgeber: 'de-bund',
    langtitel: '',
    hatGliederungsartikel: false,
    elemente: [],
  };
  props = appOverlayHostFixture({
    aktivesOverlay: 'oeffnen',
    gesetze: [gesetz],
    aktivesGesetz: gesetz,
    aktiverTab: tabFuerTest({ id: 'tab', gesetz }),
    oeffnenOverlayInitial: {
      suchtext: '433 BGB',
      meldung: 'Importfehler',
      ohneAktivesGesetz: true,
    },
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
it('übernimmt zusammengehörigen Fehlerkontext, schließt und öffnet wieder im normalen Kontext', async () => {
  await act(async () => root.render(<AppOverlayHost {...props} />));
  expect(probe.props).toMatchObject({
    aktivesGesetz: null,
    initialInput: '433 BGB',
    initialMeldung: 'Importfehler',
  });
  await act(async () => document.querySelector('button')!.click());
  expect(props.onSchliessen).toHaveBeenCalledOnce();
  await act(async () => root.render(<AppOverlayHost {...props} aktivesOverlay={null} />));
  await act(async () => root.render(<AppOverlayHost {...props} oeffnenOverlayInitial="" />));
  expect(probe.props).toMatchObject({
    aktivesGesetz: props.aktivesGesetz,
    initialInput: '',
    initialMeldung: undefined,
  });
  const melden = vi.fn();
  const suchimport = {
    suche: { anfrage: parseSuchanfrage('BGB'), abrufkennung: 'bgb.xml' },
    ohneFortschrittsbanner: true as const,
  };
  assert(probe.props, 'Öffnen-Overlay nicht gerendert');
  probe.props.onImportangebotOeffnen(
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    { ...suchimport, melden },
    false,
  );
  expect(props.gesetzesreferenzOeffnen).toHaveBeenCalledWith(
    { gesetzesreferenz: { kurztitel: 'BGB', normgeber: 'de-bund' } },
    'aktiver-tab',
    undefined,
    expect.any(Function),
    undefined,
    suchimport,
  );
  const abschluss = vi.mocked(props.gesetzesreferenzOeffnen).mock.calls[0]?.[3];
  assert(abschluss, 'Abschlussmeldung fehlt');
  abschluss(true);
  expect(melden).toHaveBeenCalledWith(true, undefined);
});

it('zeigt das Tastenkürzel-Overlay und reicht Schließen weiter', async () => {
  await act(async () => root.render(<AppOverlayHost {...props} aktivesOverlay="tastenkuerzel" />));
  expect(document.querySelector('[data-overlay-aktiv]')?.textContent).toContain('Tastenkürzel');
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[data-overlay-aktiv] button')!.click(),
  );
  expect(props.onSchliessen).toHaveBeenCalledOnce();
});
