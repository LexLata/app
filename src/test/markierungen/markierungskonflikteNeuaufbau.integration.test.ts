// @vitest-environment jsdom
// Abgeleiteten Altbestand über echte Prüfung und Internetimport neu aufbauen.
import { gemischterZipNativ, vorbereiten } from '@/test/import/gemischterZipNativeAttrappe';
import { zipSync, strToU8 } from 'fflate';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  initialisiereMarkierungen,
  bereiteMarkierungsStartPruefungVor,
  pruefeMarkierungenNachQuellenaktualisierung,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { importiereGesetze } from '@/lib/import/gesetzesimport/gesetzesimport.index';
const netz = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: netz.fetch }));
const datei = 'markierungskonflikte.xml';
const alt =
  '<markierungskonflikte pruefstatus="aktuell"><gesetz kurztitel="BGB" normgeber="Bund"><konflikt typ="gesetz-fehlt"/></gesetz></markierungskonflikte>'; // normgeber-negativ: alter abgeleiteter Prüfstand muss neu aufgebaut werden.
beforeEach(() => {
  vorbereiten();
  initialisiereMarkierungen();
  gemischterZipNativ.dateien.set(datei, alt);
});
it('sichert alte Normgeberbefunde und baut den Prüfstand automatisch neu auf', async () => {
  await bereiteMarkierungsStartPruefungVor();
  await expect(pruefeMarkierungenNachQuellenaktualisierung()).resolves.toBeUndefined();
  expect(gemischterZipNativ.dateien.get(datei + '.sicherung')).toBe(alt);
  const neu = new DOMParser().parseFromString(
    gemischterZipNativ.dateien.get(datei) ?? '',
    'application/xml',
  );
  expect(neu.documentElement.getAttribute('pruefstatus')).toBe('aktuell');
  expect(neu.querySelectorAll('gesetz')).toHaveLength(0);
  expect(gemischterZipNativ.vollbedarf).toBe(false);
});
it('importiert BGB aus dem Internet trotz alter Konfliktdatei und schließt die Prüfung ab', async () => {
  gemischterZipNativ.dateien.set(
    'importindizes/de-bund.xml',
    '<importindex version="1"><infos><quellabrufzeit>2026-10-26T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-26T00:00:00Z</letzteNeuerung><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/></infos><inhalt><gesetz><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><abrufkennung>bgb</abrufkennung></gesetz></inhalt></importindex>',
  );
  const quelle =
    '<dokumente doknr="gesetz"><norm doknr="gesetz"><metadaten><jurabk>BGB</jurabk><langue>Bürgerliches Gesetzbuch</langue></metadaten></norm><norm doknr="norm"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein erster Satz.</P></Content></text></textdaten></norm></dokumente>';
  netz.fetch.mockResolvedValue({
    ok: true,
    arrayBuffer: async () => zipSync({ 'bgb.xml': strToU8(quelle) }).buffer,
  });
  const ergebnis = await importiereGesetze(['BGB'], 'de-bund');
  expect(ergebnis.fehlgeschlagene).toEqual([]);
  expect(ergebnis.erfolgreiche).toEqual([
    expect.objectContaining({ kurztitel: 'BGB', normgeber: 'de-bund' }),
  ]);
  expect(gemischterZipNativ.dateien.get('gesetze/BGB_de-bund.xml')).toContain(
    '<normgeber>de-bund</normgeber>',
  );
  expect(gemischterZipNativ.dateien.get(datei + '.sicherung')).toBe(alt);
  await vi.waitFor(() =>
    expect(gemischterZipNativ.dateien.get(datei)).toContain('pruefstatus="aktuell"'),
  );
  expect(gemischterZipNativ.quellen.size).toBe(0);
  expect(gemischterZipNativ.pruefungen.size).toBe(0);
  expect(gemischterZipNativ.vollbedarf).toBe(false);
});
