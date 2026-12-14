// Prüft echte getrennte Fenster-Modulzustände gegen denselben Dateibestand.
// Nur Dateisystem, native Sperre und Tauri-Ereignisbus werden ersetzt;
// Bestandsladen, Titelergänzung, Speicherabschluss und Importentscheidungen bleiben real.

import type { Datenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { gesetzDateistempelAttrappe } from '@/test/plattform/dateiAttrappen';
import { strToU8, zipSync } from 'fflate';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

const umgebung = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  ressourcen: new Map<string, string>(),
  ereignisse: [] as { name: string; payload: string[] }[],
  lesen: vi.fn(),
  ordnerLesen: vi.fn(),
  emit: vi.fn(),
  sperren: new Set<string>(),
  vorSperre: undefined as (() => Promise<void>) | undefined,
  nativeAufrufe: [] as string[],
  titelFehler: 0,
  vorSchreiben: vi.fn<(pfad: string) => void>(),
  metadatenSchreiben: vi.fn(),
}));

vi.mock('@/lib/persistenz/kern/kern.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/persistenz/kern/kern.index')>()),
  sichereBeiUngueltigemInhalt: async (
    pfad: string,
    inhalt: string,
    gueltig: (inhalt: string) => boolean,
  ) => {
    if (!inhalt.trim()) return { status: 'leer' };
    if (gueltig(inhalt)) return { status: 'gueltig', inhalt };
    umgebung.dateien.delete(pfad);
    return { status: 'archiviert', sicherungspfad: `${pfad}.sicherung` };
  },
}));
vi.mock('@/lib/persistenz/kern/dateizugriff/dateizugriff.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  sicherstelleOrdner: async () => {},
  appDatenLesen: async (pfad: string) => {
    umgebung.lesen(pfad);
    if (pfad.startsWith('nichtamtliche-titel/') && umgebung.titelFehler > 0) {
      umgebung.titelFehler--;
      throw new Error('Titelzugriff');
    }
    const inhalt = umgebung.dateien.get(pfad);
    if (inhalt === undefined) throw new Error('Fehlt');
    return inhalt;
  },
  appDatenLesenOderNull: async (pfad: string) => umgebung.dateien.get(pfad) ?? null,
  appDatenExistiert: async (pfad: string) => umgebung.dateien.has(pfad),
  appDatenOrdnerLesen: async (ordner: string) => {
    umgebung.ordnerLesen(ordner);
    return [...umgebung.dateien.keys()]
      .filter((p) => p.startsWith(`${ordner}/`))
      .map((p) => ({ name: p.slice(ordner.length + 1) }));
  },
  appDatenGesetzesmetadatenAktualisieren: async (
    pfad: string,
    inhalt: string,
    _token: string,
    erwartet: string,
  ) => {
    umgebung.metadatenSchreiben(pfad, erwartet);
    if (umgebung.dateien.get(pfad) !== erwartet) throw new Error('Bestand geändert');
    umgebung.dateien.set(pfad, inhalt);
  },
  appDatenSchreiben: async (pfad: string, inhalt: string) => {
    umgebung.vorSchreiben(pfad);
    umgebung.dateien.set(pfad, inhalt);
  },
  appDatenLoeschen: async (pfad: string) => {
    umgebung.dateien.delete(pfad);
  },
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: async (_ziel: string, name: string, payload: string[] = []) => {
    await umgebung.emit(name);
    umgebung.ereignisse.push({ name, payload });
  },
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (
    befehl: string,
    args?: { gesetzesreferenzSchluessel: string; vorgangskennung?: string },
  ) => {
    umgebung.nativeAufrufe.push(befehl);
    if (befehl === 'gesetz_dateistempel_lesen') return gesetzDateistempelAttrappe(umgebung.dateien);
    if (befehl === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') {
      const davor = umgebung.vorSperre;
      umgebung.vorSperre = undefined;
      await davor?.();
      if (umgebung.sperren.has(args!.gesetzesreferenzSchluessel)) return false;
      umgebung.sperren.add(args!.gesetzesreferenzSchluessel);
      return true;
    }
    if (befehl === 'gesetz_vorgangs_sperre_freigeben')
      umgebung.sperren.delete(args!.gesetzesreferenzSchluessel);
    if (befehl === 'import_aktualisierung_starten') return args?.vorgangskennung;
  },
}));
vi.mock('@tauri-apps/api/path', () => ({ resolveResource: async (pfad: string) => pfad }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: async (pfad: string) => {
    const inhalt = umgebung.ressourcen.get(pfad);
    if (inhalt === undefined) throw new Error('Keine Ressource');
    return inhalt;
  },
}));
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeBanner: vi.fn(),
}));
const internet = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: internet }));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', () => ({
  sucheImImportindex: async () => ({ kurztitel: 'BGB', abrufkennung: 'bgb' }),
  ImportindexFormatFehler: class extends Error {},
  leseReferenzVerzeichnis: async () => ({ eintraege: [], fehler: [] }),
}));

function xml(zeit: string, normgeber = 'de-bund', letzteNeuerung?: string): string {
  return `<gesetz><infos><langtitel>Testgesetz</langtitel><kurztitel>BGB</kurztitel><normgeber>${normgeber}</normgeber><quellabrufzeit>${zeit}T00:00:00Z</quellabrufzeit>${letzteNeuerung ? `<letzteNeuerung>${letzteNeuerung}T00:00:00Z</letzteNeuerung>` : ''}</infos><inhalt><norm><bezeichnung>§ 1</bezeichnung><absatz>Text</absatz></norm></inhalt></gesetz>`;
}
function titel(text: string): string {
  return `<nichtamtlicheTitel><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt><norm><bezeichnung>§ 1</bezeichnung><titel>${text}</titel></norm></inhalt></nichtamtlicheTitel>`;
}
const pruefEmpfaenger = { vormerken: async () => 'pruefvorgang', abschliessen: async () => {} };
async function fenster() {
  vi.resetModules();
  const kern = await import('@/lib/persistenz/kern/kern.index');
  kern.registrierePruefpflichtigeAenderung(pruefEmpfaenger);
  const speicher = await import('@/test/tabs/gesetzSpeicherTestzugang');
  const sammel = await import('@/test/tabs/gesetzSammelladen');
  const gesetzesimport = await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  const abschluss = await import('@/lib/import/intern/importabschluss/importabschluss.index');
  const dateiImport = await import('@/lib/import-export/import-export.index');
  const { gleicheGesetzMitDatenbankAb } = await import('../aktualisierung/gesetzDatenbankabgleich');
  return {
    speicher: { ...speicher, ...sammel },
    gesetzesimport,
    abschluss,
    dateiImport,
    gleicheGesetzMitDatenbankAb,
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  internet.mockReset();
  umgebung.dateien.clear();
  umgebung.dateien.set(
    'cache/suchverzeichnis.json',
    JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
  );
  umgebung.ressourcen.clear();
  umgebung.ereignisse.length = 0;
  umgebung.nativeAufrufe.length = 0;
  umgebung.sperren.clear();
  umgebung.vorSperre = undefined;
  umgebung.titelFehler = 0;
  umgebung.vorSchreiben.mockReset();
  umgebung.emit.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Bestandsfrische unter der Gesetz-Sperre', () => {
  it('erkennt fremdes Speichern nach Sperrfreigabe vor ausstehendem Batch-Broadcast', async () => {
    const a = await fenster();
    const b = await fenster();
    expect(a.speicher.ladeAlleGesetze).not.toBe(b.speicher.ladeAlleGesetze);
    expect(await b.speicher.ladeAlleGesetze()).toEqual([]);
    umgebung.vorSperre = async () => {
      umgebung.sperren.add('["de-bund","bgb"]');
      await a.speicher.speichereGesetz(
        { kurztitel: 'BGB', normgeber: 'de-bund' },
        xml('2026-09-30'),
      );
      umgebung.sperren.delete('["de-bund","bgb"]');
      expect(umgebung.ereignisse.some((e) => e.name === 'gesetze-geaendert')).toBe(false);
      expect(a.speicher.istSpeicherBatchRuhig()).toBe(false);
      expect((await b.speicher.ladeAlleGesetze()).map((g) => g.kurztitel)).toEqual(['BGB']);
    };
    const ergebnis = await b.gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
    expect(ergebnis.fehlgeschlagene[0]?.fehler.grund).toBe('bereitsVorhanden');
    expect(internet).not.toHaveBeenCalled();
    expect(umgebung.sperren.size).toBe(0);
    expect(umgebung.nativeAufrufe).toContain('gesetz_vorgangs_sperre_freigeben');
  });

  it.each(['letzteNeuerung', 'quellabrufzeit'] as const)(
    'kanonischer Import schützt neueren fremden Bestand anhand %s',
    async (feld) => {
      const alt = xml('2026-01-01', 'eu', feld === 'letzteNeuerung' ? '2026-01-01' : undefined);
      const neu = xml('2026-03-01', 'eu', feld === 'letzteNeuerung' ? '2026-03-01' : undefined);
      const dazwischen = xml(
        '2026-02-01',
        'eu',
        feld === 'letzteNeuerung' ? '2026-02-01' : undefined,
      );
      umgebung.dateien.set('gesetze/BGB_eu.xml', alt);
      const a = await fenster();
      const b = await fenster();
      await b.speicher.ladeAlleGesetze();
      await a.speicher.speichereGesetz({ kurztitel: 'BGB', normgeber: 'eu' }, neu, {
        inhaltGeaendert: false,
        erwartetesXML: alt,
      });
      expect((await b.speicher.ladeAlleGesetze())[0]!.quellabrufzeit).toEqual(
        new Date('2026-03-01'),
      );
      expect((await b.abschluss.importiereGesetzesXML(dazwischen)).art).toBe('fehler');
      expect(umgebung.dateien.get('gesetze/BGB_eu.xml')).toBe(neu);
    },
  );
});

