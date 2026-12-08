// @vitest-environment jsdom
// G-A4: sieben echte XML-Eingänge im ZIP, reale Fachschichten und reale Übersicht.
import { gemischterZipNativ, vorbereiten } from '@/test/import/gemischterZipNativeAttrappe';
import { act } from 'react';
import { alleBannerSchliessen, leseBannerStand, zeigeBanner } from '@/lib/banner/banner.index';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { DateiImportOverlayInhalt } from './DateiImportOverlayInhalt';
import { MELDUNGSGRUND_HINWEIS } from '@/lib/domain/app/aktionsMeldung';
import {
  ermittleImportAktionen,
  loeseImportKonflikt,
} from '@/lib/import-export/import-export.index';
import { importierePfade } from '@/test/import/dateiImportTesthilfe';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { ladeMarkierungen } from '@/lib/markierungen/eintrag/eintrag.index';
import { setzeReservierteTastenkuerzel } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';

const gesetz = { normgeber: 'de-bund', kurztitel: 'BGB' };
const favoriten = 'favoriten/BGB_de-bund-favoriten.xml';
const markierungen = 'markierungen/BGB_de-bund-markierungen.xml';
const kommentar =
  '<kommentar><bezeichnung>§ 1</bezeichnung><elementstand><textlaenge>4</textlaenge></elementstand><kommentartext>Lesbar</kommentartext></kommentar>';
const defekte =
  '<unterstreichung><bezeichnung>§ 9</bezeichnung></unterstreichung><kommentar><bezeichnung>§ 1313</bezeichnung><elementstand><textlaenge>0</textlaenge></elementstand></kommentar>';
