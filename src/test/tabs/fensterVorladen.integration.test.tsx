// @vitest-environment jsdom
// Startbarrieren und Leerlauf mit echten Hooks, Fensterbestand und Persistenz; nur native Grenzen ersetzt.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useOeffnenBereithaltung } from '@/hooks/app-start/app-start.index';
import { useGeladeneGesetze } from '@/hooks/gesetz-laden/useGeladeneGesetze';
import { importindexFixture, emrkFixture } from '@/test/import/europaImportFixtures';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import {
  erzeugeGeladeneGesetze,
  bereiteSuchverzeichnisVor,
} from '@/lib/gesetz-laden/gesetz-laden.index';
import {
  ladeAnzeigezeitpunkte,
  merkeAnzeige,
} from '@/lib/persistenz/nutzerdaten/zuletztAngezeigtSpeicher';
import { vergleicheSuchverzeichnisDateistempel } from '@/lib/persistenz/gesetz/gesetz.index';
import { erstelleSpeicherbericht } from '@/lib/utils/speicherMessung';
const ref = (kurztitel: string) => ({ kurztitel, normgeber: 'de-bund' });
let root: Root;
let container: HTMLElement;
let bestand: ReturnType<typeof erzeugeGeladeneGesetze>;
let callbacks: IdleRequestCallback[];
let protokoll: string[];
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  localStorage.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  callbacks = [];
  vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
    callbacks.push(callback);
    return callbacks.length;
  });
  protokoll = [];
  io.vorLesen = (pfad) => {
    protokoll.push(pfad.replace('/daten/LexLata/', ''));
    return undefined;
  };
  for (let i = 0; i < 12; i++) {
    const name = `G${i}`;
    io.dateien.set(
      `gesetze/${name}_de-bund.xml`,
      `<gesetz><infos><kurztitel>${name}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><titel>Titel</titel><text><absatz>Inhalt</absatz></text></norm></inhalt></gesetz>`,
    );
    merkeAnzeige(ref(name));
  }
  for (const name of ['de-bund', 'de-bw', 'eu'])
    io.dateien.set(`importindizes/${name}.xml`, importindexFixture(name, ''));
  io.dateien.set('resources/europa/europaKuratiert.json', '[]');
  io.dateien.set('resources/europa/EMRK_europarat.xml', emrkFixture);
  bestand = erzeugeGeladeneGesetze();
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  bestand.beenden();
  vi.unstubAllGlobals();
});
let indexfreigabe: () => void;
let indexvorbereitung: Promise<void>;
beforeEach(() => {
  indexvorbereitung = new Promise<void>((r) => {
    indexfreigabe = r;
  });
});
const vorbereiten = () => indexvorbereitung;
/** Gespeichertes Suchverzeichnis wie nach einem früheren App-Start; Protokolle danach leer. */
async function suchverzeichnisVorhanden() {
  expect(await bereiteSuchverzeichnisVor()).toBe(true);
  protokoll.length = 0;
  io.invoke.mockClear();
}
function Fenster({ start, indizes }: { start: boolean; indizes: boolean }) {
  useSuchverzeichnis(start);
  if (indizes) indexfreigabe();
  useOeffnenBereithaltung({
    fensterstart: start ? 'abgeschlossen' : 'laeuft',
    startaufgaben: {
      importindizesVorbereiten: vorbereiten,
      nachrangigeSchritteZurueckhalten: () => () => {},
    },
    vorladen: bestand.vorladen,
  });
  return null;
}
it('liest das Suchverzeichnis nach den Starttabs und lädt die zehn jüngsten Gesetze erst nach beiden Barrieren im Leerlauf', async () => {
  await suchverzeichnisVorhanden();
  await act(async () => root.render(<Fenster start={false} indizes={false} />));
  expect(protokoll).toEqual([]);
  expect(callbacks).toHaveLength(0);
  await act(async () => root.render(<Fenster start indizes={false} />));
  expect(protokoll).toContain('cache/suchverzeichnis.json');
  expect(callbacks).toHaveLength(0);
  await act(async () => root.render(<Fenster start indizes />));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(io.invoke.mock.calls.some(([name]) => name === 'gesetz_dateistempel_lesen')).toBe(true);
  });
  expect(protokoll.filter((p) => p.startsWith('gesetze/'))).toEqual([]);
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      callbacks.shift()?.({ didTimeout: false, timeRemaining: () => 20 });
      // Der Idlecallback startet das asynchrone Laden; maßgeblich ist sein öffentlicher Abschluss.
      await vi.waitFor(() => expect(bestand.holeGeladenes(ref(`G${11 - i}`))).toBeDefined());
    });
  }
  expect(callbacks).toHaveLength(0);
  expect(protokoll.filter((p) => p.startsWith('gesetze/'))).toHaveLength(10);
  expect(bestand.holeGeladenes(ref('G1'))).toBeUndefined();
  const { gesetze } = bestand.holeBestandsauskunft();
  expect(gesetze.map((g) => g.zustand)).toEqual(Array(10).fill('vorgeladen'));
  expect(erstelleSpeicherbericht().posten.map((p) => p.name)).toContain('Suchverzeichnis');
});
it('vergleicht Dateistempel ohne GesetzesXML und lädt bei unbekanntem Ordner nichts vor', async () => {
  expect(await vergleicheSuchverzeichnisDateistempel()).toMatchObject({ aktuell: false });
  expect(protokoll.filter((p) => p.startsWith('gesetze/'))).toEqual([]);
  const invoke = io.invoke.getMockImplementation();
  if (!invoke) throw new Error('Native Grenze fehlt');
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'gesetz_dateistempel_lesen') throw new Error('Ordner gesperrt');
    return invoke(name, args);
  });
  await act(async () => root.render(<Fenster start indizes />));
  await act(async () => new Promise((r) => setTimeout(r, 400)));
  expect(callbacks).toHaveLength(0);
  expect(protokoll.filter((p) => p.startsWith('gesetze/'))).toEqual([]);
});

