// Geschützte Einzelmarkierungslöschung (P5): echte Prüfkette, Quellsperren und Dateispeicher, nur native Grenzen ersetzt.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { beforeEach, expect, it, vi } from 'vitest';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Zeilenvoraussetzung } from '@/lib/markierungen/markierungskonflikte/markierungskonflikteZeilen';
import { identitaetsSchluessel } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';

const m = vi.hoisted(() => {
  const stoerung: { schreibfehler?: string; nachMarkierungsschreiben?: () => void } = {};
  return {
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
  return dateiAttrappen(m.dateien, m.lesen);
});

let eintragsbearbeitung: typeof import('@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index');
let markierungen: typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
const ausgang = gesetzesreferenz();
const ziel = gesetzesreferenz({ kurztitel: 'GG' });
const eintrag = markierungsEintrag({
  typ: 'verweismarkierung',
  verweisinhalt: {
    verweistext: '§ 1 GG',
    verweisziele: [
      verweisziel({
        typ: 'zielnorm',
        gesetz: ziel,
        bezeichnung: '§ 1',

        elementstand: { textlaenge: 999 },
        verweistextZeichenbereich: [0, 6],
      }),
    ],
  },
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
  m.dateien.set('gesetze/GG_de-bund.xml', gesetzXml('GG'));
  m.lesen.mockImplementation(async (pfad: string) => {
    const inhalt = m.dateien.get(pfad.replace('/daten/LexLata/', ''));
    if (inhalt === undefined) throw Error('Datei fehlt');
    return inhalt;
  });
  const gehalten = m.gehalten;
  gehalten.clear();
  m.stoerung.schreibfehler = undefined;
  m.stoerung.nachMarkierungsschreiben = undefined;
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
      if (befehl.startsWith('pruefvorgang_')) return pruefvorgang(befehl, args.vorgaenge);
      if (befehl === 'hauptfenster_hinweis_senden') return;
      if (befehl === 'markierungskonflikte_fenster_oeffnen') return;
      throw Error(`Unerwarteter nativer Befehl: ${befehl}`);
    },
  );
  eintragsbearbeitung =
    await import('@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index');
  markierungen = await import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
  markierungen.initialisiereMarkierungen();
  await eintragsbearbeitung.hinzufuegenMarkierung(ausgang, eintrag, () => {});
  await markierungen.pruefeAlleMarkierungen(() => {});
  expect((await markierungen.ladeMarkierungskonflikteFuerAnzeige()).gesetze).toHaveLength(1);
  m.lesen.mockClear();
});

const schluessel = () => identitaetsSchluessel(eintrag);
const markierungsdatei = (gesetz = ausgang) =>
  `markierungen/${gesetz.kurztitel}_${gesetz.normgeber}-markierungen.xml`;
const titeldatei = (kurztitel: string) =>
  `nichtamtliche-titel/${kurztitel}_de-bund-nichtamtliche-titel.xml`;
const titelXml = (kurztitel: string) =>
  `<nichtamtlicheTitel><infos><gesetz normgeber="de-bund">${kurztitel}</gesetz></infos><inhalt/></nichtamtlicheTitel>`;
const konfliktdatei = () => m.dateien.get('markierungskonflikte.xml') ?? '';
const befehle = () => m.invoke.mock.calls.map(([befehl]) => befehl);
/** Ausgewählte Konfliktzeile zum Zielgesetz GG (Zeilenschlüssel nach Anzeigevertrag). */
const zielzeile = (zeilenart: Zeilenvoraussetzung['zeilenart']): Zeilenvoraussetzung => ({
  schluessel: `${schluessel()}:ziel:${gesetzesreferenzSchluessel(ziel)}:${zeilenart}`,
  zeilenart,
});
/** Der in der Anzeige ausgewählte Konflikt: unpassende Zielnorm im GG. */
const zielNormUnpassend = () => zielzeile('zielNormUnpassend');
const loesche = (konfliktzeile = zielNormUnpassend(), meldung?: () => void) =>
  markierungen.loescheAusgewaehlt(
    { art: 'markierung', gesetz: ausgang, schluessel: schluessel(), konfliktzeile },
    meldung,
  );
