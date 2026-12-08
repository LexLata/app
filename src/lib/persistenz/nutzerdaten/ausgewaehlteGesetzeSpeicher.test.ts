// @vitest-environment jsdom
// ausgewaehlteGesetzeSpeicher.test.ts
//
// Persistenzvertrag der Ausgewählten Gesetze (Plan Mobile 1, Phase 5, P5-A1)
// über die öffentliche Schnittstelle mit echtem Persistenzkern; gemockt sind
// nur Dateizugriff, Dateisperre (FIFO-Attrappe), native Befehle und Ereignisse.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { erzeugeSperreAttrappe } from '@/test/plattform/dateiSperreAttrappe';
import { pruefeXmlWohlgeformtheit } from '@/test/plattform/xmlPruefung';

interface IoZustand {
  dateien: Map<string, string>;
  schreibfehler: Error | null;
  schreibfehlerPfad?: string;
  sicherungsfehler: Error | null;
  vorLesen: () => Promise<void>;
  ereignisse: string[];
}
const io = vi.hoisted((): IoZustand => ({
  dateien: new Map(),
  schreibfehler: null,
  sicherungsfehler: null,
  vorLesen: async () => {},
  ereignisse: [],
}));
const sperre = erzeugeSperreAttrappe();

vi.mock('@/lib/persistenz/kern/dateizugriff/dateizugriff.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  appDatenLesen: async (pfad: string) => {
    await io.vorLesen();
    const inhalt = io.dateien.get(pfad);
    if (inhalt === undefined) throw new Error('Datei fehlt');
    return inhalt;
  },
  appDatenLesenOhneHinweis: async (pfad: string) => io.dateien.get(pfad) ?? '',
  appDatenExistiert: async (pfad: string) => io.dateien.has(pfad),
  appDatenSchreiben: async (pfad: string, inhalt: string) => {
    if (io.schreibfehler && (!io.schreibfehlerPfad || pfad === io.schreibfehlerPfad))
      throw io.schreibfehler;
    io.dateien.set(pfad, inhalt);
  },
  appDatenLoeschen: async (pfad: string) => {
    if (io.schreibfehler) throw io.schreibfehler;
    io.dateien.delete(pfad);
  },
  sicherstelleOrdner: async () => undefined,
}));
// Gezielte Änderungen laufen über die FIFO-Attrappe, die Bestandsbereinigung über die echte Sperre.
vi.mock('@/lib/persistenz/kern/kern.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/persistenz/kern/kern.index')>()),
  mitDateiSperre: (...args: Parameters<typeof sperre>) => sperre(...args),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (befehl: string, args: { relativerPfad: string; erwarteterInhalt?: string }) => {
    if (befehl === 'datei_sperre_erwerben') return args.relativerPfad;
    if (befehl === 'datei_sperre_freigeben') return;
    if (io.sicherungsfehler) throw io.sicherungsfehler;
    if (befehl === 'archiviere_beschaedigte_datei') {
      io.dateien.set(`${args.relativerPfad}.beschaedigt`, args.erwarteterInhalt ?? '');
      io.dateien.delete(args.relativerPfad);
      return { status: 'archiviert', sicherungspfad: `${args.relativerPfad}.beschaedigt` };
    }
    if (befehl === 'sichere_abweichende_version') {
      io.dateien.set(`${args.relativerPfad}.version`, io.dateien.get(args.relativerPfad) ?? '');
      return `${args.relativerPfad}.version`;
    }
    throw new Error(befehl);
  },
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: vi.fn(async (_ziel: string, ereignis: string) => void io.ereignisse.push(ereignis)),
}));
const banner = vi.hoisted(() => vi.fn());
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeBanner: banner,
  meldeDateibefund: banner,
}));

import {
  bereinigeAusgewaehlteGesetzeNachLoeschung,
  entferneAusgewaehltesGesetz,
  hinzufuegenAusgewaehltesGesetz,
  importiereAusgewaehlteGesetze,
  leseAusgewaehlteGesetzeFuerExport,
  uebernehmeAusgewaehlteGesetzeImport,
  ladeAusgewaehlteGesetze,
} from './ausgewaehlteGesetzeSpeicher';

