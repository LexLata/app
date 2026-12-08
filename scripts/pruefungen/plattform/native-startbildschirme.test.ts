// Statische Einbindung der Startressourcen für iOS und beide Android-SDK-Zweige.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const lese = (pfad: string) => readFileSync(pfad, 'utf8');

it('bindet das Startlogo und die Hintergrundfarbe in die iOS-Startszene ein', () => {
  const basis = 'src-tauri/gen/apple';
  const storyboard = lese(`${basis}/LaunchScreen.storyboard`);
  const projekt = lese(`${basis}/lexlata.xcodeproj/project.pbxproj`);
  const plist = lese(`${basis}/lexlata_iOS/Info.plist`);
  expect(plist).toMatch(/<key>UILaunchStoryboardName<\/key>\s*<string>LaunchScreen<\/string>/);
  expect(projekt).toContain('LaunchScreen.storyboard in Resources');
  expect(projekt).toContain('Assets.xcassets in Resources');
  expect(storyboard).toMatch(/<imageView[^>]*image="startlogo"/);
  expect(storyboard).toMatch(/<constraint[^>]*firstAttribute="centerX"/);
  expect(storyboard).toMatch(/<constraint[^>]*firstAttribute="centerY"/);
  expect(storyboard).toContain('name="starthintergrund"');
  for (const pfad of [
    'startlogo.imageset/Contents.json',
    'starthintergrund.colorset/Contents.json',
  ]) {
    expect(lese(`${basis}/Assets.xcassets/${pfad}`)).toContain('"value": "dark"');
  }
});

it('wählt für Android ab API 31 den Systemstartbildschirm und davor ein zentriertes Startlogo', () => {
  const basis = 'src-tauri/gen/android/app/src/main';
  const manifest = lese(`${basis}/AndroidManifest.xml`);
  expect(manifest).toContain('android:theme="@style/Theme.gesetze"');
  expect(lese(`${basis}/res/values/themes.xml`)).toContain(
    '<item name="android:windowBackground">@drawable/starthintergrund</item>',
  );
  const api31 = lese(`${basis}/res/values-v31/themes.xml`);
  expect(api31).toContain(
    '<item name="android:windowSplashScreenBackground">@color/starthintergrund</item>',
  );
  expect(api31).toContain(
    '<item name="android:windowSplashScreenAnimatedIcon">@drawable/startlogo_system</item>',
  );
  const alt = lese(`${basis}/res/drawable/starthintergrund.xml`);
  expect(alt).toContain('android:gravity="center"');
  expect(alt).toContain('android:drawable="@drawable/startlogo"');
  for (const [ordner, bg] of [
    ['values', '#FFFFFF'],
    ['values-night', '#1E1E1E'],
  ]) {
    expect(lese(`${basis}/res/${ordner}/colors.xml`)).toContain(
      `<color name="starthintergrund">${bg}</color>`,
    );
  }
});

it('verwendet auf allen nativen Varianten denselben Pfad wie das Original-SVG', () => {
  const quelle = lese('src/assets/lexlata-logo.svg');
  const pfad = quelle.match(/<path d="([^"]+)"/)?.[1];
  expect(pfad).toBeTruthy();
  const katalog = 'src-tauri/gen/apple/Assets.xcassets/startlogo.imageset';
  expect(lese(`${katalog}/hell.svg`)).toContain(`d="${pfad}"`);
  expect(lese(`${katalog}/dunkel.svg`)).toContain(`d="${pfad}"`);
  const drawables = 'src-tauri/gen/android/app/src/main/res/drawable';
  expect(lese(`${drawables}/startlogo.xml`)).toContain(`android:pathData="${pfad}"`);
  expect(lese(`${drawables}/startlogo_system.xml`)).toContain(
    'android:drawable="@drawable/startlogo"',
  );
});
