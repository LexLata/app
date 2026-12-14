// importindexErstellungBW.vorgang.test.ts
// Kontrollierte Ladegrenzen mit echten Banner- und XML-Abgleichsoperationen.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
const { snapshot, speichern, invoke, warten, verzogerung, erreichbarkeit } = vi.hoisted(() => ({
  erreichbarkeit: vi.fn(),
  snapshot: vi.fn(),
  speichern: vi.fn(),
  invoke: vi.fn(),
  warten: vi.fn(),
  verzogerung: vi.fn(),
}));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', async (original) => ({
  ...(await original<object>()),
  leseImportindexAbgleichsSnapshot: snapshot,
  speichereImportindexAktualisierung: speichern,
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/lib/import/intern/quellenabruf/quellenabruf.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pruefeErreichbarkeit: erreichbarkeit,
  berechneVerzoegerungMs: verzogerung,
  warte: warten,
}));
import { erstelleLandesrechtBWImportindexNeu } from './importindexErstellungBW';
const basisXml =
  '<importindex version="1"><infos><normgeber>de-bw</normgeber><datenquelle name="Landesrecht BW"/><quellabrufzeit>2026-01-01T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-01-01T00:00:00Z</letzteNeuerung></infos><inhalt><gesetz><kurztitel>Alt</kurztitel><langtitel>Altes Gesetz</langtitel><abrufkennung>https://landesrecht-bw.de/perma?j=alt</abrufkennung></gesetz></inhalt></importindex>';
const uebersicht = `<table><tr><td><a title="Neu" data-juris-link='{"linkMeta":{"docId":"neu","part":"R"}}'></a></td><td align="left">Neues Gesetz</td></tr></table>`;
const dokument =
  '<span id="permaElgf_neu"><span class="break-uri">https://www.landesrecht-bw.de/perma?j=neu_BW</span></span>';
function abbrechen() {
  leseBannerStand()
    .find((b) => b.aktion?.label === 'Abbrechen')!
    .aktion!.onClick();
}
beforeEach(() => {
  vi.resetAllMocks();
  alleBannerSchliessen();
  erreichbarkeit.mockResolvedValue({});
  invoke.mockImplementation(async (kommando) =>
    kommando === 'lade_landesrecht_dokumentseite' ? dokument : uebersicht,
  );
  snapshot.mockResolvedValue({ xml: basisXml, bestand: basisXml });
  verzogerung.mockReturnValue(1);
  warten.mockResolvedValue(undefined);
  speichern.mockResolvedValue({ unveraendert: false });
});
describe('BW-Abbruchgrenzen', () => {
  it.each(['Bestandslesen', 'Pause', 'Permalink'])(
    'bricht nach %s ohne Speicheraufruf ab',
    async (grenze) => {
      if (grenze === 'Bestandslesen')
        snapshot.mockImplementation(async () => {
          abbrechen();
          return { xml: basisXml, bestand: basisXml };
        });
      if (grenze === 'Pause')
        warten.mockImplementation(async () => {
          abbrechen();
        });
      if (grenze === 'Permalink')
        invoke.mockImplementation(async (kommando: string) => {
          if (kommando === 'lade_landesrecht_dokumentseite') abbrechen();
          return uebersicht;
        });
      expect(await erstelleLandesrechtBWImportindexNeu()).toEqual({
        erfolg: false,
        fehler: 'Abgebrochen.',
      });
      expect(snapshot).toHaveBeenCalledTimes(1);
      expect(speichern).not.toHaveBeenCalled();
      expect(leseBannerStand()).toHaveLength(0);
    },
  );
  it.each([null, 'defekter Bestand', basisXml])(
    'Abbruch vor Speicherung erhält auch den Rohbestand %s',
    async (bestand) => {
      snapshot.mockResolvedValue({ xml: basisXml, bestand });
      invoke.mockImplementation(async (kommando: string) => {
        if (kommando === 'lade_landesrecht_dokumentseite') abbrechen();
        return uebersicht;
      });
      expect((await erstelleLandesrechtBWImportindexNeu()).erfolg).toBe(false);
      expect(speichern).not.toHaveBeenCalled();
      expect(snapshot).toHaveBeenCalledTimes(1);
    },
  );
  it('verwendet genau den gelesenen Snapshot und übergibt die letzte Speichergrenze', async () => {
    speichern.mockImplementation(async (_kategorie, _xml, _abrufbeginn, optionen) => {
      expect(optionen.erwarteterBestand).toBe(basisXml);
      expect(optionen.pruefeAbbruch()).toBe(false);
      optionen.beginneSpeichern();
      expect(leseBannerStand().every((b) => !b.aktion)).toBe(true);
      return { unveraendert: false };
    });
    expect((await erstelleLandesrechtBWImportindexNeu()).erfolg).toBe(true);
    expect(snapshot).toHaveBeenCalledTimes(1);
    expect(speichern).toHaveBeenCalledTimes(1);
  });
});

describe('BW-Erreichbarkeit', () => {
  it('prüft einmal vor allen neun Übersichtsseiten', async () => {
    expect((await erstelleLandesrechtBWImportindexNeu()).erfolg).toBe(true);
    expect(erreichbarkeit).toHaveBeenCalledTimes(1);
    const uebersichten = invoke.mock.calls.filter(
      ([cmd]) => cmd === 'lade_landesrecht_uebersichtsseite',
    );
    expect(uebersichten).toHaveLength(9);
    expect(erreichbarkeit.mock.invocationCallOrder[0]).toBeLessThan(
      invoke.mock.invocationCallOrder[0]!,
    );
  });
  it('beendet den Lauf bei fehlender Verbindung ohne Seitenabruf oder Speicherung', async () => {
    const fehler = 'Keine Verbindung zu landesrecht-bw.de möglich. Bitte später erneut versuchen.';
    erreichbarkeit.mockResolvedValue({ fehler });
    expect(await erstelleLandesrechtBWImportindexNeu()).toEqual({ erfolg: false, fehler });
    expect(erreichbarkeit).toHaveBeenCalledTimes(1);
    expect(invoke).not.toHaveBeenCalled();
    expect(speichern).not.toHaveBeenCalled();
  });
  it('beendet den Lauf bei einem späteren Ladefehler ohne Speicherung', async () => {
    invoke.mockResolvedValueOnce(uebersicht).mockRejectedValueOnce('Seite nicht geladen');
    expect(await erstelleLandesrechtBWImportindexNeu()).toMatchObject({
      erfolg: false,
      fehler: expect.stringContaining('Seite nicht geladen'),
    });
    expect(erreichbarkeit).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(speichern).not.toHaveBeenCalled();
  });
});