const bgbPfad = 'gesetze/BGB_de-bund.xml';
const bgbReferenz = { kurztitel: 'BGB', normgeber: 'de-bund' } as const;
const bgbQuelle =
  '<dokumente doknr="G"><norm doknr="G"><metadaten><jurabk>BGB</jurabk><langue>Testgesetz</langue></metadaten></norm><norm doknr="N"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Ein Satz.</P></Content></text></textdaten></norm></dokumente>';

function bgbDownload(quelle = bgbQuelle) {
  return {
    ok: true,
    arrayBuffer: async () => zipSync({ 'gesetz.xml': strToU8(quelle) }).buffer,
  };
}

it('bestätigt den Abrufbeginn trotz späterer Verarbeitung und behält bei gleicher Fassung die letzte Neuerung', async () => {
  const { gesetzesimport } = await fenster();
  const ersterAbruf = new Date('2026-11-30T12:00:00Z');
  const zweiterAbruf = new Date('2026-12-01T12:00:00Z');
  vi.setSystemTime(ersterAbruf);
  internet.mockImplementation(async () => {
    vi.setSystemTime(new Date('2026-12-01T13:00:00Z'));
    return bgbDownload();
  });
  const importiert = await gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
  expect(importiert.erfolgreiche[0]).toMatchObject({
    quellabrufzeit: ersterAbruf,
    letzteNeuerung: ersterAbruf,
    importweg: 'direkt',
  });
  vi.setSystemTime(zweiterAbruf);
  const vorher = importiert.erfolgreiche[0];
  assert(vorher);
  const geprueft = await gesetzesimport.aktualisiereGesetz(vorher);
  expect(geprueft).toMatchObject({
    art: 'erfolg',
    kategorie: 'unveraendert',
    gesetz: { quellabrufzeit: zweiterAbruf, letzteNeuerung: ersterAbruf, importweg: 'direkt' },
  });
});

it('bestätigt eine auf derselben XML-Zeile ergänzte letzte Neuerung auch beim nächsten Abruf', async () => {
  const { gesetzesimport } = await fenster();
  vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
  internet.mockImplementation(async () => bgbDownload());
  const importiert = await gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
  const vorher = importiert.erfolgreiche[0];
  const xml = umgebung.dateien.get(bgbPfad);
  assert(vorher && xml);
  const ohneN = xml
    .replace(/<letzteNeuerung>[^<]*<\/letzteNeuerung>|<importweg>[^<]*<\/importweg>/g, '')
    .replace(/(<quellabrufzeit>[^<]*<\/quellabrufzeit>)/, '\n    $1');
  expect(ohneN).not.toContain('<letzteNeuerung>');
  umgebung.dateien.set(bgbPfad, ohneN);
  const ersterAbruf = new Date('2026-12-01T12:00:00Z');
  const zweiterAbruf = new Date('2026-12-02T12:00:00Z');
  vi.setSystemTime(ersterAbruf);
  expect(await gesetzesimport.aktualisiereGesetz(vorher)).toMatchObject({
    art: 'erfolg',
    kategorie: 'unveraendert',
    gesetz: { quellabrufzeit: ersterAbruf, letzteNeuerung: ersterAbruf },
  });
  vi.setSystemTime(zweiterAbruf);
  expect(await gesetzesimport.aktualisiereGesetz(vorher)).toMatchObject({
    art: 'erfolg',
    kategorie: 'unveraendert',
    gesetz: { quellabrufzeit: zweiterAbruf, letzteNeuerung: ersterAbruf },
  });
});

it('liefert nach unverändertem Direktabruf die erst unter der Sperre gelesene Fassung', async () => {
  const { gesetzesimport } = await fenster();
  internet.mockImplementation(async () => bgbDownload());
  const importiert = await gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
  const alterBestand = importiert.erfolgreiche[0];
  const altesXML = umgebung.dateien.get(bgbPfad);
  assert(alterBestand && altesXML);
  const neuerText = 'Anderer Text.';
  const neuesXML = altesXML.replace('Ein Satz.', neuerText);
  expect(neuesXML).not.toBe(altesXML);
  umgebung.vorSperre = async () => {
    umgebung.dateien.set(bgbPfad, neuesXML);
  };
  internet.mockImplementation(async () => bgbDownload(bgbQuelle.replace('Ein Satz.', neuerText)));
  const ergebnis = await gesetzesimport.aktualisiereGesetz(alterBestand);
  expect(ergebnis).toMatchObject({ art: 'erfolg', kategorie: 'unveraendert' });
  assert(ergebnis.art === 'erfolg');
  expect(JSON.stringify(ergebnis.gesetz.elemente)).toContain(neuerText);
  expect(JSON.stringify(ergebnis.gesetz.elemente)).not.toContain('Ein Satz.');
});

it('ergibt bei inhaltsgleicher Quelldatei ohne Zeitstempel „unverändert“ und behält Q und N', async () => {
  const { gesetzesimport } = await fenster();
  internet.mockImplementation(async () => bgbDownload());
  await gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
  const xmlMitZeiten = umgebung.dateien.get(bgbPfad);
  assert(xmlMitZeiten);
  const ohneZeiten = xmlMitZeiten.replace(
    /<quellabrufzeit>[^<]*<\/quellabrufzeit>|<letzteNeuerung>[^<]*<\/letzteNeuerung>/g,
    '',
  );
  expect(ohneZeiten).not.toBe(xmlMitZeiten);
  const ergebnis = await gesetzesimport.mitGesetzDateiImport((importiere) =>
    importiere('kanonisch-xml', ohneZeiten, { nachbereitungBeiImport: 'aus' }),
  );
  expect(ergebnis).toMatchObject({ art: 'unveraendert', kurztitel: 'BGB' });
  expect(umgebung.dateien.get(bgbPfad)).toBe(xmlMitZeiten);
  expect(umgebung.sperren.size).toBe(0);
});

it.each([
  ['nur N', (xml: string) => xml.replace(/<quellabrufzeit>[^<]*<\/quellabrufzeit>/, '')],
  [
    'leerem Zeitstempelelement',
    (xml: string) =>
      xml
        .replace(/<letzteNeuerung>[^<]*<\/letzteNeuerung>/, '')
        .replace(/<quellabrufzeit>[^<]*<\/quellabrufzeit>/, '<quellabrufzeit></quellabrufzeit>'),
  ],
  [
    'ungültigem Zeitstempelelement',
    (xml: string) =>
      xml
        .replace(/<letzteNeuerung>[^<]*<\/letzteNeuerung>/, '')
        .replace(
          /<quellabrufzeit>[^<]*<\/quellabrufzeit>/,
          '<quellabrufzeit>kein Datum</quellabrufzeit>',
        ),
  ],
] as const)(
  'überspringt ein Gesetz mit %s in der Sammelaktualisierung nicht',
  async (_fall, bearbeite) => {
    const { gesetzesimport } = await fenster();
    internet.mockImplementation(async () => bgbDownload());
    const importiert = await gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
    const vorher = importiert.erfolgreiche[0];
    const xml = umgebung.dateien.get(bgbPfad);
    assert(vorher && xml);
    const bearbeitet = bearbeite(xml);
    expect(bearbeitet).not.toBe(xml);
    umgebung.dateien.set(bgbPfad, bearbeitet);
    internet.mockClear();
    const sammel = await gesetzesimport.aktualisiereGesetze([vorher]);
    expect(sammel.uebersprungeneReferenzen).toEqual([]);
    expect(internet).toHaveBeenCalled();
    expect(umgebung.dateien.get(bgbPfad)).toMatch(/<quellabrufzeit>\d{4}-/);
  },
);

