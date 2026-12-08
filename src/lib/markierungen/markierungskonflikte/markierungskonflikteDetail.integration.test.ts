// Detailprüfung bei Auswahl: echte Prüfkette und Dateispeicher, nur native Grenzen ersetzt.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { beforeEach, expect, it, vi } from 'vitest';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import { identitaetsSchluessel } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';

const m = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  lesen: vi.fn(),
  invoke: vi.fn(),
  ereignis: vi.fn(),
  beimKonfliktschreiben: vi.fn(),
  vollbedarf: false,
}));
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
  const gehalten = new Set<string>();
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
        if (args.relativerPfad === 'markierungskonflikte.xml') {
          aenderungen++;
          m.beimKonfliktschreiben(pflichtangabe(args.inhalt));
        }
        m.dateien.set(pflichtangabe(args.relativerPfad), pflichtangabe(args.inhalt));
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
const auswahl = () => ({ art: 'markierung' as const, gesetz: ausgang, schluessel: schluessel() });
const geleseneGesetze = () =>
  m.lesen.mock.calls.map(([pfad]) => String(pfad)).filter((p) => p.includes('/gesetze/'));
const befehle = () => m.invoke.mock.calls.map(([befehl]) => befehl);
const konfliktdatei = () => m.dateien.get('markierungskonflikte.xml') ?? '';

it('prüft nur die benötigten Quellen, erkennt einen neuen Zielkonflikt, speichert ihn und öffnet das Fenster', async () => {
  m.dateien.set('gesetze/Unbeteiligt_de-bund.xml', 'beschädigt');
  m.dateien.set('gesetze/GG_de-bund.xml', gesetzXml('GG').replace('§ 1', '§ 2'));
  m.invoke.mockClear();
  const detail = await markierungen.pruefeKonfliktDetail(auswahl(), () => {});
  expect(detail).toMatchObject({
    art: 'markierung',
    eintrag: { zielKonflikte: [expect.objectContaining({ gesetz: ziel, typ: 'zielNormFehlt' })] },
    angebote: {
      ziele: [
        expect.objectContaining({
          gesetz: ziel,
          zeilenart: 'zielNormFehlt',
          bezeichnung: '§ 1',
          verknuepfen: false,
          entfernen: true,
        }),
      ],
    },
  });
  expect(konfliktdatei()).toContain('ziel-norm-fehlt');
  expect(geleseneGesetze()).not.toContain('/daten/LexLata/gesetze/Unbeteiligt_de-bund.xml');
  await vi.waitFor(() => expect(befehle()).toContain('markierungskonflikte_fenster_oeffnen'));
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
});

it('bietet bei veränderter Zielnorm Verknüpfen und Entfernen an und schreibt einen unveränderten Befund nicht', async () => {
  m.beimKonfliktschreiben.mockClear();
  const detail = await markierungen.pruefeKonfliktDetail(auswahl());
  expect(detail).toMatchObject({
    art: 'markierung',
    markierung: { verweisinhalt: eintrag.verweisinhalt },
    eintrag: { zielKonflikte: [expect.objectContaining({ typ: 'zielNormUnpassend' })] },
    angebote: {
      ausgang: false,
      ziele: [
        {
          gesetz: ziel,
          zeilenart: 'zielNormUnpassend',
          bezeichnung: '§ 1',
          verknuepfen: true,
          entfernen: true,
        },
      ],
    },
  });
  expect(m.beimKonfliktschreiben).not.toHaveBeenCalled();
});

it('erkennt einen veränderten pauschalen Bezug und bietet die Ausgangsverknüpfung an', async () => {
  const kommentar = markierungsEintrag({
    typ: 'kommentar',
    kommentarText: 'Notiz',
  });
  await eintragsbearbeitung.hinzufuegenMarkierung(ausgang, kommentar, () => {});
  m.dateien.set('gesetze/BGB_de-bund.xml', gesetzXml('BGB').replace('Text.', 'Geänderter Text.'));
  const detail = await markierungen.pruefeKonfliktDetail({
    art: 'markierung',
    gesetz: ausgang,
    schluessel: identitaetsSchluessel(kommentar),
  });
  expect(detail).toMatchObject({
    eintrag: { eigenerKonflikt: 'pauschalerBezugUnpassend' },
    angebote: { ausgang: true, ziele: [] },
  });
});

