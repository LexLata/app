// Verknüpfungsaktionen prüfen ihre Kandidaten erst bei Ausführung anhand aktueller
// Quellen und berichtigen überholte Befunde gezielt (P8); nur native Grenzen sind ersetzt.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { beforeEach, expect, it, vi } from 'vitest';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';

const m = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  lesen: vi.fn(),
  invoke: vi.fn(),
  ereignis: vi.fn(),
  beimKonfliktschreiben: vi.fn(),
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
  let vollbedarf = false;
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
    if (befehl === 'pruefvorgang_vollbedarf' || befehl === 'pruefvorgang_fehler') vollbedarf = true;
    if (befehl === 'pruefvorgang_wiederholung_uebernehmen') return false;
    if (befehl === 'pruefvorgang_vollpruefung_abschliessen') {
      vollbedarf = false;
      pruefungen.clear();
    }
    if (befehl.startsWith('pruefvorgang_'))
      return {
        offeneQuellen: quellen.size,
        offenePruefungen: pruefungen.size,
        vollbedarf,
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

const markierungsdatei = 'markierungen/BGB_de-bund-markierungen.xml';
const konfliktdatei = () => m.dateien.get('markierungskonflikte.xml') ?? '';
const befehle = () => m.invoke.mock.calls.map(([befehl]) => befehl as string);
const gelesen = () =>
  m.lesen.mock.calls.map(([pfad]) => String(pfad).replace('/daten/LexLata/', ''));
const markierungsschreiben = () =>
  m.invoke.mock.calls.filter(
    ([befehl, args]) =>
      befehl === 'atomar_datei_schreiben' && args.relativerPfad === markierungsdatei,
  );
const zielUnpassend = {
  zeilenart: 'zielNormUnpassend' as const,
  verweisziele: [{ bezeichnung: '§ 1' }],
};
/** Zwischen Anzeige und Ausführung entfällt die Zielnorm: aus „unpassend“ wird „fehlt“. */
function zielnormEntfaellt() {
  m.dateien.set('gesetze/GG_de-bund.xml', gesetzXml('GG').replace('§ 1', '§ 2'));
}
async function angezeigt() {
  const anzeige = await markierungen.ladeMarkierungskonflikteFuerAnzeige(() => {});
  return {
    gesetze: anzeige.gesetze,
    schluessel: pflichtangabe(anzeige.gesetze[0]?.eintraege[0]).schluessel,
  };
}
function bereiteBeobachtungVor() {
  m.dateien.set('gesetze/Unbeteiligt_de-bund.xml', 'beschädigt');
  m.lesen.mockClear();
  m.invoke.mockClear();
}
/** Gezielt: keine Vollprüfung und keine unbeteiligten Quellen (keine globale Verifikation). */
function erwarteNurGezielteNachpruefung() {
  expect(befehle()).not.toContain('pruefvorgang_vollpruefung_abschliessen');
  expect(gelesen()).not.toContain('gesetze/Unbeteiligt_de-bund.xml');
}

it('Sammelverknüpfung ohne tatsächlichen Kandidaten ändert nichts und berichtigt den Befund gezielt', async () => {
  const { gesetze } = await angezeigt();
  expect(markierungen.bietetSammelverknuepfungAn(gesetze)).toBe(true);
  zielnormEntfaellt();
  bereiteBeobachtungVor();

  const bericht = await markierungen.verknuepfeMitAktuellenNormen(gesetze, () => {});

  expect(bericht.zahlen).toEqual({ elementstaende: 0, verweisziele: 0, markierungen: 0 });
  expect(bericht.fehler).toEqual([]);
  expect(bericht.gesetze.map((g) => g.ergebnis.status)).toEqual(['unveraendert']);
  expect(markierungsschreiben()).toEqual([]);
  expect(konfliktdatei()).toContain('ziel-norm-fehlt');
  expect(konfliktdatei()).not.toContain('ziel-norm-unpassend');
  erwarteNurGezielteNachpruefung();
});

it('Sammelverknüpfung mit gemischten Kandidaten verknüpft nur weiterhin unpassende Zielnormen', async () => {
  const zweite = markierungsEintrag({
    typ: 'verweismarkierung',
    verweisinhalt: {
      verweistext: '§ 1 HGB',
      verweisziele: [
        verweisziel({
          typ: 'zielnorm',
          gesetz: gesetzesreferenz({ kurztitel: 'HGB' }),
          bezeichnung: '§ 1',
          elementstand: { textlaenge: 999 },
          verweistextZeichenbereich: [0, 7],
        }),
      ],
    },
  });
  m.dateien.set('gesetze/HGB_de-bund.xml', gesetzXml('HGB'));
  await eintragsbearbeitung.hinzufuegenMarkierung(ausgang, zweite, () => {});
  await markierungen.pruefeAlleMarkierungen(() => {});
  const { gesetze } = await angezeigt();
  expect(pflichtangabe(gesetze[0]).eintraege).toHaveLength(2);
  zielnormEntfaellt();
  bereiteBeobachtungVor();

  const bericht = await markierungen.verknuepfeMitAktuellenNormen(gesetze, () => {});

  expect(bericht.zahlen).toEqual({ elementstaende: 0, verweisziele: 1, markierungen: 1 });
  const nachher = await eintragsbearbeitung.ladeMarkierungen(ausgang);
  const hgb = nachher.find((e) => e.verweisinhalt?.verweistext === '§ 1 HGB');
  const gg = nachher.find((e) => e.verweisinhalt?.verweistext === '§ 1 GG');
  expect(hgb?.verweisinhalt?.verweisziele[0]?.elementstand).not.toEqual({ textlaenge: 999 });
  expect(gg?.verweisinhalt?.verweisziele[0]?.elementstand).toEqual({ textlaenge: 999 });
  expect(konfliktdatei()).toContain('ziel-norm-fehlt');
  expect(konfliktdatei()).not.toContain('ziel-norm-unpassend');
  erwarteNurGezielteNachpruefung();
});

it.each(['verknuepfen', 'entfernen'] as const)(
  'Einzelaktion (%s) bei entfallenem Befund ändert nichts und prüft nur diese Markierung nach',
  async (modus) => {
    const { schluessel } = await angezeigt();
    zielnormEntfaellt();
    bereiteBeobachtungVor();
    const vorher = m.dateien.get(markierungsdatei);

    const ergebnis = await markierungen.aktualisiereVerknuepfungMitErgebnis(
      ausgang,
      schluessel,
      ziel,
      modus,
      zielUnpassend,
      () => {},
    );

    expect(ergebnis).toMatchObject({ status: 'unveraendert', ergebnis: { markierungen: 0 } });
    expect(m.dateien.get(markierungsdatei)).toBe(vorher);
    expect(konfliktdatei()).toContain('ziel-norm-fehlt');
    erwarteNurGezielteNachpruefung();
  },
);

it('Einzelverknüpfung und Entfernen wirken bei fortbestehendem Befund unmittelbar', async () => {
  const { schluessel } = await angezeigt();
  bereiteBeobachtungVor();
  expect(
    await markierungen.aktualisiereVerknuepfungMitErgebnis(
      ausgang,
      schluessel,
      ziel,
      'verknuepfen',
      zielUnpassend,
      () => {},
    ),
  ).toMatchObject({ status: 'geaendert', ergebnis: { markierungen: 1, verweisziele: 1 } });
  expect(await markierungen.ladeMarkierungskonflikteFuerAnzeige()).toEqual({
    pruefstatus: 'aktuell',
    gesetze: [],
  });
  erwarteNurGezielteNachpruefung();
});

it('verändert bei mehrdeutiger Markierungsidentität nichts', async () => {
  const { schluessel } = await angezeigt();
  const xml = pflichtangabe(m.dateien.get(markierungsdatei));
  const element = pflichtangabe(/<verweismarkierung[\s\S]*<\/verweismarkierung>/.exec(xml)?.[0]);
  m.dateien.set(markierungsdatei, xml.replace(element, element + element));
  const doppelt = m.dateien.get(markierungsdatei);

  expect(
    await markierungen.aktualisiereVerknuepfungMitErgebnis(
      ausgang,
      schluessel,
      ziel,
      'verknuepfen',
      zielUnpassend,
      () => {},
    ),
  ).toMatchObject({ status: 'unveraendert' });
  expect(
    await markierungen.aktualisiereAusgangsVerknuepfungMitErgebnis(ausgang, schluessel, () => {}),
  ).toMatchObject({
    status: 'unveraendert',
  });
  expect(m.dateien.get(markierungsdatei)).toBe(doppelt);
});
