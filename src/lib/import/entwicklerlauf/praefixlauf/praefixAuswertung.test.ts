// praefixAuswertung.test.ts
// Aktion praefixstrukturen über die Nachladegrenze und echte XML-Verarbeitung.
import { describe, expect, it, vi } from 'vitest';
import { fuehrePraefixstrukturenAus } from './praefixlaufNachladen';
import type { PraefixstrukturenUmgebung } from './praefixAuswertung';

const gesetz = (kurztitel: string, bezeichnung = 'Art. 1') =>
  `<gesetz><infos><kurztitel>${kurztitel}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="n"><bezeichnung>${bezeichnung}</bezeichnung></norm></inhalt></gesetz>`;
const liste = `<?xml version="1.0" encoding="UTF-8"?>\n<praefixstrukturen version="1"><infos><verarbeitungszeit>2026-10-25T00:00:00Z</verarbeitungszeit><normgeber>de-bund</normgeber></infos><inhalt><gesetz>A</gesetz><gesetz praefixstruktur="artikel">B</gesetz><gesetz ermittlungsstatus="leer">C</gesetz><gesetz praefixstruktur="unklar" diagnosegrund="keine-elemente">D</gesetz><gesetz ermittlungsstatus="leer">OhneDatei</gesetz></inhalt></praefixstrukturen>`;
describe('Aktion praefixstrukturen (geplante Gesetze)', () => {
  const dateiauftrag = (gesetze: string[]) =>
    ({
      modus: 'praefixstrukturen',
      normgeber: 'de-bund',
      kennung: 'k',
      gesetze: gesetze.map((kurztitel) => ({ kurztitel, langtitel: '', abrufkennung: 'x' })),
    }) as const;
  function umgebung(xmls: Record<string, string | Error>) {
    let xml = liste;
    const u: PraefixstrukturenUmgebung = {
      leseListe: vi.fn(async () => xml),
      schreibeListe: vi.fn(async (neu) => {
        xml = neu;
      }),
      leseGesetzesXML: vi.fn(async (k) => {
        const inhalt = xmls[k];
        if (inhalt === undefined || inhalt instanceof Error) throw inhalt ?? new Error('fehlt');
        return inhalt;
      }),
      ausgabe: vi.fn(),
    };
    return { u, xml: () => xml };
  }

  it('ermittelt genau die geplanten Gesetze und meldet sie einzeln als gespeichert', async () => {
    const f = umgebung({ E: gesetz('E', '§ 1'), F: gesetz('F') });
    const bericht = await fuehrePraefixstrukturenAus(dateiauftrag(['E', 'F']), f.u);
    expect(bericht).toMatchObject({
      gespeichert: 2,
      gespeicherteGesetze: ['E', 'F'],
      fehlgeschlagen: [],
    });
    expect(f.xml()).toContain('<gesetz>E</gesetz>');
    expect(f.xml()).toContain('<gesetz praefixstruktur="artikel">F</gesetz>');
    // Andere Befunde jeder Statusart bleiben unverändert.
    for (const zeile of [
      '<gesetz>A</gesetz>',
      '<gesetz praefixstruktur="artikel">B</gesetz>',
      '<gesetz ermittlungsstatus="leer">C</gesetz>',
      '<gesetz praefixstruktur="unklar" diagnosegrund="keine-elemente">D</gesetz>',
    ])
      expect(f.xml()).toContain(zeile);
    expect(f.u.leseGesetzesXML).toHaveBeenCalledTimes(2);
    expect(f.u.schreibeListe).toHaveBeenCalledTimes(1);
  });

  it('nicht lesbares oder ungültiges GesetzesXML schlägt je Gesetz fehl, ohne Befund', async () => {
    const f = umgebung({
      E: new Error('Zugriff verweigert'),
      F: '<kaputt',
      G: gesetz('Anders'),
      H: gesetz('H'),
    });
    const bericht = await fuehrePraefixstrukturenAus(dateiauftrag(['E', 'F', 'G', 'H']), f.u);
    expect(bericht.gespeicherteGesetze).toEqual(['H']);
    expect(bericht.fehlgeschlagen).toEqual([
      { kurztitel: 'E', meldung: expect.stringContaining('Zugriff verweigert') },
      { kurztitel: 'F', meldung: expect.stringContaining('Ungültiger XML-Inhalt') },
      { kurztitel: 'G', meldung: expect.stringContaining('abweichende Gesetzesreferenz') },
    ]);
    for (const k of ['E', 'F', 'G']) expect(f.xml()).not.toContain(`>${k}</gesetz>`);
  });

  it('ein Schreibfehler der Liste verlässt den Lauf ohne Erfolgsmeldung', async () => {
    const f = umgebung({ E: gesetz('E') });
    vi.mocked(f.u.schreibeListe).mockRejectedValue(new Error('Schreibfehler'));
    const melden = vi.fn();
    await expect(fuehrePraefixstrukturenAus(dateiauftrag(['E']), f.u, melden)).rejects.toThrow(
      'Schreibfehler',
    );
    expect(melden).toHaveBeenCalledWith(expect.objectContaining({ gespeicherteGesetze: [] }));
  });

  it('behält bestätigte Pakete bei späterem Schreibfehler und meldet nur Bestätigtes', async () => {
    const titel = Array.from({ length: 201 }, (_, i) => `G${i}`);
    const f = umgebung(Object.fromEntries(titel.map((k) => [k, gesetz(k)])));
    const status: string[] = [];
    f.u.melde = (meldung) => {
      if (meldung.art === 'status') status.push(meldung.text);
    };
    const original = vi.mocked(f.u.schreibeListe).getMockImplementation();
    if (!original) throw new Error('Fake-Schreiber fehlt');
    vi.mocked(f.u.schreibeListe)
      .mockReset()
      .mockImplementationOnce(original)
      .mockRejectedValueOnce(new Error('Schreibfehler'));
    const melden = vi.fn();
    await expect(fuehrePraefixstrukturenAus(dateiauftrag(titel), f.u, melden)).rejects.toThrow(
      'Schreibfehler',
    );
    expect(f.xml()).toContain('>G199</gesetz>');
    expect(f.xml()).not.toContain('>G200</gesetz>');
    expect(melden).toHaveBeenCalledWith(expect.objectContaining({ gespeichert: 200 }));
    expect(status.at(-1)).toContain('erfolgreich: 200');
  });
});
