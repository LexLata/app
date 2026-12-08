// @vitest-environment jsdom
// useEinstellungsbearbeitung.test.tsx
// Fachliche Verhaltenstests des gemeinsamen Bearbeitungszustands beider Apps:
// sofortige Übernahme (Desktop-Fenster) samt Speicherfehler, Vormerken und Abschluss
// (mobiles Overlay), Nachführen bestätigter Änderungen und das Zurücksetzen mit
// Rückfrage, Sperren und Fehlertexten je Übernahmezeitpunkt.
import { act, useEffect } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellungsbearbeitung, type Uebernahmezeitpunkt } from './useEinstellungsbearbeitung';

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), loeschen: vi.fn() }));
// Native Rückfrage und Datenordner sind externe Grenzen.
vi.mock('@tauri-apps/plugin-dialog', () => ({ confirm: mocks.confirm }));
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  appDatenLoeschen: mocks.loeschen,
  appDatenSchreiben: async () => {},
  mitDateiSperre: async (_pfad: string, aktion: (token: string) => Promise<unknown>) =>
    aktion('test'),
}));

const RANDBREITE = 'lexlata.randbreite';
const SCHRIFTGROESSE = 'lexlata.schriftgroesse';
const dom = domTestWurzel();
let bearbeitung: ReturnType<typeof useEinstellungsbearbeitung>;
let scheitert: Set<string>;
let geschrieben: string[];

function Probe({ zeitpunkt }: { zeitpunkt: Uebernahmezeitpunkt }) {
  const aktuell = useEinstellungsbearbeitung(zeitpunkt);
  useEffect(() => {
    bearbeitung = aktuell;
  });
  return null;
}

const setItem = Storage.prototype.setItem;
/** Protokolliert Schreibvorgänge; Schlüssel in `scheitert` schlagen fehl. */
function schreibeProtokolliert(this: Storage, schluessel: string, wert: string) {
  if (scheitert.has(schluessel)) throw new Error('Speicher voll');
  geschrieben.push(`${schluessel}=${wert}`);
  setItem.call(this, schluessel, wert);
}
beforeEach(() => {
  localStorage.clear();
  scheitert = new Set();
  geschrieben = [];
  mocks.confirm.mockReset().mockResolvedValue(true);
  mocks.loeschen.mockReset().mockResolvedValue(undefined);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(schreibeProtokolliert);
  return () => vi.restoreAllMocks();
});

async function starte(zeitpunkt: Uebernahmezeitpunkt) {
  await act(async () => dom.root.render(<Probe zeitpunkt={zeitpunkt} />));
}
const aendere = (aenderung: () => void) => act(async () => aenderung());
const zuruecksetzen = () => act(async () => bearbeitung.zuruecksetzen());

// ---------------------------------------------------------------------------
// Sofortige Übernahme (Desktop-Fenster)
// ---------------------------------------------------------------------------

it('übernimmt jede Änderung sofort als ausdrückliche Wahl, auch die Rückkehr zum Standard', async () => {
  await starte('sofort');
  await aendere(() => bearbeitung.aendere('randbreite', 'breit'));
  expect(localStorage.getItem(RANDBREITE)).toBe('breit');
  expect(einstellungen.randbreite.lese()).toBe('breit');
  expect(bearbeitung.werte.randbreite).toBe('breit');
  await aendere(() => bearbeitung.aendere('randbreite', 'normal'));
  expect(localStorage.getItem(RANDBREITE)).toBe('normal');
  expect(bearbeitung.fehler).toBeUndefined();
});

it('meldet einen Speicherfehler, zeigt den gespeicherten Wert und hebt die Meldung mit der nächsten Übernahme auf', async () => {
  await starte('sofort');
  scheitert.add(RANDBREITE);
  await aendere(() => bearbeitung.aendere('randbreite', 'breit'));
  expect(bearbeitung.fehler).toBe(
    'Die Änderung konnte nicht gespeichert werden. Bitte erneut versuchen.',
  );
  expect(bearbeitung.werte.randbreite).toBe('normal');
  expect(localStorage.getItem(RANDBREITE)).toBeNull();

  scheitert.clear();
  await aendere(() => bearbeitung.aendere('schriftgroesse', 18));
  expect(bearbeitung.fehler).toBeUndefined();
  expect(localStorage.getItem(SCHRIFTGROESSE)).toBe('18');
});

