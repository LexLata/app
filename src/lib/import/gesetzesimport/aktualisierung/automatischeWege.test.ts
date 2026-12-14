// P1-A1: Abschlussregel der automatischen Wege. Erwartungen sind je Zeile von Hand bestimmt:
// Versuche = geprüfte Gesetze + versuchte Importindizes bzw. unerreichbare Kandidaten;
// abgebrochene und nicht angebotene Importindizes zählen nicht.
import { describe, expect, it } from 'vitest';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AutomatischeAktualisierungErgebnis,
  AutomatischeDatenbankaktualisierungErgebnis,
  GesetzAktualisierungsErgebnis,
} from './aktualisierung.types';
import { automatischerWegbericht } from './automatischeWege';

const ref = (kurztitel: string): Gesetzesreferenz => ({ normgeber: 'de-bund', kurztitel });

function lauf({
  art = 'abgeschlossen',
  geprueft = 0,
  fehler = 0,
  abgebrochen = 0,
  uebersprungen = 0,
}: {
  art?: 'abgeschlossen' | 'abgebrochen';
  geprueft?: number;
  fehler?: number;
  abgebrochen?: number;
  uebersprungen?: number;
}): GesetzAktualisierungsErgebnis {
  const refs = (anzahl: number, praefix: string) =>
    Array.from({ length: anzahl }, (_, i) => ref(`${praefix}${i}`));
  return {
    art,
    gepruefteReferenzen: refs(geprueft, 'G'),
    uebersprungeneReferenzen: refs(uebersprungen, 'U'),
    abgebrocheneReferenzen: refs(abgebrochen, 'X'),
    nichtBegonneneReferenzen: [],
    aktualisierteReferenzen: [],
    unveraenderteGesetze: [],
    fehlgeschlagene: refs(fehler, 'G').map((gesetz) => ({
      gesetz,
      fehler: { grund: 'download', meldung: 'defekt' },
    })),
    neueQuellabrufzeiten: [],
    nachricht: null,
  };
}

type Teil = Extract<
  AutomatischeDatenbankaktualisierungErgebnis,
  { art: 'ausgefuehrt' }
>['importindizes'][number];
const teile = (...arten: Teil['art'][]): Teil[] => arten.map((art) => ({ art }));

const datenbank = (
  ergebnis: GesetzAktualisierungsErgebnis,
  importindizes: Teil[] = [],
): AutomatischeDatenbankaktualisierungErgebnis => ({ art: 'ausgefuehrt', ergebnis, importindizes });
const direkt = (
  ergebnis: GesetzAktualisierungsErgebnis,
  nichtErreichbar = 0,
): AutomatischeAktualisierungErgebnis => ({ art: 'ausgefuehrt', ergebnis, nichtErreichbar });

describe('P1-A1: automatischerWegbericht', () => {
  it.each([
    ['nicht gestartet', undefined, 'fehlschlag'],
    ['zurückgestellt', { art: 'zurueckgestellt' } as const, 'fehlschlag'],
    ['Datenbankindexfehler', { art: 'datenbankindexFehler' } as const, 'fehlschlag'],
    ['keine Verbindung', { art: 'keineVerbindung' } as const, 'fehlschlag'],
    ['Abbruch vor dem Lauf', { art: 'abgebrochen' } as const, 'abgebrochen'],
    ['alles erfolgreich', datenbank(lauf({ geprueft: 2 }), teile('bestaetigt')), 'erfolg'],
    ['ein Gesetz fehlerhaft', datenbank(lauf({ geprueft: 2, fehler: 1 })), 'teilfehler'],
    ['alle Gesetze fehlerhaft', datenbank(lauf({ geprueft: 2, fehler: 2 })), 'fehlschlag'],
    // Gesetz erfolgreich (1 Versuch), Importindex fehlerhaft (1 Versuch, 1 Fehler).
    ['Importindex fehlerhaft', datenbank(lauf({ geprueft: 1 }), teile('fehler')), 'teilfehler'],
    ['nur Importindex fehlerhaft', datenbank(lauf({}), teile('fehler')), 'fehlschlag'],
    ['nur Importindex aktualisiert', datenbank(lauf({}), teile('aktualisiert')), 'erfolg'],
    [
      'Importindizes nicht verfügbar',
      datenbank(lauf({}), teile('nichtVerfuegbar', 'nichtVerfuegbar')),
      'keineKandidaten',
    ],
    // Abgebrochene Importindizes zählen nicht: übrig bleibt der fehlerhafte.
    [
      'Importindizes abgebrochen und fehlerhaft',
      datenbank(lauf({}), teile('abgebrochen', 'abgebrochen', 'fehler')),
      'fehlschlag',
    ],
    [
      'Importindizes abgebrochen, Gesetz erfolgreich',
      datenbank(lauf({ geprueft: 1 }), teile('abgebrochen')),
      'erfolg',
    ],
    [
      'Gesamtlauf abgebrochen',
      datenbank(lauf({ art: 'abgebrochen', abgebrochen: 2 })),
      'abgebrochen',
    ],
    [
      'ausschließlich abgebrochene Referenzen',
      datenbank(lauf({ art: 'abgebrochen', abgebrochen: 3 }), teile('abgebrochen')),
      'abgebrochen',
    ],
    ['keine Kandidaten', datenbank(lauf({})), 'keineKandidaten'],
    // Beschäftigte Gesetze werden übersprungen und zählen nicht als Versuch.
    ['beschäftigt übersprungen', direkt(lauf({ uebersprungen: 2 })), 'keineKandidaten'],
    // 1 geprüft + 1 unerreichbar: 2 Versuche, 1 Fehler.
    ['nichtErreichbar teilweise', direkt(lauf({ geprueft: 1 }), 1), 'teilfehler'],
    ['nichtErreichbar vollständig', direkt(lauf({}), 2), 'fehlschlag'],
    ['Direktweg erfolgreich', direkt(lauf({ geprueft: 3 })), 'erfolg'],
  ] as const)('%s → %s', (_, ergebnis, erwartet) => {
    expect(automatischerWegbericht(ergebnis).abschluss).toBe(erwartet);
  });

  it('übergibt die neuen Q eines ausgeführten Laufs', () => {
    const quellabrufzeit = new Date('2026-12-01T00:00:00Z');
    const ergebnis = lauf({ geprueft: 1 });
    ergebnis.neueQuellabrufzeiten.push({ gesetz: ref('G0'), quellabrufzeit });
    expect(automatischerWegbericht(datenbank(ergebnis)).neueQuellabrufzeiten).toEqual([
      { gesetz: ref('G0'), quellabrufzeit },
    ]);
  });
});