const DATEI = 'ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml';
const KURZBEFEHLE = 'einstellungen/gesetzeskurzbefehle.xml';
const bgb = { kurztitel: 'BGB', normgeber: 'de-bund' };
const gg = { kurztitel: 'GG', normgeber: 'de-bund' };

function datei(...eintraege: string[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><ausgewaehlteGesetze version="1"><infos><verarbeitungszeit>2026-11-28T10:00:00Z</verarbeitungszeit></infos><inhalt>${eintraege.join('')}</inhalt></ausgewaehlteGesetze>`;
}

beforeEach(() => {
  io.dateien.clear();
  io.schreibfehler = null;
  io.schreibfehlerPfad = undefined;
  io.sicherungsfehler = null;
  io.vorLesen = async () => {};
  io.ereignisse = [];
  banner.mockClear();
});

describe('Dateiformat und Rundlauf', () => {
  it('schreibt genau das vereinbarte Format unter dem vereinbarten Pfad', async () => {
    expect(await hinzufuegenAusgewaehltesGesetz(gg)).toBe(true);
    expect(await hinzufuegenAusgewaehltesGesetz(bgb)).toBe(true);
    expect([...io.dateien.keys()]).toEqual([DATEI]);
    const xml = io.dateien.get(DATEI) ?? '';
    pruefeXmlWohlgeformtheit(xml);
    expect(xml).toMatch(
      /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<ausgewaehlteGesetze version="1">\n {4}<infos>\n {8}<verarbeitungszeit>\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ<\/verarbeitungszeit>\n {4}<\/infos>\n {4}<inhalt>\n {8}<gesetz normgeber="de-bund">BGB<\/gesetz>\n {8}<gesetz normgeber="de-bund">GG<\/gesetz>\n {4}<\/inhalt>\n<\/ausgewaehlteGesetze>$/,
    );
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb, gg]);
  });

  it('erhält Referenzen aller unterstützten Normgeber und Sonderzeichen im Rundlauf', async () => {
    const gesetze = [
      { kurztitel: 'AEUV', normgeber: 'eu' },
      { kurztitel: 'EMRK', normgeber: 'europarat' },
      { kurztitel: 'LBO', normgeber: 'de-bw' },
      { kurztitel: `A&B <"'> &amp;`, normgeber: 'de-bund' },
    ];
    for (const g of gesetze) await hinzufuegenAusgewaehltesGesetz(g);
    pruefeXmlWohlgeformtheit(io.dateien.get(DATEI) ?? '');
    expect(await ladeAusgewaehlteGesetze()).toEqual([
      gesetze[3],
      gesetze[0],
      gesetze[1],
      gesetze[2],
    ]);
  });

  it('unterscheidet gleichnamige Gesetze verschiedener Normgeber und sortiert nach Normgeber', async () => {
    await hinzufuegenAusgewaehltesGesetz({ kurztitel: 'BGB', normgeber: 'de-bw' });
    await hinzufuegenAusgewaehltesGesetz(bgb);
    expect(await ladeAusgewaehlteGesetze()).toEqual([
      bgb,
      { kurztitel: 'BGB', normgeber: 'de-bw' },
    ]);
  });

  it('liefert ohne Datei einen leeren Bestand und bleibt nach „Neustart“ (erneutem Laden) gleich', async () => {
    expect(await ladeAusgewaehlteGesetze()).toEqual([]);
    await hinzufuegenAusgewaehltesGesetz(bgb);
    const xml = io.dateien.get(DATEI);
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb]);
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb]);
    expect(io.dateien.get(DATEI)).toBe(xml);
  });

  it('lässt die Desktop-Kurzbefehlsdatei unverändert', async () => {
    io.dateien.set(KURZBEFEHLE, '<gesetzeskurzbefehle version="1"/>');
    await hinzufuegenAusgewaehltesGesetz(bgb);
    await entferneAusgewaehltesGesetz(bgb);
    expect(io.dateien.get(KURZBEFEHLE)).toBe('<gesetzeskurzbefehle version="1"/>');
  });
});

