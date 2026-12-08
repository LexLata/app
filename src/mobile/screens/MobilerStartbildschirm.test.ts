// Prüft Farbschema und Konsistenz der HTML-Frühdarstellung mit den mobilen Stilrollen.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { assert, expect, it, vi } from 'vitest';
import { erzeugeAbstandRollen } from '@/lib/stil/abstandRollen';
import { erzeugeTextRollen } from '@/lib/stil/textRollen';

const index = readFileSync('index.html', 'utf8');

it.each([
  ['hell', true, 'hell'],
  ['dunkel', false, 'dunkel'],
  ['system', true, 'dunkel'],
  ['system', false, 'hell'],
  [null, true, 'dunkel'],
  ['storage-fehler', false, 'hell'],
  ['storage-fehler', true, 'dunkel'],
] as const)(
  'wählt beim HTML-Start mit %s und System-Dunkel=%s das Theme %s',
  (wert, dunkel, schema) => {
    const quelle = index.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    assert(quelle);
    const setAttribute = vi.fn();
    runInNewContext(quelle, {
      document: { documentElement: { setAttribute } },
      window: { matchMedia: () => ({ matches: dunkel }) },
      localStorage: {
        getItem: (schluessel: string) => {
          expect(schluessel).toBe('lexlata.farbschema');
          if (wert === 'storage-fehler') throw new Error('Storage gesperrt');
          return wert;
        },
      },
    });
    expect(setAttribute).toHaveBeenCalledExactlyOnceWith('data-farbschema', schema);
  },
);

it('verwendet in der Frühdarstellung die unskalierten mobilen Rollen und dieselbe SVG-Maske', () => {
  const css = readFileSync('src/assets/startbildschirm.css', 'utf8');
  const text = erzeugeTextRollen(1, 'mobile');
  const abstand = erzeugeAbstandRollen(1);
  expect(css).toContain("mask: url('./lexlata-logo.svg') center / contain no-repeat");
  expect(css).toContain('opacity: 0.3');
  expect(css).toContain('background: var(--bg-haupt)');
  expect(css).toContain('align-items: center');
  expect(css).toContain('justify-content: center');
  expect(css).toContain('max-width: 100%');
  expect(css).toContain('flex: 0 1 150px');
  expect(css).toContain(`margin-bottom: ${abstand.gross}px`);
  expect(css).toContain(`margin-bottom: ${abstand.sehrKompakt}px`);
  for (const [klasse, rolle] of [
    ['name', text.startbildschirmName],
    ['status', text.hinweistext],
  ] as const) {
    const regel = css.split(`.mobiler-startbildschirm-${klasse} {`)[1]?.split('}')[0];
    expect(regel).toContain(`font-size: ${rolle.fontSize}px`);
    expect(regel).toContain(`color: ${rolle.color}`);
    expect(regel).toContain(`line-height: ${rolle.lineHeight}`);
  }
});