it('übernimmt den Schutz bei abweichender Quelldatei erst nach Konfliktentscheidung und prüft den aktuellen Schutz unter der Sperre', async () => {
  const a = await fenster();
  const b = await fenster();
  internet.mockImplementation(async () => bgbDownload());
  const importiert = await a.gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
  const vorher = importiert.erfolgreiche[0];
  assert(vorher);
  const xmlMitZeiten = umgebung.dateien.get(bgbPfad);
  assert(xmlMitZeiten);
  const ohneZeiten = xmlMitZeiten
    .replace(/<quellabrufzeit>[^<]*<\/quellabrufzeit>|<letzteNeuerung>[^<]*<\/letzteNeuerung>/g, '')
    .replace('Ein Satz.', 'Ein Text.');
  expect(ohneZeiten).toContain('Ein Text.');
  const konflikt = await a.gesetzesimport.mitGesetzDateiImport((importiere) =>
    importiere('kanonisch-xml', ohneZeiten, { nachbereitungBeiImport: 'aus' }),
  );
  if (konflikt.art !== 'konflikt')
    throw new Error('Der Schutzwechsel erfordert eine Entscheidung.');
  expect(umgebung.dateien.get(bgbPfad)).toBe(xmlMitZeiten);
  const gespeicherteMarkierung =
    '<markierungen version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt><kommentar><bezeichnung>§ 1</bezeichnung><elementstand><textlaenge>9</textlaenge></elementstand><kommentartext>Kommentar</kommentartext></kommentar></inhalt></markierungen>';
  const markierungPfad = 'markierungen/BGB_de-bund.xml';
  umgebung.dateien.set(markierungPfad, gespeicherteMarkierung);
  umgebung.vorSperre = async () => {
    const ergebnis = await a.dateiImport.loeseImportKonflikt(
      { ...konflikt, art: 'gesetz' },
      'ersetzen',
    );
    expect(ergebnis.aktion).toBe('ersetzt');
  };
  internet.mockClear();
  const sammel = await b.gesetzesimport.aktualisiereGesetze([vorher]);
  expect(sammel.uebersprungeneReferenzen).toEqual([bgbReferenz]);
  expect(internet).not.toHaveBeenCalled();
  expect(umgebung.dateien.get(bgbPfad)).toBe(ohneZeiten);
  expect(umgebung.dateien.get(markierungPfad)).toBe(gespeicherteMarkierung);

  internet.mockRejectedValueOnce(new Error('Quelle nicht erreichbar'));
  expect(await b.gesetzesimport.aktualisiereGesetz(vorher)).toMatchObject({ art: 'fehler' });
  expect(umgebung.dateien.get(bgbPfad)).toBe(ohneZeiten);

  internet.mockImplementation(async () => bgbDownload(bgbQuelle.replace('Ein Satz.', 'Ein Text.')));
  const einzeln = await b.gesetzesimport.aktualisiereGesetz(vorher);
  expect(einzeln).toMatchObject({
    art: 'erfolg',
    kategorie: 'unveraendert',
    gesetz: { quellabrufzeitVorhanden: true, letzteNeuerungVorhanden: true },
  });
  expect(umgebung.dateien.get(bgbPfad)).toContain('<letzteNeuerung>');
  expect(umgebung.sperren.size).toBe(0);
});

it('hält die Gesetzesvorgangssperre vom Direktabruf bis nach der Speicherung', async () => {
  const a = await fenster();
  const b = await fenster();
  internet.mockImplementation(async () => bgbDownload());
  const importiert = await a.gesetzesimport.importiereGesetze(['BGB'], 'de-bund');
  const vorher = importiert.erfolgreiche[0];
  assert(vorher);
  const alt = umgebung.dateien.get(bgbPfad);
  assert(alt);
  let beendeAbruf!: (download: ReturnType<typeof bgbDownload>) => void;
  internet.mockImplementationOnce(
    () =>
      new Promise<ReturnType<typeof bgbDownload>>((resolve) => {
        beendeAbruf = resolve;
      }),
  );
  const aktualisierung = a.gesetzesimport.aktualisiereGesetz(vorher);
  await vi.waitFor(() => expect(beendeAbruf).toBeDefined());
  const ergebnis = await b.gesetzesimport.mitGesetzDateiImport((importiere) =>
    importiere('kanonisch-xml', alt.replace('Ein Satz.', 'Anderer Inhalt.'), {
      nachbereitungBeiImport: 'aus',
    }),
  );
  expect(ergebnis).toMatchObject({ art: 'fehler', fehler: { grund: 'beschaeftigt' } });
  expect(umgebung.dateien.get(bgbPfad)).toBe(alt);
  beendeAbruf(bgbDownload());
  expect(await aktualisierung).toMatchObject({ art: 'erfolg', kategorie: 'unveraendert' });
  expect(umgebung.sperren.size).toBe(0);
});

