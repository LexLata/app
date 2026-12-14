// @vitest-environment jsdom
// Prüft die Desktop-Overlayauswahl über der gemeinsamen Suchsitzung.
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useAktivesOverlay } from './useAktivesOverlay';

const NORMMODUS = { modus: 'normmodus' } as const;
const VOLLTEXT_GESETZ = { modus: 'volltextmodus', bereich: 'aktivesGesetz' } as const;
const VOLLTEXT_ALLE = { modus: 'volltextmodus', bereich: 'alleGesetze' } as const;

const dom = domTestWurzel();
type Auswahl = ReturnType<typeof useAktivesOverlay>;

async function rendere(gesetzAktiv: boolean) {
  const ref: { a?: Auswahl } = {};
  function Probe({ aktiv }: { aktiv: boolean }) {
    ref.a = useAktivesOverlay({ gesetzAktiv: aktiv });
    return null;
  }
  await act(async () => dom.root.render(<Probe aktiv={gesetzAktiv} />));
  return {
    get a() {
      if (!ref.a) throw new Error('nicht gerendert');
      return ref.a;
    },
    kontext: (aktiv: boolean) => act(async () => dom.root.render(<Probe aktiv={aktiv} />)),
  };
}

it('meldet beim Moduswechsel kein Verlassen, wohl aber beim Schließen und Wechsel zu anderem Overlay', async () => {
  const h = await rendere(true);
  const verlassen = vi.fn();
  h.a.beimVerlassenAnmelden(verlassen);
  await act(async () => h.a.setAktivesOverlay('aktualisieren'));
  await act(async () => h.a.sucheAufrufen(NORMMODUS));
  expect(verlassen).toHaveBeenCalledExactlyOnceWith('aktualisieren');
  await act(async () => h.a.sucheAufrufen(VOLLTEXT_GESETZ));
  await act(async () => h.a.sucheAufrufen(VOLLTEXT_ALLE));
  expect(h.a.aktivesOverlay).toBe('suche');
  expect(h.a.suchziel).toEqual(VOLLTEXT_ALLE);
  expect(verlassen).toHaveBeenCalledTimes(1);
  await act(async () => h.a.setAktivesOverlay(null));
  expect(verlassen).toHaveBeenLastCalledWith('suche');
  expect(h.a.leseAktivesOverlay()).toBeNull();
});

it('erhält den Suchtext über Moduswechsel und beginnt nach dem Schließen leer', async () => {
  const h = await rendere(true);
  await act(async () => h.a.sucheAufrufen(NORMMODUS));
  await act(async () => h.a.sucheingabe.setSuchtext('Kauf'));
  await act(async () => h.a.sucheAufrufen(VOLLTEXT_GESETZ));
  expect(h.a.sucheingabe.suchtext).toBe('Kauf');
  await act(async () => h.a.sucheAufrufen(VOLLTEXT_GESETZ, true));
  expect(h.a.aktivesOverlay).toBeNull();
  await act(async () => h.a.sucheAufrufen(NORMMODUS));
  expect(h.a.sucheingabe.suchtext).toBe('');
});

it('leitet nach Wegfall des aktiven Gesetzes „alle Gesetze“ ab und entwertet den Suchauftrag', async () => {
  const h = await rendere(true);
  await act(async () => h.a.sucheAufrufen(VOLLTEXT_GESETZ));
  const auftrag = h.a.suchauftrag;
  await h.kontext(false);
  expect(h.a.suchziel).toEqual(VOLLTEXT_ALLE);
  expect(h.a.suchauftrag).not.toBe(auftrag);
});

it('öffnet mit Vorbelegung in Norm öffnen und ersetzt dabei ein anderes Overlay', async () => {
  const h = await rendere(false);
  await act(async () => h.a.setAktivesOverlay('uebersicht'));
  await act(async () => h.a.belegeSucheVor('7'));
  expect(h.a.aktivesOverlay).toBe('suche');
  expect(h.a.suchziel).toEqual(NORMMODUS);
  expect(h.a.suchvorbelegung).toBe('7');
  expect(h.a.sucheingabe.suchtext).toBe('7');
});