it('setzt nach Rückfrage sofort zurück und zeigt die Standards', async () => {
  localStorage.setItem(RANDBREITE, 'breit');
  await starte('sofort');
  expect(bearbeitung.werte.randbreite).toBe('breit');
  await zuruecksetzen();
  expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith(
    'Wirklich alle Einstellungen auf die Standardwerte zurücksetzen?',
    expect.objectContaining({
      title: 'Einstellungen zurücksetzen',
      kind: 'warning',
      okLabel: 'Zurücksetzen',
      cancelLabel: 'Abbrechen',
    }),
  );
  expect(mocks.loeschen).toHaveBeenCalledOnce();
  expect(localStorage.getItem(RANDBREITE)).toBeNull();
  expect(bearbeitung.werte.randbreite).toBe('normal');
  expect(bearbeitung.zuruecksetzenVorgemerkt).toBe(false);
  expect(bearbeitung.zuruecksetzenGesperrt).toBe(false);
});

it.each([
  [
    'backup',
    'Die Einstellungen konnten nicht zurückgesetzt werden, weil das Backup nicht gelöscht werden konnte. Bitte erneut versuchen.',
  ],
  [
    'speicher',
    'Das Backup wurde gelöscht, aber die gespeicherten Einstellungen konnten nicht vollständig entfernt werden. Bitte erneut versuchen.',
  ],
] as const)('meldet ein gescheitertes sofortiges Zurücksetzen (%s)', async (grund, text) => {
  localStorage.setItem(RANDBREITE, 'breit');
  if (grund === 'backup') mocks.loeschen.mockRejectedValueOnce(new Error('gesperrt'));
  else
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('gesperrt');
    });
  await starte('sofort');
  await zuruecksetzen();
  expect(bearbeitung.fehler).toBe(text);
  expect(bearbeitung.zuruecksetzenGesperrt).toBe(false);
  expect(localStorage.getItem(RANDBREITE)).toBe('breit');
  expect(bearbeitung.werte.randbreite).toBe('breit');

  vi.mocked(Storage.prototype.removeItem).mockRestore?.();
  await zuruecksetzen();
  expect(bearbeitung.fehler).toBeUndefined();
  expect(bearbeitung.werte.randbreite).toBe('normal');
});

it('sperrt während des laufenden Zurücksetzens und gibt danach frei', async () => {
  await starte('sofort');
  let fertig: (() => void) | undefined;
  mocks.loeschen.mockImplementationOnce(() => new Promise<void>((r) => void (fertig = r)));
  let lauf = Promise.resolve();
  await act(async () => {
    lauf = bearbeitung.zuruecksetzen();
  });
  assert(fertig);
  expect(bearbeitung.zuruecksetzenLaeuft).toBe(true);
  expect(bearbeitung.zuruecksetzenGesperrt).toBe(true);
  await zuruecksetzen(); // kein zweiter Lauf
  await act(async () => {
    fertig?.();
    await lauf;
  });
  expect(mocks.confirm).toHaveBeenCalledOnce();
  expect(mocks.loeschen).toHaveBeenCalledOnce();
  expect(bearbeitung.zuruecksetzenLaeuft).toBe(false);
  expect(bearbeitung.zuruecksetzenGesperrt).toBe(false);
});

// ---------------------------------------------------------------------------
// Rückfrage (beide Übernahmezeitpunkte)
// ---------------------------------------------------------------------------

it.each(['sofort', 'beimSchliessen'] as const)(
  'lässt bei Abbruch oder scheiternder Rückfrage alles unverändert (%s)',
  async (zeitpunkt) => {
    localStorage.setItem(RANDBREITE, 'breit');
    await starte(zeitpunkt);
    mocks.confirm.mockResolvedValueOnce(false);
    await zuruecksetzen();
    mocks.confirm.mockRejectedValueOnce(new Error('Dialog nicht verfügbar'));
    await zuruecksetzen();
    expect(mocks.confirm).toHaveBeenCalledTimes(2);
    expect(bearbeitung.zuruecksetzenVorgemerkt).toBe(false);
    expect(bearbeitung.zuruecksetzenGesperrt).toBe(false);
    expect(bearbeitung.werte.randbreite).toBe('breit');
    expect(bearbeitung.fehler).toBeUndefined();
    expect(mocks.loeschen).not.toHaveBeenCalled();
  },
);

