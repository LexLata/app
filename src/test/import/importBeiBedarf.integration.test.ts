// Öffentliche Importabnahmen für Einzelzugriffe und abgeglichenes Suchverzeichnis; nur native I/O ersetzt.
import { afterEach, expect, it, vi } from 'vitest';
import {
  suchverzeichnisNativ,
  ref,
  xml,
} from '@/test/suchverzeichnis/suchverzeichnisNativeAttrappe';
import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
afterEach(async () => {
  await warteAufSpeicherBatchAbschluss();
  vi.unstubAllGlobals();
});

it('importiert das erste Gesetz bei leerem Bestand und macht es anschließend auffindbar', async () => {
  const { mitGesetzDateiImport } = await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  const { gleicheSuchverzeichnisAb } = await import('@/lib/persistenz/gesetz/gesetz.index');
  const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
  if (!vorher) throw new Error('Native Ausgangsattrappe fehlt');
  suchverzeichnisNativ.invoke.mockImplementation(async (name, args) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : vorher(name, args),
  );

  expect(
    await mitGesetzDateiImport((importiereDatei) =>
      importiereDatei('kanonisch-xml', xml, { nachbereitungBeiImport: 'saetze-und-verweise' }),
    ),
  ).toMatchObject({ art: 'neu' });
  await warteAufSpeicherBatchAbschluss();

  expect(suchverzeichnisNativ.dateien.get('gesetze/Probe_de-bund.xml')).toBeDefined();
  expect(await gleicheSuchverzeichnisAb()).toMatchObject({
    abgeglichen: true,
    eintraege: [{ ...ref, status: 'in-ordnung' }],
  });
});

it.each(['fehlend', 'veraltet'] as const)(
  'klassifiziert vorhandene Dateien bei %s Suchverzeichnis als Konflikt und liest nur die betroffene Datei',
  async (stand) => {
    const { mitGesetzDateiImport, importiereGesetzesreferenz } =
      await import('@/lib/import/gesetzesimport/gesetzesimport.index');
    suchverzeichnisNativ.dateien.set('gesetze/Probe_de-bund.xml', xml);
    suchverzeichnisNativ.dateien.set('gesetze/Fremd_de-bund.xml', xml.replaceAll('Probe', 'Fremd'));
    if (stand === 'veraltet')
      suchverzeichnisNativ.dateien.set(
        'cache/suchverzeichnis.json',
        JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
      );
    const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
    if (!vorher) throw new Error('Native Ausgangsattrappe fehlt');
    suchverzeichnisNativ.invoke.mockImplementation(async (name, args) =>
      name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : vorher(name, args),
    );
    expect(
      await mitGesetzDateiImport((importiereDatei) =>
        importiereDatei('kanonisch-xml', xml.replace('Inhalt', 'Neuer Inhalt')),
      ),
    ).toMatchObject({ art: 'konflikt' });
    expect(await importiereGesetzesreferenz(ref)).toMatchObject({
      art: 'erfolg',
      unveraendert: true,
      gesetz: { kurztitel: 'Probe' },
    });
    expect(suchverzeichnisNativ.dateien.get('gesetze/Probe_de-bund.xml')).toBe(xml);
    expect(
      suchverzeichnisNativ.lesen.mock.calls
        .filter(([pfad]) => pfad.startsWith('gesetze/'))
        .every(([pfad]) => pfad === 'gesetze/Probe_de-bund.xml'),
    ).toBe(true);
  },
);

