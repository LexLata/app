// @vitest-environment jsdom
// Echte Timerbesitzer, UI-Abgrenzung und Reset im Einstellungenimport; nur native APIs ersetzt.
import {
  einstellungenImportNativ,
  fehlerEntfernen,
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
import { loeseImportKonflikt } from './datei-import.index';
import { importierePfade } from '@/test/import/dateiImportTesthilfe';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
const PFAD = 'einstellungen/einstellungen-backup.xml';
const FARBE = 'lexlata.farbschema';
function xml(farbe = 'hell') {
  return `<einstellungen version="1" plattform="desktop"><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit><farbschema>${farbe}</farbschema></einstellungen>`;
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
  await wendeEinstellungenXMLAn(xml(), a.meldungEmpfangen);
  await vi.advanceTimersByTimeAsync(600);
  await wendeEinstellungenXMLAn(xml('dunkel'), b.meldungEmpfangen);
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
  await wendeEinstellungenXMLAn(xml(), abschluss.meldungEmpfangen);
  expect(await setzeEinstellungenZurueck()).toMatchObject({ erfolgreich: true });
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
  await wendeEinstellungenXMLAn(xml(), abschluss.meldungEmpfangen);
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
      '<einstellungen version="1" plattform="desktop">',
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

const LEERE_EINSTELLUNGEN = xml().replace('<farbschema>hell</farbschema>', '');
const NUR_MOBILE_EINSTELLUNGEN = LEERE_EINSTELLUNGEN.replace('desktop', 'mobile').replace(
  '</einstellungen>',
  '<tastaturModus>lexlata</tastaturModus></einstellungen>',
);

async function ersetzeEinstellungen(inhalt: string) {
  einstellungenImportNativ.dateien.set(IMPORTPFAD, inhalt);
  const { konflikte } = await importierePfade([IMPORTPFAD]);
  expect(konflikte).toHaveLength(1);
  const [konflikt] = konflikte;
  if (!konflikt) throw new Error('Importkonflikt fehlt');
  return loeseImportKonflikt(konflikt, 'ersetzen');
}

it('löscht beim bestätigten Import das alte Backup vor der letzten gespeicherten Einstellung', async () => {
  localStorage.setItem(FARBE, 'dunkel');
  einstellungenImportNativ.dateien.set(PFAD, xml('dunkel'));
  const gesund = einstellungenImportNativ.invoke.getMockImplementation();
  if (!gesund) throw new Error('Native Testimplementation fehlt');
  einstellungenImportNativ.invoke.mockImplementation(async (name, args) => {
    if (name === 'app_daten_loeschen') expect(localStorage.getItem(FARBE)).toBe('dunkel');
    return gesund(name, args);
  });

  expect(await ersetzeEinstellungen(LEERE_EINSTELLUNGEN)).toMatchObject({ aktion: 'ersetzt' });
  expect(einstellungenImportNativ.dateien.has(PFAD)).toBe(false);
  expect(localStorage.getItem(FARBE)).toBeNull();
  expect(await stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
});

it('berichtet einen Löschfehler als nicht übernommen und erhält den Bestand', async () => {
  localStorage.setItem(FARBE, 'dunkel');
  einstellungenImportNativ.dateien.set(PFAD, xml('dunkel'));
  const gesund = einstellungenImportNativ.invoke.getMockImplementation();
  if (!gesund) throw new Error('Native Testimplementation fehlt');
  einstellungenImportNativ.invoke.mockImplementation(async (name, args) => {
    if (name === 'app_daten_loeschen') throw new Error('Zugriff verweigert');
    return gesund(name, args);
  });

  expect(await ersetzeEinstellungen(LEERE_EINSTELLUNGEN)).toMatchObject({
    aktion: 'nichtUebernommen',
    kategorie: 'einstellungen',
    meldungen: [
      expect.objectContaining({
        text: expect.stringContaining('Backup konnte nicht gelöscht werden'),
      }),
    ],
  });
  expect(einstellungenImportNativ.dateien.get(PFAD)).toBe(xml('dunkel'));
  expect(localStorage.getItem(FARBE)).toBe('dunkel');
});

it('berichtet Teilübernahme nach erfolgreicher Backup-Löschung und sichert verbliebene Einstellungen', async () => {
  localStorage.setItem(FARBE, 'dunkel');
  localStorage.setItem('lexlata.schriftgroesse', '18');
  fehlerEntfernen.add('lexlata.schriftgroesse');
  einstellungenImportNativ.dateien.set(PFAD, xml('dunkel'));

  const lauf = ersetzeEinstellungen(LEERE_EINSTELLUNGEN);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await lauf).toMatchObject({
    aktion: 'ersetzt',
    meldungen: [expect.objectContaining({ aenderungsstand: 'teilweise' })],
  });
  expect(localStorage.getItem(FARBE)).toBeNull();
  expect(localStorage.getItem('lexlata.schriftgroesse')).toBe('18');
  expect(einstellungenImportNativ.dateien.get(PFAD)).toContain(
    '<schriftgroesse>18</schriftgroesse>',
  );
});

it('löscht ein vorhandenes Backup bei leerem Import und bereits leerem Bestand nicht', async () => {
  einstellungenImportNativ.dateien.set(PFAD, xml('dunkel'));
  einstellungenImportNativ.dateien.set(IMPORTPFAD, LEERE_EINSTELLUNGEN);

  const lauf = importierePfade([IMPORTPFAD]);
  await vi.advanceTimersByTimeAsync(1000);
  await lauf;
  expect(einstellungenImportNativ.dateien.get(PFAD)).toBe(xml('dunkel'));
});

it.each([null, 'dunkel'])(
  'berichtet fehlende übertragbare Werte bei Ausgangsfarbschema %s',
  async (farbe) => {
    if (farbe) localStorage.setItem(FARBE, farbe);
    einstellungenImportNativ.dateien.set(PFAD, xml('dunkel'));
    einstellungenImportNativ.dateien.set(IMPORTPFAD, NUR_MOBILE_EINSTELLUNGEN);

    const lauf = importierePfade([IMPORTPFAD]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await lauf).toMatchObject({
      konflikte: [],
      fehler: [],
      berichtEintraege: [
        {
          aktion: 'nichtUebernommen',
          kategorie: 'einstellungen',
          meldungen: [
            expect.objectContaining({
              text: 'Die Datei enthält keine Einstellungen, die auf diesem Gerät übernommen werden können.',
            }),
          ],
        },
      ],
    });
    expect(localStorage.getItem(FARBE)).toBe(farbe);
    expect(einstellungenImportNativ.dateien.get(PFAD)).toBe(xml('dunkel'));
  },
);

it.each([LEERE_EINSTELLUNGEN, NUR_MOBILE_EINSTELLUNGEN])(
  'erhält ein gültiges Backup ohne übertragbare Werte und meldet keine Wiederherstellung',
  async (inhalt) => {
    einstellungenImportNativ.dateien.set(PFAD, inhalt);
    expect(await stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
    expect(einstellungenImportNativ.dateien.get(PFAD)).toBe(inhalt);
  },
);
