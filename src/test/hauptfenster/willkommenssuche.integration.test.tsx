// @vitest-environment jsdom
// Der Einstieg der echten Hauptansicht öffnet die Suche und blendet den Einstieg im ersten Schritt der Einführung aus.
import { nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act, useState } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { HauptansichtFixture } from './HauptansichtFixture';
import { gesetzOeffnenFixture } from './gesetzOeffnenFixture';
import { useAppTabs } from '@/desktop/hooks/tabs/useAppTabs';
import { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import { useLesezeichenUndFavoriten } from '@/desktop/hooks/useLesezeichenUndFavoriten';
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }));
const dom = domTestWurzel();
const nichts = () => {};
function Probe({ einfuehrungAktiv }: { einfuehrungAktiv: boolean }) {
  const tabs = useAppTabs();
  const navigation = useGesetzOeffnen(gesetzOeffnenFixture(tabs, []));
  const lesezeichen = useLesezeichenUndFavoriten(tabs);
  const [suche, setSuche] = useState(false);
  return (
    <>
      <output>{suche ? 'Suche offen' : 'Suche geschlossen'}</output>
      <HauptansichtFixture
        tabsteuerung={tabs}
        navigation={navigation}
        lesezeichen={lesezeichen}
        setFavoritenStatus={nichts}
        verlaufSchrittUndOeffnen={nichts}
        verlaufAktivierung={tabs.verlaufAktivierung}
        verlaufBedienung={tabs.verlaufBedienung}
        onOeffnenOverlayUmschalten={() => setSuche(true)}
        einfuehrung={{
          einfuehrungAktiv,
          einfuehrungTeilaktion: 0,
          favoritSpeichernMitEinfuehrung: async () => {},
          lesezeichenSpeichernMitEinfuehrung: async () => {},
          meldeEinklappAenderung: nichts,
          leistenTauschenEffektiv: false,
          minimalistischerModusEffektiv: true,
          einfuehrungErlaubtFuerUI: undefined,
          einfuehrungSperrenFuerGesetzestextansicht: undefined,
          einfuehrungFavoritErlaubtFuerGesetzestextansicht: true,
        }}
      />
    </>
  );
}
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  HTMLElement.prototype.scrollIntoView = nichts;
});
it.each([false, true])(
  'zeigt den Sucheinstieg außerhalb des ersten Einführungsschritts (Einführung aktiv: %s)',
  async (einfuehrungAktiv) => {
    await act(async () => dom.root.render(<Probe einfuehrungAktiv={einfuehrungAktiv} />));
    const link = Array.from(dom.host.querySelectorAll('button')).find(
      (b) => b.textContent === '§Gesetz oder Norm öffnen',
    );
    if (einfuehrungAktiv) {
      expect(link).toBeUndefined();
      expect(dom.host.querySelector('kbd')).toBeNull();
      return;
    }
    assert(link);
    expect(link.nextElementSibling?.tagName).toBe('KBD');
    expect(link.nextSibling).toBe(link.nextElementSibling);
    expect(link.querySelector('[aria-hidden="true"]')?.textContent).toBe('§');
    expect(dom.host.textContent).not.toContain('Gesetze verwalten');
    expect(dom.host.querySelector('kbd')?.textContent?.replaceAll('\u202f', '')).toBe('⌘O');
    await act(async () => link.click());
    expect(dom.host.querySelector('output')?.textContent).toBe('Suche offen');
  },
);