it.each(['de-bund', 'de-bw', 'eu'])(
  'prüft den Quellenimport %s ausschließlich an seiner betroffenen Datei',
  async (normgeber) => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    const { importiereGesetze } = await import('@/lib/import/gesetzesimport/gesetzesimport.index');
    suchverzeichnisNativ.dateien.set(
      `gesetze/Probe_${normgeber}.xml`,
      xml.replaceAll('de-bund', normgeber),
    );
    suchverzeichnisNativ.dateien.set('gesetze/Fremd_de-bund.xml', xml.replaceAll('Probe', 'Fremd'));
    suchverzeichnisNativ.dateien.set(
      'cache/suchverzeichnis.json',
      JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
    );
    suchverzeichnisNativ.dateien.set(
      `importindizes/${normgeber === 'eu' ? 'eu' : normgeber}.xml`,
      `<importindex version="1"><infos><quellabrufzeit>2026-01-01T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-01-01T00:00:00Z</letzteNeuerung><normgeber>${normgeber}</normgeber><datenquelle name="Quelle"/></infos><inhalt><gesetz><kurztitel>Probe</kurztitel><langtitel>Probegesetz</langtitel><abrufkennung>probe</abrufkennung></gesetz></inhalt></importindex>`,
    );
    if (normgeber === 'eu')
      suchverzeichnisNativ.dateien.set(
        'resources/europa/Probe.xml',
        xml.replaceAll('de-bund', 'eu'),
      );
    const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
    if (!vorher) throw new Error('Native Ausgangsattrappe fehlt');
    suchverzeichnisNativ.invoke.mockImplementation(async (name, args) =>
      name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : vorher(name, args),
    );
    const result = await importiereGesetze(
      [normgeber === 'eu' ? { kurztitel: 'Probe', abrufkennung: 'Probe.xml' } : 'Probe'],
      normgeber,
    );
    expect(result.fehlgeschlagene[0]?.fehler.grund).toBe('bereitsVorhanden');
    expect(
      suchverzeichnisNativ.lesen.mock.calls
        .filter(([pfad]) => pfad.startsWith('gesetze/'))
        .map(([pfad]) => pfad),
    ).toEqual([`gesetze/Probe_${normgeber}.xml`]);
  },
);

// Die 1000-Dateien-Messung läuft exklusiv mit LEXLATA_IMPORT_MESSUNG=1; die Suite prüft denselben Vertrag mit zehn Dateien.
const messdateien = process.env.LEXLATA_IMPORT_MESSUNG === '1' ? 1000 : 10;
it.each(['aus', 'saetze-und-verweise'] as const)(
  `pflegt das Suchverzeichnis beim Import von ${messdateien} Dateien mit Nachbereitung %s je Speicher-Batch`,
  async (nachbereitungBeiImport) => {
    const { mitGesetzDateiImport } =
      await import('@/lib/import/gesetzesimport/gesetzesimport.index');
    suchverzeichnisNativ.dateien.set(
      'cache/suchverzeichnis.json',
      JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
    );
    const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
    if (!vorher) throw new Error('Native Ausgangsattrappe fehlt');
    suchverzeichnisNativ.invoke.mockImplementation(async (name, args) =>
      name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : vorher(name, args),
    );
    const anfang = performance.now();
    await mitGesetzDateiImport(async (importiereDatei) => {
      for (let nr = 0; nr < messdateien; nr++) {
        const ergebnis = await importiereDatei(
          'kanonisch-xml',
          xml.replaceAll('Probe', `Probe${nr}`),
          { nachbereitungBeiImport },
        );
        expect(ergebnis.art).toBe('neu');
      }
    });
    await warteAufSpeicherBatchAbschluss();
    const dauerMs = performance.now() - anfang;
    const lesen = suchverzeichnisNativ.lesen.mock.calls.filter(
      ([pfad]) => pfad === 'cache/suchverzeichnis.json',
    ).length;
    const schreiben = suchverzeichnisNativ.invoke.mock.calls.filter(
      ([name, args]) =>
        name === 'atomar_datei_schreiben' && args.relativerPfad === 'cache/suchverzeichnis.json',
    );
    expect(lesen).toBe(1);
    expect(schreiben).toHaveLength(1);
    const cacheSchreiben = schreiben[0];
    if (!cacheSchreiben) throw new Error('Cache wurde nicht geschrieben');
    expect(JSON.parse(cacheSchreiben[1].inhalt).eintraege).toHaveLength(messdateien);
    const cacheBytes = new TextEncoder().encode(cacheSchreiben[1].inhalt).byteLength;
    const gesetzBytes = suchverzeichnisNativ.invoke.mock.calls
      .filter(
        ([name, args]) =>
          name === 'atomar_datei_schreiben' && args.relativerPfad.startsWith('gesetze/'),
      )
      .reduce((summe, [, args]) => summe + new TextEncoder().encode(args.inhalt).byteLength, 0);
    process.stdout.write(
      'P16-A2 ' +
        JSON.stringify({
          dateien: messdateien,
          nachbereitungBeiImport,
          cacheLesen: lesen,
          cacheSchreiben: schreiben.length,
          dauerMs,
          cacheBytes,
          gesetzBytes,
        }) +
        '\n',
    );
  },
);

