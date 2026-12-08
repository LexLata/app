// Geschützte gesetzesweite Löschungen (P6) und Sammellöschung (P7): echte Prüfkette, Quellsperren und Dateispeicher, nur native Grenzen ersetzt.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { beforeEach, expect, it, vi } from 'vitest';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

const m = vi.hoisted(() => {
  const stoerung: {
    schreibfehler?: string;
    nachMarkierungsschreiben?: () => void;
    existenzfehler?: boolean;
    nachSperre?: (pfad: string) => void;
  } = {};
  return {
    gesperrtBeimLoeschen: new Array<string>(),
    stoerung,
    dateien: new Map<string, string>(),
    lesen: vi.fn(),
    invoke: vi.fn(),
    ereignis: vi.fn(),
    beimKonfliktschreiben: vi.fn(),
    vollbedarf: false,
    gehalten: new Set<string>(),
  };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(m.invoke) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
}));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: m.ereignis }));
vi.mock('@tauri-apps/plugin-fs', async () => {
  const { dateiAttrappen } = await import('@/test/plattform/dateiAttrappen');
  const attrappen = dateiAttrappen(m.dateien, m.lesen);
  return {
    ...attrappen,
    exists: async (pfad: string) => {
      if (m.stoerung.existenzfehler) throw Error('Zugriff verweigert');
      return attrappen.exists(pfad);
    },
  };
});

let eintragsbearbeitung: typeof import('@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index');
let loescheGesetzesweit: typeof import('./konfliktaktionen/konfliktaktionen.loeschen').loescheGesetzesweit;
let markierungen: typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
const bgb = gesetzesreferenz();
const bgbBayern = gesetzesreferenz({ normgeber: 'de-by' });
const titelmarkierung = (bezugstext = 'Alter') =>
  markierungsEintrag({
    typ: 'hervorhebung',
    textstelle: {
      pfad: { typ: 'bereich', bereich: 'nichtamtlicherTitel' },
      zeichenbereichStart: 0,
      zeichenbereichEnde: bezugstext.length,
    },
    bezugstext,
  });
function gesetzXml(kurztitel: string, normgeber = 'de-bund') {
  return `<gesetz><infos><kurztitel>${kurztitel}</kurztitel><langtitel>${kurztitel}</langtitel><normgeber>${normgeber}</normgeber></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)">Text.</absatz></text></norm></inhalt></gesetz>`;
}