function Teilstand() {
  const { eintraege } = useSuchverzeichnis();
  return <div>{eintraege.map((e) => e.kurztitel).join(',')}</div>;
}
it('zeigt ein veröffentlichtes Paket bereits während das folgende Paket noch eingelesen wird', async () => {
  const vorlage = io.dateien.get('gesetze/G0_de-bund.xml');
  if (!vorlage) throw new Error('Vorlage fehlt');
  io.dateien.clear();
  for (const name of ['A', 'B', 'C'])
    io.dateien.set(`gesetze/${name}_de-bund.xml`, vorlage.replaceAll('G0', name));
  let weiter = () => {};
  const warten = new Promise<void>((r) => {
    weiter = r;
  });
  let cBegonnen = false;
  io.vorLesen = (pfad) => {
    if (pfad.endsWith('/C_de-bund.xml')) {
      cBegonnen = true;
      return warten;
    }
    return undefined;
  };
  await act(async () => root.render(<Teilstand />));
  let lauf = Promise.resolve(true);
  await act(async () => {
    lauf = bereiteSuchverzeichnisVor();
  });
  try {
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(cBegonnen).toBe(true);
    });
    // Der fachliche Gesamtabschluss steht noch aus; A ist bereits suchbar.
    expect(container.textContent).toBe('A');
  } finally {
    await act(async () => {
      weiter();
      await lauf;
    });
  }
});
it('lädt die gemeinsamen Anzeigezeitpunkte für zwei Fenster in jeweils den eigenen Bestand vor', async () => {
  await suchverzeichnisVorhanden();
  const zweiterBestand = erzeugeGeladeneGesetze();
  // Browser gewährt jedem tatsächlich angeforderten Hintergrundschritt Budget.
  // Die Abnahme wartet auf beide öffentlichen Vorladeabschlüsse statt auf eine
  // angenommene Zahl von React-/Promise-Zwischenschritten.
  let naechsteAnfrage = 0;
  vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
    const id = ++naechsteAnfrage;
    queueMicrotask(() => callback({ didTimeout: false, timeRemaining: () => 20 }));
    return id;
  });
  let ersteAnmeldung = () => {};
  let zweiteAnmeldung = () => {};
  const ersterAbschluss = new Promise<void>((resolve) => {
    ersteAnmeldung = resolve;
  });
  const zweiterAbschluss = new Promise<void>((resolve) => {
    zweiteAnmeldung = resolve;
  });
  const erstesVorladen: typeof bestand.vorladen = async (referenzen) => {
    await bestand.vorladen(referenzen);
    ersteAnmeldung();
  };
  const zweitesVorladen: typeof bestand.vorladen = async (referenzen) => {
    await zweiterBestand.vorladen(referenzen);
    zweiteAnmeldung();
  };
  function ZweiFenster() {
    indexfreigabe();
    useOeffnenBereithaltung({
      fensterstart: 'abgeschlossen',
      startaufgaben: {
        importindizesVorbereiten: vorbereiten,
        nachrangigeSchritteZurueckhalten: () => () => {},
      },
      vorladen: erstesVorladen,
    });
    useOeffnenBereithaltung({
      fensterstart: 'abgeschlossen',
      startaufgaben: {
        importindizesVorbereiten: vorbereiten,
        nachrangigeSchritteZurueckhalten: () => () => {},
      },
      vorladen: zweitesVorladen,
    });
    return null;
  }
  try {
    await act(async () => {
      root.render(<ZweiFenster />);
    });
    let fertig = false;
    void Promise.all([ersterAbschluss, zweiterAbschluss]).then(() => {
      fertig = true;
    });
    // Bereitschaft und Vorladen folgen auf Effekte; jede Runde gibt React Gelegenheit dazu.
    await vi.waitFor(
      async () => {
        await act(async () => {});
        expect(fertig).toBe(true);
      },
      { timeout: 3000 },
    );
    for (const fenster of [bestand, zweiterBestand]) {
      expect(fenster.holeGeladenes(ref('G11'))).toBeDefined();
      expect(fenster.holeGeladenes(ref('G2'))).toBeDefined();
      expect(fenster.holeGeladenes(ref('G1'))).toBeUndefined();
    }
    expect(bestand.holeGeladenes(ref('G11'))).not.toBe(zweiterBestand.holeGeladenes(ref('G11')));
    expect(callbacks).toHaveLength(0);
  } finally {
    zweiterBestand.beenden();
  }
});

