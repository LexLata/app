// @vitest-environment jsdom
// Mobile Volltexttreffer aus GesetzesXML und nichtamtlicherTitelXML in beiden Suchbereichen.
import { act } from 'react';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { mobileIosStartAttrappe } from '@/test/mobile/mobileIosStartAttrappe';
import { mobileAppTestumgebung, tippe } from '@/test/mobile/mobileAppTestumgebung';

const { dom, starten } = mobileAppTestumgebung(mobileIosStartAttrappe);
const suche = () => dom.host.querySelector('[data-overlay-art="suche"]:not([inert])');
const text = (element: Element | null | undefined) =>
  element?.textContent?.replaceAll(' ', ' ').replaceAll(' ', ' ') ?? '';

afterEach(() => dom.host.remove());

it('zeigt Fundstelle und Titelherkunft beim Wechsel zwischen Einzelgesetz und Gesamtbestand', async () => {
  document.body.append(dom.host);
  io.dateien.set(
    'gesetze/VersammlG_de-bund.xml',
    `
    <gesetz><infos><kurztitel>VersammlG</kurztitel><normgeber>de-bund</normgeber></infos>
      <inhalt>
        <norm id="10"><bezeichnung>§ 10</bezeichnung><text>Alle Versammlungsteilnehmer müssen folgen.</text></norm>
        <norm id="art5"><bezeichnung>Art. 5</bezeichnung><titel>Versammlungsfreiheit</titel></norm>
      </inhalt>
    </gesetz>`,
  );
  io.dateien.set(
    'nichtamtliche-titel/VersammlG_de-bund-nichtamtliche-titel.xml',
    '<nichtamtlicheTitel version="1"><infos><gesetz normgeber="de-bund">VersammlG</gesetz><geaendert>2026-05-26T00:00:00Z</geaendert></infos><inhalt><norm><bezeichnung>§ 10</bezeichnung><titel>Anordnungen</titel></norm></inhalt></nichtamtlicheTitel>',
  );
  await holePlattform();
  await starten('lexlata://de-bund/versammlg/10');
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true, bubbles: true }));
  });
  const feld = suche()?.querySelector('input');
  assert(feld instanceof HTMLInputElement);
  expect(text(suche())).not.toContain('Kein Treffer');
  const zeile = () =>
    [...(suche()?.querySelectorAll('[data-idx]') ?? [])].find((treffer) =>
      text(treffer).includes('VersammlG'),
    )?.firstElementChild;
  const pruefeTreffer = async (suchtext: string, kopf: string, markierung: string[]) => {
    await tippe(feld, suchtext);
    await vi.waitFor(() => expect(text(zeile()?.firstElementChild)).toBe(kopf));
    expect([...(zeile()?.querySelectorAll('strong') ?? [])].map(text)).toEqual(markierung);
  };

  for (const alle of [false, true]) {
    if (alle) {
      const modus = suche()?.querySelector<HTMLButtonElement>(
        '[role="group"] button:not([aria-pressed])',
      );
      assert(modus);
      expect(text(modus)).toBe('Alle Gesetze');
      await act(async () => modus.click());
    }
    await pruefeTreffer('§ 10', '§ 10VersammlG[Anordnungen]', ['§', '10']);
    await pruefeTreffer('[', '§ 10VersammlG[Anordnungen]', ['[']);
    expect(text(zeile()?.lastElementChild)).toContain('[Anordnungen]');
    await pruefeTreffer('Art. 5', 'Art. 5VersammlGVersammlungsfreiheit', ['Art.', '5']);
    await tippe(feld, 'fehlender Testbegriff');
    const meldungsanfang = alle ? 'Kein Treffer' : 'Kein Treffer im VersammlG';
    await vi.waitFor(() =>
      expect(
        [...(suche()?.querySelectorAll('div') ?? [])].some((el) =>
          text(el).startsWith(meldungsanfang),
        ),
      ).toBe(true),
    );
  }
});