function pflichtangabe<T>(wert: T | undefined): T {
  if (wert === undefined) throw new Error('Pflichtangabe im nativen Testaufruf fehlt.');
  return wert;
}

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  m.dateien.clear();
  m.dateien.set('markierungskonflikte.xml', '<markierungskonflikte pruefstatus="aktuell"/>');
  m.dateien.set('gesetze/BGB_de-bund.xml', gesetzXml('BGB'));
  m.dateien.set('gesetze/BGB_de-by.xml', gesetzXml('BGB', 'de-by'));
  m.dateien.set(titeldatei(bgb), titelXml(bgb));
  m.lesen.mockImplementation(async (pfad: string) => {
    const inhalt = m.dateien.get(pfad.replace('/daten/LexLata/', ''));
    if (inhalt === undefined) throw Error('Datei fehlt');
    return inhalt;
  });
  const gehalten = m.gehalten;
  gehalten.clear();
  m.stoerung.schreibfehler = undefined;
  m.stoerung.nachMarkierungsschreiben = undefined;
  m.stoerung.existenzfehler = false;
  m.stoerung.nachSperre = undefined;
  m.gesperrtBeimLoeschen = [];
  const wartende = new Map<string, (() => void)[]>();
  const quellen = new Set<string>();
  const pruefungen = new Set<string>();
  let nummer = 0;
  m.vollbedarf = false;
  // Nativer Änderungszähler: jede Vorgangsänderung und jedes Schreiben der
  // Konfliktdatei; Fortsetzen meldet, ob seit dem Unterbrechen etwas geschah.
  let aenderungen = 0;
  const unterbrochenBei = new Map<string, number>();
  function pruefvorgang(befehl: string, vorgaenge: readonly string[] = []) {
    if (!['pruefvorgang_abfragen', 'pruefvorgang_quellen_abwarten'].includes(befehl)) aenderungen++;
    if (befehl === 'pruefvorgang_registrieren') {
      const vorgang = `v${++nummer}`;
      quellen.add(vorgang);
      pruefungen.add(vorgang);
      return vorgang;
    }
    if (
      [
        'pruefvorgang_quelle_abschliessen',
        'pruefvorgang_fehler',
        'pruefvorgang_abbrechen',
      ].includes(befehl)
    )
      for (const id of vorgaenge ?? []) quellen.delete(id);
    if (befehl === 'pruefvorgang_teilpruefung_abschliessen')
      for (const id of vorgaenge ?? []) pruefungen.delete(id);
    if (befehl === 'pruefvorgang_vollbedarf' || befehl === 'pruefvorgang_fehler')
      m.vollbedarf = true;
    if (befehl === 'pruefvorgang_wiederholung_uebernehmen') return false;
    if (befehl === 'pruefvorgang_vollpruefung_abschliessen') {
      m.vollbedarf = false;
      pruefungen.clear();
    }
    if (befehl.startsWith('pruefvorgang_'))
      return {
        offeneQuellen: quellen.size,
        offenePruefungen: pruefungen.size,
        vollbedarf: m.vollbedarf,
      };
  }
  // Der Token ist hier der Pfad; Unterbrechen gibt frei, Fortsetzen erwirbt
  // in derselben Warteschlange neu.
  async function sperre(befehl: string, args: { relativerPfad?: string; token?: string }) {
    if (befehl === 'datei_sperre_erwerben' || befehl === 'datei_sperre_fortsetzen') {
      const pfad = pflichtangabe(args.relativerPfad ?? args.token);
      if (gehalten.has(pfad))
        await new Promise<void>((weiter) => {
          const queue = wartende.get(pfad) ?? [];
          queue.push(weiter);
          wartende.set(pfad, queue);
        });
      gehalten.add(pfad);
      m.stoerung.nachSperre?.(pfad);
      if (befehl === 'datei_sperre_erwerben') return pfad;
      const unveraendert = unterbrochenBei.get(pfad) === aenderungen;
      unterbrochenBei.delete(pfad);
      return unveraendert;
    }
    const token = pflichtangabe(args.token);
    if (befehl === 'datei_sperre_unterbrechen') unterbrochenBei.set(token, aenderungen);
    const naechster = wartende.get(token)?.shift();
    if (naechster) naechster();
    else gehalten.delete(token);
    return undefined;
  }
  m.invoke.mockImplementation(
    async (
      befehl: string,
      args: {
        relativerPfad?: string;
        token?: string;
        inhalt?: string;
        vorgaenge?: string[];
      },
    ) => {
      if (befehl.startsWith('datei_sperre_')) return sperre(befehl, args);
      if (befehl === 'atomar_datei_schreiben') {
        if (args.relativerPfad === m.stoerung.schreibfehler)
          throw Error('Schreiben fehlgeschlagen');
        if (args.relativerPfad === 'markierungskonflikte.xml') {
          aenderungen++;
          m.beimKonfliktschreiben(pflichtangabe(args.inhalt));
        }
        m.dateien.set(pflichtangabe(args.relativerPfad), pflichtangabe(args.inhalt));
        if (args.relativerPfad?.startsWith('markierungen/'))
          m.stoerung.nachMarkierungsschreiben?.();
        return;
      }
      if (befehl === 'app_daten_loeschen') {
        m.gesperrtBeimLoeschen = [...gehalten];
        m.dateien.delete(pflichtangabe(args.relativerPfad));
        return;
      }
      if (befehl.startsWith('pruefvorgang_')) return pruefvorgang(befehl, args.vorgaenge);
      if (befehl === 'hauptfenster_hinweis_senden') return;
      if (befehl === 'markierungskonflikte_fenster_oeffnen') return;
      throw Error(`Unerwarteter nativer Befehl: ${befehl}`);
    },
  );
  eintragsbearbeitung =
    await import('@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index');
  markierungen = await import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
  ({ loescheGesetzesweit } = await import('./konfliktaktionen/konfliktaktionen.loeschen'));
  markierungen.initialisiereMarkierungen();
  for (const gesetz of [bgb, bgbBayern]) {
    await eintragsbearbeitung.hinzufuegenMarkierung(gesetz, titelmarkierung(), () => {});
    await eintragsbearbeitung.hinzufuegenMarkierung(
      gesetz,
      markierungsEintrag({ typ: 'kommentar', kommentarText: 'Notiz' }),
      () => {},
    );
  }
  await markierungen.pruefeAlleMarkierungen(() => {});
  m.lesen.mockClear();
  m.invoke.mockClear();
});