function dateien(teilweise = false, version = '1') {
  return {
    'Gesetze/BGB.xml':
      '<gesetz version="1"><infos><normgeber>de-bund</normgeber><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz>Text</absatz></text></norm></inhalt></gesetz>',
    'Markierungen/BGB.xml': `<markierungen version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt>${kommentar}${teilweise ? defekte : ''}</inhalt></markierungen>`,
    'Favoriten/BGB.xml': `<favoriten version="${version}"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt><eintrag><bezeichnung>1</bezeichnung></eintrag></inhalt></favoriten>`,
    'Daten/lesezeichen.xml':
      '<lesezeichen version="1"><inhalt><eintrag><gesetz normgeber="de-bund">BGB</gesetz><bezeichnung>1</bezeichnung></eintrag></inhalt></lesezeichen>',
    'Daten/Kurzbefehle.xml':
      '<gesetzeskurzbefehle version="1"><inhalt><gesetzeskurzbefehl><gesetz normgeber="de-bund">BGB</gesetz><taste primaer="true">e</taste></gesetzeskurzbefehl></inhalt></gesetzeskurzbefehle>',
    'Titel/BGB.xml':
      '<nichtamtlicheTitel version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt><norm><bezeichnung>§ 1</bezeichnung><titel>Mein Titel</titel></norm></inhalt></nichtamtlicheTitel>',
    'Optionen/Einstellungen.xml':
      '<einstellungen version="1" plattform="desktop"><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit><farbschema>hell</farbschema></einstellungen>',
  };
}
let root: Root, host: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vorbereiten();
  alleBannerSchliessen();
  initialisiereMarkierungen();
  setzeReservierteTastenkuerzel([]);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => {
    await vi.runAllTimersAsync();
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
});
async function importieren(teilweise = false, version = '1', weitere: Record<string, string> = {}) {
  const eingang = { ...dateien(teilweise, version), ...weitere };
  gemischterZipNativ.archive.set(
    '/import/Sicherung.zip',
    zipSync(Object.fromEntries(Object.entries(eingang).map(([pfad, xml]) => [pfad, strToU8(xml)]))),
  );
  const lauf = importierePfade(['/import/Sicherung.zip']);
  let fertig = false;
  void lauf.then(() => {
    fertig = true;
  });
  await vi.waitFor(() => expect(fertig).toBe(true), { timeout: 3000 });
  const ergebnis = await lauf;
  await act(async () =>
    root.render(
      <DateiImportOverlayInhalt
        zustand={{ art: 'fertig', ergebnis }}
        onSchliessen={vi.fn()}
        onNeuLaden={async () => {}}
      />,
    ),
  );
  return ergebnis;
}
async function ersetzen(aktion = 'Ersetzen') {
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === aktion);
  if (!button) throw Error('Entscheidungsbutton fehlt');
  await act(async () => {
    button.click();
    await vi.runAllTimersAsync();
  });
}
it('übernimmt alle sieben Dateitypen mit ZIP-Herkunft, echtem Prüfabschluss, Backup und Broadcast ohne Banner', async () => {
  const ergebnis = await importieren();
  expect(ergebnis.fehler).toEqual([]);
  expect(ergebnis.konflikte).toEqual([]);
  expect(ergebnis.berichtEintraege).toHaveLength(7);
  // Je Dateityp eine Kategorie; Erfolge ohne Herkunftsdatei.
  expect(host.querySelectorAll('[data-kategorie]')).toHaveLength(Object.keys(dateien()).length);
  expect(host.textContent).not.toContain('Sicherung.zip');
  expect(gemischterZipNativ.dateien.get('gesetze/BGB_de-bund.xml')).toContain(
    'Bürgerliches Gesetzbuch',
  );
  expect(await ladeMarkierungen(gesetz)).toHaveLength(1);
  expect(gemischterZipNativ.dateien.get(favoriten)).toContain('<bezeichnung>1</bezeichnung>');
  expect(gemischterZipNativ.dateien.get('lesezeichen/lesezeichen.xml')).toContain('BGB');
  expect(gemischterZipNativ.dateien.get('einstellungen/gesetzeskurzbefehle.xml')).toContain('BGB');
  expect(
    gemischterZipNativ.dateien.get('nichtamtliche-titel/BGB_de-bund-nichtamtliche-titel.xml'),
  ).toContain('Mein Titel');
  expect(localStorage.getItem('lexlata.farbschema')).toBe('hell');
  expect(gemischterZipNativ.dateien.get('einstellungen/einstellungen-backup.xml')).toContain(
    '<farbschema>hell</farbschema>',
  );
  expect(gemischterZipNativ.quellen.size).toBe(0);
  expect(gemischterZipNativ.pruefungen.size).toBe(0);
  expect(gemischterZipNativ.dateien.get('markierungskonflikte.xml')).toContain(
    'pruefstatus="aktuell"',
  );
  expect(gemischterZipNativ.emit).toHaveBeenCalledWith({ kind: 'Any' }, 'gesetze-geaendert', [
    gesetz,
  ]);
  expect(leseBannerStand()).toEqual([]);
});
it('berichtet Teilübernahme 9/1313, fremde Schemaversion und archivierten Bestand samt tatsächlicher Sicherung im selben ZIP', async () => {
  gemischterZipNativ.dateien.set(favoriten, 'beschädigter Bestand');
  await importieren(true, '999');
  expect(host.textContent).toContain('9: Der Textbezug');
  expect(host.textContent).toContain('1313: Der Kommentartext');
  expect(host.querySelector('[data-kategorie="markierung"]')?.textContent).toContain(
    'BGB (2 Markierungen nicht lesbar)',
  );
  expect(host.textContent).not.toContain('Sicherung.zip → Markierungen/BGB.xml');
  expect(host.textContent).toContain('Sicherung.zip → Favoriten/BGB.xml');
  expect(host.textContent).toContain('999');
  await ersetzen('Zusammenführen');
  // Sicherung als Grund am Namen; Pfade erscheinen nicht im Bericht.
  expect(host.querySelector('[data-kategorie="favoriten"]')?.textContent).toContain(
    MELDUNGSGRUND_HINWEIS.imDatenordnerGesichert,
  );
  expect(host.textContent).not.toContain(favoriten);
  // Nach der Übernahme steht die abweichende Schemaversion als Hinweis am Namen.
  expect(host.querySelector('[data-kategorie="favoriten"]')?.textContent).toContain(
    'Schemaversion abweichend',
  );
  expect(gemischterZipNativ.dateien.get(favoriten + '.sicherung')).toBe('beschädigter Bestand');
  expect(gemischterZipNativ.dateien.get(favoriten)).toContain('<bezeichnung>1</bezeichnung>');
  expect(await ladeMarkierungen(gesetz)).toHaveLength(1);
  expect(leseBannerStand()).toEqual([]);
});
it.each(['offen', 'folgefehler', 'schreibfehler'] as const)(
  'bewahrt bei %s den tatsächlichen Entscheidungsstand neben sechs erfolgreichen ZIP-Dateien',
  async (fall) => {
    const alt = dateien()['Favoriten/BGB.xml'].replace(
      '<bezeichnung>1</bezeichnung>',
      '<bezeichnung>2</bezeichnung>',
    );
    gemischterZipNativ.dateien.set(favoriten, alt);
    const ergebnis = await importieren();
    expect(ergebnis.konflikte).toHaveLength(1);
    expect(host.textContent).toContain('Importkonflikte');
    expect(gemischterZipNativ.dateien.get(favoriten)).toBe(alt);
    expect(gemischterZipNativ.dateien.get(markierungen)).toContain('Lesbar');
    if (fall === 'folgefehler') gemischterZipNativ.ereignisfehler = 'favoriten-geaendert';
    if (fall === 'schreibfehler') gemischterZipNativ.schreibfehler = favoriten;
    if (fall !== 'offen') {
      const vorher = gemischterZipNativ.invoke.mock.calls.filter(
        ([name, args]) => name === 'atomar_datei_schreiben' && args.relativerPfad === favoriten,
      ).length;
      await ersetzen();
      const nachher = gemischterZipNativ.invoke.mock.calls.filter(
        ([name, args]) => name === 'atomar_datei_schreiben' && args.relativerPfad === favoriten,
      ).length;
      expect(nachher - vorher).toBe(1);
      expect(host.querySelector('[data-kategorie="favoriten"]')?.textContent).toContain('BGB');
      if (fall === 'folgefehler') {
        expect(gemischterZipNativ.dateien.get(favoriten)).toContain('<bezeichnung>1</bezeichnung>');
        expect(host.textContent).toContain(
          'Geöffnete Fenster zeigen den aktuellen Stand möglicherweise erst nach erneutem Öffnen',
        );
        expect(host.textContent).not.toContain('Importkonflikte');
      } else {
        expect(gemischterZipNativ.dateien.get(favoriten)).toBe(alt);
        expect(host.textContent).toContain('Importkonflikte');
        expect(host.textContent).toContain('Schreiben verweigert');
      }
    }
    expect(leseBannerStand()).toEqual([]);
  },
);