const gespeicherteEintraege = () => eintragsbearbeitung.ladeEintraege(ausgang);
const anzeigeEintraege = async () =>
  (await markierungen.ladeMarkierungskonflikteFuerAnzeige(() => {})).gesetze.flatMap((g) =>
    g.eintraege.map((e) => e.schluessel),
  );

/** Weitere Markierungen vor und nach der zu löschenden; ihre Angaben müssen erhalten bleiben. */
async function legeWeitereMarkierungenAn() {
  const weitere = [
    markierungsEintrag({ typ: 'kommentar', kommentarText: 'Vorher' }),
    markierungsEintrag({ typ: 'kommentar', kommentarText: 'Nachher' }),
  ];
  for (const e of weitere) await eintragsbearbeitung.hinzufuegenMarkierung(ausgang, e, () => {});
  return gespeicherteEintraege();
}

it('löscht die Markierung, solange der ausgewählte Konflikt besteht, und erhält alle übrigen Markierungen unverändert', async () => {
  const vorher = await legeWeitereMarkierungenAn();
  const andererNormgeber = gesetzesreferenz({ normgeber: 'de-by' });
  m.dateien.set('gesetze/BGB_de-by.xml', gesetzXml('BGB', 'de-by'));
  await eintragsbearbeitung.hinzufuegenMarkierung(andererNormgeber, eintrag, () => {});
  const fremd = m.dateien.get(markierungsdatei(andererNormgeber));
  expect(await anzeigeEintraege()).toContain(schluessel());

  expect(await loesche()).toEqual({ status: 'geloescht' });

  const nachher = await gespeicherteEintraege();
  expect(nachher).toEqual(vorher.filter((e) => identitaetsSchluessel(e) !== schluessel()));
  expect(nachher).toHaveLength(vorher.length - 1);
  expect(m.dateien.get(markierungsdatei(andererNormgeber))).toBe(fremd);
  const anzeige = (await markierungen.ladeMarkierungskonflikteFuerAnzeige(() => {})).gesetze;
  expect(anzeige.find((g) => istGleichesGesetz(g.gesetz, ausgang))).toBeUndefined();
  expect(anzeige.find((g) => istGleichesGesetz(g.gesetz, andererNormgeber))?.eintraege).toEqual([
    expect.objectContaining({ schluessel: schluessel() }),
  ]);
});

it('löscht nicht, wenn der ausgewählte Zielkonflikt entfallen ist, auch wenn ein anderer Konflikt verbleibt, und berichtigt den Prüfstand', async () => {
  const vorher = m.dateien.get(markierungsdatei());
  // Zwischen Anzeige und Aktion: Zielnorm entfällt, aus "unpassend" wird "fehlt".
  m.dateien.set('gesetze/GG_de-bund.xml', gesetzXml('GG').replace('§ 1', '§ 2'));
  m.invoke.mockClear();

  expect(await loesche()).toEqual({ status: 'nichtGeloescht', grund: 'konfliktEntfallen' });

  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
  expect(konfliktdatei()).toContain('ziel-norm-fehlt');
  expect(konfliktdatei()).not.toContain('ziel-norm-unpassend');
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
});

it('löscht nicht, wenn nur die Mehrdeutigkeitsunterscheidung der gewählten Zielnorm entfällt', async () => {
  m.dateien.set('gesetze/GG_de-bund.xml', gesetzXml('GG').replace('§ 1', '§ 2'));
  await markierungen.pruefeAlleMarkierungen(() => {});
  expect(await loesche(zielzeile('zielNormNichtEindeutig'))).toEqual({
    status: 'nichtGeloescht',
    grund: 'konfliktEntfallen',
  });
  expect(await gespeicherteEintraege()).toHaveLength(1);
});