describe('Identität und Idempotenz', () => {
  it('legt keine Duplikate an (Kurztitel ohne Schreibweise, Normgeber exakt)', async () => {
    expect(await hinzufuegenAusgewaehltesGesetz(bgb)).toBe(true);
    const xml = io.dateien.get(DATEI);
    expect(await hinzufuegenAusgewaehltesGesetz({ kurztitel: 'bgb', normgeber: 'de-bund' })).toBe(
      false,
    );
    expect(io.dateien.get(DATEI)).toBe(xml);
    expect(io.ereignisse).toEqual(['ausgewaehlte-gesetze-geaendert']);
  });

  it('übernimmt doppelte Einträge einer bestehenden Datei einmal', async () => {
    io.dateien.set(
      DATEI,
      datei('<gesetz normgeber="de-bund">BGB</gesetz>', '<gesetz normgeber="de-bund">bgb</gesetz>'),
    );
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb]);
  });

  it('entfernt gezielt, idempotent und löscht die Datei beim letzten Eintrag', async () => {
    await hinzufuegenAusgewaehltesGesetz(bgb);
    await hinzufuegenAusgewaehltesGesetz(gg);
    expect(await entferneAusgewaehltesGesetz({ kurztitel: 'Bgb', normgeber: 'de-bund' })).toBe(
      true,
    );
    expect(await ladeAusgewaehlteGesetze()).toEqual([gg]);
    io.ereignisse = [];
    expect(await entferneAusgewaehltesGesetz(bgb)).toBe(false);
    expect(io.ereignisse).toEqual([]);
    expect(await entferneAusgewaehltesGesetz(gg)).toBe(true);
    expect(io.dateien.has(DATEI)).toBe(false);
    // Fehlender Eintrag wird beim Entfernen nie angelegt.
    expect(await entferneAusgewaehltesGesetz(gg)).toBe(false);
    expect(io.dateien.has(DATEI)).toBe(false);
  });

  it('erhält gleichzeitig gestartete Änderungen unter der Sperre', async () => {
    await hinzufuegenAusgewaehltesGesetz(bgb);
    io.vorLesen = () => new Promise((r) => setTimeout(r, 5));
    await Promise.all([
      entferneAusgewaehltesGesetz(bgb),
      hinzufuegenAusgewaehltesGesetz(gg),
      entferneAusgewaehltesGesetz(bgb),
      hinzufuegenAusgewaehltesGesetz(gg),
    ]);
    expect(await ladeAusgewaehlteGesetze()).toEqual([gg]);
  });
});

describe('Bestehende Verträge für Version, Beschädigung, Sicherung und Schreibfehler', () => {
  it('entfernt fehlende oder ungültige Referenzen nach Vollsicherung und meldet die Änderung', async () => {
    const xml = datei(
      '<gesetz normgeber="de-bund">BGB</gesetz>',
      '<gesetz>OhneNormgeber</gesetz>',
      '<gesetz normgeber="Bund">Alt</gesetz>', // normgeber-negativ: gezielte Ablehnung des alten Codeformats.
      '<gesetz normgeber="de-bund">  </gesetz>',
      '<neu><gesetz normgeber="de-bund">Verschachtelt</gesetz></neu>',
    );
    io.dateien.set(DATEI, xml);
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb]);
    expect([...io.dateien.values()]).toContain(xml);
    expect(io.dateien.get(DATEI)).not.toBe(xml);
    expect(io.dateien.get(DATEI)).toContain('<neu>');
    expect(io.ereignisse).toContain('ausgewaehlte-gesetze-geaendert');
  });

  it('sichert eine beschädigte Datei und liefert einen leeren Bestand', async () => {
    io.dateien.set(DATEI, '<ausgewaehlteGesetze><inhalt>');
    expect(await ladeAusgewaehlteGesetze()).toEqual([]);
    expect(io.dateien.get(`${DATEI}.beschaedigt`)).toBe('<ausgewaehlteGesetze><inhalt>');
    expect(io.dateien.has(DATEI)).toBe(false);
  });

  it('sichert eine abweichende Schemaversion vor dem Überschreiben', async () => {
    const xml = datei('<gesetz normgeber="de-bund">BGB</gesetz>').replace(
      'version="1"',
      'version="2"',
    );
    io.dateien.set(DATEI, xml);
    expect(await hinzufuegenAusgewaehltesGesetz(gg)).toBe(true);
    expect(io.dateien.get(`${DATEI}.version`)).toBe(xml);
    expect(io.dateien.get(DATEI)).toContain('<ausgewaehlteGesetze version="1">');
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb, gg]);
  });

  it('sichert eine abweichende Schemaversion auch vor dem Leerlöschen', async () => {
    const xml = datei('<gesetz normgeber="de-bund">BGB</gesetz>').replace(
      'version="1"',
      'version="2"',
    );
    io.dateien.set(DATEI, xml);
    expect(await entferneAusgewaehltesGesetz(bgb)).toBe(true);
    expect(io.dateien.get(`${DATEI}.version`)).toBe(xml);
    expect(io.dateien.has(DATEI)).toBe(false);
  });

  it('ändert bei Sicherungsfehler nichts und reicht den Fehler durch', async () => {
    const xml = datei('<gesetz normgeber="de-bund">BGB</gesetz>').replace(
      'version="1"',
      'version="2"',
    );
    io.dateien.set(DATEI, xml);
    io.sicherungsfehler = new Error('Sicherung fehlgeschlagen');
    await expect(hinzufuegenAusgewaehltesGesetz(gg)).rejects.toThrow('Sicherung fehlgeschlagen');
    expect(io.dateien.get(DATEI)).toBe(xml);
    expect(io.ereignisse).toEqual([]);
  });

  it('reicht Schreibfehler durch und erhält den bestätigten Bestand ohne Änderungsmeldung', async () => {
    await hinzufuegenAusgewaehltesGesetz(bgb);
    const xml = io.dateien.get(DATEI);
    io.ereignisse = [];
    io.schreibfehler = new Error('Datenträger voll');
    await expect(hinzufuegenAusgewaehltesGesetz(gg)).rejects.toThrow('Datenträger voll');
    await expect(entferneAusgewaehltesGesetz(bgb)).rejects.toThrow('Datenträger voll');
    expect(io.dateien.get(DATEI)).toBe(xml);
    expect(io.ereignisse).toEqual([]);
  });

  it('wertet einen Fehler der Änderungsmeldung nicht als fehlgeschlagene Speicherung', async () => {
    const { emitTo } = await import('@tauri-apps/api/event');
    vi.mocked(emitTo).mockRejectedValueOnce(new Error('kein Fenster'));
    expect(await hinzufuegenAusgewaehltesGesetz(bgb)).toBe(true);
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb]);
  });
});