it('erhält einen unabhängigen Nichtimport-Banner beim gemischten ZIP-Import', async () => {
  zeigeBanner({ art: 'systemfehler', text: 'Unabhängiger Hinweis' });
  const vorher = leseBannerStand();
  await importieren();
  expect(leseBannerStand()).toEqual(vorher);
});

it('führt einen gemischten Desktop-Import fort und nennt die Archivpfade gleichnamiger fremder Dateien', async () => {
  const fremd = '<ausgewaehlteGesetze version="1"><infos/><inhalt/></ausgewaehlteGesetze>';
  const ergebnis = await importieren(false, '1', {
    'Mobil/Eins.xml': fremd,
    'Andere/Eins.xml': fremd,
  });
  expect(ergebnis.berichtEintraege).toHaveLength(7);
  expect(ergebnis.fehler).toEqual([
    { grund: 'plattformNichtUnterstuetzt', datei: 'Sicherung.zip → Mobil/Eins.xml' },
    { grund: 'plattformNichtUnterstuetzt', datei: 'Sicherung.zip → Andere/Eins.xml' },
  ]);
  expect(host.textContent).toContain('Datei wird auf dieser Plattform nicht unterstützt');
  expect(host.textContent).toContain('Sicherung.zip → Mobil/Eins.xml');
  expect(host.textContent).toContain('Sicherung.zip → Andere/Eins.xml');
  expect(
    gemischterZipNativ.invoke.mock.calls.some(([, args]) =>
      args?.relativerPfad?.startsWith('ausgewaehlte-gesetze/'),
    ),
  ).toBe(false);
});