it.each(['unlesbar', 'archiviert', 'sicherung_fehlgeschlagen', 'reparierbar'] as const)(
  'erhält den Befund der betroffenen Datei (%s) und startet keinen ersetzenden Import',
  async (fall) => {
    const { importiereGesetzesreferenz } =
      await import('@/lib/import/gesetzesimport/gesetzesimport.index');
    const pfad = 'gesetze/Probe_de-bund.xml';
    suchverzeichnisNativ.dateien.set(
      pfad,
      fall === 'reparierbar'
        ? '<gesetz><infos><kurztitel>Probe</kurztitel><normgeber>de-bund</normgeber></infos>'
        : '<defekt',
    );
    const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
    if (!vorher) throw new Error('Native Ausgangsattrappe fehlt');
    suchverzeichnisNativ.invoke.mockImplementation(async (name, args) => {
      if (name === 'archiviere_beschaedigte_datei' && fall === 'sicherung_fehlgeschlagen')
        throw Error('Sicherung verweigert');
      return vorher(name, args);
    });
    if (fall === 'unlesbar') suchverzeichnisNativ.lesen.mockRejectedValue(Error('Datei gesperrt'));
    const meldungen: unknown[] = [];
    const ergebnis = await importiereGesetzesreferenz(ref, undefined, (meldung) =>
      meldungen.push(meldung),
    );
    expect(ergebnis).toMatchObject({
      art: 'fehler',
      fehler: { grund: 'laden' },
      bestandspruefung: {
        status: 'nicht-lesbar',
        befunde: [{ status: fall, dateiBasis: 'Probe_de-bund' }],
      },
    });
    expect(ergebnis.ladeabschluss).toEqual(ergebnis.bestandspruefung);
    expect(meldungen.length).toBeGreaterThan(0);
    expect(
      suchverzeichnisNativ.invoke.mock.calls.some(
        ([name]) => name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten',
      ),
    ).toBe(false);
    if (fall === 'archiviert')
      expect(suchverzeichnisNativ.dateien.get(pfad + '.bak')).toBe('<defekt');
    else expect(suchverzeichnisNativ.dateien.has(pfad)).toBe(true);
  },
);

it('erhält optionale Titelbefunde beim Einzelimport trotz erfolgreich geladenem Gesetz', async () => {
  const { importiereGesetzesreferenz } =
    await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  suchverzeichnisNativ.dateien.set('gesetze/Probe_de-bund.xml', xml);
  suchverzeichnisNativ.dateien.set(
    'nichtamtliche-titel/Probe_de-bund-nichtamtliche-titel.xml',
    '<defekt',
  );
  const meldungen: unknown[] = [];
  const ergebnis = await importiereGesetzesreferenz(ref, undefined, (m) => meldungen.push(m));
  expect(ergebnis).toMatchObject({
    art: 'erfolg',
    unveraendert: true,
    bestandspruefung: { status: 'geladen' },
  });
  expect(meldungen.length).toBeGreaterThan(0);
});

it('berücksichtigt im offenen Importbatch gespeicherte Gesetze nicht als Fremdverweisziele', async () => {
  const { mitGesetzDateiImport } = await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  suchverzeichnisNativ.dateien.set(
    'cache/suchverzeichnis.json',
    JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
  );
  const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
  if (!vorher) throw Error('Native Ausgangsattrappe fehlt');
  suchverzeichnisNativ.invoke.mockImplementation(async (name, args) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : vorher(name, args),
  );
  suchverzeichnisNativ.dateien.set(
    'markierungskonflikte.xml',
    '<markierungskonflikte version="1" pruefstatus="aktuell"/>',
  );
  await mitGesetzDateiImport(async (importieren) => {
    const ergebnis = await importieren('kanonisch-xml', xml, {
      nachbereitungBeiImport: 'saetze-und-verweise',
      meldungEmpfangen: () => {},
    });
    expect(ergebnis.art, ergebnis.art === 'fehler' ? ergebnis.fehler.meldung : '').toBe('neu');
    expect(
      await importieren(
        'kanonisch-xml',
        xml.replaceAll('Probe', 'Neu').replace('Inhalt', 'Siehe § 1 Probe.'),
        { nachbereitungBeiImport: 'saetze-und-verweise', meldungEmpfangen: () => {} },
      ),
    ).toMatchObject({ art: 'neu' });
  });
  await warteAufSpeicherBatchAbschluss();
  expect(suchverzeichnisNativ.dateien.get('gesetze/Neu_de-bund.xml')).not.toContain(
    'gesetz="Probe"',
  );
  expect(suchverzeichnisNativ.dateien.get('gesetze/Neu_de-bund.xml')).toContain(
    '<verweis norm="§ 1">',
  );
  expect(
    suchverzeichnisNativ.lesen.mock.calls.filter(([pfad]) => pfad === 'cache/suchverzeichnis.json'),
  ).toHaveLength(1);
});