function markierungsdatei(gesetz: Gesetzesreferenz = bgb) {
  return `markierungen/${gesetz.kurztitel}_${gesetz.normgeber}-markierungen.xml`;
}
function titeldatei(gesetz: Gesetzesreferenz) {
  return `nichtamtliche-titel/${gesetz.kurztitel}_${gesetz.normgeber}-nichtamtliche-titel.xml`;
}
function titelXml(gesetz: Gesetzesreferenz) {
  return `<nichtamtlicheTitel><infos><gesetz normgeber="${gesetz.normgeber}">${gesetz.kurztitel}</gesetz></infos><inhalt><norm><bezeichnung>§ 1</bezeichnung><titel>Alter Titel</titel></norm></inhalt></nichtamtlicheTitel>`;
}
const gesetzdatei = 'gesetze/BGB_de-bund.xml';
const befehle = () => m.invoke.mock.calls.map(([befehl]) => befehl);
const anzeige = async () =>
  (await markierungen.ladeMarkierungskonflikteFuerAnzeige(() => {})).gesetze;
const block = async (gesetz: Gesetzesreferenz) =>
  (await anzeige()).find((g) => istGleichesGesetz(g.gesetz, gesetz));

/** Liest mit eigener Prüfung; `beiGesperrt` läuft einmal, sobald die Markierungsdatei gesperrt ist. */
function lesenMit(beiGesperrt: (relativ: string) => Promise<void> | void) {
  m.lesen.mockImplementation(async (pfad: string) => {
    const relativ = pfad.replace('/daten/LexLata/', '');
    await beiGesperrt(relativ);
    const inhalt = m.dateien.get(relativ);
    if (inhalt === undefined) throw Error('Datei fehlt');
    return inhalt;
  });
}

async function gesetzFehlt() {
  m.dateien.delete(gesetzdatei);
  await markierungen.pruefeAlleMarkierungen(() => {});
  expect((await block(bgb))?.fehlendesGesetz).toBe(true);
  m.lesen.mockClear();
  m.invoke.mockClear();
}

async function titeldateiFehlt() {
  m.dateien.delete(titeldatei(bgb));
  await markierungen.pruefeAlleMarkierungen(() => {});
  expect((await block(bgb))?.nichtamtlicheTitelXmlFehlt).toBe(true);
  m.lesen.mockClear();
  m.invoke.mockClear();
}

// ---------------------------------------------------------------------------
// Datensatz eines fehlenden Gesetzes
// ---------------------------------------------------------------------------

it('löscht den Datensatz des weiterhin fehlenden Gesetzes samt hinzugekommener Einträge, ohne ihn zu lesen, und lässt den gleichen Kurztitel anderer Normgeber unberührt', async () => {
  await gesetzFehlt();
  // Nach der Anzeige hinzugekommen (Datei direkt geändert, ohne Gesetz anlegbar).
  m.dateien.set(
    markierungsdatei(),
    (m.dateien.get(markierungsdatei()) ?? '').replace('Notiz', 'Notiz, neu ergänzt'),
  );
  const fremd = m.dateien.get(markierungsdatei(bgbBayern));
  const geleseneVorLoeschung: string[] = [];
  lesenMit((relativ) => {
    if (m.dateien.has(markierungsdatei())) geleseneVorLoeschung.push(relativ);
  });
  expect(await loescheGesetzesweit({ art: 'datensatz', gesetz: bgb })).toEqual({
    status: 'geloescht',
  });

  expect(m.dateien.has(markierungsdatei())).toBe(false);
  expect(m.dateien.get(markierungsdatei(bgbBayern))).toBe(fremd);
  // Weder vor noch unter den Sperren eigens gelesen (nur Folgeprüfung nach dem Löschen).
  expect(geleseneVorLoeschung).not.toContain(markierungsdatei());
  expect(await block(bgb)).toBeUndefined();
  // Der gesetzesweite Befund des gleichnamigen Gesetzes eines anderen Normgebers bleibt.
  expect((await block(bgbBayern))?.nichtamtlicheTitelXmlFehlt).toBe(true);
  expect(m.gesperrtBeimLoeschen).toEqual(expect.arrayContaining([markierungsdatei(), gesetzdatei]));
  expect(m.gesperrtBeimLoeschen).not.toContain('markierungskonflikte.xml');
  expect(m.gesperrtBeimLoeschen).not.toContain(markierungsdatei(bgbBayern));
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
});