describe('Fensterübergreifende Bestandsfrische ohne Cache-Ereignisse', () => {
  it('liest Prüfdatum-Refresh aus einem anderen Fenster ohne Inhalts-Broadcast', async () => {
    umgebung.dateien.set('gesetze/BGB_de-bund.xml', xml('2026-01-01'));
    const a = await fenster();
    const b = await fenster();
    await b.speicher.ladeAlleGesetze();
    await a.speicher.speichereGesetz(
      { kurztitel: 'BGB', normgeber: 'de-bund' },
      xml('2026-09-30'),
      { inhaltGeaendert: false, erwartetesXML: xml('2026-01-01') },
    );
    expect((await b.speicher.ladeAlleGesetze())[0]!.quellabrufzeit).toEqual(new Date('2026-09-30'));
    await vi.advanceTimersByTimeAsync(200);
    expect(umgebung.ereignisse).toEqual([{ name: 'gesetze-geaendert', payload: [] }]);
  });

  it('liest Titeländerung aus einem anderen Fenster ohne Anzeigenreload', async () => {
    umgebung.dateien.set('gesetze/BGB_de-bund.xml', xml('2026-01-01'));
    const a = await fenster();
    const b = await fenster();
    await b.speicher.ladeAlleGesetze();
    await a.speicher.ersetzeNichtamtlicheTitelDatei(
      (await a.speicher.ladeAlleGesetze())[0]!,
      titel('Neuer Titel'),
    );
    const gesetz = (await b.speicher.ladeAlleGesetze())[0]!;
    expect(gesetz.elemente.find((e) => e.typ === 'norm')?.data.titel).toBe('Neuer Titel');
    expect(umgebung.ereignisse).toEqual([]);
  });

  it('liest nach vorübergehendem Titelzugriffsfehler und nach Titelentfernung erneut', async () => {
    umgebung.dateien.set('gesetze/BGB_de-bund.xml', xml('2026-01-01'));
    const titelPfad = 'nichtamtliche-titel/BGB_de-bund-nichtamtliche-titel.xml';
    umgebung.dateien.set(titelPfad, titel('Titel'));
    umgebung.titelFehler = 1;
    const b = await fenster();
    await b.speicher.ladeAlleGesetze();
    const gesetz = (await b.speicher.ladeAlleGesetze())[0]!;
    expect(gesetz.elemente.find((e) => e.typ === 'norm')?.data.titel).toBe('Titel');
    umgebung.dateien.delete(titelPfad);
    const ohneTitel = (await b.speicher.ladeAlleGesetze())[0]!;
    expect(ohneTitel.elemente.find((e) => e.typ === 'norm')?.data.titel).toBeUndefined();
    expect(umgebung.ordnerLesen.mock.calls.filter(([ordner]) => ordner === 'gesetze')).toHaveLength(
      3,
    );
    expect(umgebung.ereignisse).toEqual([]);
  });

  it.each(['', '<kaputt/>'])(
    'lädt nach unbrauchbarem Titelinhalt %s später wieder gültige Titel',
    async (inhalt) => {
      umgebung.dateien.set('gesetze/BGB_de-bund.xml', xml('2026-01-01'));
      const titelPfad = 'nichtamtliche-titel/BGB_de-bund-nichtamtliche-titel.xml';
      umgebung.dateien.set(titelPfad, inhalt);
      const b = await fenster();
      await b.speicher.ladeAlleGesetze();
      umgebung.dateien.set(titelPfad, titel('Repariert'));
      const gesetz = (await b.speicher.ladeAlleGesetze())[0]!;
      expect(gesetz.elemente.find((e) => e.typ === 'norm')?.data.titel).toBe('Repariert');
      expect(
        umgebung.ordnerLesen.mock.calls.filter(([ordner]) => ordner === 'gesetze'),
      ).toHaveLength(2);
    },
  );

  it('wartet vor Fensterabschluss auf den bestehenden Inhalts-Broadcast', async () => {
    let freigeben!: () => void;
    umgebung.emit.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          freigeben = resolve;
        }),
    );
    const a = await fenster();
    await a.speicher.speichereGesetz({ kurztitel: 'BGB', normgeber: 'de-bund' }, xml('2026-09-30'));
    await vi.advanceTimersByTimeAsync(200);
    expect(umgebung.emit).toHaveBeenCalledWith('gesetze-geaendert');
    expect(a.speicher.istSpeicherBatchRuhig()).toBe(false);
    const geschlossen = vi.fn();
    const schliessen = a.speicher.warteAufSpeicherBatchAbschluss().then(geschlossen);
    await vi.advanceTimersByTimeAsync(40);
    expect(geschlossen).not.toHaveBeenCalled();
    freigeben();
    await vi.advanceTimersByTimeAsync(20);
    await schliessen;
    expect(a.speicher.istSpeicherBatchRuhig()).toBe(true);
    expect(umgebung.ereignisse.map((e) => e.name)).toEqual(['gesetze-geaendert']);
  });

  it('fehlgeschlagener Inhalts-Broadcast verhindert frisches Laden und Abschluss nicht', async () => {
    umgebung.emit.mockRejectedValueOnce(new Error('Zustellung'));
    const a = await fenster();
    const b = await fenster();
    await a.speicher.speichereGesetz({ kurztitel: 'BGB', normgeber: 'de-bund' }, xml('2026-09-30'));
    await vi.advanceTimersByTimeAsync(200);
    expect(a.speicher.istSpeicherBatchRuhig()).toBe(true);
    expect((await b.speicher.ladeAlleGesetze())[0]!.kurztitel).toBe('BGB');
  });
});

describe('EU-Bundle durch den Quellenimport und Speicherabschluss', () => {
  it.each(['', 'A_B'])(
    'weist den ungültigen Bundle-Normgeber %s vor dem Bestandszugriff zurück',
    async (normgeber) => {
      const { gesetzesimport } = await fenster();
      umgebung.ressourcen.set('resources/europa/bgb.xml', xml('2026-09-30', normgeber));
      const ergebnis = await gesetzesimport.importiereGesetze(
        [{ kurztitel: 'BGB', abrufkennung: 'bgb.xml' }],
        'eu',
      );
      expect(ergebnis.erfolgreiche).toEqual([]);
      expect(ergebnis.fehlgeschlagene).toMatchObject([{ fehler: { grund: 'format' } }]);
      expect(umgebung.ordnerLesen).not.toHaveBeenCalled();
      expect([...umgebung.dateien.keys()]).toEqual(['cache/suchverzeichnis.json']);
      expect(umgebung.sperren.size).toBe(0);
    },
  );

  it('neuere Version ohne Quellabrufzeit erreicht den Abschluss und bewahrt die Bestandsschreibweise', async () => {
    const alt = xml('2026-09-29', 'eu', '2026-09-29');
    const neu = xml('2026-09-30', 'eu', '2026-09-30').replace(
      /<quellabrufzeit>[^<]*<\/quellabrufzeit>/,
      '',
    );
    const { speicher, gesetzesimport } = await fenster();
    umgebung.dateien.set('gesetze/bgb_eu.xml', alt);
    await speicher.speichereGesetz({ kurztitel: 'BGB', normgeber: 'eu' }, alt);
    await speicher.speichereGesetz({ kurztitel: 'BGB', normgeber: 'de-bund' }, xml('2026-09-30'));
    await speicher.speichereGesetz(
      { kurztitel: 'BGB', normgeber: 'de-bw' },
      xml('2026-09-30', 'de-bw'),
    );
    umgebung.ressourcen.set('resources/europa/bgb.xml', neu);
    const ergebnis = await gesetzesimport.importiereGesetze(
      [{ kurztitel: 'bgb', abrufkennung: 'bgb.xml' }],
      'eu',
    );
    expect(ergebnis.fehlgeschlagene).toEqual([]);
    expect(
      ergebnis.erfolgreiche.map((g) => ({ kurztitel: g.kurztitel, normgeber: g.normgeber })),
    ).toEqual([{ kurztitel: 'bgb', normgeber: 'eu' }]);
    expect(await speicher.ladeGesetzesXML({ kurztitel: 'bgb', normgeber: 'eu' })).toBe(
      neu
        .replace('<normgeber>eu</normgeber>', '<normgeber>eu</normgeber>')
        .replace('<kurztitel>BGB</kurztitel>', '<kurztitel>bgb</kurztitel>'),
    );
    expect(await speicher.ladeGesetzesXML({ kurztitel: 'BGB', normgeber: 'de-bund' })).toBe(
      xml('2026-09-30'),
    );
    expect(await speicher.ladeGesetzesXML({ kurztitel: 'BGB', normgeber: 'de-bw' })).toBe(
      xml('2026-09-30', 'de-bw'),
    );
    expect(umgebung.sperren.size).toBe(0);
  });
  it.each(['2026-09-29', '2026-09-30'])(
    'ältere/gleiche Bundleversion %s wird ohne Schreiben abgelehnt',
    async (datum) => {
      const { speicher, gesetzesimport } = await fenster();
      const alt = xml('2026-09-30', 'eu');
      umgebung.dateien.set('gesetze/bgb_eu.xml', alt);
      await speicher.speichereGesetz({ kurztitel: 'BGB', normgeber: 'eu' }, alt);
      umgebung.ressourcen.set('resources/europa/bgb.xml', xml(datum, 'eu'));
      const ergebnis = await gesetzesimport.importiereGesetze(
        [{ kurztitel: 'BGB', abrufkennung: 'bgb.xml' }],
        'eu',
      );
      expect(ergebnis.fehlgeschlagene[0]?.fehler.grund).toBe('bereitsVorhanden');
      expect(ergebnis.erfolgreiche).toEqual([]);
      expect(await speicher.ladeGesetzesXML({ kurztitel: 'bgb', normgeber: 'eu' })).toBe(
        alt
          .replace('<normgeber>eu</normgeber>', '<normgeber>eu</normgeber>')
          .replace('<kurztitel>BGB</kurztitel>', '<kurztitel>bgb</kurztitel>'),
      );
      expect(umgebung.sperren.size).toBe(0);
    },
  );
});

