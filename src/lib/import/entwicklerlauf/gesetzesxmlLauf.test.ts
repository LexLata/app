// gesetzesxmlLauf.test.ts
// Lauf genau über die Gesetze eines Dateiauftrags über die öffentliche Fassade.
import { expect, it } from 'vitest';
import { fuehreGesetzesXMLLaufAus, type GesetzesXMLUmgebung } from './gesetzesxmlLauf';
const gesetz = (kurztitel: string) => ({ kurztitel, langtitel: '', abrufkennung: kurztitel });
const auftrag = (normgeber: 'de-bund' | 'de-bw' | 'eu', ...titel: string[]) => ({
  modus: 'gesetzesxml' as const,
  normgeber,
  kennung: 'k',
  gesetze: titel.map(gesetz),
});

it('bearbeitet genau die beauftragten Gesetze, setzt nach Gesetzfehler fort und bestätigt einzeln', async () => {
  const verarbeitet: string[] = [];
  const umgebung: GesetzesXMLUmgebung = {
    erzeuge: async (e) => {
      verarbeitet.push(`${e.normgeber}:${e.kurztitel}`);
      return e.kurztitel === 'Kaputt' ? { fehler: 'Formatfehler' } : {};
    },
    ausgabe: () => {},
  };
  const bericht = await fuehreGesetzesXMLLaufAus(auftrag('de-bw', 'Kaputt', 'GG'), umgebung);
  expect(verarbeitet.sort()).toEqual(['de-bw:GG', 'de-bw:Kaputt']);
  expect(bericht).toMatchObject({
    gespeichert: 1,
    gespeicherteGesetze: ['GG'],
    fehlgeschlagen: [{ kurztitel: 'Kaputt', meldung: 'Formatfehler' }],
  });
});

it('reicht einen Abbruch weiter und meldet den bis dahin erreichten Stand', async () => {
  let stand: unknown;
  await expect(
    fuehreGesetzesXMLLaufAus(
      auftrag('de-bund', 'A'),
      {
        erzeuge: async () => {
          throw new Error('Lesefehler');
        },
        ausgabe: () => {},
      },
      (b) => {
        stand = b;
      },
    ),
  ).rejects.toThrow('Lesefehler');
  expect(stand).toMatchObject({ gespeicherteGesetze: [] });
});

it('weist Teilerfolge getrennt von erfolgreichen und fehlgeschlagenen Gesetzen aus', async () => {
  const status: string[] = [];
  const bericht = await fuehreGesetzesXMLLaufAus(auftrag('eu', 'A', 'B', 'C'), {
    erzeuge: async (e) =>
      e.kurztitel === 'A'
        ? { teilerfolg: 'Original fehlt' }
        : e.kurztitel === 'B'
          ? { fehler: 'Formatfehler' }
          : {},
    ausgabe: () => {},
    melde: (meldung) => {
      if (meldung.art === 'status') status.push(meldung.text);
    },
  });
  expect(bericht.gespeicherteGesetze).toEqual(['C']);
  expect(status.at(-1)).toBe(
    'Abgeschlossen: 3 · Erfolge: 1 · Fehler: 1 · aktiv: 0 · Teilerfolge: 1',
  );
});