it('löscht bei Wiederimport während der Bestätigung nichts und berichtigt den Befund', async () => {
  await gesetzFehlt();
  const vorher = m.dateien.get(markierungsdatei());
  // Wiederimport, während der Dialog offen ist (keine Sperre gehalten).
  m.dateien.set(gesetzdatei, gesetzXml('BGB'));
  expect(m.gehalten.size).toBe(0);

  expect(await loescheGesetzesweit({ art: 'datensatz', gesetz: bgb })).toEqual({
    status: 'nichtGeloescht',
    grund: 'gesetzVorhanden',
  });
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
  expect((await block(bgb))?.fehlendesGesetz).toBeUndefined();
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
});

it('schließt einen Wiederimport zwischen Prüfung und Löschung aus: der Import wartet auf die Gesetzdateisperre', async () => {
  await gesetzFehlt();
  let importGesperrt = false;
  let importErgebnis: Promise<unknown> | undefined;
  // Sobald die Gesetzdatei für die Löschung gesperrt ist, versucht ein Import sie zu sperren.
  m.stoerung.nachSperre = (pfad) => {
    if (pfad !== gesetzdatei || importErgebnis) return;
    importErgebnis = m
      .invoke('datei_sperre_erwerben', { relativerPfad: gesetzdatei })
      .then((token: string) => {
        importGesperrt = true;
        m.dateien.set(gesetzdatei, gesetzXml('BGB'));
        return m.invoke('datei_sperre_freigeben', { token });
      });
  };
  const ergebnis = await loescheGesetzesweit({ art: 'datensatz', gesetz: bgb });
  expect(ergebnis).toEqual({ status: 'geloescht' });
  expect(m.dateien.has(markierungsdatei())).toBe(false);
  await importErgebnis;
  expect(importGesperrt).toBe(true);
});

it('löscht bei einem Fehler der Existenzprüfung nichts', async () => {
  await gesetzFehlt();
  const vorher = m.dateien.get(markierungsdatei());
  m.stoerung.existenzfehler = true;
  const ergebnis = await loescheGesetzesweit({ art: 'datensatz', gesetz: bgb });
  expect(ergebnis.status).toBe('fehlgeschlagen');
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
  await expect(
    markierungen.loescheAusgewaehlt({ art: 'datensatz', gesetz: bgb }),
  ).resolves.toMatchObject({ status: 'fehlgeschlagen' });
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
});

// ---------------------------------------------------------------------------
// Markierungen nichtamtlicher Titel bei fehlender Titeldatei
// ---------------------------------------------------------------------------

it('löscht alle Titelmarkierungen samt hinzugekommener und erhält übrige Markierungen unverändert', async () => {
  await titeldateiFehlt();
  // Nach der Anzeige hinzugekommen.
  const xml = m.dateien.get(markierungsdatei()) ?? '';
  const element = /<hervorhebung[\s\S]*?<\/hervorhebung>/.exec(xml)?.[0] ?? '';
  expect(element).not.toBe('');
  m.dateien.set(
    markierungsdatei(),
    xml.replace(element, element + element.replace(/Alter/g, 'Neuer')),
  );
  const vorher = await eintragsbearbeitung.ladeEintraege(bgb);
  expect(
    vorher.filter((e) => e.bezug.textstelle?.pfad.bereich === 'nichtamtlicherTitel'),
  ).toHaveLength(2);
  const fremd = m.dateien.get(markierungsdatei(bgbBayern));

  expect(await loescheGesetzesweit({ art: 'nichtamtlicheTitelXmlFehlt', gesetz: bgb })).toEqual({
    status: 'geloescht',
    anzahl: 2,
  });

  expect(await eintragsbearbeitung.ladeEintraege(bgb)).toEqual(
    vorher.filter((e) => e.bezug.textstelle?.pfad.bereich !== 'nichtamtlicherTitel'),
  );
  expect(m.dateien.get(markierungsdatei(bgbBayern))).toBe(fremd);
  expect((await block(bgb))?.nichtamtlicheTitelXmlFehlt).toBeUndefined();
});

