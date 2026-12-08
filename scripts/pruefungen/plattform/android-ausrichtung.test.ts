// Prüft die versionierte Android-Ausrichtung und ihre Kopplung an die native Geräteklasse.
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

const app = 'src-tauri/gen/android/app';
const kotlin = `${app}/src/main/java/org/lexlata`;

it('startet im Hochformat und verwendet dieselbe Geräteklasse für Rotation und Tauri', async () => {
  const [manifest, activity, plugin, regeln, rust] = await Promise.all(
    [
      `${app}/src/main/AndroidManifest.xml`,
      `${kotlin}/MainActivity.kt`,
      `${kotlin}/GeraeteklassePlugin.kt`,
      `${app}/proguard-rules.pro`,
      'src-tauri/src/mobile_geraeteklasse.rs',
    ].map((pfad) => readFile(pfad, 'utf8')),
  );

  const hauptaktivitaet = manifest.match(/<activity\b[^>]*\bandroid:name="\.MainActivity"[^>]*>/);
  expect(hauptaktivitaet?.[0]).toMatch(/\bandroid:screenOrientation="portrait"/);
  expect(activity).toMatch(/geraeteklasse by lazy \{ liesGeraeteklasse\(this\) \}/);
  expect(activity).toMatch(
    /requestedOrientation\s*=\s*if\s*\(geraeteklasse == Geraeteklasse\.TABLET\)\s*\{\s*ActivityInfo\.SCREEN_ORIENTATION_FULL_SENSOR\s*\}\s*else\s*\{\s*ActivityInfo\.SCREEN_ORIENTATION_PORTRAIT\s*\}/,
  );
  expect(plugin).toContain('(activity as? MainActivity)?.geraeteklasse');
  expect(rust).toContain('register_android_plugin("org.lexlata", "GeraeteklassePlugin")');
  expect(regeln).toContain('-keep class org.lexlata.GeraeteklassePlugin');
});

it('verwendet maximale Displaymaße und die passende Pixeldichte', async () => {
  const quelle = await readFile(`${kotlin}/Geraeteklasse.kt`, 'utf8');
  expect(quelle).toContain('fensterverwaltung.maximumWindowMetrics');
  expect(quelle).toContain('maximum.density');
  expect(quelle).toContain('fensterverwaltung.defaultDisplay.getRealMetrics(displayMasse)');
  expect(quelle).toContain('minOf(breitePixel, hoehePixel) / dichte >= 600f');
});
