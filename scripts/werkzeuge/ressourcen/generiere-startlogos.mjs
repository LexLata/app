// Erzeugt die nativen Startlogos aus der SVG-Maske des WebViews.
// Aufruf: node scripts/werkzeuge/ressourcen/generiere-startlogos.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const basis = new URL('../../../', import.meta.url);
const logo = readFileSync(new URL('src/assets/lexlata-logo.svg', basis), 'utf8');
const viewBox = logo.match(/viewBox="0 0 (\d+) (\d+)"/);
const pfad = logo.match(/<path d="([^"]+)"/)?.[1];
if (!viewBox || viewBox[1] !== viewBox[2] || !pfad || [...logo.matchAll(/<path\b/g)].length !== 1) {
  throw new Error('Für die nativen Startlogos wird ein quadratisches SVG mit einem Pfad erwartet.');
}
const seite = viewBox[1];
const ios = 'src-tauri/gen/apple/Assets.xcassets/startlogo.imageset';
const android = 'src-tauri/gen/android/app/src/main/res/drawable';

function schreibe(pfad, inhalt) {
  const ziel = fileURLToPath(new URL(pfad, basis));
  mkdirSync(dirname(ziel), { recursive: true });
  writeFileSync(ziel, inhalt);
}

for (const [variante, farbe] of [
  ['hell', '#575757'],
  ['dunkel', '#9B9B9B'],
]) {
  schreibe(
    `${ios}/${variante}.svg`,
    `<!-- Erzeugt durch generiere-startlogos.mjs -->
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 ${seite} ${seite}">
  <path fill="${farbe}" fill-opacity="0.3" d="${pfad}"/>
</svg>
`,
  );
}

schreibe(
  `${android}/startlogo.xml`,
  `<?xml version="1.0" encoding="utf-8"?>
<!-- Erzeugt durch generiere-startlogos.mjs -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="150dp"
    android:height="150dp"
    android:viewportWidth="${seite}"
    android:viewportHeight="${seite}">
    <path android:fillColor="@color/startlogo" android:fillAlpha="0.3" android:pathData="${pfad}"/>
</vector>
`,
);