it('löscht nichts, wenn die Titeldatei während der Bestätigung wiederhergestellt wurde, und berichtigt den Befund', async () => {
  await titeldateiFehlt();
  const vorher = m.dateien.get(markierungsdatei());
  m.dateien.set(titeldatei(bgb), titelXml(bgb));
  expect(m.gehalten.size).toBe(0);
  expect(await loescheGesetzesweit({ art: 'nichtamtlicheTitelXmlFehlt', gesetz: bgb })).toEqual({
    status: 'nichtGeloescht',
    grund: 'titeldateiVorhanden',
  });
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
  expect((await block(bgb))?.nichtamtlicheTitelXmlFehlt).toBeUndefined();
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
});

it('hält Markierungs-, Gesetz- und Titeldatei gesperrt; eine Wiederherstellung der Titeldatei wartet bis nach der Löschung', async () => {
  await titeldateiFehlt();
  let freigeben!: () => void;
  const angehalten = new Promise<void>((weiter) => (freigeben = weiter));
  let erreicht!: () => void;
  const imGeschuetztenSchritt = new Promise<void>((weiter) => (erreicht = weiter));
  let gesperrtBeimLesen: string[] = [];
  let einmal = false;
  lesenMit(async (relativ) => {
    if (relativ === gesetzdatei && m.gehalten.has(markierungsdatei()) && !einmal) {
      einmal = true;
      gesperrtBeimLesen = [...m.gehalten];
      erreicht();
      await angehalten;
    }
  });
  const loeschung = loescheGesetzesweit({ art: 'nichtamtlicheTitelXmlFehlt', gesetz: bgb });
  await imGeschuetztenSchritt;
  let wiederhergestellt = false;
  const wiederherstellung = m
    .invoke('datei_sperre_erwerben', { relativerPfad: titeldatei(bgb) })
    .then((token: string) => {
      wiederhergestellt = true;
      m.dateien.set(titeldatei(bgb), titelXml(bgb));
      return m.invoke('datei_sperre_freigeben', { token });
    });
  await new Promise((weiter) => setTimeout(weiter, 10));
  expect(wiederhergestellt).toBe(false);
  freigeben();
  expect((await loeschung).status).toBe('geloescht');
  await wiederherstellung;
  expect(wiederhergestellt).toBe(true);
  expect(gesperrtBeimLesen).toEqual(
    expect.arrayContaining([markierungsdatei(), gesetzdatei, titeldatei(bgb)]),
  );
  expect(gesperrtBeimLesen).not.toContain('markierungskonflikte.xml');
  expect(gesperrtBeimLesen).not.toContain(markierungsdatei(bgbBayern));
});

it('löscht bei beschädigter Titeldatei nichts (Quellenfehler ist kein Fehlen)', async () => {
  await titeldateiFehlt();
  const vorher = m.dateien.get(markierungsdatei());
  m.dateien.set(titeldatei(bgb), 'beschädigt');
  expect(
    (await loescheGesetzesweit({ art: 'nichtamtlicheTitelXmlFehlt', gesetz: bgb })).status,
  ).toBe('fehlgeschlagen');
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
  await expect(
    markierungen.loescheAusgewaehlt({ art: 'nichtamtlicheTitelXmlFehlt', gesetz: bgb }),
  ).resolves.toMatchObject({ status: 'fehlgeschlagen' });
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
});

