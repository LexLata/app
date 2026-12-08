// Gemeinsame Fälle prüfen die lokale Backup-Prüfung gegen das RelaxNG-Schema.
import { expect, it } from 'vitest';
import { pruefeSchema } from '@/../scripts/pruefungen/fachlogik/schema/schema-hilfe';
import { istEinstellungenBackupGueltig } from '@/lib/einstellungen/einstellungenBackup';
import { baueEinstellungenXML } from './einstellungen.index';
import { einstellungenImUmfang } from './einstellungenZuordnung';
import { BACKUP_SCHEMA_FAELLE as faelle } from '@/test/einstellungen/einstellungenBackupFaelle';
it.each(faelle)('%s stimmt mit RelaxNG überein', async (_name, inhalt, erwartet) => {
  expect((await pruefeSchema('einstellungen', inhalt)).valid).toBe(erwartet);
  expect(istEinstellungenBackupGueltig(inhalt)).toBe(erwartet);
});
const backupOhneDTD =
  '<einstellungen version="1" plattform="desktop"><verarbeitungszeit>2026-10-16T12:00:00Z</verarbeitungszeit><schriftart>&amp;&lt;&gt;&quot;&apos;&#32;&#xA0;</schriftart></einstellungen>';
it.each([
  '<!DOCTYPE einstellungen>',
  '<!DOCTYPE einstellungen [<!ENTITY intern "Text">]>',
  '<!DOCTYPE einstellungen SYSTEM "urn:lexlata:test-dtd">',
  '<!DOCTYPE einstellungen [<!ENTITY extern SYSTEM "urn:lexlata:test-entity">]>',
  '<!DOCTYPE einstellungen [<!ENTITY % parameter "Text">]>',
])('lehnt im Backup jede DTD ab: %s', (doctype) => {
  expect(istEinstellungenBackupGueltig(doctype + backupOhneDTD)).toBe(false);
});
it('fasst den Backup-Vertrag bewusst enger als RelaxNG und erlaubt normale XML-Escapes', async () => {
  const mitDTD = '<!DOCTYPE einstellungen>' + backupOhneDTD;
  expect((await pruefeSchema('einstellungen', mitDTD)).valid).toBe(true);
  expect(istEinstellungenBackupGueltig(mitDTD)).toBe(false);
  expect((await pruefeSchema('einstellungen', backupOhneDTD)).valid).toBe(true);
  expect(istEinstellungenBackupGueltig(backupOhneDTD)).toBe(true);
});
it.each(['desktop', 'mobile'] as const)(
  'prüft alle exportierbaren Werte im vollständigen XML für %s',
  async (plattform) => {
    const beispielwerte: Record<string, string> = {
      'lexlata.nachbereitungBeiImport': 'aus',
      'lexlata.euFassung': 'konsolidiert',
      'lexlata.euDurchfuehrungsaktSuche': 'false',
      'lexlata.seitenleistenTastenkuerzel': 'false',
      'lexlata.appUpdatesAutomatischSuchen': 'false',
      'lexlata.schriftgroesse': '13',
      'lexlata.randbreite': 'schmal',
      'lexlata.mobile.seitenleistenGroesse': '56',
      'lexlata.mobile.seitenleisteLinks': 'true',
      'lexlata.mobile.tastaturModus': 'lexlata',
    };
    const werte = new Map<string, string>(
      einstellungenImUmfang(plattform, plattform).map(([, [key]]) => [
        key,
        beispielwerte[key] ?? 'roh',
      ]),
    );
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (key: string) => werte.get(key) ?? null },
    });
    try {
      const inhalt = baueEinstellungenXML(plattform);
      expect((await pruefeSchema('einstellungen', inhalt)).valid).toBe(true);
      expect(istEinstellungenBackupGueltig(inhalt)).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original });
    }
  },
);
