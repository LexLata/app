// beschaffung.test.ts
// Prüft Reihenfolge, Dateischutz und Gesetzfehler der Quellenbeschaffung und XML-Erzeugung.
import { expect, it, vi } from 'vitest';
import {
  beschaffeBundQuelle,
  beschaffeBWQuelle,
  erzeugeGesetzesXML,
  type ErzeugungsUmgebung,
  type QuellenUmgebung,
} from './beschaffung';

function beispiel() {
  const schritte: string[] = [];
  const umgebung: QuellenUmgebung & ErzeugungsUmgebung = {
    laden: async () => {
      schritte.push('laden');
      return { xmlString: 'quelle' };
    },
    loescheGesetzesXML: async () => {
      schritte.push('löschen');
      return true;
    },
    schreibeQuelle: async () => {
      schritte.push('quelle');
    },
    konvertieren: () => {
      schritte.push('konvertieren');
      return { xmlString: 'xml' };
    },
    nachbereiten: async (xml) => {
      schritte.push('nachbereiten');
      return xml;
    },
    parsen: () => {
      schritte.push('parsen');
      return {
        kurztitel: 'GG',
        langtitel: 'Grundgesetz',
        normgeber: 'de-bund',
        hatGliederungsartikel: false,
        elemente: [],
      };
    },
    schreibeGesetzesXML: async () => {
      schritte.push('xml');
    },
    pause: async () => {
      schritte.push('pause');
    },
    zufall: () => 0,
  };
  return { umgebung, schritte };
}
const eintrag = { kurztitel: 'GG', langtitel: 'Grundgesetz', abrufkennung: 'gg' };

it('speichert die Bund-Quelle ohne XML-Zugriff und pausiert danach', async () => {
  const { umgebung, schritte } = beispiel();
  expect(await beschaffeBundQuelle(eintrag, umgebung)).toEqual({});
  expect(schritte).toEqual(['laden', 'quelle', 'pause']);
});

it.each(['', '  ', 'abruf'])(
  'bewahrt den Dateistand bei leerer Quelle oder Abruffehler (%s)',
  async (quelle) => {
    const { umgebung, schritte } = beispiel();
    umgebung.laden = async () =>
      quelle === 'abruf' ? { fehler: 'Abruffehler' } : { xmlString: quelle };
    expect(await beschaffeBundQuelle(eintrag, umgebung)).toHaveProperty('fehler');
    expect(schritte).toEqual(['pause']);
  },
);

it.each(['konvertieren', 'nachbereiten', 'parsen'] as const)(
  'löscht altes GesetzesXML bei Gesetzfehler in %s, wenn Löschung konfiguriert ist',
  async (stufe) => {
    const { umgebung, schritte } = beispiel();
    umgebung[stufe] = () => {
      throw new Error('ungültig');
    };
    expect(await erzeugeGesetzesXML('quelle', eintrag, umgebung)).toMatchObject({
      fehler: expect.stringContaining('GesetzesXML gelöscht'),
    });
    expect(schritte.at(-1)).toBe('löschen');
  },
);

it('behandelt fehlendes GesetzesXML beim Gesetzfehler als normalen Fehlerwert', async () => {
  const { umgebung } = beispiel();
  umgebung.konvertieren = () => ({ fehler: 'Konvertierung ungültig' });
  umgebung.loescheGesetzesXML = async () => false;
  expect(await erzeugeGesetzesXML('quelle', eintrag, umgebung)).toEqual({
    fehler: 'Error: Konvertierung ungültig',
  });
});

it('überschreibt vorhandenes GesetzesXML bei erfolgreicher Offline-Erzeugung ohne Pause', async () => {
  const { umgebung, schritte } = beispiel();
  await erzeugeGesetzesXML('quelle', eintrag, umgebung);
  expect(schritte).toEqual(['konvertieren', 'nachbereiten', 'parsen', 'xml']);
});

it.each(['erfolg', 'abruf'])(
  'wartet nach einem tatsächlichen Abruf mit Fake-Zeit (%s)',
  async (fall) => {
    vi.useFakeTimers();
    try {
      const { umgebung } = beispiel();
      umgebung.zufall = () => 0.75;
      umgebung.pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      if (fall === 'abruf')
        umgebung.laden = async () => {
          throw new Error('Netzfehler');
        };
      let abgeschlossen = false;
      const lauf = beschaffeBundQuelle(eintrag, umgebung).then((e) => {
        abgeschlossen = true;
        return e;
      });
      await vi.advanceTimersByTimeAsync(1249);
      expect(abgeschlossen).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await lauf).toEqual(fall === 'abruf' ? { fehler: 'Error: Netzfehler' } : {});
      expect(abgeschlossen).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  },
);

it('drosselt BW nur vor Netzabrufen und zählt auch fehlgeschlagene Abrufe', async () => {
  vi.useFakeTimers();
  try {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { umgebung } = beispiel();
    const laden = vi.fn(umgebung.laden);
    umgebung.laden = laden;
    umgebung.pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const beschaffe = beschaffeBWQuelle(umgebung);
    const erster = beschaffe(eintrag);
    await vi.advanceTimersByTimeAsync(0);
    await erster;
    await erzeugeGesetzesXML('vorhanden', eintrag, umgebung);
    laden.mockResolvedValueOnce({ fehler: 'Tab-Link-Zeitüberschreitung' });
    const zweiter = beschaffe(eintrag);
    await vi.advanceTimersByTimeAsync(199);
    expect(laden).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await zweiter).toEqual({ fehler: 'Tab-Link-Zeitüberschreitung' });
    const dritter = beschaffe(eintrag);
    await vi.advanceTimersByTimeAsync(299);
    expect(laden).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await dritter).toEqual({});
  } finally {
    vi.restoreAllMocks();
    vi.useRealTimers();
  }
});