it('liefert für eine nicht mehr vorhandene Markierung keinen Eintrag und keine Angebote', async () => {
  await eintragsbearbeitung.entferneMarkierung(ausgang, eintrag);
  const detail = await markierungen.pruefeKonfliktDetail(auswahl());
  expect(detail).toEqual({
    art: 'markierung',
    gesetz: ausgang,
    schluessel: schluessel(),
    angebote: { ausgang: false, ziele: [] },
  });
});

it('behandelt ein inzwischen fehlendes Gesetz der Markierung als Fehlen, nicht als Prüffehler', async () => {
  m.dateien.delete('gesetze/BGB_de-bund.xml');
  const vorher = konfliktdatei();
  const meldungen = vi.fn();
  const detail = await markierungen.pruefeKonfliktDetail(auswahl(), meldungen);
  expect(detail).toMatchObject({
    art: 'markierung',
    gesetz: ausgang,
    schluessel: schluessel(),
    angebote: { ausgang: false, ziele: [] },
  });
  expect(detail).not.toHaveProperty('eintrag');
  expect(meldungen).not.toHaveBeenCalled();
  expect(konfliktdatei()).toBe(vorher);
  expect(konfliktdatei()).toContain('pruefstatus="aktuell"');
  expect(m.vollbedarf).toBe(false);
});

it('bestätigt ein fehlendes Gesetz und prüft es nach dem Wiederimport neu', async () => {
  const xml = gesetzXml('BGB');
  m.dateien.delete('gesetze/BGB_de-bund.xml');
  await markierungen.pruefeAlleMarkierungen(() => {});
  expect(await markierungen.pruefeKonfliktDetail({ art: 'datensatz', gesetz: ausgang })).toEqual({
    art: 'datensatz',
    gesetz: ausgang,
    besteht: true,
  });
  m.dateien.set('gesetze/BGB_de-bund.xml', xml);
  expect(await markierungen.pruefeKonfliktDetail({ art: 'datensatz', gesetz: ausgang })).toEqual({
    art: 'datensatz',
    gesetz: ausgang,
    besteht: false,
  });
  const anzeige = await markierungen.ladeMarkierungskonflikteFuerAnzeige(() => {});
  expect(anzeige.gesetze[0]?.fehlendesGesetz).toBeFalsy();
  expect(anzeige.gesetze[0]?.eintraege[0]?.zielKonflikte).toEqual([
    expect.objectContaining({ typ: 'zielNormUnpassend' }),
  ]);
});

it('arbeitet einen offenen Vollbedarf zuerst ab und liefert danach das Detailergebnis', async () => {
  m.vollbedarf = true;
  m.invoke.mockClear();
  const detail = await markierungen.pruefeKonfliktDetail(auswahl());
  expect(detail).toMatchObject({ art: 'markierung', eintrag: { schluessel: schluessel() } });
  expect(befehle()).toContain('pruefvorgang_vollpruefung_abschliessen');
  expect(m.vollbedarf).toBe(false);
});

it('ist im Fehlerstand möglich und lässt den Prüfstatus fehlgeschlagen bestehen', async () => {
  m.dateien.set(
    'markierungskonflikte.xml',
    konfliktdatei().replace('pruefstatus="aktuell"', 'pruefstatus="fehlgeschlagen"'),
  );
  m.dateien.set('gesetze/GG_de-bund.xml', gesetzXml('GG').replace('§ 1', '§ 2'));
  m.invoke.mockClear();
  const detail = await markierungen.pruefeKonfliktDetail(auswahl());
  expect(detail).toMatchObject({
    eintrag: { zielKonflikte: [expect.objectContaining({ typ: 'zielNormFehlt' })] },
  });
  expect(konfliktdatei()).toContain('pruefstatus="fehlgeschlagen"');
  expect(konfliktdatei()).toContain('ziel-norm-fehlt');
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
});