describe('Bereinigung nach bestätigter Gesetzeslöschung', () => {
  it('entfernt das gelöschte Gesetz und lässt die übrigen bestehen', async () => {
    await hinzufuegenAusgewaehltesGesetz(bgb);
    await hinzufuegenAusgewaehltesGesetz(gg);
    expect(await bereinigeAusgewaehlteGesetzeNachLoeschung(bgb)).toBe(true);
    expect(await ladeAusgewaehlteGesetze()).toEqual([gg]);
    // Nicht ausgewähltes Gesetz: nichts zu tun, kein Fehler.
    expect(await bereinigeAusgewaehlteGesetzeNachLoeschung(bgb)).toBe(true);
    expect(banner).not.toHaveBeenCalled();
  });

  it('meldet einen Fehler sichtbar, ohne zu werfen, und belässt den Bestand', async () => {
    await hinzufuegenAusgewaehltesGesetz(bgb);
    const xml = io.dateien.get(DATEI);
    io.schreibfehler = new Error('Datenträger voll');
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await bereinigeAusgewaehlteGesetzeNachLoeschung(bgb)).toBe(false);
    konsole.mockRestore();
    expect(io.dateien.get(DATEI)).toBe(xml);
    expect(banner).toHaveBeenCalledWith(
      expect.objectContaining({
        typ: 'fehler',
        text: expect.stringContaining('Das Gesetz wurde gelöscht.'),
      }),
    );
  });
});

