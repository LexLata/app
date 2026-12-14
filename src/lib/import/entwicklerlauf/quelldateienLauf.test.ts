// quelldateienLauf.test.ts
// Reine Beschaffung genau der geplanten Gesetze eines Dateiauftrags.
import { expect, it } from 'vitest';
import { fuehreQuelldateienLaufAus, type QuelldateienUmgebung } from './quelldateienLauf';
const gesetz = (kurztitel: string) => ({ kurztitel, langtitel: '', abrufkennung: kurztitel });
const auftrag = (normgeber: 'de-bund' | 'eu', ...kurztitel: string[]) => ({
  modus: 'quelldateien' as const,
  normgeber,
  kennung: 'k',
  gesetze: kurztitel.map(gesetz),
});
function beispiel() {
  const abgerufen: string[] = [];
  let pruefungen = 0;
  const umgebung: QuelldateienUmgebung = {
    pruefeErreichbarkeit: async () => {
      pruefungen++;
      return null;
    },
    beschaffe: async (e) => {
      abgerufen.push(e.kurztitel);
      return e.kurztitel === 'Fehler' ? { fehler: 'Download fehlgeschlagen' } : {};
    },
    ausgabe: () => {},
  };
  return { umgebung, abgerufen, pruefungen: () => pruefungen };
}
it('beschafft jedes geplante Gesetz genau einmal und setzt nach Gesetzfehlern fort', async () => {
  const { umgebung, abgerufen, pruefungen } = beispiel();
  const bericht = await fuehreQuelldateienLaufAus(auftrag('de-bund', 'A', 'Fehler', 'B'), umgebung);
  expect([...abgerufen].sort()).toEqual(['A', 'B', 'Fehler']);
  expect(pruefungen()).toBe(1);
  expect(bericht.gespeicherteGesetze?.sort()).toEqual(['A', 'B']);
  expect(bericht.fehlgeschlagen).toEqual([
    { kurztitel: 'Fehler', meldung: 'Download fehlgeschlagen' },
  ]);
});
it('bricht bei nicht erreichbarer Quelle vor jedem Abruf ab', async () => {
  const { umgebung, abgerufen } = beispiel();
  umgebung.pruefeErreichbarkeit = async () => 'Quelle nicht erreichbar';
  await expect(fuehreQuelldateienLaufAus(auftrag('de-bund', 'A'), umgebung)).rejects.toThrow(
    'Quelle nicht erreichbar',
  );
  expect(abgerufen).toEqual([]);
});
it('meldet EU-Teilerfolge mit CELEX, Hinweise und Zähler nach Fehlerart', async () => {
  const { umgebung } = beispiel();
  umgebung.beschaffe = async (e) =>
    e.kurztitel === 'A'
      ? { teilerfolg: 'Original fehlt', rueckfall: false }
      : e.kurztitel === 'B'
        ? { hinweis: 'Original wiederverwendet', rueckfall: true }
        : { fehler: 'Fehlt', fehlerart: 'nicht-verfuegbar' };
  const status: string[] = [];
  umgebung.melde = (meldung) => {
    if (meldung.art === 'status') status.push(meldung.text);
  };
  const bericht = await fuehreQuelldateienLaufAus(auftrag('eu', 'A', 'B', 'C'), umgebung);
  expect(bericht.teilerfolge).toEqual([{ kurztitel: 'A', meldung: 'Original fehlt (CELEX A)' }]);
  expect(bericht.gespeicherteGesetze).toEqual(['B']);
  expect(bericht.fehlgeschlagen).toEqual([{ kurztitel: 'C', meldung: 'Fehlt (CELEX C)' }]);
  expect(bericht.zusatzzeilen).toEqual([
    'B (CELEX B): Original wiederverwendet',
    'Rückfall auf Originaltext: 1',
    'Fehler nach Art: nicht verfügbar: 1 / Download: 0 / Format: 0',
  ]);
  expect(status.at(-1)).toBe(
    'Abgeschlossen: 3 · Erfolge: 1 · Fehler: 1 · aktiv: 0 · Teilerfolge: 1',
  );
});
