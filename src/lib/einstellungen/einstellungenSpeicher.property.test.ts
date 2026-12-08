// einstellungenSpeicher.property.test.ts
//
// Property-Tests für den Export/Import-Rundtrip (baueEinstellungenXML ->
// wendeEinstellungenXMLAn) sowie für den Bestandsvergleich – analog zum Muster in
// dateiImport.einfach.test.ts (Property: <verarbeitungszeit>-Tag-Inhalt darf
// beliebig sein, ohne die Klassifizierung zu beeinflussen).
//
// Der Schreiber maskiert auch Sonderzeichen in Einstellungswerten; der
// Leser dekodiert sie genau einmal. Jeder Rundtrip prüft das XML strikt.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import fc from 'fast-check';
import { pruefeXmlWohlgeformtheit } from '@/test/plattform/xmlPruefung';
import {
  baueEinstellungenXML,
  vergleicheEinstellungsbestand,
  wendeEinstellungenXMLAn,
} from './einstellungen.index';
import { FARBSCHEMA_KEY } from '@/lib/einstellungen/speicherschluessel';
import { APP_AKZENTFARBE_KEY } from '@/lib/einstellungen/speicherschluessel';
import { SCHRIFT_KEY } from '@/lib/einstellungen/speicherschluessel';
import { MARKIERUNGEN_DEAKTIVIERT_KEY } from '@/lib/einstellungen/speicherschluessel';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (name: string) => {
    if (name === 'datei_sperre_erwerben') return 'token';
    if (name === 'app_daten_loeschen' || name === 'datei_sperre_freigeben') return;
    throw new Error(`Unerwarteter nativer Aufruf: ${name}`);
  },
}));

function localStorageMock(): Storage {
  const speicher = new Map<string, string>();
  return {
    getItem: (key: string) => speicher.get(key) ?? null,
    setItem: (key: string, wert: string) => void speicher.set(key, wert),
    removeItem: (key: string) => void speicher.delete(key),
    clear: () => speicher.clear(),
    key: (i: number) => Array.from(speicher.keys())[i] ?? null,
    get length() {
      return speicher.size;
    },
  } as Storage;
}

beforeEach(() => {
  globalThis.localStorage = localStorageMock();
});

const sichererWert = fc.string({ minLength: 1, maxLength: 20 }).filter((s) => !/[<>]/.test(s));
const einstellungsWert = fc.oneof(
  fc.string({ minLength: 1, maxLength: 20 }),
  fc
    .array(fc.constantFrom('&', '<', '>', '"', "'", '&amp;', '&lt;', 'Ä'), {
      minLength: 1,
      maxLength: 10,
    })
    .map((teile) => teile.join('')),
);

describe('Property: baueEinstellungenXML/wendeEinstellungenXMLAn-Rundtrip', () => {
  it('stellt für beliebige gesetzte Werte auf einer Auswahl exportierbarer Keys denselben Zustand wieder her', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          farbschema: fc.option(einstellungsWert, { nil: undefined }),
          appAkzentfarbe: fc.option(einstellungsWert, { nil: undefined }),
          schrift: fc.option(fc.integer({ min: 11, max: 24 }).map(String), { nil: undefined }),
        }),
        async ({ farbschema, appAkzentfarbe, schrift }) => {
          localStorage.clear();
          if (farbschema !== undefined) localStorage.setItem(FARBSCHEMA_KEY, farbschema);
          if (appAkzentfarbe !== undefined)
            localStorage.setItem(APP_AKZENTFARBE_KEY, appAkzentfarbe);
          if (schrift !== undefined) localStorage.setItem(SCHRIFT_KEY, schrift);

          const xml = baueEinstellungenXML();
          pruefeXmlWohlgeformtheit(xml);
          localStorage.clear();
          await wendeEinstellungenXMLAn(xml);

          expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe(farbschema ?? null);
          expect(localStorage.getItem(APP_AKZENTFARBE_KEY)).toBe(appAkzentfarbe ?? null);
          expect(localStorage.getItem(SCHRIFT_KEY)).toBe(schrift ?? null);
        },
      ),
    );
  });

  it('ein vorher gesetzter, in der importierten XML fehlender Key wird für beliebige Ausgangswerte entfernt (echtes "Ersetzen")', async () => {
    await fc.assert(
      fc.asyncProperty(sichererWert, async (alterWert) => {
        localStorage.clear();
        localStorage.setItem(MARKIERUNGEN_DEAKTIVIERT_KEY, alterWert);

        await wendeEinstellungenXMLAn(
          '<einstellungen version="1" plattform="desktop"><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit></einstellungen>',
        );

        expect(localStorage.getItem(MARKIERUNGEN_DEAKTIVIERT_KEY)).toBeNull();
      }),
    );
  });
});

describe('Property: Der Bestandsvergleich ignoriert die Verarbeitungszeit', () => {
  it('meldet beliebige Verarbeitungszeiten bei gleichem Inhalt als unverändert', () => {
    localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
    fc.assert(
      fc.property(
        fc
          .date({ min: new Date('2000-01-01'), max: new Date('2100-01-01'), noInvalidDate: true })
          .map((datum) => datum.toISOString()),
        (verarbeitungszeit) => {
          const eingang = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<einstellungen version="1" plattform="desktop">',
            `    <verarbeitungszeit>${verarbeitungszeit}</verarbeitungszeit>`,
            '    <farbschema>dunkel</farbschema>',
            '</einstellungen>',
          ].join('\n');
          expect(vergleicheEinstellungsbestand(eingang)).toBe('gleich');
        },
      ),
    );
  });
});