it('meldet einen Speicherfehler ohne Löschung und einen Nachprüffehler nach erfolgter Löschung', async () => {
  await titeldateiFehlt();
  const vorher = m.dateien.get(markierungsdatei());
  m.stoerung.schreibfehler = markierungsdatei();
  expect(
    (await loescheGesetzesweit({ art: 'nichtamtlicheTitelXmlFehlt', gesetz: bgb })).status,
  ).toBe('fehlgeschlagen');
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);

  m.stoerung.schreibfehler = undefined;
  m.stoerung.nachMarkierungsschreiben = () =>
    (m.stoerung.schreibfehler = 'markierungskonflikte.xml');
  const meldung = vi.fn();
  const ergebnis = await loescheGesetzesweit(
    { art: 'nichtamtlicheTitelXmlFehlt', gesetz: bgb },
    meldung,
  );
  expect(ergebnis).toEqual(expect.objectContaining({ status: 'geloescht', anzahl: 1 }));
  expect(m.dateien.get('markierungskonflikte.xml')).toContain('pruefstatus="fehlgeschlagen"');
  expect(meldung).toHaveBeenCalledWith(
    expect.objectContaining({ anlass: 'pruefabschluss', typ: 'fehler' }),
  );
});

// ---------------------------------------------------------------------------
// Sammellöschung (P7)
// ---------------------------------------------------------------------------

const konfliktKommentar = (bezeichnung: string, kommentarText: string, textlaenge = 0) =>
  markierungsEintrag({
    typ: 'kommentar',
    kommentarText,
    ausgangsstelle: { typ: 'norm', bezeichnung },
    elementstand: { textlaenge },
  });
const normbezeichnung = (e: { ausgangsstelle: { typ: string } }) =>
  'bezeichnung' in e.ausgangsstelle ? e.ausgangsstelle.bezeichnung : undefined;
const nurBgb = async () => (await anzeige()).filter((g) => istGleichesGesetz(g.gesetz, bgb));
const sammel = (
  gesetze: Awaited<ReturnType<typeof anzeige>>,
  meldung?: Parameters<typeof markierungen.loescheAlleMitKonflikten>[1],
) => markierungen.loescheAlleMitKonflikten(gesetze, meldung);

/** Ergänzt Markierungen an Normen, die im Gesetz fehlen (direkter Bestandseintrag). */
const ergaenze = (...neu: ReturnType<typeof markierungsEintrag>[]) =>
  eintragsbearbeitung.aendereEintraege(bgb, (alle) => ({
    art: 'geaendert',
    eintraege: [...alle, ...neu],
    ergebnis: undefined,
  }));

async function legeKonflikteAn(...bezeichnungen: string[]) {
  await ergaenze(...bezeichnungen.map((b) => konfliktKommentar(b, b)));
  await markierungen.pruefeAlleMarkierungen(() => {});
  m.lesen.mockClear();
  m.invoke.mockClear();
}

it('Sammellöschung löscht weiterhin konfliktbehaftete ursprüngliche Einzelmarkierungen einmal und lässt konfliktfreie, fehlende und neue stehen', async () => {
  // § 8 mit passendem Elementstand: wird konfliktfrei, sobald die Norm existiert.
  await ergaenze(konfliktKommentar('§ 8', '§ 8', 'Text.'.length));
  await legeKonflikteAn('§ 9', '§ 7');
  const umfang = await nurBgb();
  expect(umfang[0]?.eintraege).toHaveLength(3);
  // Während der Bestätigung (keine Sperre gehalten): § 8 wird konfliktfrei,
  // § 7 entfernt, § 6 neu konfliktbehaftet angelegt.
  expect(m.gehalten.size).toBe(0);
  m.dateien.set(
    gesetzdatei,
    gesetzXml('BGB').replace(
      '</inhalt>',
      '<norm id="n8"><bezeichnung>§ 8</bezeichnung><text><absatz zahl="(1)">Text.</absatz></text></norm></inhalt>',
    ),
  );
  await eintragsbearbeitung.aendereEintraege(bgb, (alle) => ({
    art: 'geaendert',
    eintraege: alle.filter((e) => normbezeichnung(e) !== '§ 7'),
    ergebnis: undefined,
  }));
  await ergaenze(konfliktKommentar('§ 6', 'neu'));
  const vorher = await eintragsbearbeitung.ladeEintraege(bgb);
  const fremd = m.dateien.get(markierungsdatei(bgbBayern));

  // Doppelt übergebene Gruppe: keine doppelte Löschung oder Zählung.
  expect(await sammel([...umfang, ...umfang])).toEqual({
    geloescht: 1,
    datensaetzeGeloescht: [],
    konfliktfrei: 1,
    nichtVorhanden: 1,
    gesetzVorhanden: [],
    titeldateiVorhanden: [],
  });
  expect(await eintragsbearbeitung.ladeEintraege(bgb)).toEqual(
    vorher.filter((e) => normbezeichnung(e) !== '§ 9'),
  );
  expect(m.dateien.get(markierungsdatei(bgbBayern))).toBe(fremd);
  expect(m.gehalten.size).toBe(0);
});