it('löscht nicht bei Wechsel der eigenen Konfliktart derselben Markierung', async () => {
  const kommentar = markierungsEintrag({ typ: 'kommentar', kommentarText: 'Notiz' });
  await eintragsbearbeitung.hinzufuegenMarkierung(ausgang, kommentar, () => {});
  m.dateien.set('gesetze/BGB_de-bund.xml', gesetzXml('BGB').replace('Text.', 'Geänderter Text.'));
  await markierungen.pruefeAlleMarkierungen(() => {});
  const anzeige = (await markierungen.ladeMarkierungskonflikteFuerAnzeige(() => {})).gesetze;
  const angezeigt = anzeige
    .flatMap((g) => g.eintraege)
    .find((e) => e.schluessel === identitaetsSchluessel(kommentar));
  if (!angezeigt) throw new Error('Kommentar mit Konflikt erwartet.');
  const [zeile] = markierungen.konfliktzeilenVonEintrag(angezeigt);
  expect(zeile?.zeilenart).toBe('pauschalerBezugUnpassend');
  if (!zeile) throw new Error('Konfliktzeile erwartet.');
  const kommentarLoeschen = () =>
    markierungen.loescheAusgewaehlt({
      art: 'markierung',
      gesetz: ausgang,
      schluessel: identitaetsSchluessel(kommentar),
      konfliktzeile: zeile,
    });
  // Ausgangsnorm entfällt: aus "unpassend" wird "fehlt" bei gleicher Auswahlidentität.
  m.dateien.set('gesetze/BGB_de-bund.xml', gesetzXml('BGB').replace('§ 1', '§ 9'));

  expect(await kommentarLoeschen()).toEqual({
    status: 'nichtGeloescht',
    grund: 'konfliktEntfallen',
  });
  expect((await gespeicherteEintraege()).map(identitaetsSchluessel)).toContain(
    identitaetsSchluessel(kommentar),
  );
  expect(konfliktdatei()).toContain('pauschaler-bezug-fehlt');
});

it('meldet eine fehlende Markierung und entfernt ihren Befund gezielt aus dem Prüfstand', async () => {
  m.dateien.set(
    markierungsdatei(),
    m.dateien
      .get(markierungsdatei())
      ?.replace(/<verweismarkierung[\s\S]*<\/verweismarkierung>/, '') ?? '',
  );
  expect(await gespeicherteEintraege()).toHaveLength(0);
  expect(await loesche()).toEqual({ status: 'nichtGeloescht', grund: 'markierungFehlt' });
  expect(await anzeigeEintraege()).not.toContain(schluessel());
});

it('löscht bei mehrdeutiger Markierungsidentität nichts', async () => {
  const xml = m.dateien.get(markierungsdatei()) ?? '';
  const element = /<verweismarkierung[\s\S]*<\/verweismarkierung>/.exec(xml)?.[0] ?? '';
  expect(element).not.toBe('');
  m.dateien.set(markierungsdatei(), xml.replace(element, element + element));
  const doppelt = m.dateien.get(markierungsdatei());
  expect(await loesche()).toEqual({ status: 'nichtGeloescht', grund: 'identitaetMehrdeutig' });
  expect(m.dateien.get(markierungsdatei())).toBe(doppelt);
});

it.each([
  ['beschädigtem Zielgesetz', 'gesetze/GG_de-bund.xml'],
  ['beschädigter Titeldatei des Zielgesetzes', titeldatei('GG')],
  ['beschädigter Titeldatei des Ausgangsgesetzes', titeldatei('BGB')],
])('löscht bei %s nicht und meldet den Quellenfehler', async (_fall, pfad) => {
  const vorher = m.dateien.get(markierungsdatei());
  m.dateien.set(pfad, 'beschädigt');
  const ergebnis = await loesche();
  expect(ergebnis.status).toBe('fehlgeschlagen');
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
  await expect(
    markierungen.loescheAusgewaehlt({
      art: 'markierung',
      gesetz: ausgang,
      schluessel: schluessel(),
      konfliktzeile: zielNormUnpassend(),
    }),
  ).resolves.toMatchObject({ status: 'fehlgeschlagen' });
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
});

it('prüft und löscht unter den Sperren von Markierungsbestand, Ausgangs- und Zielgesetz samt Titeldateien, ohne Konfliktdateisperre oder fremde Quellen', async () => {
  m.dateien.set(titeldatei('GG'), titelXml('GG'));
  m.dateien.set('gesetze/Unbeteiligt_de-bund.xml', 'beschädigt');
  let gesperrtBeimLesen: string[] = [];
  m.lesen.mockImplementation(async (pfad: string) => {
    const relativ = pfad.replace('/daten/LexLata/', '');
    if (relativ === 'gesetze/GG_de-bund.xml' && m.gehalten.has(markierungsdatei()))
      gesperrtBeimLesen = [...m.gehalten];
    const inhalt = m.dateien.get(relativ);
    if (inhalt === undefined) throw Error('Datei fehlt');
    return inhalt;
  });
  m.lesen.mockClear();
  m.invoke.mockClear();

  expect(await loesche()).toEqual({ status: 'geloescht' });

  expect(gesperrtBeimLesen).toEqual(
    expect.arrayContaining([
      markierungsdatei(),
      'gesetze/BGB_de-bund.xml',
      'gesetze/GG_de-bund.xml',
      titeldatei('BGB'),
      titeldatei('GG'),
    ]),
  );
  expect(gesperrtBeimLesen).not.toContain('markierungskonflikte.xml');
  const gelesen = m.lesen.mock.calls.map(([pfad]) => String(pfad));
  expect(gelesen.some((p) => p.includes('Unbeteiligt'))).toBe(false);
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
});

