// Sichert, dass der Android-Profilpool für den Landesrecht-Abruf (PROFILANZAHL in
// LandesrechtPlugin.kt) der Grenze paralleler Abrufe in Rust
// (MAX_PARALLELE_ABRUFE in mobil.rs) entspricht. Sonst fehlen freie Profile oder
// Profile bleiben ungenutzt. Grenzen: Vergleicht nur die Konstanten im Quelltext.

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const KOTLIN =
  'src-tauri/landesrecht-mobil/android/src/main/java/org/lexlata/landesrecht/LandesrechtPlugin.kt';
const RUST = 'src-tauri/src/landesrecht_import/mobil.rs';

function konstante(pfad: string, muster: RegExp): number | undefined {
  const treffer = muster.exec(readFileSync(pfad, 'utf8'));
  return treffer?.[1] === undefined ? undefined : Number(treffer[1]);
}

it('koppelt den Android-Profilpool an die Grenze paralleler Landesrecht-Abrufe', () => {
  const profile = konstante(KOTLIN, /private const val PROFILANZAHL = (\d+)/);
  const grenze = konstante(RUST, /const MAX_PARALLELE_ABRUFE: usize = (\d+);/);
  expect(profile, `PROFILANZAHL in ${KOTLIN} nicht gefunden`).toBeDefined();
  expect(grenze, `MAX_PARALLELE_ABRUFE in ${RUST} nicht gefunden`).toBeDefined();
  expect(
    profile,
    `PROFILANZAHL in ${KOTLIN} muss MAX_PARALLELE_ABRUFE in ${RUST} entsprechen; beide gemeinsam pflegen.`,
  ).toBe(grenze);
});
