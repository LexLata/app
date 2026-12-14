// @vitest-environment jsdom
// Mobile Importangebote bei Normeingaben zeigen keine Normnummer.
// Eigene Datei, weil der fensterlokale Importindex-Zwischenspeicher je Modulstand nur einmal lädt.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { assert, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { MobileNormmodusErgebnisseFixture } from '@/test/suchverzeichnis/MobileNormmodusErgebnisseFixture';
import { suchverzeichnisTestdatei } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { importindexFixture } from './europaImportFixtures';
const dom = domTestWurzel();

it.each(['9999', '9999 b'])('zeigt mobil bei %s Importangebote ohne Normnummer', async (text) => {
  nativeAttrappeZuruecksetzen();
  io.dateien.set('cache/suchverzeichnis.json', suchverzeichnisTestdatei([]));
  for (const name of ['de-bund', 'de-bw', 'eu']) {
    const xml = importindexFixture(
      name,
      name === 'de-bund'
        ? '<gesetz><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><abrufkennung>bgb.xml</abrufkennung></gesetz>'
        : '',
    );
    io.dateien.set(`importindizes/${name}.xml`, xml);
    io.dateien.set(`resources/importindizes/${name}.xml`, xml);
  }
  io.dateien.set('resources/europa/europaKuratiert.json', '[]');
  await act(async () =>
    dom.root.render(<MobileNormmodusErgebnisseFixture onGesetzGewaehlt={() => {}} />),
  );
  const input = dom.host.querySelector('input');
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(input && setzen);
  await act(async () => {
    setzen.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(dom.host.querySelector('[data-idx="0"]')?.textContent).toContain('BGB');
  });
  const zeilen = [...dom.host.querySelectorAll('[data-idx]')].map((z) => z.textContent ?? '');
  expect(zeilen.join(' ')).not.toMatch(/9999|§|Art\./);
});
