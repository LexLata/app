// gesetzeArbeitsbestand.test.ts
// Dateinamenskodierung im Node-Teil: dieselben Fälle wie `arbeitsdateiname` im nativen Entwicklerlauf.
import { describe, expect, it } from 'vitest';
import { arbeitsdateistamm, kurztitelAusStamm } from './gesetzeArbeitsbestand';

// Gleiche Fälle wie der Rust-Test in src-tauri/src/commands/entwicklerlauf.rs.
const FAELLE: [string, string][] = [
  ['GG', 'GG.xml'],
  ['BAW/BAFAG', 'BAW%2FBAFAG.xml'],
  ['Ä/CON\\..', 'Ä%2FCON%5C%2E%2E.xml'],
  ['a%2Fb', 'a%252Fb.xml'],
  ['CON', '%43ON.xml'],
  ['con.txt', '%63on.txt.xml'],
  ['LPT¹', '%4CPT¹.xml'],
  ['COM9', '%43OM9.xml'],
  ['COM0', 'COM0.xml'],
  ['A. ', 'A%2E%20.xml'],
  ['a\n?*<>:"|b', 'a%0A%3F%2A%3C%3E%3A%22%7Cb.xml'],
  ['§12PflAFinV', '§12PflAFinV.xml'],
];

describe('Arbeitsdateinamen', () => {
  it.each(FAELLE)('kodiert %j wie der native Entwicklerlauf', (kurztitel, datei) => {
    expect(`${arbeitsdateistamm(kurztitel)}.xml`).toBe(datei);
  });

  it.each(FAELLE)('liest %j aus dem Dateinamen zurück', (kurztitel, datei) => {
    expect(kurztitelAusStamm(datei.slice(0, -4))).toBe(kurztitel);
  });

  it('lehnt nicht kanonisch kodierte Dateinamen ab', () => {
    expect(kurztitelAusStamm('G%47')).toBeUndefined();
    expect(kurztitelAusStamm('a/b')).toBeUndefined();
    expect(kurztitelAusStamm('%ZZ')).toBeUndefined();
  });
});
