// @vitest-environment jsdom
// Echte Timerbesitzer, UI-Abgrenzung und Reset im Einstellungenimport; nur native APIs ersetzt.
import {
  einstellungenImportNativ,
  richteEinstellungenImportProbeEin,
} from '@/test/einstellungen/einstellungenImportNativeAttrappe';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  wendeEinstellungenXMLAn,
  setzeEinstellungenZurueck,
  einstellungen,
  merkeLetztenExportOrdner,
  stelleEinstellungenAusBackupWiederHer,
} from '@/lib/einstellungen/einstellungen.index';
import { erzeugeImportAbschluss } from './dateiImport.einfach';
import { importierePfade } from '@/test/import/dateiImportTesthilfe';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
const PFAD = 'einstellungen/einstellungen-backup.xml';
const FARBE = 'lexlata.farbschema';
function xml(farbe = 'hell') {
  return `<einstellungen version="1"><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit><farbschema>${farbe}</farbschema></einstellungen>`;
}
function angehalten() {
  let weiter!: () => void;
  const promise = new Promise<void>((resolve) => {
    weiter = resolve;
  });
  return { promise, weiter };
}
beforeEach(richteEinstellungenImportProbeEin);
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('zwei Importbesitzer und UI-Änderung teilen den Timer; ein späterer UI-Auftrag übernimmt keine Importempfänger', async () => {
  const meldungenA: AktionsMeldung[] = [],
    meldungenB: AktionsMeldung[] = [];
  const a = erzeugeImportAbschluss(meldungenA),
    b = erzeugeImportAbschluss(meldungenB);
  wendeEinstellungenXMLAn(xml(), a.meldungEmpfangen);
  await vi.advanceTimersByTimeAsync(600);
  wendeEinstellungenXMLAn(xml('dunkel'), b.meldungEmpfangen);
  einstellungen.schriftgroesse.schreibe(20);
  expect(a.hatOffeneFolgelaeufe()).toBe(true);
  expect(b.hatOffeneFolgelaeufe()).toBe(true);
  await vi.advanceTimersByTimeAsync(999);
  expect(einstellungenImportNativ.dateien.has(PFAD)).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await Promise.all([a.warte(), b.warte()]);
  expect(a.hatOffeneFolgelaeufe()).toBe(false);
  expect(b.hatOffeneFolgelaeufe()).toBe(false);
  expect(einstellungenImportNativ.dateien.get(PFAD)).toContain(
    '<schriftgroesse>20</schriftgroesse>',
  );
  expect(
    einstellungenImportNativ.invoke.mock.calls.filter(
      ([name]) => name === 'atomar_datei_schreiben',
    ),
  ).toHaveLength(1);
  einstellungenImportNativ.invoke.mockRejectedValue(new Error('Spätere UI-Änderung'));
  einstellungen.schriftgroesse.schreibe(22);
  await vi.advanceTimersByTimeAsync(1000);
  expect(meldungenA).toEqual([]);
  expect(meldungenB).toEqual([]);
  expect(einstellungenImportNativ.banner).toHaveBeenCalledTimes(1);
});