it('berücksichtigt eine während der Vorbereitung geänderte Zielquelle erst unter der Sperre', async () => {
  const vorher = m.dateien.get(markierungsdatei());
  let geaendert = false;
  m.lesen.mockImplementation(async (pfad: string) => {
    const relativ = pfad.replace('/daten/LexLata/', '');
    // Vorablesen ohne Quellsperre; danach entfällt die Zielnorm, bevor gesperrt wird.
    if (relativ === markierungsdatei() && !m.gehalten.has(markierungsdatei()) && !geaendert) {
      geaendert = true;
      m.dateien.set('gesetze/GG_de-bund.xml', gesetzXml('GG').replace('§ 1', '§ 2'));
    }
    const inhalt = m.dateien.get(relativ);
    if (inhalt === undefined) throw Error('Datei fehlt');
    return inhalt;
  });
  expect(await loesche()).toEqual({ status: 'nichtGeloescht', grund: 'konfliktEntfallen' });
  expect(geaendert).toBe(true);
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);
});

it('wartet mit einer gleichzeitigen Titeländerung, bis Prüfung und Löschung abgeschlossen sind', async () => {
  let freigeben!: () => void;
  const angehalten = new Promise<void>((weiter) => (freigeben = weiter));
  let imGeschuetztenSchritt!: () => void;
  const erreicht = new Promise<void>((weiter) => (imGeschuetztenSchritt = weiter));
  m.lesen.mockImplementation(async (pfad: string) => {
    const relativ = pfad.replace('/daten/LexLata/', '');
    if (relativ === titeldatei('GG') && m.gehalten.has(markierungsdatei())) {
      imGeschuetztenSchritt();
      await angehalten;
    }
    const inhalt = m.dateien.get(relativ);
    if (inhalt === undefined) throw Error('Datei fehlt');
    return inhalt;
  });
  const loeschung = loesche();
  await erreicht;
  let titelGesperrt = false;
  const titelsperre = m
    .invoke('datei_sperre_erwerben', { relativerPfad: titeldatei('GG') })
    .then((token: string) => {
      titelGesperrt = true;
      return m.invoke('datei_sperre_freigeben', { token });
    });
  await new Promise((weiter) => setTimeout(weiter, 10));
  expect(titelGesperrt).toBe(false);
  freigeben();
  expect(await loeschung).toEqual({ status: 'geloescht' });
  await titelsperre;
  expect(titelGesperrt).toBe(true);
});

it('meldet einen Speicherfehler ohne Löschung und einen Nachprüffehler nach erfolgter Löschung', async () => {
  const vorher = m.dateien.get(markierungsdatei());
  m.stoerung.schreibfehler = markierungsdatei();
  expect((await loesche()).status).toBe('fehlgeschlagen');
  expect(m.dateien.get(markierungsdatei())).toBe(vorher);

  // Nach dem Schreiben der Markierungsdatei scheitert die Konfliktdatei (Nachprüfung).
  m.stoerung.schreibfehler = undefined;
  m.stoerung.nachMarkierungsschreiben = () =>
    (m.stoerung.schreibfehler = 'markierungskonflikte.xml');
  const meldung = vi.fn();
  const ergebnis = await loesche(zielNormUnpassend(), meldung);
  expect(ergebnis.status).toBe('geloescht');
  expect(await gespeicherteEintraege()).toHaveLength(0);
  expect(konfliktdatei()).toContain('pruefstatus="fehlgeschlagen"');
  expect(meldung).toHaveBeenCalledWith(
    expect.objectContaining({ anlass: 'pruefabschluss', typ: 'fehler' }),
  );
});