// Mobile: Fensterbestand aus useGeladeneGesetze, dieselbe gemeinsame Reihenfolge.
const mobilerBestandRef: { aktuell: ReturnType<typeof useGeladeneGesetze> } = { aktuell: null };
function MobilerBestand({ start }: { start: boolean }) {
  const eigener = useGeladeneGesetze({ dateibefundeAuchBeiEmpfaengerMelden: true });
  useEffect(() => {
    mobilerBestandRef.aktuell = eigener;
  });
  indexfreigabe();
  useOeffnenBereithaltung({
    fensterstart: start ? 'abgeschlossen' : 'laeuft',
    startaufgaben: {
      importindizesVorbereiten: vorbereiten,
      nachrangigeSchritteZurueckhalten: () => () => {},
    },
    vorladen: eigener?.vorladen,
  });
  return null;
}
async function leerlaufAbarbeiten() {
  for (let i = 0; i < 40 && callbacks.length; i++)
    await act(async () => {
      callbacks.shift()?.({ didTimeout: false, timeRemaining: () => 20 });
      await new Promise((r) => setTimeout(r, 0));
    });
}
function holeMobil() {
  if (!mobilerBestandRef.aktuell) throw new Error('Mobiler Bestand fehlt');
  return mobilerBestandRef.aktuell;
}
it('P3-A2 Mobile: lädt nach Indexbereitschaft die zehn jüngsten vorhandenen Gesetze absteigend, ohne Anzeigezeitpunkte zu ändern', async () => {
  // G11 gelöscht: fehlt im Ordner und wird übersprungen, ohne Ersatzsuche außerhalb der Grenze.
  io.dateien.delete('gesetze/G11_de-bund.xml');
  await suchverzeichnisVorhanden();
  const zeitpunkteVorher = [...ladeAnzeigezeitpunkte()];
  await act(async () => root.render(<MobilerBestand start={false} />));
  await act(async () => new Promise((r) => setTimeout(r, 400)));
  expect(callbacks).toHaveLength(0);
  await act(async () => root.render(<MobilerBestand start />));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(callbacks.length).toBeGreaterThan(0);
  });
  await leerlaufAbarbeiten();
  const geladen = protokoll.filter((p) => p.startsWith('gesetze/'));
  expect(geladen).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((i) => `gesetze/G${i}_de-bund.xml`));
  const mobil = holeMobil();
  expect(mobil.holeGeladenes(ref('G0'))).toBeUndefined();
  expect(mobil.holeBestandsauskunft().gesetze.map((g) => g.zustand)).toEqual(
    Array(10).fill('vorgeladen'),
  );
  expect([...ladeAnzeigezeitpunkte()]).toEqual(zeitpunkteVorher);
});
it('P3-A2 Mobile: bereits geladene Gesetze werden nicht erneut gelesen; Nutzeröffnung während Vorladen setzt sich durch', async () => {
  await suchverzeichnisVorhanden();
  await act(async () => root.render(<MobilerBestand start={false} />));
  const mobil = holeMobil();
  await act(async () => {
    await mobil.ladeGesetz(ref('G10'));
  });
  protokoll.length = 0;
  await act(async () => root.render(<MobilerBestand start />));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(callbacks.length).toBeGreaterThan(0);
  });
  // Erster Leerlaufschritt (G11) läuft; Nutzer öffnet G0 außerhalb der Vorladeliste.
  await act(async () => {
    callbacks.shift()?.({ didTimeout: false, timeRemaining: () => 20 });
    await new Promise((r) => setTimeout(r, 0));
  });
  let nutzer: Awaited<ReturnType<typeof mobil.ladeGesetz>> | undefined;
  await act(async () => {
    nutzer = await mobil.ladeGesetz(ref('G0'));
  });
  expect(nutzer?.status).toBe('geladen');
  await leerlaufAbarbeiten();
  const geladen = protokoll.filter((p) => p.startsWith('gesetze/'));
  expect(geladen.filter((p) => p === 'gesetze/G10_de-bund.xml')).toEqual([]);
  expect(geladen.filter((p) => p === 'gesetze/G0_de-bund.xml')).toHaveLength(1);
  expect(new Set(geladen).size).toBe(geladen.length);
  // Nutzeranforderung bleibt benutzt (nicht „vorgeladen“) und wird nicht verdrängt.
  expect(mobil.holeGeladenes(ref('G0'))).toBeDefined();
  expect(mobil.holeBestandsauskunft().gesetze.map((g) => g.zustand)).not.toContain('in Tabs');
});