it('wehrt auf Desktop auch den direkten XML-Import und eine fremde Konfliktaktion ab', async () => {
  const xml =
    '<ausgewaehlteGesetze version="1"><infos/><inhalt><gesetz normgeber="de-bund">BGB</gesetz></inhalt></ausgewaehlteGesetze>';
  gemischterZipNativ.dateien.set('Auswahl.xml', xml);
  const ergebnis = await importierePfade(['Auswahl.xml']);
  expect(ergebnis).toEqual({
    fehler: [{ grund: 'plattformNichtUnterstuetzt', datei: 'Auswahl.xml' }],
    konflikte: [],
    berichtEintraege: [],
  });
  const fremd = {
    art: 'ausgewaehlteGesetze',
    anzeigename: 'Ausgewählte Gesetze',
    importInhalt: xml,
  } as const;
  expect(ermittleImportAktionen(fremd)).toEqual([]);
  await expect(loeseImportKonflikt(fremd, 'zusammenfuehren')).rejects.toThrow('nicht zulässig');
  expect(
    gemischterZipNativ.invoke.mock.calls.some(([, args]) =>
      args?.relativerPfad?.startsWith('ausgewaehlte-gesetze/'),
    ),
  ).toBe(false);
});

it('übernimmt aus einer mobilen Sammlung alle drei Importindizes und gemeinsame Einstellungen auf dem Desktop', async () => {
  localStorage.setItem('lexlata.schriftgroesse', '22');
  const indizes = ['de-bund', 'de-bw', 'eu'].map(
    (normgeber) =>
      [
        `Importindizes/${normgeber}.xml`,
        `<importindex version="1"><infos><verarbeitungszeit>2030-01-01T00:00:00Z</verarbeitungszeit><normgeber>${normgeber}</normgeber><datenquelle name="Behörde"/></infos><inhalt/></importindex>`,
      ] as const,
  );
  const ergebnis = await importieren(false, '1', {
    ...Object.fromEntries(indizes),
    'Ausgewählte Gesetze/ausgewaehlte-gesetze.xml':
      '<ausgewaehlteGesetze version="1"><infos/><inhalt><gesetz normgeber="de-bund">BGB</gesetz></inhalt></ausgewaehlteGesetze>',
    'Optionen/Einstellungen.xml':
      '<einstellungen version="1" plattform="mobile"><verarbeitungszeit>2030-01-01T00:00:00Z</verarbeitungszeit><schriftgroesse>12</schriftgroesse><farbschema>hell</farbschema></einstellungen>',
  });
  expect(ergebnis.fehler).toEqual([
    {
      grund: 'plattformNichtUnterstuetzt',
      datei: 'Sicherung.zip → Ausgewählte Gesetze/ausgewaehlte-gesetze.xml',
    },
  ]);
  expect(ergebnis.konflikte).toEqual([]);
  for (const [pfad, xml] of indizes)
    expect(gemischterZipNativ.dateien.get(pfad.replace('Importindizes/', 'importindizes/'))).toBe(
      xml,
    );
  for (const titel of ['Bundesrecht', 'Landesrecht BW', 'Europarecht'])
    expect(host.textContent).toContain(titel);
  expect(localStorage.getItem('lexlata.schriftgroesse')).toBe('22');
  expect(localStorage.getItem('lexlata.farbschema')).toBe('hell');
});
