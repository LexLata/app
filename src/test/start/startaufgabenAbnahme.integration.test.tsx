// @vitest-environment jsdom
// Abnahme der gemeinsamen Startkoordination: Fehler, Wiederholung und Mobile über denselben Ablauf.
import { startaufgabenGrenze } from './startaufgabenNativeGrenze';
import { expect, it, vi } from 'vitest';
import { gesetzXml, startaufgabenFenster } from './startaufgabenTestfenster';
const merke = startaufgabenFenster();
const xml = gesetzXml;
const kurzbefehle =
  '<gesetzeskurzbefehle version="1"><inhalt><gesetzeskurzbefehl><gesetz normgeber="de-bund">Fehlt</gesetz><taste primaer="true">j</taste></gesetzeskurzbefehl></inhalt></gesetzeskurzbefehle>';
const kurzbefehlpfad = 'einstellungen/gesetzeskurzbefehle.xml';
const IMPORTINDEX_FEHLER = 'Die Importindizes konnten nicht abgeglichen werden.';

it('sperrt nach dem Fehlschlag des offenen Besitzers die Kurzbefehlsbereinigung, bedient das zweite Fenster und wiederholt nach dessen erfolgreichem Abgleich', async () => {
  const n = startaufgabenGrenze();
  n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
  n.dateien.set(kurzbefehlpfad, kurzbefehle);
  let gesperrt = true;
  n.vorBefehl((label, name) =>
    gesperrt && label === 'main' && name === 'gesetz_dateistempel_lesen'
      ? Promise.reject(new Error('Ordner gesperrt'))
      : undefined,
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const a = await n.kontext('main');
  const b = await n.kontext('zweites');
  await merke(a.start.anmelden()).bereit;
  const zweites = merke(b.start.anmelden());
  await zweites.bereit;
  await vi.waitFor(() => expect(n.stand.fehler?.schritt).toBe(1));
  // Der Importindexschritt ist erledigt: das zweite Fenster erhält sein Ergebnis.
  await expect(zweites.importindizesVorbereiten()).resolves.toBeUndefined();
  expect(n.schritt).toBe(1);
  expect(n.dateien.get(kurzbefehlpfad)).toBe(kurzbefehle);
  expect(
    n.protokoll.some((p) => p.name === 'datei_sperre_erwerben' && p.pfad === kurzbefehlpfad),
  ).toBe(false);
  gesperrt = false;
  await a.laden.bereiteSuchverzeichnisVor();
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  expect(n.stand.fehler).toBeNull();
  expect(n.dateien.get(kurzbefehlpfad)).not.toContain('Fehlt');
});

it('meldet dem zweiten Fenster bei unbrauchbaren Importindizes einen konkreten Fehler und wiederholt beim erneuten Bedarf', async () => {
  const n = startaufgabenGrenze();
  let kaputt = true;
  n.vorLesen((_label, pfad) =>
    kaputt && pfad.startsWith('resources/importindizes/')
      ? Promise.reject(new Error('unlesbar'))
      : undefined,
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const a = await n.kontext('main');
  const b = await n.kontext('zweites');
  await merke(a.start.anmelden()).bereit;
  const zweites = merke(b.start.anmelden());
  await zweites.bereit;
  await expect(zweites.importindizesVorbereiten()).rejects.toThrow(IMPORTINDEX_FEHLER);
  // Der Vorbehalt sperrt die übrigen Startaufgaben nicht.
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  expect(n.stand.vorbehalte).toEqual([expect.objectContaining({ schritt: 0, nutzbar: false })]);
  kaputt = false;
  await expect(zweites.importindizesVorbereiten()).resolves.toBeUndefined();
  expect(n.stand.vorbehalte).toEqual([]);
});

it('durchläuft auf Mobile dieselben Startaufgaben und übernimmt einen Bedarf vor der Anmeldung ohne erneute Synchronisierung', async () => {
  const n = startaufgabenGrenze();
  n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
  n.dateien.set(kurzbefehlpfad, kurzbefehle);
  const a = await n.kontext('main');
  const mobil = merke(a.start.anmelden('mobile', { sofort: false }));
  await expect(mobil.importindizesVorbereiten()).resolves.toBeUndefined();
  expect(n.protokoll.some((p) => p.name === 'startaufgaben_anmelden')).toBe(false);
  await mobil.starten();
  await mobil.bereit;
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  const lesungen = (pfad: string, schritt?: number) =>
    n.protokoll.filter(
      (p) =>
        p.name === 'lesen' && p.pfad === pfad && (schritt === undefined || p.schritt === schritt),
    ).length;
  const abschluesse = n.protokoll.filter((p) => p.name === 'startaufgaben_abschliessen');
  expect(abschluesse.map((p) => p.schritt)).toEqual([0, 1, 2, 3, 4]);
  // Der Bedarf vor der Anmeldung hat die Importindizes gelesen; der Schritt übernimmt ihn.
  expect(lesungen('resources/importindizes/de-bund.xml')).toBe(1);
  expect(lesungen('gesetze/Probe_de-bund.xml', 1)).toBe(1);
  // Gesetzeskurzbefehle sind Desktop-Bedienung: Mobile bestätigt den Schritt ohne Arbeit.
  expect(n.dateien.get(kurzbefehlpfad)).toBe(kurzbefehle);
});