// P3-A1: Fehlendes Suchverzeichnis wird vor dem Vorladen aufgebaut; ein vorhandenes wartet nicht.
function BereitesFenster({ bereit }: { bereit: { wert: boolean } }) {
  indexfreigabe();
  bereit.wert = useOeffnenBereithaltung({
    fensterstart: 'abgeschlossen',
    startaufgaben: {
      importindizesVorbereiten: vorbereiten,
      nachrangigeSchritteZurueckhalten: () => () => {},
    },
    vorladen: bestand.vorladen,
  });
  return null;
}
/** Hält das Lesen von G0 (Teil jedes vollständigen Abgleichs) bis zur Freigabe an. */
function halteAbgleichAn() {
  let freigeben = () => {};
  const angehalten = new Promise<void>((r) => {
    freigeben = r;
  });
  let begonnen = false;
  io.vorLesen = (pfad) => {
    protokoll.push(pfad.replace('/daten/LexLata/', ''));
    if (!pfad.endsWith('/G0_de-bund.xml')) return undefined;
    begonnen = true;
    return angehalten;
  };
  return { freigeben, begonnen: () => begonnen };
}
async function warteAufIndexbereitschaft(bereit: { wert: boolean }) {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(bereit.wert).toBe(true);
  });
  // Weitere Runden: Ein freigegebenes Vorladen hätte nun seinen Leerlaufschritt angefordert.
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
}
it('P3-A1: ohne gespeichertes Suchverzeichnis beginnt das Vorladen erst nach dessen Aufbau', async () => {
  const abgleich = halteAbgleichAn();
  const bereit = { wert: false };
  let aufbau = Promise.resolve(false);
  await act(async () => {
    aufbau = bereiteSuchverzeichnisVor();
  });
  await act(async () => root.render(<BereitesFenster bereit={bereit} />));
  await vi.waitFor(() => expect(abgleich.begonnen()).toBe(true));
  await warteAufIndexbereitschaft(bereit);
  expect(callbacks).toHaveLength(0);
  expect(bestand.holeBestandsauskunft().gesetze).toEqual([]);
  await act(async () => {
    abgleich.freigeben();
    expect(await aufbau).toBe(true);
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(callbacks.length).toBeGreaterThan(0);
  });
});
it('P3-A1: nach fehlgeschlagenem Aufbau des Suchverzeichnisses wird nicht vorgeladen', async () => {
  const invoke = io.invoke.getMockImplementation();
  if (!invoke) throw new Error('Native Grenze fehlt');
  let ersterStempel = true;
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'gesetz_dateistempel_lesen' && ersterStempel) {
      ersterStempel = false;
      throw new Error('Ordner gesperrt');
    }
    return invoke(name, args);
  });
  const bereit = { wert: false };
  let aufbau = Promise.resolve(true);
  await act(async () => {
    aufbau = bereiteSuchverzeichnisVor();
  });
  await act(async () => root.render(<BereitesFenster bereit={bereit} />));
  expect(await act(async () => aufbau)).toBe(false);
  await warteAufIndexbereitschaft(bereit);
  expect(callbacks).toHaveLength(0);
  expect(protokoll.filter((p) => p.startsWith('gesetze/'))).toEqual([]);
});
it('P3-A1: mit gespeichertem Suchverzeichnis wartet das Vorladen nicht auf den laufenden Abgleich', async () => {
  await suchverzeichnisVorhanden();
  // Geänderte Datei: Der folgende Abgleich liest G0 neu.
  io.dateien.set('gesetze/G0_de-bund.xml', `${io.dateien.get('gesetze/G0_de-bund.xml')} `);
  const abgleich = halteAbgleichAn();
  const bereit = { wert: false };
  let aufbau = Promise.resolve(false);
  await act(async () => {
    aufbau = bereiteSuchverzeichnisVor([], { erneut: true });
  });
  await vi.waitFor(() => expect(abgleich.begonnen()).toBe(true));
  try {
    await act(async () => root.render(<BereitesFenster bereit={bereit} />));
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(callbacks.length).toBeGreaterThan(0);
    });
  } finally {
    await act(async () => {
      abgleich.freigeben();
      await aufbau;
    });
  }
});
it('P3-A2 Mobile: Vorladen hält zusammen mit zuvor geöffneten Gesetzen höchstens 50 und gibt die ältesten frei', async () => {
  // 45 zuvor geöffnete Gesetze ohne Anzeigezeitpunkt, dann die zehn jüngsten G11 bis G2.
  const vorlage = io.dateien.get('gesetze/G0_de-bund.xml');
  if (!vorlage) throw new Error('Vorlage fehlt');
  const offen = Array.from({ length: 45 }, (_, i) => `H${i}`);
  for (const name of offen)
    io.dateien.set(`gesetze/${name}_de-bund.xml`, vorlage.replaceAll('G0', name));
  await suchverzeichnisVorhanden();
  await act(async () => root.render(<MobilerBestand start={false} />));
  const mobil = holeMobil();
  for (const name of offen)
    await act(async () => {
      expect((await mobil.ladeGesetz(ref(name))).status).toBe('geladen');
    });
  await act(async () => root.render(<MobilerBestand start />));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(callbacks.length).toBeGreaterThan(0);
  });
  await leerlaufAbarbeiten();
  const gehalten = mobil.holeBestandsauskunft().gesetze.map((g) => g.gesetz.kurztitel);
  expect(gehalten).toHaveLength(50);
  // 45 + 10 = 55: Die fünf ältesten Öffnungen werden freigegeben, alle Vorgeladenen bleiben.
  expect(new Set(gehalten)).toEqual(
    new Set([...offen.slice(5), ...[11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((i) => `G${i}`)]),
  );
});
