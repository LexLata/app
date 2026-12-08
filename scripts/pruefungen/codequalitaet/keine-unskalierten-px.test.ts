// Prüft, dass unskalierte px-Werte auch in mobilen Ansichten beanstandet werden
// und Rollen, Skalierung, 0px sowie begründete Ausnahmen zulässig bleiben.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const regel = require('../../../eslint-rules/keine-unskalierten-px.cjs');
const wurzel = join(import.meta.dirname, '../../..');
const mobileDatei = join(wurzel, 'src/mobile/screens/Beispiel.tsx');

const eslint = new ESLint({
  cwd: wurzel,
  overrideConfigFile: true,
  overrideConfig: {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { lexlata: { rules: { 'keine-unskalierten-px': regel } } },
    rules: { 'lexlata/keine-unskalierten-px': 'error' },
  },
});
async function meldungen(code: string) {
  const [ergebnis] = await eslint.lintText(code, { filePath: mobileDatei });
  expect(ergebnis?.fatalErrorCount).toBe(0);
  return (ergebnis?.messages ?? []).filter((m) => m.ruleId === 'lexlata/keine-unskalierten-px');
}

describe('Unskalierte px-Werte unter src/mobile', () => {
  it('ist in der echten Konfiguration für mobile Dateien als Fehler aktiv', async () => {
    const konfiguration = await new ESLint({ cwd: wurzel }).calculateConfigForFile(mobileDatei);
    const [stufe] = [konfiguration.rules['lexlata/keine-unskalierten-px']].flat();
    expect(stufe === 2 || stufe === 'error').toBe(true);
  });

  it.each([
    'const A = () => <div style={{ padding: 12 }} />;',
    "const A = () => <div style={{ fontSize: '15px' }} />;",
    "const A = () => <div style={{ margin: '4px 0' }} />;",
    "import type { CSSProperties } from 'react'; const s: CSSProperties = { gap: 8 };",
  ])('beanstandet den Rohwert in %s', async (code) => {
    expect(await meldungen(code)).toHaveLength(1);
  });

  it.each([
    'const A = ({ f }: { f: number }) => <div style={{ padding: pxSkaliert(12, f) }} />;',
    'const A = ({ r }: { r: { standard: number } }) => <div style={{ borderRadius: r.standard }} />;',
    'const A = ({ t }: { t: object }) => <div style={{ ...t, width: "100%" }} />;',
    "const A = () => <div style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8%)', margin: 0 }} />;",
    "const A = () => <div style={{ gap: 'var(--abstand)' }} />;",
    '// eslint-disable-next-line lexlata/keine-unskalierten-px -- Haarlinie bleibt unskaliert.\nconst A = () => <div style={{ width: 1 }} />;',
  ])('akzeptiert %s', async (code) => {
    expect(await meldungen(code)).toHaveLength(0);
  });
});