describe('Abgleich mit dem Datenbankindex', () => {
  const alt = '2026-01-01';
  const vorher = '2026-01-02';
  const neu = '2026-01-03';
  const titelPfad = 'nichtamtliche-titel/BGB_de-bund-nichtamtliche-titel.xml';
  const gesetzesurl = 'https://raw.githubusercontent.com/lexlata/gesetze/main/de-bund/BGB.xml';

  function datenbankGesetz(n = alt, text = 'Text.') {
    return `<gesetz version="1"><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber><letzteNeuerung>${n}T00:00:00Z</letzteNeuerung></infos><inhalt><norm id="1"><bezeichnung>§ 1</bezeichnung><text><absatz>${text}</absatz></text></norm></inhalt></gesetz>`;
  }

  function lokal(q: string | undefined, n = alt) {
    return datenbankGesetz(n).replace(
      '</infos>',
      `${q === undefined ? '' : `<quellabrufzeit>${q}</quellabrufzeit>`}<importweg>direkt</importweg></infos>`,
    );
  }

  function snapshot(n = alt, q = neu): Datenbankindex {
    return {
      verarbeitungszeit: new Date(q),
      gesetze: [{ ...bgbReferenz, letzteNeuerung: new Date(n), quellabrufzeit: new Date(q) }],
      importindizes: [],
    };
  }

  beforeEach(() => {
    vi.setSystemTime(new Date('2026-01-05'));
    internet.mockImplementation(async (url: string) => {
      expect(url).toBe(gesetzesurl);
      return new Response(datenbankGesetz());
    });
  });

  it.each([
    ['gleiche N', `${vorher}T00:00:00Z`, alt, 0],
    ['unterschiedliche N', `${vorher}T00:00:00Z`, vorher, 1],
    ['fehlende Q', undefined, alt, 1],
    ['ungültige Q', 'ungueltig', alt, 1],
    ['ungültige N', `${vorher}T00:00:00Z`, 'ungueltig', 1],
  ])(
    'bestätigt %s ohne Änderung von Inhalt, Titeln oder Markierungen',
    async (_fall, q, n, abrufe) => {
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      const bestand = lokal(q, n);
      umgebung.dateien.set(bgbPfad, bestand);
      umgebung.ressourcen.set('resources/nichtamtliche-titel/de-bund/BGB.xml', titel('Titel'));
      const markierungPfad = 'markierungen/BGB_de-bund.xml';
      umgebung.dateien.set(markierungPfad, '<markierungen/>');

      expect(await gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot())).toMatchObject({
        art: 'bestaetigt',
        gesetz: {
          quellabrufzeit: new Date(neu),
          letzteNeuerung: new Date(alt),
          importweg: 'direkt',
        },
      });
      expect(internet).toHaveBeenCalledTimes(abrufe);
      expect(umgebung.metadatenSchreiben).toHaveBeenCalledExactlyOnceWith(bgbPfad, bestand);
      expect(umgebung.dateien.get(bgbPfad)).toContain(
        `<quellabrufzeit>${neu}T00:00:00Z</quellabrufzeit>`,
      );
      expect(umgebung.dateien.get(bgbPfad)).toContain(
        `<letzteNeuerung>${alt}T00:00:00Z</letzteNeuerung>`,
      );
      expect(umgebung.dateien.get(bgbPfad)).toContain('<importweg>direkt</importweg>');
      expect(umgebung.dateien.has(titelPfad)).toBe(false);
      expect(umgebung.ordnerLesen).not.toHaveBeenCalledWith('nichtamtliche-titel');
      expect(umgebung.dateien.get(markierungPfad)).toBe('<markierungen/>');
      await vi.advanceTimersByTimeAsync(200);
      expect(umgebung.ereignisse).toEqual([{ name: 'gesetze-geaendert', payload: [] }]);
    },
  );

  it.each(['vor dem Abgleich', 'während des Downloads'] as const)(
    'P29-A2: übernimmt bei Abschaltung der Datenbank %s nichts',
    async (zeitpunkt) => {
      const einstellung = { datenbankVerwenden: zeitpunkt === 'vor dem Abgleich' ? 'false' : null };
      vi.stubGlobal('localStorage', {
        getItem: (schluessel: string) =>
          schluessel === 'lexlata.datenbankVerwenden' ? einstellung.datenbankVerwenden : null,
      });
      internet.mockImplementation(async () => {
        einstellung.datenbankVerwenden = 'false';
        return new Response(datenbankGesetz(vorher, 'Neu.'));
      });
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      const bestand = lokal(`${alt}T00:00:00Z`, alt);
      umgebung.dateien.set(bgbPfad, bestand);
      try {
        expect(await gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot(vorher))).toEqual({
          art: 'abgebrochen',
        });
      } finally {
        vi.unstubAllGlobals();
      }
      expect(internet).toHaveBeenCalledTimes(zeitpunkt === 'vor dem Abgleich' ? 0 : 1);
      expect(umgebung.metadatenSchreiben).not.toHaveBeenCalled();
      expect(umgebung.dateien.get(bgbPfad)).toBe(bestand);
      expect(umgebung.sperren.size).toBe(0);
    },
  );

  it.each([
    ['ältere DB-Q', snapshot(alt, vorher), { art: 'nichtErforderlich' }],
    ['gleiche DB-Q', snapshot(alt, neu), { art: 'nichtErforderlich' }],
    ['DB-N nach DB-Q', snapshot(neu, vorher), { art: 'fehler', fehler: { grund: 'format' } }],
  ])('behält bei %s den lokalen Stand ohne Abruf', async (_fall, index, erwartet) => {
    const { gleicheGesetzMitDatenbankAb } = await fenster();
    const bestand = lokal(`${neu}T00:00:00Z`, vorher);
    umgebung.dateien.set(bgbPfad, bestand);
    expect(await gleicheGesetzMitDatenbankAb(bgbReferenz, index)).toMatchObject(erwartet);
    expect(internet).not.toHaveBeenCalled();
    expect(umgebung.metadatenSchreiben).not.toHaveBeenCalled();
    expect(umgebung.dateien.get(bgbPfad)).toBe(bestand);
    expect(umgebung.sperren.size).toBe(0);
  });

  it('ergänzt eine fehlende lokale N ohne einen Importweg zu erfinden', async () => {
    const { gleicheGesetzMitDatenbankAb } = await fenster();
    const bestand = lokal(`${vorher}T00:00:00Z`).replace(
      /<letzteNeuerung>[^<]*<\/letzteNeuerung>|<importweg>[^<]*<\/importweg>/g,
      '',
    );
    umgebung.dateien.set(bgbPfad, bestand);
    expect(await gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot())).toMatchObject({
      art: 'bestaetigt',
      gesetz: { quellabrufzeit: new Date(neu), letzteNeuerung: new Date(alt) },
    });
    expect(internet).toHaveBeenCalledOnce();
    expect(umgebung.dateien.get(bgbPfad)).not.toContain('importweg');
    expect(umgebung.metadatenSchreiben).toHaveBeenCalledExactlyOnceWith(bgbPfad, bestand);
  });

  it('schließt eine andere EU-Fassungsart oder einen älteren Stichtag vor dem Abruf aus', async () => {
    const { gleicheGesetzMitDatenbankAb } = await fenster();
    const euReferenz = { kurztitel: 'DSGVO', normgeber: 'eu' } as const;
    const bestand = lokal(`${vorher}T00:00:00Z`)
      .replace('BGB', 'DSGVO')
      .replace('de-bund', 'eu')
      .replace('</infos>', '<fassung art="konsolidiert" stichtag="2025-01-02"/></infos>');
    umgebung.dateien.set('gesetze/DSGVO_eu.xml', bestand);
    const zeiten = { quellabrufzeit: new Date(neu), letzteNeuerung: new Date(alt) };
    const mitEu = (
      angebote: Extract<Datenbankindex['gesetze'][number], { normgeber: 'eu' }>['angebote'],
    ) => ({ ...snapshot(), gesetze: [{ ...euReferenz, angebote }] });
    expect(
      await gleicheGesetzMitDatenbankAb(euReferenz, mitEu([{ ...zeiten, fassung: 'original' }])),
    ).toEqual({
      art: 'nichtVerfuegbar',
      grund: 'keinAngebot',
    });
    expect(
      await gleicheGesetzMitDatenbankAb(
        euReferenz,
        mitEu([{ ...zeiten, fassung: 'konsolidiert', stichtag: '2025-01-01' }]),
      ),
    ).toEqual({
      art: 'nichtVerfuegbar',
      grund: 'fassung',
    });
    expect(
      await gleicheGesetzMitDatenbankAb(
        euReferenz,
        mitEu([{ ...zeiten, fassung: 'konsolidiert', stichtag: '2025-01-02' }]),
      ),
    ).toMatchObject({
      art: 'bestaetigt',
    });
    expect(internet).not.toHaveBeenCalled();
  });

  describe('EU-Fassungswahl', () => {
    const euReferenz = { kurztitel: 'DSGVO', normgeber: 'eu' } as const;
    const euPfad = 'gesetze/DSGVO_eu.xml';
    const erwaegungsgrund =
      '<norm id="e1" typ="erwaegungsgrund"><bezeichnung>(1)</bezeichnung><text><absatz>Grund.</absatz></text></norm>';
    function euDatei(stichtag: string, kombiniert: boolean, text = 'Text.') {
      return datenbankGesetz(alt, text)
        .replace('BGB', 'DSGVO')
        .replace('de-bund', 'eu')
        .replace('</infos>', `<fassung art="konsolidiert" stichtag="${stichtag}"/></infos>`)
        .replace('<inhalt>', `<inhalt>${kombiniert ? erwaegungsgrund : ''}`);
    }
    function euLokal(stichtag: string, kombiniert: boolean, q = `${vorher}T00:00:00Z`) {
      return euDatei(stichtag, kombiniert, 'Lokal.')
        .replace(`${alt}T00:00:00Z`, `${vorher}T00:00:00Z`)
        .replace(
          '</infos>',
          `<quellabrufzeit>${q}</quellabrufzeit><importweg>direkt</importweg></infos>`,
        );
    }
    type Angebote = Extract<Datenbankindex['gesetze'][number], { normgeber: 'eu' }>['angebote'];
    const mitEu = (angebote: Angebote): Datenbankindex => ({
      ...snapshot(),
      gesetze: [{ ...euReferenz, angebote }],
    });
    const zeiten = (q: string) => ({ quellabrufzeit: new Date(q), letzteNeuerung: new Date(alt) });
    const url = (fassung: string) =>
      `https://raw.githubusercontent.com/lexlata/gesetze/main/eu/${fassung}/DSGVO.xml`;

    afterEach(() => vi.unstubAllGlobals());

    it('wechselt zur gewünschten Fassung auch bei älterer Q und älterem Stichtag', async () => {
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      umgebung.dateien.set(euPfad, euLokal('2025-01-02', false));
      internet.mockImplementation(async (abgerufen: string) => {
        expect(abgerufen).toBe(url('konsolidiert-mit-erwaegungsgruenden'));
        return new Response(euDatei('2024-06-01', true));
      });
      const ergebnis = gleicheGesetzMitDatenbankAb(
        euReferenz,
        mitEu([
          { ...zeiten(neu), fassung: 'konsolidiert', stichtag: '2025-01-02' },
          {
            ...zeiten(alt),
            fassung: 'konsolidiert-mit-erwaegungsgruenden',
            stichtag: '2024-06-01',
          },
        ]),
      );
      await vi.advanceTimersByTimeAsync(500);
      expect(await ergebnis).toEqual(
        expect.objectContaining({
          art: 'aktualisiert',
          gesetz: expect.objectContaining({
            quellabrufzeit: new Date(alt),
            importweg: 'datenbank',
          }),
        }),
      );
      expect(umgebung.dateien.get(euPfad)).toContain('typ="erwaegungsgrund"');
      expect(umgebung.dateien.get(euPfad)).toContain('stichtag="2024-06-01"');
    });

    it('übernimmt die Wunschfassung aus den Einstellungen', async () => {
      const speicher = new Map([['lexlata.euFassung', 'konsolidiert']]);
      vi.stubGlobal('localStorage', {
        getItem: (schluessel: string) => speicher.get(schluessel) ?? null,
        setItem: (schluessel: string, wert: string) => speicher.set(schluessel, wert),
        removeItem: (schluessel: string) => speicher.delete(schluessel),
      });
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      // Ergänzte Kombination: Wunsch „konsolidiert“ nicht erfüllt, Wechsel gewollt.
      const bestand = euLokal('2025-01-01', true).replace(
        'stichtag="2025-01-01"/>',
        'stichtag="2025-01-01" erwaegungsgruendeErgaenzt="true"/>',
      );
      umgebung.dateien.set(euPfad, bestand);
      internet.mockImplementation(async (abgerufen: string) => {
        expect(abgerufen).toBe(url('konsolidiert'));
        return new Response(euDatei('2025-01-01', false));
      });
      const ergebnis = gleicheGesetzMitDatenbankAb(
        euReferenz,
        mitEu([
          { ...zeiten(alt), fassung: 'konsolidiert', stichtag: '2025-01-01' },
          {
            ...zeiten(neu),
            fassung: 'konsolidiert-mit-erwaegungsgruenden',
            stichtag: '2025-01-01',
          },
        ]),
      );
      await vi.advanceTimersByTimeAsync(500);
      expect(await ergebnis).toMatchObject({ art: 'aktualisiert' });
      expect(umgebung.dateien.get(euPfad)).not.toContain('typ="erwaegungsgrund"');
    });

    it('P1-A3: enthaltene Erwägungsgründe erfüllen „konsolidiert“: nur Q angleichen, kein Download', async () => {
      vi.stubGlobal('localStorage', {
        getItem: (schluessel: string) =>
          schluessel === 'lexlata.euFassung' ? 'konsolidiert' : null,
      });
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      umgebung.dateien.set(euPfad, euLokal('2025-01-01', true));
      // Gleiche N wie lokal, neuere Q.
      const index = mitEu([
        {
          quellabrufzeit: new Date(neu),
          letzteNeuerung: new Date(vorher),
          fassung: 'konsolidiert',
          stichtag: '2025-01-01',
        },
      ]);
      expect(await gleicheGesetzMitDatenbankAb(euReferenz, index)).toMatchObject({
        art: 'bestaetigt',
        gesetz: { quellabrufzeit: new Date(neu) },
      });
      const nachAbgleich = umgebung.dateien.get(euPfad);
      expect(nachAbgleich).toContain('typ="erwaegungsgrund"');
      expect(nachAbgleich).toContain('Lokal.');
      expect(nachAbgleich).toContain(`<quellabrufzeit>${neu}T00:00:00Z</quellabrufzeit>`);
      expect(await gleicheGesetzMitDatenbankAb(euReferenz, index)).toEqual({
        art: 'nichtErforderlich',
      });
      expect(umgebung.dateien.get(euPfad)).toBe(nachAbgleich);
      expect(internet).not.toHaveBeenCalled();
    });

    it('verschlechtert nicht und meldet die blockierte neuere Konsolidierung', async () => {
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      const bestand = euLokal('2025-01-01', true);
      umgebung.dateien.set(euPfad, bestand);
      expect(
        await gleicheGesetzMitDatenbankAb(
          euReferenz,
          mitEu([{ ...zeiten(neu), fassung: 'konsolidiert', stichtag: '2025-03-01' }]),
        ),
      ).toEqual({ art: 'blockiert', blockade: { stichtag: '2025-03-01' } });
      expect(
        await gleicheGesetzMitDatenbankAb(
          euReferenz,
          mitEu([{ ...zeiten(neu), fassung: 'konsolidiert', stichtag: '2025-01-01' }]),
        ),
      ).toEqual({ art: 'nichtVerfuegbar', grund: 'keinAngebot' });
      expect(internet).not.toHaveBeenCalled();
      expect(umgebung.dateien.get(euPfad)).toBe(bestand);
    });

    it('P28-A5: kennzeichnet eine Blockade nur bei gleichem Stichtag im vorherigen Index als bereits erkennbar', async () => {
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      umgebung.dateien.set(euPfad, euLokal('2025-01-01', true));
      const blockiert = (stichtag: string) =>
        mitEu([{ ...zeiten(neu), fassung: 'konsolidiert', stichtag }]);
      expect(
        await gleicheGesetzMitDatenbankAb(euReferenz, blockiert('2025-03-01'), {
          vorherigerIndex: blockiert('2025-03-01'),
        }),
      ).toEqual({
        art: 'blockiert',
        blockade: { stichtag: '2025-03-01', bereitsErkennbar: true },
      });
      expect(
        await gleicheGesetzMitDatenbankAb(euReferenz, blockiert('2025-04-01'), {
          vorherigerIndex: blockiert('2025-03-01'),
        }),
      ).toEqual({ art: 'blockiert', blockade: { stichtag: '2025-04-01' } });
      expect(
        await gleicheGesetzMitDatenbankAb(euReferenz, blockiert('2025-03-01'), {
          vorherigerIndex: null,
        }),
      ).toEqual({ art: 'blockiert', blockade: { stichtag: '2025-03-01' } });
    });

    it('übernimmt eine ältere verbessernde Kombination mit deren Q/N und weist die Blockade aus', async () => {
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      umgebung.dateien.set(euPfad, euLokal('2025-01-01', true));
      internet.mockImplementation(async (abgerufen: string) => {
        expect(abgerufen).toBe(url('konsolidiert-mit-erwaegungsgruenden'));
        return new Response(euDatei('2025-02-01', true));
      });
      const ergebnis = gleicheGesetzMitDatenbankAb(
        euReferenz,
        mitEu([
          { ...zeiten(neu), fassung: 'konsolidiert', stichtag: '2025-03-01' },
          {
            ...zeiten(neu),
            fassung: 'konsolidiert-mit-erwaegungsgruenden',
            stichtag: '2025-02-01',
          },
        ]),
      );
      await vi.advanceTimersByTimeAsync(500);
      expect(await ergebnis).toMatchObject({
        art: 'aktualisiert',
        blockade: { stichtag: '2025-03-01' },
        gesetz: { quellabrufzeit: new Date(neu), letzteNeuerung: new Date(alt) },
      });
      expect(umgebung.dateien.get(euPfad)).toContain('stichtag="2025-02-01"');
    });

    // Originaltext: Fassungsangabe ohne Stichtag, keine Erwägungsgründe als Normen.
    function euOriginalDatei(text = 'Text.') {
      return datenbankGesetz(alt, text)
        .replace('BGB', 'DSGVO')
        .replace('de-bund', 'eu')
        .replace('</infos>', '<fassung art="original"/></infos>');
    }
    function euOriginalLokal() {
      return euOriginalDatei('Lokal.')
        .replace(`${alt}T00:00:00Z`, `${vorher}T00:00:00Z`)
        .replace(
          '</infos>',
          `<quellabrufzeit>${vorher}T00:00:00Z</quellabrufzeit><importweg>direkt</importweg></infos>`,
        );
    }
    const neuerN = (q: string) => ({
      quellabrufzeit: new Date(q),
      letzteNeuerung: new Date(neu),
    });
    async function abgleich(index: Datenbankindex, optionen = {}) {
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      const lauf = gleicheGesetzMitDatenbankAb(euReferenz, index, optionen);
      await vi.advanceTimersByTimeAsync(500);
      return await lauf;
    }

    it('P1-A2: Originaltext wird bei fehlender Kombination regulär aktualisiert; die Konsolidierung löst die Blockade aus', async () => {
      umgebung.dateien.set(euPfad, euOriginalLokal());
      internet.mockImplementation(async (abgerufen: string) => {
        expect(abgerufen).toBe(url('original'));
        return new Response(euOriginalDatei('Neu.').replace(alt, neu));
      });
      expect(
        await abgleich(
          mitEu([
            { ...neuerN(neu), fassung: 'original' },
            { ...zeiten(neu), fassung: 'konsolidiert', stichtag: '2025-03-01' },
          ]),
        ),
      ).toMatchObject({
        art: 'aktualisiert',
        blockade: { stichtag: '2025-03-01', originaltext: true },
        gesetz: { quellabrufzeit: new Date(neu), letzteNeuerung: new Date(neu) },
      });
      expect(internet).toHaveBeenCalledOnce();
      expect(umgebung.dateien.get(euPfad)).toContain('Neu.');
      expect(umgebung.dateien.get(euPfad)).toContain('<fassung art="original"/>');
    });

    it('P1-A2: Originaltext bei nur angebotener Konsolidierung bleibt ohne Abruf; Blockade ohne Q/N', async () => {
      const bestand = euOriginalLokal();
      umgebung.dateien.set(euPfad, bestand);
      expect(
        await abgleich(
          mitEu([{ ...zeiten(neu), fassung: 'konsolidiert', stichtag: '2025-03-01' }]),
        ),
      ).toEqual({ art: 'blockiert', blockade: { stichtag: '2025-03-01', originaltext: true } });
      expect(internet).not.toHaveBeenCalled();
      expect(umgebung.dateien.get(euPfad)).toBe(bestand);
    });

    it('P1-A2: reine Konsolidierung wird bei fehlender Kombination ohne Blockade aktualisiert', async () => {
      umgebung.dateien.set(euPfad, euLokal('2025-01-01', false));
      internet.mockImplementation(async (abgerufen: string) => {
        expect(abgerufen).toBe(url('konsolidiert'));
        return new Response(euDatei('2025-03-01', false, 'Neu.').replace(alt, neu));
      });
      const ergebnis = await abgleich(
        mitEu([{ ...neuerN(neu), fassung: 'konsolidiert', stichtag: '2025-03-01' }]),
      );
      expect(ergebnis).toMatchObject({ art: 'aktualisiert' });
      expect(ergebnis).not.toHaveProperty('blockade');
      expect(umgebung.dateien.get(euPfad)).toContain('stichtag="2025-03-01"');
    });

    it('P1-A3: technisch nicht beschaffbare Kombination – nur der Originaltext wird mit dessen Q/N übernommen', async () => {
      umgebung.dateien.set(euPfad, euOriginalLokal());
      internet.mockImplementation(async (abgerufen: string) =>
        abgerufen === url('konsolidiert-mit-erwaegungsgruenden')
          ? new Response('', { status: 500 })
          : new Response(euOriginalDatei('Neu.').replace(alt, neu)),
      );
      const ergebnis = await abgleich(
        mitEu([
          { ...neuerN(neu), fassung: 'original' },
          {
            quellabrufzeit: new Date('2026-01-04'),
            letzteNeuerung: new Date('2026-01-04'),
            fassung: 'konsolidiert-mit-erwaegungsgruenden',
            stichtag: '2025-03-01',
          },
          { ...zeiten(neu), fassung: 'konsolidiert', stichtag: '2025-03-01' },
        ]),
      );
      expect(internet.mock.calls.map(([u]) => u)).toEqual([
        url('konsolidiert-mit-erwaegungsgruenden'),
        url('original'),
      ]);
      // Keine Blockade: die Kombination wird angeboten, nur ihr Abruf scheiterte.
      expect(ergebnis).toEqual(
        expect.objectContaining({
          art: 'aktualisiert',
          gesetz: expect.objectContaining({
            quellabrufzeit: new Date(neu),
            letzteNeuerung: new Date(neu),
          }),
        }),
      );
      expect(ergebnis).not.toHaveProperty('blockade');
      const gespeichert = umgebung.dateien.get(euPfad);
      expect(gespeichert).toContain('<fassung art="original"/>');
      expect(gespeichert).not.toContain('2026-01-04');
    });

    it('P1-A3: scheitern Wunsch und Ersatz technisch, bleibt ein Fehler ohne Änderung', async () => {
      const bestand = euOriginalLokal();
      umgebung.dateien.set(euPfad, bestand);
      internet.mockResolvedValue(new Response('', { status: 503 }));
      expect(
        await abgleich(
          mitEu([
            { ...neuerN(neu), fassung: 'original' },
            {
              ...neuerN(neu),
              fassung: 'konsolidiert-mit-erwaegungsgruenden',
              stichtag: '2025-03-01',
            },
          ]),
        ),
      ).toMatchObject({ art: 'fehler', fehler: { grund: 'download' } });
      expect(internet).toHaveBeenCalledTimes(2);
      expect(umgebung.dateien.get(euPfad)).toBe(bestand);
    });

    it('P1-A3: ohne geeignete installierte Art kein Ersatzabruf', async () => {
      const bestand = euOriginalLokal();
      umgebung.dateien.set(euPfad, bestand);
      internet.mockResolvedValue(new Response('', { status: 503 }));
      expect(
        await abgleich(
          mitEu([
            { ...neuerN(neu), fassung: 'konsolidiert', stichtag: '2025-03-01' },
            {
              ...neuerN(neu),
              fassung: 'konsolidiert-mit-erwaegungsgruenden',
              stichtag: '2025-03-01',
            },
          ]),
        ),
      ).toMatchObject({ art: 'fehler', fehler: { grund: 'download' } });
      expect(internet).toHaveBeenCalledOnce();
    });

    it('P1-A3: nach Abbruch oder Speicherfehler kein weiterer Abruf', async () => {
      const angebote = mitEu([
        { ...neuerN(neu), fassung: 'original' },
        { ...neuerN(neu), fassung: 'konsolidiert-mit-erwaegungsgruenden', stichtag: '2025-03-01' },
      ]);
      const bestand = euOriginalLokal();
      umgebung.dateien.set(euPfad, bestand);
      const abbruch = new AbortController();
      internet.mockImplementation(async () => {
        abbruch.abort();
        return new Response(euDatei('2025-03-01', true).replace(alt, neu));
      });
      expect(await abgleich(angebote, { signal: abbruch.signal })).toEqual({
        art: 'abgebrochen',
      });
      expect(internet).toHaveBeenCalledOnce();

      internet.mockReset();
      internet.mockResolvedValue(new Response(euDatei('2025-03-01', true).replace(alt, neu)));
      umgebung.vorSchreiben.mockImplementation((pfad) => {
        if (pfad === euPfad) throw new Error('Schreiben fehlgeschlagen');
      });
      expect(await abgleich(angebote)).toMatchObject({
        art: 'fehler',
        fehler: { grund: 'speichern' },
      });
      expect(internet).toHaveBeenCalledOnce();
      expect(umgebung.dateien.get(euPfad)).toBe(bestand);
    });

    it('P1-A4: Blockade beim Originaltext gegenüber dem vorherigen Index nur bei gleichem Stichtag bereits erkennbar', async () => {
      umgebung.dateien.set(euPfad, euOriginalLokal());
      const nurRein = (stichtag: string, q = neu) =>
        mitEu([{ ...zeiten(q), fassung: 'konsolidiert', stichtag }]);
      const blockade = { stichtag: '2025-03-01', originaltext: true };
      // Gleicher Stichtag trotz neuerer Q: bereits erkennbar.
      expect(
        await abgleich(nurRein('2025-03-01', neu), { vorherigerIndex: nurRein('2025-03-01', alt) }),
      ).toEqual({ art: 'blockiert', blockade: { ...blockade, bereitsErkennbar: true } });
      expect(
        await abgleich(nurRein('2025-04-01'), { vorherigerIndex: nurRein('2025-03-01') }),
      ).toEqual({ art: 'blockiert', blockade: { ...blockade, stichtag: '2025-04-01' } });
      expect(await abgleich(nurRein('2025-03-01'), { vorherigerIndex: null })).toEqual({
        art: 'blockiert',
        blockade,
      });
      // Vorher keine Blockade (Kombination angeboten), jetzt neu.
      expect(
        await abgleich(nurRein('2025-03-01'), {
          vorherigerIndex: mitEu([
            {
              ...zeiten(alt),
              fassung: 'konsolidiert-mit-erwaegungsgruenden',
              stichtag: '2025-01-01',
            },
          ]),
        }),
      ).toEqual({ art: 'blockiert', blockade });
    });
  });

  it('übernimmt eine Rücknahme aus der Datenbank einschließlich der älteren N', async () => {
    const { gleicheGesetzMitDatenbankAb } = await fenster();
    umgebung.dateien.set(
      bgbPfad,
      lokal(`${vorher}T00:00:00Z`, vorher).replace('Text.', 'Geändert.'),
    );
    const ergebnis = gleicheGesetzMitDatenbankAb({ ...bgbReferenz, kurztitel: 'bgb' }, snapshot());
    await vi.advanceTimersByTimeAsync(500);
    expect(await ergebnis).toMatchObject({
      art: 'aktualisiert',
      gesetz: {
        kurztitel: 'BGB',
        quellabrufzeit: new Date(neu),
        letzteNeuerung: new Date(alt),
        importweg: 'datenbank',
      },
    });
    expect(umgebung.dateien.get(bgbPfad)).toContain('<absatz>Text.</absatz>');
    expect(umgebung.metadatenSchreiben).not.toHaveBeenCalled();
    expect(umgebung.ereignisse).toEqual([{ name: 'gesetze-geaendert', payload: [bgbReferenz] }]);
  });

  it('erkennt den durch einen konkurrierenden Datei-Import gesetzten Schutz unter der Sperre', async () => {
    const a = await fenster();
    const b = await fenster();
    const bestand = lokal(`${vorher}T00:00:00Z`);
    umgebung.dateien.set(bgbPfad, bestand);
    const geschuetzt = datenbankGesetz(alt, 'Geänderter Text.').replace(
      /<letzteNeuerung>[^<]*<\/letzteNeuerung>/,
      '',
    );
    const konflikt = await a.gesetzesimport.mitGesetzDateiImport((importiere) =>
      importiere('kanonisch-xml', geschuetzt, { nachbereitungBeiImport: 'aus' }),
    );
    assert(konflikt.art === 'konflikt');
    umgebung.vorSperre = async () => {
      const ergebnis = await a.dateiImport.loeseImportKonflikt(
        { ...konflikt, art: 'gesetz' },
        'ersetzen',
      );
      expect(ergebnis.aktion).toBe('ersetzt');
    };
    expect(await b.gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot())).toEqual({
      art: 'nichtVerfuegbar',
      grund: 'geschuetzt',
    });
    expect(internet).not.toHaveBeenCalled();
    expect(umgebung.sperren.size).toBe(0);
  });

  it('koordiniert Datenbankabruf, weitere DB-Anfragen, Direktaktualisierung und Datei-Import', async () => {
    const a = await fenster();
    const b = await fenster();
    const bestand = lokal(`${vorher}T00:00:00Z`, vorher);
    umgebung.dateien.set(bgbPfad, bestand);
    const alteDarstellung = (await b.speicher.ladeAlleGesetze())[0];
    assert(alteDarstellung);

    let antworte!: (antwort: Response) => void;
    internet.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          antworte = resolve;
        }),
    );
    const abgleich = a.gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot());
    await vi.waitFor(() => expect(antworte).toBeDefined());
    expect(await b.gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot())).toMatchObject({
      art: 'fehler',
      fehler: { grund: 'beschaeftigt' },
    });
    expect(await b.gesetzesimport.aktualisiereGesetz(alteDarstellung)).toMatchObject({
      art: 'fehler',
      fehler: { grund: 'beschaeftigt' },
    });
    expect(
      await b.gesetzesimport.mitGesetzDateiImport((importiere) =>
        importiere('kanonisch-xml', bestand.replace('Text.', 'Geändert.'), {
          nachbereitungBeiImport: 'aus',
        }),
      ),
    ).toMatchObject({ art: 'fehler', fehler: { grund: 'beschaeftigt' } });
    antworte(new Response(datenbankGesetz()));
    expect(await abgleich).toMatchObject({ art: 'bestaetigt' });
    expect(await b.gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot())).toEqual({
      art: 'nichtErforderlich',
    });
    expect(internet).toHaveBeenCalledTimes(1);
    expect(umgebung.sperren.size).toBe(0);
  });

  it.each(['falsche Datei', 'Gesetzesdatei nicht schreibbar', 'Titeldatei nicht schreibbar'])(
    'erhält bei %s den tatsächlich bestätigten Stand',
    async (fall) => {
      const { gleicheGesetzMitDatenbankAb } = await fenster();
      const bestand = lokal(`${vorher}T00:00:00Z`, vorher);
      umgebung.dateien.set(bgbPfad, bestand);
      umgebung.ressourcen.set('resources/nichtamtliche-titel/de-bund/BGB.xml', titel('Titel'));
      const geaendert = datenbankGesetz(alt, 'Neuer Text.');
      if (fall === 'falsche Datei') {
        internet.mockResolvedValueOnce(new Response(geaendert.replace('BGB', 'GG')));
      } else {
        internet.mockResolvedValueOnce(new Response(geaendert));
        const gesperrterPfad = fall === 'Gesetzesdatei nicht schreibbar' ? bgbPfad : titelPfad;
        umgebung.vorSchreiben.mockImplementation((pfad) => {
          if (pfad === gesperrterPfad) throw new Error('Schreiben fehlgeschlagen');
        });
      }
      const meldungEmpfangen = vi.fn();
      const lauf = gleicheGesetzMitDatenbankAb(bgbReferenz, snapshot(), { meldungEmpfangen });
      await vi.advanceTimersByTimeAsync(500);
      const ergebnis = await lauf;
      if (fall === 'Titeldatei nicht schreibbar') {
        expect(ergebnis).toMatchObject({ art: 'aktualisiert' });
        expect(umgebung.dateien.get(bgbPfad)).toContain('Neuer Text.');
        expect(meldungEmpfangen).toHaveBeenCalledWith(
          expect.objectContaining({
            grund: 'titelNichtErgaenzt',
            aenderungsstand: 'teilweise',
          }),
        );
      } else {
        expect(ergebnis).toMatchObject({
          art: 'fehler',
          fehler: { grund: fall === 'falsche Datei' ? 'format' : 'speichern' },
        });
        expect(umgebung.dateien.get(bgbPfad)).toBe(bestand);
      }
    },
  );
});
