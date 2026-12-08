// Sichert Registrierung und Grenzen des Android-Dokumentanbieters im versionierten
// Android-Projekt (src-tauri/gen/android): Manifest-Eintrag, keine breiten
// Speicherberechtigungen und dieselbe Basis wie die Rust-Datenordnerauflösung.
// Die Pfadprüfungen selbst testen JVM-Unit-Tests (DatenordnerDokumenteTest.kt).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const android = resolve(__dirname, '../../../src-tauri/gen/android/app/src/main');
const manifest = readFileSync(resolve(android, 'AndroidManifest.xml'), 'utf8');
const logik = readFileSync(
  resolve(android, 'java/org/lexlata/datenordner/DatenordnerDokumente.kt'),
  'utf8',
);
const libRs = readFileSync(resolve(__dirname, '../../../src-tauri/src/lib.rs'), 'utf8');

function providerEintrag(name: string): string {
  const treffer = [...manifest.matchAll(/<provider\b[\s\S]*?<\/provider>/g)]
    .map((m) => m[0])
    .filter((eintrag) => eintrag.includes(`android:name="${name}"`));
  expect(treffer).toHaveLength(1);
  return treffer[0] ?? '';
}

describe('Android-Dokumentanbieter', () => {
  it('ist nur für das System gebunden und mit eigener Authority registriert', () => {
    const eintrag = providerEintrag('.datenordner.DatenordnerDokumentanbieter');
    expect(eintrag).toContain('android:authorities="${applicationId}.dokumente"');
    expect(eintrag).toContain('android:exported="true"');
    expect(eintrag).toContain('android:grantUriPermissions="true"');
    expect(eintrag).toContain('android:permission="android.permission.MANAGE_DOCUMENTS"');
    expect(eintrag).toContain(
      '<action android:name="android.content.action.DOCUMENTS_PROVIDER" />',
    );
  });

  it('fordert keine breiten Speicherberechtigungen an', () => {
    for (const recht of [
      'MANAGE_EXTERNAL_STORAGE',
      'READ_EXTERNAL_STORAGE',
      'WRITE_EXTERNAL_STORAGE',
      'READ_MEDIA_',
    ]) {
      expect(manifest).not.toContain(recht);
    }
  });

  it('nutzt denselben Datenordner wie die Rust-Basisauflösung (kein Pfadwechsel)', () => {
    // Android: local_data_dir() löst in Tauri 2.12 auf Context.dataDir auf;
    // der Anbieter verwendet File(context.dataDir, DATENORDNER_NAME).
    expect(libRs).toMatch(
      /cfg\(all\(not\(test\), not\(target_os = "ios"\)\)\)\]\s*return Ok\(app\.path\(\)\.local_data_dir\(\)\?\.join\("LexLata"\)\);/,
    );
    expect(logik).toContain('const val DATENORDNER_NAME = "LexLata"');
    const anbieter = readFileSync(
      resolve(android, 'java/org/lexlata/datenordner/DatenordnerDokumentanbieter.kt'),
      'utf8',
    );
    expect(anbieter).toContain('File(context!!.dataDir, DATENORDNER_NAME)');
  });
});
