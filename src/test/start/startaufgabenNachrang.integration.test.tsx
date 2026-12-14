// @vitest-environment jsdom
// Nachrangige Startschritte (ab Suchverzeichnisabgleich) überholen die Indexcache-Bereithaltung
// des Besitzerfensters nicht; kooperative Freigabe ohne Warten auf andere Fenster.
import { startaufgabenGrenze } from './startaufgabenNativeGrenze';
import { afterEach, expect, it, vi } from 'vitest';
import { gesetzXml, startaufgabenFenster } from './startaufgabenTestfenster';

const merke = startaufgabenFenster();
afterEach(() => {
  vi.useRealTimers();
});
const xml = gesetzXml;

/** Hält Importindex-Lesezugriffe nach Schritt 0 (Indexcache-Bereithaltung) an. */
function halteBereithaltungsIo(n: ReturnType<typeof startaufgabenGrenze>, fehlschlag = false) {
  let freigeben = () => {};
  const freigabe = new Promise<void>((resolve) => (freigeben = resolve));
  let angehalten = false;
  n.vorLesen((label, pfad) => {
    if (label !== 'main' || n.schritt < 1 || !pfad.includes('importindiz')) return undefined;
    angehalten = true;
    return freigabe.then(() => {
      if (fehlschlag) throw new Error('Index unlesbar');
    });
  });
  return {
    freigeben,
    get angehalten() {
      return angehalten;
    },
  };
}

const abgleichBegonnen = (n: ReturnType<typeof startaufgabenGrenze>) =>
  n.protokoll.some((p) => p.label === 'main' && p.name === 'gesetz_dateistempel_lesen');

it.each(['desktop', 'mobile'] as const)(
  '%s: Suchverzeichnisabgleich und Folgeschritte beginnen erst nach abgeschlossener Indexcache-Bereithaltung im Besitzerfenster',
  async (plattform) => {
    // Kontrollierte Uhr: Der Zeitraum, in dem Schritt 1 nicht beginnen darf, vergeht ohne Echtzeit.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const n = startaufgabenGrenze();
    n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
    const io = halteBereithaltungsIo(n);
    const a = await n.kontext('main');
    const fenster = merke(a.start.anmelden(plattform, { bereithaltung: true }));
    await fenster.bereit;
    await vi.waitFor(() => expect(io.angehalten).toBe(true));
    // Verzögerte Bereithaltung: Schritt 0 ist erledigt; alle fälligen Zeitgeber und Folgearbeiten
    // laufen ab, Schritt 1 wartet dennoch.
    await vi.advanceTimersByTimeAsync(1000);
    expect(n.schritt).toBe(1);
    expect(abgleichBegonnen(n)).toBe(false);
    expect(fenster.indexcacheBereit).toBe(false);
    io.freigeben();
    await vi.waitFor(() => expect(n.schritt).toBe(5));
    expect(n.stand.fehler).toBeNull();
  },
);

it.each(['desktop', 'mobile'] as const)(
  '%s: eine fehlgeschlagene Indexcache-Bereithaltung gibt die Folgeschritte frei',
  async (plattform) => {
    const n = startaufgabenGrenze();
    n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const io = halteBereithaltungsIo(n, true);
    const a = await n.kontext('main');
    const fenster = merke(a.start.anmelden(plattform, { bereithaltung: true }));
    await fenster.bereit;
    await vi.waitFor(() => expect(io.angehalten).toBe(true));
    expect(abgleichBegonnen(n)).toBe(false);
    io.freigeben();
    await vi.waitFor(() => expect(n.schritt).toBe(5));
    expect(fenster.indexcacheBereit).toBe(false);
    expect(n.stand.fehler).toBeNull();
  },
);

it('wartet nicht auf die Bereithaltung eines anderen Fensters', async () => {
  const n = startaufgabenGrenze();
  n.dateien.set('gesetze/Probe_de-bund.xml', xml('Probe'));
  const a = await n.kontext('main');
  const b = await n.kontext('zweites');
  // Besitzer ohne Bereithaltung; das zweite Fenster hält seine Bereithaltung an.
  let freigeben = () => {};
  const freigabe = new Promise<void>((resolve) => (freigeben = resolve));
  n.vorLesen((label, pfad) =>
    label === 'zweites' && n.schritt >= 1 && pfad.includes('importindiz') ? freigabe : undefined,
  );
  await merke(a.start.anmelden('desktop')).bereit;
  await merke(b.start.anmelden('desktop', { bereithaltung: true })).bereit;
  try {
    await vi.waitFor(() => expect(n.schritt).toBe(5));
  } finally {
    freigeben();
  }
});