it('Sammellöschung löscht gesetzesweite Gegenstände vorrangig samt hinzugekommener Einträge; wieder vorhandene Titeldatei schützt', async () => {
  await legeKonflikteAn('§ 9');
  await titeldateiFehlt();
  const umfang = await anzeige();
  expect(umfang.map((g) => [g.gesetz.normgeber, !!g.nichtamtlicheTitelXmlFehlt])).toEqual(
    expect.arrayContaining([
      ['de-bund', true],
      ['de-by', true],
    ]),
  );
  // Hinzugekommene Titelmarkierung bei BGB; Titeldatei des bayerischen BGB wiederhergestellt.
  await ergaenze(titelmarkierung('Neuester'));
  m.dateien.set(titeldatei(bgbBayern), titelXml(bgbBayern));
  const fremd = m.dateien.get(markierungsdatei(bgbBayern));
  expect(await sammel(umfang)).toEqual({
    geloescht: 3,
    datensaetzeGeloescht: [],
    konfliktfrei: 0,
    nichtVorhanden: 0,
    gesetzVorhanden: [],
    titeldateiVorhanden: [bgbBayern],
  });
  const verbleibend = await eintragsbearbeitung.ladeEintraege(bgb);
  expect(verbleibend.map((e) => e.typ)).toEqual(['kommentar']);
  expect(m.dateien.get(markierungsdatei(bgbBayern))).toBe(fremd);
  // Der überholte gesetzesweite Befund ist berichtigt.
  expect((await block(bgbBayern))?.nichtamtlicheTitelXmlFehlt).toBeUndefined();
});

it('Sammellöschung löscht den Datensatz des weiterhin fehlenden Gesetzes ohne Lesen; ein Wiederimport schützt ihn', async () => {
  await gesetzFehlt();
  const umfang = (await anzeige()).filter((g) => g.fehlendesGesetz);
  const gelesen: string[] = [];
  lesenMit((relativ) => {
    if (m.dateien.has(markierungsdatei())) gelesen.push(relativ);
  });
  const vorher = m.dateien.get(markierungsdatei());
  m.dateien.set(gesetzdatei, gesetzXml('BGB'));
  expect(await sammel(umfang)).toMatchObject({ datensaetzeGeloescht: [], gesetzVorhanden: [bgb] });
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);

  m.dateien.delete(gesetzdatei);
  gelesen.length = 0;
  expect(await sammel(umfang)).toMatchObject({ datensaetzeGeloescht: [bgb], gesetzVorhanden: [] });
  expect(m.dateien.has(markierungsdatei())).toBe(false);
  expect(gelesen).not.toContain(markierungsdatei());
  expect(m.dateien.has(markierungsdatei(bgbBayern))).toBe(true);
});

it('Sammellöschung meldet bei Speicherfehler den erreichten Teilfortschritt und bricht ohne Rücknahme ab', async () => {
  await legeKonflikteAn('§ 9');
  const umfang = await anzeige();
  const titelBayern = (await eintragsbearbeitung.ladeEintraege(bgbBayern)).length;
  expect(titelBayern).toBe(2);
  m.stoerung.schreibfehler = markierungsdatei(bgbBayern);
  const meldungen: unknown[] = [];
  const ergebnis = await sammel(umfang, (meldung) => meldungen.push(meldung));
  expect(ergebnis.geloescht).toBe(1);
  expect(ergebnis.fehler).toBeDefined();
  expect((await eintragsbearbeitung.ladeEintraege(bgb)).map((e) => e.typ).sort()).toEqual([
    'hervorhebung',
    'kommentar',
  ]);
  expect(await eintragsbearbeitung.ladeEintraege(bgbBayern)).toHaveLength(2);
  expect(JSON.stringify(meldungen)).toContain('Ein Teil der Markierungen wurde gelöscht.');
});
