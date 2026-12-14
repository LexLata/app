// @vitest-environment jsdom
// Mobile-Startaufgaben (Phase 3a): Bereinigung der Ausgewählten Gesetze nach bestätigtem Abgleich.
import { startaufgabenGrenze } from './startaufgabenNativeGrenze';
import { expect, it, vi } from 'vitest';
import { gesetzXml, startaufgabenFenster } from './startaufgabenTestfenster';

const merke = startaufgabenFenster();
const xml = gesetzXml;
const AUSWAHL = 'ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml';
const auswahl = (...titel: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><ausgewaehlteGesetze version="1"><infos><verarbeitungszeit>2026-01-01T00:00:00Z</verarbeitungszeit></infos><inhalt>${titel
    .map((t) => `<gesetz normgeber="de-bund">${t}</gesetz>`)
    .join('')}</inhalt></ausgewaehlteGesetze>`;

/** Liest über den Speicher des zuletzt erzeugten Fensterkontexts. */
async function ausgewaehlte() {
  const { ladeAusgewaehlteGesetze } =
    await import('@/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher');
  return (await ladeAusgewaehlteGesetze()).map((g) => g.kurztitel);
}

it('entfernt auf Mobile nach bestätigtem Abgleich ein außerhalb der App entferntes ausgewähltes Gesetz und behält vorhandene', async () => {
  const n = startaufgabenGrenze();
  n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
  n.dateien.set(AUSWAHL, auswahl('Fehlt', 'Probe'));
  const a = await n.kontext('main');
  await merke(a.start.anmelden('mobile')).bereit;
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  expect(await ausgewaehlte()).toEqual(['Probe']);
});

it('entfernt auf Mobile ohne bestätigten Abgleich nichts', async () => {
  const n = startaufgabenGrenze();
  n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
  n.dateien.set(AUSWAHL, auswahl('Fehlt', 'Probe'));
  n.vorBefehl((_label, name) =>
    name === 'gesetz_dateistempel_lesen' ? Promise.reject(new Error('Ordner gesperrt')) : undefined,
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const a = await n.kontext('main');
  await merke(a.start.anmelden('mobile')).bereit;
  await vi.waitFor(() => expect(n.stand.fehler?.schritt).toBe(1));
  expect(n.dateien.get(AUSWAHL)).toBe(auswahl('Fehlt', 'Probe'));
});

it('entfernt auf Mobile bei leerem Gesetzesordner nichts', async () => {
  const n = startaufgabenGrenze();
  n.dateien.set(AUSWAHL, auswahl('Fehlt', 'Probe'));
  const a = await n.kontext('main');
  await merke(a.start.anmelden('mobile')).bereit;
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  expect(n.dateien.get(AUSWAHL)).toBe(auswahl('Fehlt', 'Probe'));
});

it('bereinigt auf Desktop nicht die Ausgewählten Gesetze', async () => {
  const n = startaufgabenGrenze();
  n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
  n.dateien.set(AUSWAHL, auswahl('Fehlt', 'Probe'));
  const a = await n.kontext('main');
  await merke(a.start.anmelden('desktop')).bereit;
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  expect(n.dateien.get(AUSWAHL)).toBe(auswahl('Fehlt', 'Probe'));
});