it.each([false, true])(
  'bewahrt fremde Cacheänderungen beim frischen Merge und verwirft veraltete eigene Befunde (eigene Datei fremd geändert: %s)',
  async (geaendert) => {
    const { gleicheSuchverzeichnisAb } = await import('@/lib/persistenz/gesetz/gesetz.index');
    const { mitGesetzDateiImport } =
      await import('@/lib/import/gesetzesimport/gesetzesimport.index');
    const fremd = xml.replaceAll('Probe', 'Fremd');
    suchverzeichnisNativ.dateien.set('gesetze/Fremd_de-bund.xml', fremd);
    await gleicheSuchverzeichnisAb();
    const fremderStand = suchverzeichnisNativ.dateien.get('cache/suchverzeichnis.json');
    if (!fremderStand) throw Error('Fremder Verzeichnisstand fehlt');
    suchverzeichnisNativ.dateien.delete('gesetze/Fremd_de-bund.xml');
    suchverzeichnisNativ.dateien.set(
      'cache/suchverzeichnis.json',
      JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
    );
    suchverzeichnisNativ.lesen.mockClear();
    suchverzeichnisNativ.invoke.mockClear();
    const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
    if (!vorher) throw Error('Native Ausgangsattrappe fehlt');
    suchverzeichnisNativ.invoke.mockImplementation(async (name, args) =>
      name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : vorher(name, args),
    );
    let eigeneDatei: string | undefined;
    await mitGesetzDateiImport(async (importieren) => {
      expect(
        await importieren('kanonisch-xml', xml, { nachbereitungBeiImport: 'saetze-und-verweise' }),
      ).toMatchObject({ art: 'neu' });
      eigeneDatei = suchverzeichnisNativ.dateien.get('gesetze/Probe_de-bund.xml');
      // Das andere Fenster veröffentlicht unter seiner eigenen Sperre einen fremden Eintrag.
      suchverzeichnisNativ.dateien.set('gesetze/Fremd_de-bund.xml', fremd);
      suchverzeichnisNativ.dateien.set('cache/suchverzeichnis.json', fremderStand);
      if (geaendert) {
        suchverzeichnisNativ.dateien.set(
          'gesetze/Probe_de-bund.xml',
          xml.replace('Inhalt', 'Fremd geändert'),
        );
        suchverzeichnisNativ.stempel.set('gesetze/Probe_de-bund.xml', ++suchverzeichnisNativ.zeit);
      }
      expect(
        await importieren('kanonisch-xml', xml.replaceAll('Probe', 'Neu'), {
          nachbereitungBeiImport: 'saetze-und-verweise',
        }),
      ).toMatchObject({ art: 'neu' });
    });
    await warteAufSpeicherBatchAbschluss();
    const gespeichert = suchverzeichnisNativ.dateien.get('cache/suchverzeichnis.json');
    if (!gespeichert) throw Error('Verzeichnisabschluss fehlt');
    const stand = JSON.parse(gespeichert);
    expect(stand.eintraege.map((e: { kurztitel: string }) => e.kurztitel).sort()).toEqual(
      geaendert ? ['Fremd', 'Neu'] : ['Fremd', 'Neu', 'Probe'],
    );
    expect(stand.abgeglichen).toBe(!geaendert);
    expect(suchverzeichnisNativ.dateien.get('gesetze/Probe_de-bund.xml')).toBe(
      geaendert ? xml.replace('Inhalt', 'Fremd geändert') : eigeneDatei,
    );
    expect(
      suchverzeichnisNativ.lesen.mock.calls.filter(
        ([pfad]) => pfad === 'cache/suchverzeichnis.json',
      ),
    ).toHaveLength(1);
    expect(
      suchverzeichnisNativ.invoke.mock.calls.filter(
        ([name, args]) =>
          name === 'atomar_datei_schreiben' && args.relativerPfad === 'cache/suchverzeichnis.json',
      ),
    ).toHaveLength(1);
  },
);
