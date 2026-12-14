// @vitest-environment jsdom
// FavoritenHinzufuegenOverlay.integration.test.tsx
// Prüft lose Eingaben über die reale Oberfläche bis zur geschriebenen Favoritendatei.
import { nativeAttrappeZuruecksetzen, io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { OverlayHostMitSucheingabe } from '@/test/hauptfenster/OverlayHostMitSucheingabe';
import { appOverlayHostFixture } from '@/test/hauptfenster/appOverlayHostFixture';
import { ladeFavoriten } from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';
// Verzögert nur die Auflösung des dynamischen Imports. Der Dialog bleibt echt.
const laden = vi.hoisted(() => {
  let freigeben!: () => void;
  const fertig = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  return { fertig, freigeben };
});
vi.mock('./FavoritenHinzufuegenOverlay', async (original) => {
  await laden.fertig;
  return original();
});

const dom = domTestWurzel();
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  document.body.append(dom.host);
});
afterEach(() => dom.host.remove());
it('ist schon beim Nachladen schließbar und speichert danach aufgelöste Favoriten', async () => {
  const gesetz = gesetzMitNormen(['§ 433', '§ 1', 'Anhang 1'], {
    kurztitel: 'BGB',
    langtitel: 'Bürgerliches Gesetzbuch',
  });
  const props = appOverlayHostFixture({
    aktivesOverlay: 'favoritenHinzufuegen',
    aktivesGesetz: gesetz,
  });
  await act(async () => dom.root.render(<OverlayHostMitSucheingabe {...props} />));
  try {
    expect(dom.host.querySelector('[data-overlay-aktiv]')?.textContent).toContain(
      'Favoriten hinzufügen: BGB',
    );
    expect(dom.host.querySelector('textarea')).toBeNull();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(props.onSchliessen).toHaveBeenCalledOnce();
    await act(async () =>
      dom.root.render(<OverlayHostMitSucheingabe {...props} aktivesOverlay={null} />),
    );
  } finally {
    laden.freigeben();
  }
  await act(async () => dom.root.render(<OverlayHostMitSucheingabe {...props} />));
  await vi.waitFor(() => {
    expect(dom.host.querySelector('textarea')).toBe(document.activeElement);
  });
  async function eingeben(text: string) {
    const feld = dom.host.querySelector('textarea');
    assert(feld);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      assert(setter);
      setter.call(feld, text);
      feld.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const button = [...dom.host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Favoriten hinzufügen',
    );
    assert(button);
    await act(async () => button.click());
  }
  await eingeben('433 1');
  expect(dom.host.textContent).toContain('2 Favoriten hinzugefügt.');
  expect(await ladeFavoriten(gesetz)).toEqual(['§ 1', '§ 433']);
  expect(
    [...io.dateien.values()].some((xml) => xml.includes('<bezeichnung>§ 433</bezeichnung>')),
  ).toBe(true);
  for (const eingabe of ['433', '§ 433']) {
    await eingeben(eingabe);
    expect(dom.host.textContent).toContain('Alle Normen waren bereits als Favoriten gespeichert.');
    expect(await ladeFavoriten(gesetz)).toEqual(['§ 1', '§ 433']);
  }
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  expect(props.onSchliessen).toHaveBeenCalledTimes(2);
});