it.each(['sofort', 'beimSchliessen'] as const)(
  'öffnet keine zweite Rückfrage, solange eine offen ist (%s)',
  async (zeitpunkt) => {
    await starte(zeitpunkt);
    let antworten: ((ja: boolean) => void) | undefined;
    mocks.confirm.mockImplementationOnce(() => new Promise((r) => void (antworten = r)));
    let erste = Promise.resolve();
    await act(async () => {
      erste = bearbeitung.zuruecksetzen();
    });
    expect(bearbeitung.rueckfrageOffen).toBe(true);
    expect(bearbeitung.zuruecksetzenGesperrt).toBe(true);
    await zuruecksetzen();
    expect(mocks.confirm).toHaveBeenCalledOnce();
    await act(async () => {
      antworten?.(false);
      await erste;
    });
    expect(bearbeitung.rueckfrageOffen).toBe(false);
  },
);

// ---------------------------------------------------------------------------
// Übernahme beim Schließen (mobiles Overlay)
// ---------------------------------------------------------------------------

it('merkt nur Abweichungen vor und übernimmt sie beim Abschluss gebündelt', async () => {
  await starte('beimSchliessen');
  await aendere(() => bearbeitung.aendere('randbreite', 'breit'));
  await aendere(() => bearbeitung.aendere('schriftgroesse', 18));
  await aendere(() => bearbeitung.aendere('schriftgroesse', einstellungen.schriftgroesse.lese()));
  expect(bearbeitung.werte.randbreite).toBe('breit');
  expect(geschrieben).toEqual([]);
  let ergebnis = false;
  await act(async () => {
    ergebnis = await bearbeitung.abschliessen(new AbortController().signal);
  });
  expect(ergebnis).toBe(true);
  expect(geschrieben).toEqual([`${RANDBREITE}=breit`]);
});

it('führt bestätigte Änderungen von außen nach, ohne eigene Vormerkungen zu verlieren', async () => {
  await starte('beimSchliessen');
  await aendere(() => bearbeitung.aendere('randbreite', 'breit'));
  await aendere(() => {
    einstellungen.randbreite.schreibe('schmal');
    einstellungen.schriftgroesse.schreibe(20);
  });
  expect(bearbeitung.werte.randbreite).toBe('breit');
  expect(bearbeitung.werte.schriftgroesse).toBe(20);
});

it('merkt das Zurücksetzen vor und führt es beim Abschluss mit Folgeänderungen einmal aus', async () => {
  localStorage.setItem(RANDBREITE, 'breit');
  geschrieben = [];
  await starte('beimSchliessen');
  await zuruecksetzen();
  expect(bearbeitung.zuruecksetzenVorgemerkt).toBe(true);
  expect(bearbeitung.werte.randbreite).toBe('normal');
  expect(localStorage.getItem(RANDBREITE)).toBe('breit');
  expect(mocks.loeschen).not.toHaveBeenCalled();
  await aendere(() => bearbeitung.aendere('schriftgroesse', 18));
  await act(async () => void (await bearbeitung.abschliessen(new AbortController().signal)));
  expect(mocks.loeschen).toHaveBeenCalledOnce();
  expect(localStorage.getItem(RANDBREITE)).toBeNull();
  expect(geschrieben).toEqual([`${SCHRIFTGROESSE}=18`]);
  expect(bearbeitung.zuruecksetzenVorgemerkt).toBe(false);
});

it('meldet Fehler beim Abschluss mit dem Hinweis auf erneutes Schließen', async () => {
  await starte('beimSchliessen');
  await zuruecksetzen();
  mocks.loeschen.mockRejectedValueOnce(new Error('gesperrt'));
  let ergebnis = true;
  await act(async () => {
    ergebnis = await bearbeitung.abschliessen(new AbortController().signal);
  });
  expect(ergebnis).toBe(false);
  expect(bearbeitung.fehler).toBe(
    'Die Einstellungen konnten nicht zurückgesetzt werden, weil das Backup nicht gelöscht werden konnte. Zum erneuten Versuch die Einstellungen erneut schließen.',
  );
  await zuruecksetzen(); // erneut bestätigt: bleibt vorgemerkt
  scheitert.add(RANDBREITE);
  await aendere(() => bearbeitung.aendere('randbreite', 'breit'));
  await act(async () => void (await bearbeitung.abschliessen(new AbortController().signal)));
  expect(bearbeitung.fehler).toBe(
    'Ein Teil der Einstellungen wurde gespeichert, die übrigen nicht. Zum erneuten Versuch die Einstellungen erneut schließen.',
  );
});
