// @vitest-environment jsdom
// Öffnung eines Importangebots aus dem Öffnen (P3.1): Rückmeldungen an die Ansicht,
// Fehler ohne Banner, Banner „Importiert“ mit Befunden auch nach Ablösung und
// keine Fehlermeldung einer abgelösten Öffnung.
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLeseErgebnis } from '@/lib/persistenz/gesetz/gesetz.index';
import type { AktionsMeldung, AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { parseSuchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import {
  useOeffnungssteuerung,
  type AbschlussMelden,
  type Importanzeige,
} from './oeffnungssteuerung.index';

// Der Quellenimport ist hier Grenze: Zeitpunkt, Sperre, Befunde und Ergebnis steuert der Test.
interface Importlauf {
  referenz: Gesetzesreferenz;
  meldungEmpfangen?: AktionsMeldungEmpfaenger;
  beiWartenAufSperre?: () => void;
  beenden: (ergebnis: unknown) => void;
}
const laeufe: Importlauf[] = [];
vi.mock('@/lib/import/gesetzesimport/gesetzesimport.index', async (original) => ({
  ...(await original<object>()),
  importiereGesetzesreferenz: (
    referenz: Gesetzesreferenz,
    _fortschritt: unknown,
    meldungEmpfangen: AktionsMeldungEmpfaenger | undefined,
    optionen: { beiWartenAufSperre?: () => void } = {},
  ) =>
    new Promise((beenden) => {
      laeufe.push({ referenz, meldungEmpfangen, beenden, ...optionen });
    }),
}));

const gelesen: GesetzLeseErgebnis = { status: 'fehlt', befunde: [] };
const bestand = new Map<string, GesetzDarstellung>();
const ladeGesetz = async (referenz: Gesetzesreferenz): Promise<GesetzLeseErgebnis> => {
  const gesetz = bestand.get(referenz.kurztitel);
  return gesetz ? { status: 'geladen', gesetz, befunde: [] } : gelesen;
};

const erfolg = (gesetz: GesetzDarstellung) => {
  bestand.set(gesetz.kurztitel, gesetz);
  return { art: 'erfolg', gesetz, ladeabschluss: gelesen, bestandspruefung: gelesen };
};
const fehlschlag = (grund: string, meldung: string) => ({
  art: 'fehler',
  fehler: { grund, meldung },
  ladeabschluss: gelesen,
  bestandspruefung: gelesen,
});
const befund: AktionsMeldung = {
  text: 'Titel nicht ergänzt.',
  typ: 'warnung',
  grund: 'titelNichtErgaenzt',
  art: 'hinweis',
  anlass: 'import',
  aenderungsstand: 'keine',
};

let root: Root;
let steuerung: ReturnType<typeof useOeffnungssteuerung>;
function Probe() {
  const wert = useOeffnungssteuerung(ladeGesetz);
  useLayoutEffect(() => {
    steuerung = wert;
  });
  return null;
}

beforeEach(() => {
  laeufe.length = 0;
  bestand.clear();
  alleBannerSchliessen();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

function oeffne(kurztitel: string, anzeige: Importanzeige = {}) {
  const melden = vi.fn<AbschlussMelden>();
  const angezeigt = vi.fn();
  act(() => {
    steuerung.starten({
      ziel: { gesetzesreferenz: { kurztitel, normgeber: 'de-bund' } },
      suche: { anfrage: parseSuchanfrage(kurztitel), abrufkennung: `${kurztitel}.xml` },
      ohneFortschrittsbanner: true,
      ...anzeige,
      melden,
      anzeigen: (wechsle) => {
        wechsle((gesetz) => (angezeigt(gesetz.kurztitel), true));
      },
    });
  });
  return { melden, angezeigt };
}
const lauf = async (kurztitel: string) => {
  await vi.waitFor(() => expect(laeufe.some((l) => l.referenz.kurztitel === kurztitel)).toBe(true));
  const gefunden = laeufe.find((l) => l.referenz.kurztitel === kurztitel);
  assert(gefunden, `Importlauf ${kurztitel} fehlt`);
  return gefunden;
};

it('meldet Importbeginn und Warten auf die Sperre und zeigt das importierte Gesetz', async () => {
  const importBeginnt = vi.fn();
  const beiWartenAufSperre = vi.fn();
  const { melden, angezeigt } = oeffne('BGB', { importBeginnt, beiWartenAufSperre });
  const bgb = await lauf('BGB');
  expect(importBeginnt).toHaveBeenCalledOnce();

  bgb.beiWartenAufSperre?.();
  expect(beiWartenAufSperre).toHaveBeenCalledOnce();

  await act(async () => bgb.beenden(erfolg(gesetzMitNormen(['1'], { kurztitel: 'BGB' }))));
  await vi.waitFor(() => expect(melden).toHaveBeenCalledWith(true, undefined));
  expect(angezeigt).toHaveBeenCalledWith('BGB');
  expect(leseBannerStand()).toEqual([]);
});

it('übergibt Fehler der Ansicht statt eines Banners, bei fehlender Verbindung quellbezogen', async () => {
  const fehlerZeigen = vi.fn();
  const { melden } = oeffne('BGB', { fehlerZeigen });
  const meldung =
    'Keine Verbindung zu gesetze-im-internet.de möglich. Bitte später erneut versuchen.';
  await act(async () => (await lauf('BGB')).beenden(fehlschlag('keineVerbindung', meldung)));

  await vi.waitFor(() => expect(melden).toHaveBeenCalledWith(false, 'nicht-lesbar'));
  expect(fehlerZeigen).toHaveBeenCalledWith({
    text: meldung,
    wiederholbar: true,
    keineVerbindung: true,
  });
  expect(leseBannerStand()).toEqual([]);
});

it('meldet nicht verfügbare Angebote als nicht wiederholbaren Fehler', async () => {
  const fehlerZeigen = vi.fn();
  const { melden } = oeffne('BGB', { fehlerZeigen });
  await act(async () => (await lauf('BGB')).beenden(fehlschlag('nichtVerfuegbar', 'fehlt')));

  await vi.waitFor(() => expect(melden).toHaveBeenCalledWith(false, 'fehlt'));
  expect(fehlerZeigen.mock.calls[0]?.[0]).toMatchObject({ wiederholbar: false });
});

it('zeigt Befunde als Banner „Importiert“, auch wenn die Öffnung abgelöst wurde', async () => {
  const erste = oeffne('BGB');
  const bgb = await lauf('BGB');
  oeffne('StGB');
  expect(erste.melden).toHaveBeenCalledWith(false, 'abgebrochen');

  bgb.meldungEmpfangen?.({ ...befund, betroffen: 'BGB' });
  await act(async () => bgb.beenden(erfolg(gesetzMitNormen(['1'], { kurztitel: 'BGB' }))));

  await vi.waitFor(() => expect(leseBannerStand()).toHaveLength(1));
  expect(leseBannerStand()[0]).toMatchObject({
    art: 'vorgangsergebnis',
    text: 'Importiert: BGB (ohne nichtamtliche Titel).',
  });
  expect(erste.angezeigt).not.toHaveBeenCalled();
});

it('meldet keinen Fehler einer abgelösten Öffnung; der Import läuft zu Ende', async () => {
  const fehlerZeigen = vi.fn();
  oeffne('BGB', { fehlerZeigen });
  const bgb = await lauf('BGB');
  oeffne('StGB');

  await act(async () => bgb.beenden(fehlschlag('keineVerbindung', 'Keine Verbindung.')));
  await act(async () => {});
  expect(fehlerZeigen).not.toHaveBeenCalled();
  expect(leseBannerStand()).toEqual([]);
});

it('meldet das Warten auf die Sperre nicht mehr nach Ablösung', async () => {
  const beiWartenAufSperre = vi.fn();
  oeffne('BGB', { beiWartenAufSperre });
  const bgb = await lauf('BGB');
  oeffne('StGB');
  bgb.beiWartenAufSperre?.();
  expect(beiWartenAufSperre).not.toHaveBeenCalled();
});

it('sammelt Befunde eines ohne Suchauftrag begonnenen Imports erst ab Wahl des Importangebots', async () => {
  act(() => {
    steuerung.starten({
      ziel: { gesetzesreferenz: { kurztitel: 'BGB', normgeber: 'de-bund' } },
      anzeigen: () => {},
    });
  });
  const bgb = await lauf('BGB');
  bgb.meldungEmpfangen?.({ ...befund, text: 'Vorher.', grund: undefined });
  expect(leseBannerStand()).toContainEqual(expect.objectContaining({ text: 'Vorher.' }));
  alleBannerSchliessen();

  const importBeginnt = vi.fn();
  oeffne('BGB', { importBeginnt });
  await vi.waitFor(() => expect(importBeginnt).toHaveBeenCalled());
  expect(laeufe).toHaveLength(1);
  bgb.meldungEmpfangen?.({ ...befund, betroffen: 'BGB' });
  expect(leseBannerStand()).toEqual([]);
  await act(async () => bgb.beenden(erfolg(gesetzMitNormen(['1'], { kurztitel: 'BGB' }))));
  await vi.waitFor(() =>
    expect(leseBannerStand()).toEqual([
      expect.objectContaining({ text: 'Importiert: BGB (ohne nichtamtliche Titel).' }),
    ]),
  );
});