it('Reset schließt vorgesehene Importbackups ohne Schreibwiederholung ab und Wiederherstellung bleibt möglich', async () => {
  const meldungen: AktionsMeldung[] = [],
    abschluss = erzeugeImportAbschluss(meldungen);
  wendeEinstellungenXMLAn(xml(), abschluss.meldungEmpfangen);
  expect(await setzeEinstellungenZurueck()).toEqual({ erfolgreich: true });
  await abschluss.warte();
  expect(abschluss.hatOffeneFolgelaeufe()).toBe(false);
  expect(meldungen).toEqual([expect.objectContaining({ anlass: 'sicherung' })]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(einstellungenImportNativ.dateien.has(PFAD)).toBe(false);
  expect(localStorage.getItem(FARBE)).toBeNull();
  einstellungenImportNativ.dateien.set(PFAD, xml('dunkel'));
  expect(await stelleEinstellungenAusBackupWiederHer()).toBe('wiederhergestellt');
  expect(localStorage.getItem(FARBE)).toBe('dunkel');
});

it('nach Timerbeginn geplante UI-Änderung bekommt ihren eigenen Backupfehler', async () => {
  const halt = angehalten(),
    meldungen: AktionsMeldung[] = [];
  const abschluss = erzeugeImportAbschluss(meldungen);
  const gesund = einstellungenImportNativ.invoke.getMockImplementation();
  if (!gesund) throw new Error('Native Testimplementation fehlt');
  let schreibzahl = 0;
  einstellungenImportNativ.invoke.mockImplementation(async (name, args) => {
    if (name === 'atomar_datei_schreiben') {
      schreibzahl++;
      if (schreibzahl === 1) await halt.promise;
      else throw new Error('Reiner UI-Backupfehler');
    }
    return gesund(name, args);
  });
  wendeEinstellungenXMLAn(xml(), abschluss.meldungEmpfangen);
  await vi.advanceTimersByTimeAsync(1000);
  expect(abschluss.hatOffeneFolgelaeufe()).toBe(true);
  einstellungen.schriftgroesse.schreibe(24);
  halt.weiter();
  await vi.advanceTimersByTimeAsync(0);
  await abschluss.warte();
  await vi.advanceTimersByTimeAsync(1000);
  expect(meldungen).toEqual([]);
  expect(einstellungenImportNativ.banner).toHaveBeenCalledOnce();
  expect(schreibzahl).toBe(2);
});

const IMPORTPFAD = '/import/Einstellungen.xml';

it.each([false, true])(
  'übernimmt neue Einstellungen ohne exportierbaren Bestand (gemerkter Exportordner: %s)',
  async (mitExportordner) => {
    if (mitExportordner) merkeLetztenExportOrdner('/export');
    einstellungenImportNativ.dateien.set(IMPORTPFAD, xml('dunkel'));

    const lauf = importierePfade([IMPORTPFAD]);
    await vi.advanceTimersByTimeAsync(1000);
    const ergebnis = await lauf;

    expect(ergebnis.konflikte).toEqual([]);
    expect(ergebnis.berichtEintraege).toMatchObject([
      { aktion: 'neu', kategorie: 'einstellungen' },
    ]);
    expect(localStorage.getItem(FARBE)).toBe('dunkel');
    expect(einstellungenImportNativ.dateien.get(PFAD)).toContain('<farbschema>dunkel</farbschema>');
  },
);

it.each([
  { farbe: 'hell', konflikte: 0 },
  { farbe: 'dunkel', konflikte: 1 },
])(
  'klassifiziert den Eingang mit Farbschema $farbe vor jeder Änderung',
  async ({ farbe, konflikte }) => {
    einstellungen.farbschema.schreibe('hell');
    await vi.advanceTimersByTimeAsync(1000);
    const backup = einstellungenImportNativ.dateien.get(PFAD);
    expect(backup).toContain('<farbschema>hell</farbschema>');
    const eingang = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<einstellungen version="1">',
      '    <verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit>',
      `    <farbschema>${farbe}</farbschema>`,
      '</einstellungen>',
    ].join('\n');
    expect(eingang).not.toBe(backup);
    einstellungenImportNativ.dateien.set(IMPORTPFAD, eingang);
    einstellungenImportNativ.invoke.mockClear();

    const ergebnis = await importierePfade([IMPORTPFAD]);
    expect(ergebnis.konflikte).toHaveLength(konflikte);
    if (konflikte) {
      expect(ergebnis.berichtEintraege).toEqual([]);
      expect(ergebnis.konflikte[0]).toMatchObject({ art: 'einstellungen', importInhalt: eingang });
    } else {
      expect(ergebnis.berichtEintraege).toMatchObject([
        { aktion: 'unveraendert', kategorie: 'einstellungen' },
      ]);
    }
    await vi.advanceTimersByTimeAsync(1000);
    expect(localStorage.getItem(FARBE)).toBe('hell');
    expect(einstellungenImportNativ.dateien.get(PFAD)).toBe(backup);
    expect(einstellungenImportNativ.invoke.mock.calls.map(([name]) => name)).not.toContain(
      'atomar_datei_schreiben',
    );
  },
);
