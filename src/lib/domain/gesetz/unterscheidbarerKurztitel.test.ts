import { expect, it } from 'vitest';
import { unterscheidbarerKurztitel } from './unterscheidbarerKurztitel';

const bgbBund = { kurztitel: 'BGB', normgeber: 'de-bund' };
const bgbBw = { kurztitel: 'BGB', normgeber: 'de-bw' };
const zpo = { kurztitel: 'ZPO', normgeber: 'de-bund' };

it('zeigt ohne Kollision nur den Kurztitel', () => {
  expect(unterscheidbarerKurztitel(zpo, [zpo, bgbBund])).toBe('ZPO');
  expect(unterscheidbarerKurztitel(bgbBund, [bgbBund, bgbBund])).toBe('BGB');
});

it('unterscheidet gleiche Kurztitel über den Normgeber-Anzeigenamen', () => {
  const alle = [bgbBund, bgbBw, zpo];
  expect(unterscheidbarerKurztitel(bgbBund, alle)).toBe('BGB (Bund)');
  expect(unterscheidbarerKurztitel(bgbBw, alle)).toBe('BGB (Baden-Württemberg)');
  expect(unterscheidbarerKurztitel(zpo, alle)).toBe('ZPO');
});

it('nutzt den Normgebercode, wenn die Anzeigenamen nicht unterscheidbar sind', () => {
  const unbekannt = { kurztitel: 'bgb', normgeber: 'bund' };
  const alle = [bgbBund, unbekannt];
  expect(unterscheidbarerKurztitel(bgbBund, alle)).toBe('BGB (de-bund)');
  expect(unterscheidbarerKurztitel(unbekannt, alle)).toBe('bgb (bund)');
});