describe('Datei-Import der Ausgewählten Gesetze', () => {
  const bund = '<gesetz normgeber="de-bund">BGB</gesetz>';
  const land = '<gesetz normgeber="de-bw">BGB</gesetz>';
  const abweichend = '<gesetz normgeber="de-bund">GG</gesetz>';

  it('übernimmt einen neuen Bestand, exportiert roh und ignoriert Reihenfolge, Duplikate und Metadaten', async () => {
    const eingang = datei(bund, land, bund.replace('BGB', 'bgb'));
    expect(await importiereAusgewaehlteGesetze(eingang)).toBe('neu');
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb, { ...bgb, normgeber: 'de-bw' }]);
    expect(io.ereignisse).toEqual(['ausgewaehlte-gesetze-geaendert']);
    const gespeichert = io.dateien.get(DATEI);
    expect(await leseAusgewaehlteGesetzeFuerExport()).toEqual([
      { name: 'ausgewaehlte-gesetze.xml', inhalt: gespeichert },
    ]);
    const mitErweiterungen = datei(land, bund).replace(
      /<infos>.*<\/infos>/,
      '<infos><erweiterung>Metadaten</erweiterung></infos>',
    );
    expect(await importiereAusgewaehlteGesetze(mitErweiterungen)).toBe('unveraendert');
    expect(io.dateien.get(DATEI)).toBe(gespeichert);
    expect(io.ereignisse).toHaveLength(1);
  });

  it.each([
    datei(bund, '<gesetz>BGB</gesetz>'),
    datei(bund, '<gesetz normgeber="de-bw"><titel>GG</titel></gesetz>'),
    datei(bund, '<gesetz normgeber="de-bw"> </gesetz>'),
    datei(bund).replace('version="1"><infos>', 'version="2"><infos>'),
    datei(bund).replace('<infos>', '<infos/><infos>'),
    datei(bund).replace('<inhalt>', '<inhalt>unerwartet'),
    datei(bund).replace('2026-11-28', '2026-02-29'),
    datei(bund).replace('</inhalt>', ''),
  ])('lässt bei ungültigem XML den gesamten Bestand unberührt', async (eingang) => {
    const bisher = datei(abweichend);
    io.dateien.set(DATEI, bisher);
    await expect(importiereAusgewaehlteGesetze(eingang)).rejects.toThrow('Datei ungültig');
    await expect(uebernehmeAusgewaehlteGesetzeImport(eingang, 'ersetzen')).rejects.toThrow(
      'Datei ungültig',
    );
    expect([...io.dateien]).toEqual([[DATEI, bisher]]);
    expect(io.ereignisse).toEqual([]);
  });

  it.each([
    ['ersetzen', [bgb, { ...bgb, normgeber: 'de-bw' }]],
    ['zusammenfuehren', [bgb, { ...bgb, normgeber: 'de-bw' }, gg]],
  ] as const)('sichert den Altbestand und aktualisiert nach %s', async (aktion, erwartet) => {
    const bisher = datei(abweichend, bund);
    io.dateien.set(DATEI, bisher);
    const eingang = datei(land, bund, land);
    expect(await importiereAusgewaehlteGesetze(eingang)).toBe('konflikt');
    expect([...io.dateien]).toEqual([[DATEI, bisher]]);
    expect(io.ereignisse).toEqual([]);
    expect(await uebernehmeAusgewaehlteGesetzeImport(eingang, aktion)).toBe(true);
    expect(io.dateien.get(DATEI + '.bak')).toBe(bisher);
    expect(await ladeAusgewaehlteGesetze()).toEqual(erwartet);
    expect(io.ereignisse).toEqual(['ausgewaehlte-gesetze-geaendert']);
  });

  it.each([DATEI, DATEI + '.bak'])(
    'behält bei Schreibfehler in %s den Bestand und meldet keine Änderung',
    async (pfad) => {
      const bisher = datei(abweichend);
      io.dateien.set(DATEI, bisher);
      io.schreibfehlerPfad = pfad;
      io.schreibfehler = Error('Schreiben fehlgeschlagen');
      await expect(uebernehmeAusgewaehlteGesetzeImport(datei(bund), 'ersetzen')).rejects.toThrow(
        'Schreiben fehlgeschlagen',
      );
      expect(io.dateien.get(DATEI)).toBe(bisher);
      expect(io.dateien.get(DATEI + '.bak')).toBe(pfad === DATEI ? bisher : undefined);
      expect(io.ereignisse).toEqual([]);
    },
  );

  it('überschreibt bei zwei gleichzeitigen Erstimporten keinen inzwischen entstandenen Bestand', async () => {
    const ersterImport = importiereAusgewaehlteGesetze(datei(bund));
    const zweiterImport = importiereAusgewaehlteGesetze(datei(land));
    expect(await Promise.all([ersterImport, zweiterImport])).toEqual(['neu', 'konflikt']);
    expect(await ladeAusgewaehlteGesetze()).toEqual([bgb]);
    expect(io.ereignisse).toEqual(['ausgewaehlte-gesetze-geaendert']);
  });
});
