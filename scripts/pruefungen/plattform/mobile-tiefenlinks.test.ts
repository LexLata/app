// Prüft die versionierten Registrierungen und deren Übereinstimmung mit dem Build-Plugin.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const lese = (pfad: string) =>
  readFileSync(new URL(`../../../src-tauri/${pfad}`, import.meta.url), 'utf-8');

it('registriert dasselbe Tiefenlink-Schema in Tauri und im iOS-Projekt', () => {
  const konfiguration = JSON.parse(lese('tauri.conf.json'));
  expect(konfiguration.plugins['deep-link'].mobile).toEqual([{ scheme: ['lexlata'] }]);
  const vorlage = lese('gen/apple/project.yml');
  expect(vorlage).toMatch(
    /CFBundleURLTypes:\s+- CFBundleURLName: lexlata\s+CFBundleURLSchemes: \[lexlata\]/,
  );
  const plist = lese('gen/apple/lexlata_iOS/Info.plist');
  expect(plist).toMatch(
    /<key>CFBundleURLTypes<\/key>\s*<array>\s*<dict>[\s\S]*?<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>lexlata<\/string>\s*<\/array>/,
  );
});

it('führt genau einen Android-Filter innerhalb des vom Build-Plugin ersetzten Abschnitts', () => {
  const manifest = lese('gen/android/app/src/main/AndroidManifest.xml');
  const hauptaktivitaet = manifest.match(
    /<activity\b[^>]*android:name="\.MainActivity"[^>]*>[\s\S]*?<\/activity>/,
  )?.[0];
  expect(hauptaktivitaet).toContain('android:launchMode="singleTask"');
  expect(hauptaktivitaet).toContain('android:exported="true"');
  const teile = hauptaktivitaet?.split('<!-- DEEP LINK PLUGIN. AUTO-GENERATED. DO NOT REMOVE. -->');
  expect(teile).toHaveLength(3);
  const filter = teile?.[1];
  expect(filter?.match(/<intent-filter\b/g)).toHaveLength(1);
  for (const wert of [
    'android.intent.action.VIEW',
    'android.intent.category.DEFAULT',
    'android.intent.category.BROWSABLE',
  ])
    expect(filter).toContain(`android:name="${wert}"`);
  expect(filter).toContain('android:scheme="lexlata"');
  expect(manifest.match(/android:scheme="lexlata"/g)).toHaveLength(1);
});
