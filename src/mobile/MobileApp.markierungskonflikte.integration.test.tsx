// @vitest-environment jsdom
// Konfliktübersicht und Teiloverlays mit echter Prüf- und Speicherlogik.
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { markierungsformularBedienung } from '@/test/mobile/markierungsformularBedienung';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { leseDateiImportZustand } from '@/lib/import-export/import-export.index';
import { act } from 'react';
import { assert, expect, it, vi } from 'vitest';
import {
  hinzufuegenMarkierung,
  entferneMarkierung,
} from '@/lib/markierungen/eintrag/eintrag.index';
import {
  initialisiereMarkierungen,
  pruefeAlleMarkierungen,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { bezugstext, markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { alleBannerSchliessen, leseBannerStand, zeigeBanner } from '@/lib/banner/banner.index';
import { ueberschriftXmlId } from '@/lib/domain/gesetz/gliederungskennzahl';
import {
  normAusgangsstelle,
  ueberschriftAusgangsstelle,
} from '@/test/markierungen/ausgangsstelleFabrik';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import {
  drueckeMobileTaste,
  gibImportsperrenFrei,
  mobileAppTestumgebung,
  offeneOverlayArten,
  tippe,
  wischeBanner,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten, warm } = mobileAppTestumgebung(native);
const DATEI = 'markierungskonflikte.xml';
const LEER = '<markierungskonflikte version="1" pruefstatus="aktuell"/>';
const TITEL_DETAIL = 'Aktionen für den ausgewählten Konflikt';
const bgb = gesetzesreferenz({ kurztitel: 'BGB' });
const gg = gesetzesreferenz({ kurztitel: 'GG' });

const finde = (selektor: string) => dom.host.querySelector<HTMLElement>(selektor);
const overlay = (art: string) =>
  finde(`[data-overlay-art="${art}"]:not([data-overlay-schliessend])`);
const offen = () => offeneOverlayArten(dom.host);
const text = (element: Element | null) => element?.textContent?.replaceAll('\u00a0', ' ') ?? '';
function zeile(bereich: Element | null, inhalt: string) {
  return [...(bereich?.querySelectorAll<HTMLElement>('[role="button"]') ?? [])].find((e) =>
    text(e).includes(inhalt),
  );
}
async function klicke(element: HTMLElement | null | undefined) {
  assert(element);
  await act(async () => element.click());
}
async function meldeAenderung(pruefstatus = 'aktuell') {
  await act(async () => {
    await io.emitTo({ kind: 'Any' }, 'markierungskonflikte-geaendert', { pruefstatus });
  });
}
async function warteAuf(pruefen: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {});
    pruefen();
  });
}

it('teilt Menüzahl und gespeicherte Übersicht, prüft nur ausgewählte Konflikte und erhält Klappzustand und Scrollposition', async () => {
  document.body.append(dom.host);
  gibImportsperrenFrei();
  io.dateien.set(DATEI, LEER);
  const bgbPfad = 'gesetze/BGB_de-bund.xml';
  const bgbXml =
    '<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)">Text A.</absatz></text></norm></inhalt></gesetz>';
  io.dateien.set(bgbPfad, bgbXml);
  await starten();
  initialisiereMarkierungen();
  const verweis = markierungsEintrag({
    typ: 'verweismarkierung',
    verweisinhalt: {
      verweistext: '§ 999 BGB und Art. 1 GG',
      verweisziele: [
        verweisziel({
          typ: 'zielnorm',
          gesetz: bgb,
          bezeichnung: '§ 999',
          elementstand: { textlaenge: 10 },
          verweistextZeichenbereich: [0, 9],
        }),
        verweisziel({
          typ: 'zielnorm',
          gesetz: gg,
          bezeichnung: 'Art. 1',
          elementstand: { textlaenge: 10 },
          verweistextZeichenbereich: [14, 23],
        }),
      ],
    },
  });
  const unterstreichung = markierungsEintrag();
  expect((await hinzufuegenMarkierung(bgb, verweis, () => {})).erfolgreich).toBe(true);
  expect((await hinzufuegenMarkierung(bgb, unterstreichung, () => {})).erfolgreich).toBe(true);
  const bgbMarkierungen = io.dateien.get('markierungen/BGB_de-bund-markierungen.xml');
  assert(bgbMarkierungen);
  io.dateien.set(
    'markierungen/GG_de-bund-markierungen.xml',
    bgbMarkierungen.replace('>BGB</gesetz>', '>GG</gesetz>'),
  );
  io.dateien.set(bgbPfad, bgbXml.replace('Text A.', 'Geänderter Absatz.'));
  await pruefeAlleMarkierungen(() => {});
  await klicke(finde('[aria-label="Menü"]'));
  const menueZeile = () => zeile(overlay('menue'), 'Markierungskonflikte');
  await warteAuf(() => expect(text(menueZeile() ?? null)).toBe('Markierungskonflikte5'));
  const quellen: string[] = [];
  io.vorLesen = (pfad) => {
    if (pfad.includes('/markierungen/') || pfad.includes('/gesetze/')) quellen.push(pfad);
    return undefined;
  };
  await klicke(menueZeile());
  const uebersicht = overlay('markierungskonflikte');
  assert(uebersicht);
  const gruppe = zeile(uebersicht, 'BGB');
  assert(gruppe);
  expect(gruppe.getAttribute('aria-expanded')).toBe('true');
  await klicke(gruppe);
  expect(gruppe.getAttribute('aria-expanded')).toBe('false');
  await klicke(gruppe);
  expect(gruppe.getAttribute('aria-expanded')).toBe('true');
  const zielnorm = zeile(uebersicht, 'Zielnorm fehlt');
  const zielgesetz = zeile(uebersicht, 'GG: Gesetz nicht auf dem Gerät');
  const fehlendesGesetz = [...uebersicht.querySelectorAll<HTMLElement>('[role="button"]')].find(
    (e) => text(e) === 'GG: Gesetz nicht auf dem Gerät',
  );
  assert(zielnorm && zielgesetz && fehlendesGesetz);
  expect(
    zielnorm.compareDocumentPosition(zielgesetz) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(quellen).toEqual([]);

  const listenbereich = uebersicht.querySelector<HTMLElement>('.mobile-suchtreffer-scroll');
  assert(listenbereich);
  listenbereich.scrollTop = 77;
  await klicke(fehlendesGesetz);
  const detail = () => overlay('konfliktdetail');
  expect(detail()?.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(TITEL_DETAIL);
  await warteAuf(() =>
    expect(text(detail())).toContain(
      'Markierungen dazu können erst nach einem Import geprüft werden.',
    ),
  );
  expect(text(uebersicht)).not.toContain('Markierungen dazu können erst');
  expect(quellknopf()).toBeUndefined();
  expect(uebersicht.hasAttribute('inert')).toBe(true);
  await drueckeMobileTaste('Escape');
  expect(offen()).toEqual(['menue', 'markierungskonflikte']);
  expect(document.activeElement).toBe(fehlendesGesetz);
  expect(listenbereich.scrollTop).toBe(77);

  await klicke(
    uebersicht.querySelector<HTMLElement>('[aria-label="Aktionen für mehrere Konflikte"]'),
  );
  const aktionen = overlay('konfliktaktionen');
  expect(aktionen?.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(
    'Aktionen für mehrere Konflikte',
  );
  expect(text(aktionen)).toContain('Fehlende Rechtstexte aus dem Internet importieren');
  expect(text(aktionen)).toContain('Alle betroffenen Markierungen löschen');
  expect(text(aktionen)).toContain('Alle Markierungen neu prüfen');
  await klicke(aktionen?.querySelector<HTMLElement>('[aria-label="Schließen"]'));
  expect(overlay('konfliktaktionen')).toBeNull();

  await klicke(zielgesetz);
  await warteAuf(() =>
    expect(text(detail())).toContain('bezieht sich auf ein Gesetz, das nicht auf dem Gerät ist.'),
  );
  expect(quellen.some((pfad) => pfad.endsWith('BGB_de-bund-markierungen.xml'))).toBe(true);
  expect(quellen.some((pfad) => pfad.endsWith('GG_de-bund-markierungen.xml'))).toBe(false);
  await act(async () => {
    io.dateien.set(
      'gesetze/GG_de-bund.xml',
      '<gesetz><infos><kurztitel>GG</kurztitel><normgeber>de-bund</normgeber></infos><inhalt/></gesetz>',
    );
    await pruefeAlleMarkierungen(() => {});
  });
  await warteAuf(() => expect(text(detail())).toContain('Art. 1 GG'));
  // Die BGB-Markierung bleibt ausgewählt, obwohl ihre vorherige Zielzeile entfällt.
  expect(offen()).toContain('konfliktdetail');
  await act(async () => {
    await entferneMarkierung(bgb, verweis);
  });
  await warteAuf(() => expect(detail()).toBeNull());
  expect(gruppe.getAttribute('aria-expanded')).toBe('true');
  expect(listenbereich.scrollTop).toBe(77);
  expect(text(uebersicht)).toContain('Unterstrichener Text');
  expect(io.invoke.mock.calls.some(([name]) => name === 'interne_navigation_senden')).toBe(false);
});

it('zeigt Laden, ausstehende Prüfung, Lesefehler und leeren Bestand mit aktivem Menüpunkt', async () => {
  gibImportsperrenFrei();
  io.dateien.set(DATEI, LEER);
  await starten();
  const { promise, resolve } = ausstehendesPromise<void>();
  io.vorLesen = (pfad) => (pfad.endsWith(DATEI) ? promise : undefined);
  await klicke(finde('[aria-label="Menü"]'));
  const menueeintrag = zeile(overlay('menue'), 'Markierungskonflikte');
  await klicke(menueeintrag);
  const uebersicht = overlay('markierungskonflikte');
  expect(text(uebersicht)).toContain('Wird geladen …');
  await act(async () => resolve());
  await warteAuf(() => expect(text(uebersicht)).toContain('Keine Markierungskonflikte vorhanden.'));
  expect(text(menueeintrag ?? null)).toBe('Markierungskonflikte');
  await meldeAenderung('ausstehend');
  expect(text(uebersicht)).toContain('Die Prüfung steht noch aus.');
  expect(text(uebersicht)).not.toContain('Keine Markierungskonflikte vorhanden.');
  io.vorLesen = (pfad) =>
    pfad.endsWith(DATEI) ? Promise.reject(new Error('Datei kann nicht gelesen werden')) : undefined;
  await meldeAenderung();
  await warteAuf(() => expect(text(uebersicht)).toContain('konnte nicht gelesen werden.'));
  io.vorLesen = () => undefined;
  await meldeAenderung();
  await warteAuf(() => expect(text(uebersicht)).toContain('Keine Markierungskonflikte vorhanden.'));
  expect(text(uebersicht)).not.toContain('konnte nicht gelesen werden');
});

it('verwirft einen gelesenen Prüfstand, wenn vor seiner Übernahme ein neuer Stand gemeldet wird', async () => {
  gibImportsperrenFrei();
  io.dateien.set(
    DATEI,
    '<markierungskonflikte version="1" pruefstatus="aktuell"><gesetz kurztitel="GG" normgeber="de-bund"><konflikt typ="gesetz-fehlt"/></gesetz></markierungskonflikte>',
  );
  await starten();

  const gelesenerStandWartet = ausstehendesPromise<void>();
  const gebeAltenStandFrei = ausstehendesPromise<void>();
  const gebeNeuenStandFrei = ausstehendesPromise<void>();
  const vorher = io.invoke.getMockImplementation();
  let auftrag = 0;
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'datei_sperre_erwerben' && args.relativerPfad === DATEI) {
      auftrag++;
      if (auftrag === 2) await gebeNeuenStandFrei.promise;
      return `konflikte-${auftrag}`;
    }
    if (name === 'datei_sperre_freigeben' && 'token' in args && args.token === 'konflikte-1') {
      gelesenerStandWartet.resolve();
      await gebeAltenStandFrei.promise;
    }
    return vorher?.(name, args);
  });

  await klicke(finde('[aria-label="Menü"]'));
  const menueZeile = zeile(overlay('menue'), 'Markierungskonflikte');
  await klicke(menueZeile);
  await warteAuf(() => expect(auftrag).toBe(1));
  await gelesenerStandWartet.promise;
  io.dateien.set(DATEI, LEER);
  await meldeAenderung();
  await act(async () => gebeAltenStandFrei.resolve());
  const uebersicht = overlay('markierungskonflikte');
  expect(text(uebersicht)).not.toContain('GG: Gesetz nicht auf dem Gerät');
  expect(text(menueZeile ?? null)).toBe('Markierungskonflikte');
  await act(async () => gebeNeuenStandFrei.resolve());
  await warteAuf(() => expect(text(uebersicht)).toContain('Keine Markierungskonflikte vorhanden.'));
});

it('erklärt den gesetzesweiten Befund zur fehlenden Titeldatei im Detail-Teiloverlay', async () => {
  gibImportsperrenFrei();
  io.dateien.set(
    DATEI,
    '<markierungskonflikte version="1" pruefstatus="aktuell"><gesetz kurztitel="BGB" normgeber="de-bund"><konflikt typ="nichtamtliche-titel-xml-fehlt"/></gesetz></markierungskonflikte>',
  );
  io.dateien.set(
    'markierungen/BGB_de-bund-markierungen.xml',
    '<markierungen version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz></infos><inhalt><unterstreichung><bezeichnung>§ 1</bezeichnung><textstelle><bereich>nichtamtlicher-titel</bereich><zeichenbereich start="0" ende="4"/></textstelle><bezugstext>Kauf</bezugstext><erstellt>2026-11-19T08:15:00Z</erstellt></unterstreichung></inhalt></markierungen>',
  );
  await starten();
  await klicke(finde('[aria-label="Menü"]'));
  await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
  const uebersicht = overlay('markierungskonflikte');
  await warteAuf(() =>
    expect(text(uebersicht)).toContain('Nichtamtliche Titel nicht auf dem Gerät'),
  );
  await klicke(zeile(uebersicht, 'Nichtamtliche Titel nicht auf dem Gerät'));
  await warteAuf(() =>
    expect(text(overlay('konfliktdetail'))).toContain(
      'Markierungen nichtamtlicher Titel können deshalb nicht geprüft werden.',
    ),
  );
  expect(text(uebersicht)).not.toContain(
    'Markierungen nichtamtlicher Titel können deshalb nicht geprüft werden.',
  );
  expect(quellknopf()).toBeUndefined();

  io.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const loeschen = () =>
    knopf(overlay('konfliktdetail'), 'Markierungen nichtamtlicher Titel löschen');
  await warteAuf(() => expect(loeschen()?.disabled).toBe(false));
  await klicke(loeschen());
  expect(io.confirm).toHaveBeenCalledOnce();
  expect(io.confirm).toHaveBeenCalledWith(
    expect.stringContaining('unwiderruflich'),
    expect.objectContaining({ kind: 'warning' }),
  );
  expect(overlay('konfliktdetail')).not.toBeNull();
  expect(io.dateien.get('markierungen/BGB_de-bund-markierungen.xml')).toContain('Kauf');
  await klicke(loeschen());
  await warteAuf(() => expect(overlay('konfliktdetail')).toBeNull());
  expect(io.dateien.get('markierungen/BGB_de-bund-markierungen.xml') ?? '').not.toContain('Kauf');
  await klicke(knopf(uebersicht, 'Zurück'));
  expect(knopf(overlay('menue'), 'Markierung rückgängig machen')?.disabled).toBe(true);
});

function knopf(bereich: Element | null, inhalt: string) {
  return [...(bereich?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button) => text(button) === inhalt || button.getAttribute('aria-label') === inhalt,
  );
}

it('öffnet die Sammelhilfe ohne Schreibvorgang und sperrt Schließen bis zum Prüfabschluss', async () => {
  document.body.append(dom.host);
  gibImportsperrenFrei();
  io.dateien.set(DATEI, LEER);
  const pfad = 'gesetze/BGB_de-bund.xml';
  const gesetz =
    '<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)">Text A.</absatz></text></norm></inhalt></gesetz>';
  io.dateien.set(pfad, gesetz);
  await starten();
  initialisiereMarkierungen();
  expect(
    (
      await hinzufuegenMarkierung(
        bgb,
        markierungsEintrag({
          typ: 'kommentar',
          bezug: { typ: 'pauschal', elementstand: { textlaenge: 999 } },
          kommentarText: 'Kommentar',
        }),
      )
    ).erfolgreich,
  ).toBe(true);
  io.dateien.set(pfad, gesetz.replace('Text A.', 'Der Text ist inzwischen bedeutend länger.'));
  await pruefeAlleMarkierungen(() => {});
  expect(io.dateien.get(DATEI)).toContain('pauschaler-bezug-unpassend');
  await klicke(finde('[aria-label="Menü"]'));
  await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
  await klicke(knopf(overlay('markierungskonflikte'), 'Aktionen für mehrere Konflikte'));
  const sammlung = () => overlay('konfliktaktionen');
  const hilfe = () => knopf(sammlung(), 'Erklärung zur allgemeinen Verknüpfung');
  const verknuepfen = () => knopf(sammlung(), 'Mit aktuellen Normen verknüpfen');
  await warteAuf(() => expect(verknuepfen()?.disabled).toBe(false));
  expect(hilfe()?.getAttribute('aria-expanded')).toBe('false');
  const vorher = io.dateien.get(DATEI);
  await klicke(hilfe());
  expect(hilfe()?.getAttribute('aria-expanded')).toBe('true');
  expect(text(sammlung())).toContain(
    'Konflikte an spezifischen Textstellen müssen einzeln geprüft werden.',
  );
  expect(io.dateien.get(DATEI)).toBe(vorher);
  expect(hilfe()?.parentElement).not.toBe(verknuepfen());

  const { promise, resolve } = ausstehendesPromise<void>();
  io.vorLesen = (datei) => (datei.endsWith('BGB_de-bund-markierungen.xml') ? promise : undefined);
  await klicke(verknuepfen());
  expect(knopf(sammlung(), 'Schließen')?.disabled).toBe(true);
  await drueckeMobileTaste('Escape');
  expect(sammlung()).not.toBeNull();
  await act(async () => resolve());
  await warteAuf(() => expect(knopf(sammlung(), 'Schließen')?.disabled).toBe(false));
  expect(io.dateien.get(DATEI)).not.toContain('pauschaler-bezug-unpassend');
  expect(offen()).toEqual(['menue', 'markierungskonflikte', 'konfliktaktionen']);
  await klicke(hilfe());
  expect(hilfe()?.getAttribute('aria-expanded')).toBe('true');
});

it('bearbeitet den ursprünglichen Konfliktverweis und übernimmt genau eine mobile Historienaktion', async () => {
  document.body.append(dom.host);
  gibImportsperrenFrei();
  io.dateien.set(DATEI, LEER);
  io.dateien.set(
    'gesetze/BGB_de-bund.xml',
    '<gesetz><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)">Ausgang.</absatz></text></norm><norm id="p2"><bezeichnung>§ 2</bezeichnung><text><absatz zahl="(1)">Ziel.</absatz></text></norm></inhalt></gesetz>',
  );
  await starten();
  initialisiereMarkierungen();
  const verweis = markierungsEintrag({
    typ: 'verweismarkierung',
    verweisinhalt: {
      verweistext: '§ 999 BGB',
      verweisziele: [
        verweisziel({
          typ: 'zielnorm',
          gesetz: bgb,
          bezeichnung: '§ 999',
          elementstand: { textlaenge: 8 },
          verweistextZeichenbereich: [0, 9],
        }),
      ],
    },
  });
  expect((await hinzufuegenMarkierung(bgb, verweis)).erfolgreich).toBe(true);
  await pruefeAlleMarkierungen(() => {});
  await klicke(finde('[aria-label="Menü"]'));
  await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
  const uebersicht = overlay('markierungskonflikte');
  await warteAuf(() => expect(zeile(uebersicht, 'Zielnorm fehlt')).toBeDefined());
  await klicke(zeile(uebersicht, 'Zielnorm fehlt'));
  const detail = () => overlay('konfliktdetail');
  const bearbeiten = () => knopf(detail(), 'Verweis bearbeiten');
  await warteAuf(() => expect(bearbeiten()?.disabled).toBe(false));
  expect(knopf(detail(), 'Zielnorm öffnen')).toBeUndefined();

  const formular = markierungsformularBedienung(() => dom.host, 'verweis');
  await klicke(bearbeiten());
  await warteAuf(() => expect(formular.feld()?.value).toBe('§ 999 BGB'));
  expect(document.activeElement).toBe(formular.feld());
  expect(offen()).toEqual(['menue', 'markierungskonflikte', 'konfliktdetail', 'verweis']);
  await klicke(knopf(formular.overlay(), 'Zurück'));
  await warteAuf(() => expect(formular.overlay()).toBeNull());
  expect(detail()).not.toBeNull();

  await klicke(bearbeiten());
  await warteAuf(() => expect(formular.feld()?.value).toBe('§ 999 BGB'));
  io.message.mockResolvedValueOnce('Abbrechen').mockResolvedValueOnce('Verwerfen');
  await formular.schreibe('§ 2 BGB');
  await klicke(knopf(formular.overlay(), 'Zurück'));
  expect(formular.feld()?.value).toBe('§ 2 BGB');
  await klicke(knopf(formular.overlay(), 'Zurück'));
  await warteAuf(() => expect(formular.overlay()).toBeNull());
  expect(io.message).toHaveBeenCalledTimes(2);
  expect(detail()).not.toBeNull();
  await klicke(bearbeiten());
  await warteAuf(() => expect(formular.feld()?.value).toBe('§ 999 BGB'));
  await formular.schreibe('§ 2 BGB');
  await klicke(knopf(formular.overlay(), 'Speichern'));
  await warteAuf(() => expect(offen()).toEqual(['menue', 'markierungskonflikte']));
  const xml = () => io.dateien.get('markierungen/BGB_de-bund-markierungen.xml');
  expect(xml()).toContain('§ 2 BGB');
  expect(text(uebersicht)).toContain('Keine Markierungskonflikte vorhanden.');

  await klicke(knopf(uebersicht, 'Zurück'));
  await klicke(knopf(overlay('menue'), 'Markierung rückgängig machen'));
  await warteAuf(() => expect(offen()).toEqual([]));
  expect(xml()).toContain('§ 999 BGB');
  expect(io.dateien.get(DATEI)).toContain('§ 999');
  await klicke(finde('[aria-label="Menü"]'));
  expect(knopf(overlay('menue'), 'Markierung rückgängig machen')?.disabled).toBe(true);
  await klicke(knopf(overlay('menue'), 'Markierung wiederholen'));
  await warteAuf(() => expect(offen()).toEqual([]));
  expect(xml()).toContain('§ 2 BGB');
  expect(io.dateien.get(DATEI)).not.toContain('§ 999');
  expect(
    io.invoke.mock.calls.some(
      ([name, args]) =>
        name === 'plugin:event|emit_to' && String(args.event).startsWith('markierung-historie-'),
    ),
  ).toBe(false);
});

const QUELL_PFAD = 'gesetze/BGB_de-bund.xml';
const ZIEL_PFAD = 'gesetze/GG_de-bund.xml';
const MARKIERUNGS_PFAD = 'markierungen/BGB_de-bund-markierungen.xml';
const normXml = (id: string, bezeichnung: string, inhalt: string) =>
  `<norm id="${id}"><bezeichnung>${bezeichnung}</bezeichnung><text><absatz zahl="(1)">${inhalt}</absatz></text></norm>`;
const gesetzXml = (kurztitel: string, inhalt: string) =>
  `<gesetz><infos><kurztitel>${kurztitel}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt>${inhalt}</inhalt></gesetz>`;
const QUELLE = gesetzXml(
  'BGB',
  '<gliederung gliederungskennzahl="010"><bezeichnung>Erster Teil</bezeichnung><titel>Bisheriger Titel</titel></gliederung>' +
    normXml('p1', '§ 1', 'Text.') +
    normXml('p2', '§ 2', 'Lesestelle.'),
);
const ZIEL = gesetzXml('GG', normXml('a1', 'Art. 1', 'Zieltext.'));
const offenesDetail = () => overlay('konfliktdetail');
const quellknopf = () => knopf(offenesDetail(), 'Ausgangsstelle öffnen');
const zielknopf = () => knopf(offenesDetail(), 'Zielnorm öffnen');
const aktiv = (xmlId: string) =>
  finde(
    `[data-xml-id="${xmlId}"][style*="var(--aktiv-element)"], [data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`,
  ) !== null;

async function starteKonfliktnavigation() {
  document.body.append(dom.host);
  gibImportsperrenFrei();
  io.dateien.set(DATEI, LEER);
  io.dateien.set(QUELL_PFAD, QUELLE);
  io.dateien.set(ZIEL_PFAD, ZIEL);
  await starten('lexlata://de-bund/bgb/2');
  initialisiereMarkierungen();
}

async function oeffneKonfliktzeile(beschriftung: string) {
  await pruefeAlleMarkierungen(() => {});
  await klicke(finde('[aria-label="Menü"]'));
  await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
  const uebersicht = overlay('markierungskonflikte');
  await warteAuf(() => expect(zeile(uebersicht, beschriftung)).toBeDefined());
  await klicke(zeile(uebersicht, beschriftung));
  await warteAuf(() => expect(knopf(offenesDetail(), 'Markierung löschen')?.disabled).toBe(false));
  expect(aktiv('p2')).toBe(true);
}

it.each([
  { art: 'Norm', ausgangsstelle: normAusgangsstelle(), xmlId: 'p1', alt: 'Text.', neu: 'Anders.' },
  {
    art: 'Überschrift',
    ausgangsstelle: ueberschriftAusgangsstelle(),
    xmlId: ueberschriftXmlId('010'),
    alt: 'Bisheriger Titel',
    neu: 'Neuer Titel',
  },
])(
  'öffnet eine eindeutige Ausgangsstelle der Art $art trotz Textkonflikt als regulären Sprung',
  async ({ ausgangsstelle, xmlId, alt, neu }) => {
    await starteKonfliktnavigation();
    const eintrag = markierungsEintrag({
      ausgangsstelle,
      bezug: bezugstext({
        bezugstext: alt,
        textstelle: {
          pfad:
            ausgangsstelle.typ === 'ueberschrift'
              ? { typ: 'bereich', bereich: 'amtlicherTitel' }
              : bezugstext().textstelle.pfad,
          zeichenbereichStart: 0,
          zeichenbereichEnde: alt.length,
        },
      }),
    });
    expect((await hinzufuegenMarkierung(bgb, eintrag)).erfolgreich).toBe(true);
    io.dateien.set(QUELL_PFAD, QUELLE.replace(alt, neu));
    await oeffneKonfliktzeile('Unterstrichener Text');
    expect(zielknopf()).toBeUndefined();
    await klicke(quellknopf());
    await warteAuf(() => expect(offen()).toEqual([]));
    expect(aktiv(xmlId)).toBe(true);
    await klicke(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
    await warteAuf(() => expect(aktiv('p2')).toBe(true));
    await klicke(finde('.mobile-seitenleiste [aria-label="Vorwärts"]'));
    await warteAuf(() => expect(aktiv(xmlId)).toBe(true));
  },
);

it.each([
  ['fehlender Norm', QUELLE.replace(normXml('p1', '§ 1', 'Text.'), '')],
  [
    'mehrdeutiger Norm',
    QUELLE.replace('</inhalt>', normXml('p1a', '§ 1', 'Anders.') + '</inhalt>'),
  ],
])('bietet bei %s keine Ausgangsstelle an', async (_befund, xml) => {
  await starteKonfliktnavigation();
  expect((await hinzufuegenMarkierung(bgb, markierungsEintrag())).erfolgreich).toBe(true);
  io.dateien.set(QUELL_PFAD, xml);
  await oeffneKonfliktzeile(
    _befund === 'mehrdeutiger Norm' ? 'Ausgangsstelle nicht eindeutig' : 'Unterstrichener Text',
  );
  expect(quellknopf()).toBeUndefined();
});

async function erzeugeZielkonflikt() {
  const verweis = markierungsEintrag({
    typ: 'verweismarkierung',
    verweisinhalt: {
      verweistext: 'Art. 1 GG',
      verweisziele: [
        verweisziel({
          typ: 'zielnorm',
          gesetz: gg,
          bezeichnung: 'Art. 1',
          elementstand: { textlaenge: 999 },
          verweistextZeichenbereich: [0, 9],
        }),
      ],
    },
  });
  expect((await hinzufuegenMarkierung(bgb, verweis)).erfolgreich).toBe(true);
  return verweis;
}

async function oeffneZielkonflikt(vorMenue?: () => Promise<void>) {
  await starteKonfliktnavigation();
  const verweis = await erzeugeZielkonflikt();
  await vorMenue?.();
  await oeffneKonfliktzeile('Zielnorm verändert');
  await warteAuf(() => expect(zielknopf()).toBeDefined());
  return verweis;
}

it('öffnet die angebotene Zielnorm gesetzesübergreifend und kann zur verlassenen Stelle zurück', async () => {
  await oeffneZielkonflikt();
  await klicke(zielknopf());
  await warteAuf(() => expect(offen()).toEqual([]));
  expect(aktiv('a1')).toBe(true);
  await klicke(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
  await warteAuf(() => expect(aktiv('p2')).toBe(true));
});

it('behält beim Fehlschlag nach einer Live-Änderung den vollständigen Stack und öffnet keine Ersatznorm', async () => {
  await oeffneZielkonflikt();
  const pruefstand = io.dateien.get(DATEI);
  io.dateien.set(ZIEL_PFAD, gesetzXml('GG', normXml('a2', 'Art. 2', 'Benachbarte Norm.')));
  await klicke(zielknopf());
  await warteAuf(() =>
    expect(
      leseBannerStand().some(
        (banner) =>
          'text' in banner &&
          ['Norm nicht gefunden.', 'Gesetz nicht mehr vorhanden.'].includes(banner.text),
      ),
    ).toBe(true),
  );
  expect(offen()).toEqual(['menue', 'markierungskonflikte', 'konfliktdetail']);
  expect(aktiv('p2')).toBe(true);
  expect(aktiv('a2')).toBe(false);
  expect(io.dateien.get(DATEI)).toBe(pruefstand);

  // Die laufende Prüfung nimmt das alte Angebot sofort zurück.
  const nachladen = ausstehendesPromise<void>();
  io.vorLesen = (pfad) => (pfad.endsWith(DATEI) ? nachladen.promise : undefined);
  await meldeAenderung();
  expect(zielknopf()).toBeUndefined();
  await act(async () => nachladen.resolve());
  await warteAuf(() => expect(text(offenesDetail())).toContain('fehlt'));
  expect(zielknopf()).toBeUndefined();
});

it('verwirft eine beim Schließen der Ebene abgelöste Zielabsicht', async () => {
  await oeffneZielkonflikt();
  const pruefung = ausstehendesPromise<void>();
  const gelesen = ausstehendesPromise<void>();
  io.vorLesen = (pfad) => {
    if (!pfad.endsWith(MARKIERUNGS_PFAD)) return undefined;
    gelesen.resolve();
    return pruefung.promise;
  };
  await klicke(zielknopf());
  await gelesen.promise;
  await drueckeMobileTaste('Escape');
  expect(offen()).toEqual(['menue', 'markierungskonflikte']);
  await act(async () => pruefung.resolve());
  await warteAuf(() => expect(aktiv('p2')).toBe(true));
  expect(offen()).toEqual(['menue', 'markierungskonflikte']);
  expect(aktiv('a1')).toBe(false);
  expect(leseBannerStand()).toEqual([]);
});

const RUECKKEHR = 'Zurück zu den Markierungskonflikten';
const rueckkehrbanner = () => knopf(finde('[data-mobile-bannerhost]'), RUECKKEHR);
const rueckkehrIds = () =>
  leseBannerStand()
    .filter((banner) => banner.text === RUECKKEHR)
    .map(({ id }) => id);
const konfliktstapel = ['menue', 'markierungskonflikte', 'konfliktdetail'];

async function springeZurZielnorm() {
  await klicke(zielknopf());
  await warteAuf(() => expect(offen()).toEqual([]));
  expect(aktiv('a1')).toBe(true);
  expect(rueckkehrbanner()).toBeDefined();
}

it('restauriert Eingabe, Klappzustand und Scrollpositionen des gesamten Stacks nach weiterer Navigation', async () => {
  const suchfeld = () => overlay('suche')?.querySelector('input');
  const menu = () => overlay('suche')?.querySelector<HTMLElement>('[aria-label="Menü"]');
  const scroll = (art: string) => {
    const element = overlay(art)?.querySelector<HTMLElement>(
      art === 'menue' ? '.mobile-menue' : '.mobile-suchtreffer-scroll',
    );
    return art === 'menue' ? element?.parentElement : element;
  };
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get: () => 900,
  });
  const positionen = [
    ['suche', 55],
    ['menue', -25],
    ['markierungskonflikte', 200],
    ['konfliktdetail', 13],
  ] as const;
  try {
    await oeffneZielkonflikt(async () => {
      await klicke(finde('.mobile-seitenleiste [aria-label="Gesetz oder Norm öffnen"]'));
      const feld = suchfeld();
      assert(feld);
      await tippe(feld, '§ 2 BGB');
      expect(menu()).toBeDefined();
    });
    for (const [art, position] of positionen) {
      const element = scroll(art);
      assert(element);
      element.scrollTop = position;
    }
    await springeZurZielnorm();
    const [id] = rueckkehrIds();
    expect(rueckkehrbanner()?.closest('[role="status"]')?.textContent).toBe(RUECKKEHR);
    await klicke(finde('.mobile-seitenleiste [aria-label="Gesetz oder Norm öffnen"]'));
    expect(offen()).toEqual(['suche']);
    for (const visibilityState of ['hidden', 'visible'] as const) {
      const zustand = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibilityState);
      await act(async () => document.dispatchEvent(new Event('visibilitychange')));
      zustand.mockRestore();
    }
    expect(rueckkehrIds()).toEqual([id]);
    await warm('lexlata://de-bund/bgb/2');
    await warteAuf(() => expect(aktiv('p2')).toBe(true));
    expect(rueckkehrIds()).toEqual([id]);
    await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
    await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
    expect(offen()).toEqual(['suche', ...konfliktstapel]);
    expect(suchfeld()?.value).toBe('§ 2 BGB');
    expect(zeile(overlay('markierungskonflikte'), 'Zielnorm verändert')).toBeDefined();
    for (const [art, position] of positionen) {
      const element = scroll(art);
      assert(element);
      expect(element.scrollTop).toBe(Math.max(0, Math.min(100, position)));
    }
    expect(rueckkehrIds()).toEqual([]);
    expect(aktiv('p2')).toBe(true);
    for (const art of ['konfliktdetail', 'markierungskonflikte', 'menue', 'suche']) {
      await klicke(knopf(overlay(art), art === 'konfliktdetail' ? 'Schließen' : 'Zurück'));
    }
    expect(offen()).toEqual([]);
    await klicke(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
    await warteAuf(() => expect(aktiv('a1')).toBe(true));
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
  }
});

it.each([
  ['noch sichtbare', undefined],
  ['durch Tippen entfernte', '§ 2'],
] as const)(
  'stellt Eingabe, %s Linkmeldung und Suchkontext des Öffnen-Links per Rückkehrbanner her',
  async (_fall, eingabe) => {
    const MELDUNG = 'Kein Treffer für diesen Link.';
    const suchfeld = () => overlay('suche')?.querySelector('input');
    const meldung = () => text(overlay('suche')).includes(MELDUNG);
    const treffer = () =>
      [...(overlay('suche')?.querySelectorAll<HTMLElement>('[role="button"]') ?? [])].map(text);
    document.body.append(dom.host);
    gibImportsperrenFrei();
    io.dateien.set(DATEI, LEER);
    io.dateien.set(QUELL_PFAD, QUELLE);
    // Zielnorm mit Unterstelle: Der Artikelkontext „Art. 1 GG“ brächte „§ 2 GG“ in die Treffer.
    io.dateien.set(
      ZIEL_PFAD,
      gesetzXml(
        'GG',
        '<norm id="a1" gliederungskennzahl="001"><bezeichnung>Art. 1</bezeichnung><text><absatz zahl="(1)">Zieltext.</absatz></text></norm>' +
          normXml('a1-2', '§ 2', 'Unterstelle.'),
      ),
    );
    await starten('lexlata://de-bund/bgb/2');
    initialisiereMarkierungen();
    await erzeugeZielkonflikt();
    await warm('lexlata://oeffnen/Unbekannt');
    await warteAuf(() => expect(meldung()).toBe(true));
    if (eingabe) {
      const feld = suchfeld();
      assert(feld);
      await tippe(feld, eingabe);
      expect(meldung()).toBe(false);
    }
    const vorher = treffer();
    await oeffneKonfliktzeile('Zielnorm verändert');
    await warteAuf(() => expect(zielknopf()).toBeDefined());
    await springeZurZielnorm();
    await klicke(rueckkehrbanner());
    await warteAuf(() => expect(offen()).toEqual(['suche', ...konfliktstapel]));
    expect(suchfeld()?.value).toBe(eingabe ?? 'Unbekannt');
    expect(meldung()).toBe(!eingabe);
    expect(treffer()).toEqual(vorher);
  },
);

it('fokussiert beim Schließen die neu gerenderte Konfliktzeile und den Menüeintrag', async () => {
  await oeffneZielkonflikt();
  const alteZeile = zeile(overlay('markierungskonflikte'), 'Zielnorm verändert');
  const alterEintrag = zeile(overlay('menue'), 'Markierungskonflikte');
  await springeZurZielnorm();
  await klicke(rueckkehrbanner());

  const neueZeile = zeile(overlay('markierungskonflikte'), 'Zielnorm verändert');
  const neuerEintrag = zeile(overlay('menue'), 'Markierungskonflikte');
  expect(neueZeile).not.toBe(alteZeile);
  expect(neuerEintrag).not.toBe(alterEintrag);
  await klicke(knopf(offenesDetail(), 'Schließen'));
  expect(document.activeElement).toBe(neueZeile);
  await klicke(knopf(overlay('markierungskonflikte'), 'Zurück'));
  expect(document.activeElement).toBe(neuerEintrag);
});

it('wiederholt die Detailprüfung derselben Konfliktzeile bei einer Änderung vor dem Listenlesen', async () => {
  await starteKonfliktnavigation();
  expect((await hinzufuegenMarkierung(bgb, markierungsEintrag())).erfolgreich).toBe(true);
  const geaenderteQuelle = QUELLE.replace('Text.', 'Andere Fassung.');
  io.dateien.set(QUELL_PFAD, geaenderteQuelle);
  await oeffneKonfliktzeile('Unterstrichener Text');
  await klicke(quellknopf());
  await warteAuf(() => expect(offen()).toEqual([]));

  let detailquelleGelesen = false;
  let geaendert = false;
  io.vorLesen = (pfad) => {
    if (pfad.endsWith(QUELL_PFAD)) detailquelleGelesen = true;
    return undefined;
  };
  const nativ = io.invoke.getMockImplementation();
  const konfliktsperre = 'test-konfliktsperre';
  io.invoke.mockImplementation(async (befehl, argumente) => {
    if (befehl === 'datei_sperre_erwerben' && argumente.relativerPfad === DATEI)
      return konfliktsperre;
    const ergebnis = await nativ?.(befehl, argumente);
    if (
      geaendert ||
      !detailquelleGelesen ||
      befehl !== 'datei_sperre_freigeben' ||
      argumente.token !== konfliktsperre
    )
      return ergebnis;
    // Ein anderes Fenster schreibt nach der Detailprüfung und vor der Listenprüfung.
    geaendert = true;
    io.dateien.set(
      QUELL_PFAD,
      geaenderteQuelle.replace('</inhalt>', normXml('p1a', '§ 1', 'Zweiter Text.') + '</inhalt>'),
    );
    const pruefstand = io.dateien.get(DATEI);
    assert(pruefstand);
    // Bei einer Änderung der Ausgangsstelle bleibt der Schlüssel der Konfliktzeile erhalten.
    const neuerPruefstand = pruefstand.replace(
      /<bezeichnung(?: aktuell="[^"]*")?>§ 1<\/bezeichnung>/,
      '<bezeichnung mehrdeutig="true">§ 1</bezeichnung>',
    );
    expect(neuerPruefstand).not.toBe(pruefstand);
    io.dateien.set(DATEI, neuerPruefstand);
    await io.emitTo({ kind: 'Any' }, 'markierungskonflikte-geaendert', { pruefstatus: 'aktuell' });
    return ergebnis;
  });
  await klicke(rueckkehrbanner());
  await warteAuf(() => expect(offen()).toEqual(konfliktstapel));
  expect(geaendert).toBe(true);
  expect(text(offenesDetail())).toContain('passen mehrere Normen im Gesetz');
  expect(quellknopf()).toBeUndefined();
});

function starteImportMitAusstehenderDatei() {
  const datei = ausstehendesPromise<number[]>();
  const bisher = io.invoke.getMockImplementation();
  const bytes = Array.from(new TextEncoder().encode('<unbekannt/>'));
  io.invoke.mockImplementation(async (befehl, argumente) => {
    if (befehl === 'mobile_importdateien_auswaehlen') {
      return {
        status: 'ausgewaehlt',
        kennung: 'import',
        dateien: [{ name: 'Unbekannt.xml', groesse: bytes.length }],
      };
    }
    if (befehl === 'mobile_importdatei_lesen') return datei.promise;
    if (befehl === 'mobile_importdateien_freigeben' || befehl === 'import_aktualisierung_beenden')
      return undefined;
    return bisher?.(befehl, argumente);
  });
  return {
    starten: () => drueckeMobileTaste('I', { metaKey: true, shiftKey: true }),
    async abschliessen() {
      await act(async () => datei.resolve(bytes));
      await warteAuf(() => expect(leseDateiImportZustand().art).toBe('fertig'));
    },
  };
}

it.each(['fertig', 'laufend', 'wiedergeöffnet', 'ersetzt', 'anderer Bericht offen'])(
  'prüft einen beim Sprung angezeigten Datei-Import bei der Rückkehr (%s)',
  async (fall) => {
    await starteKonfliktnavigation();
    const zugrunde = starteImportMitAusstehenderDatei();
    await zugrunde.starten();
    await warteAuf(() => expect(offen()).toEqual(['dateiImport']));
    if (fall === 'fertig' || fall === 'ersetzt' || fall === 'anderer Bericht offen')
      await zugrunde.abschliessen();

    await act(async () => {
      await erzeugeZielkonflikt();
      await pruefeAlleMarkierungen(() => {});
    });
    await erzeugeNeuenKonflikt('§ 2');
    await warteAuf(() => expect(hinweisOeffnen()).toBeDefined());
    await klicke(hinweisOeffnen());
    const zielzeile = () => zeile(overlay('markierungskonflikte'), 'Zielnorm verändert');
    await warteAuf(() => expect(zielzeile()).toBeDefined());
    await klicke(zielzeile());
    await warteAuf(() => expect(zielknopf()).toBeDefined());
    expect(offen()).toEqual(['dateiImport', 'markierungskonflikte', 'konfliktdetail']);
    await springeZurZielnorm();

    if (fall === 'wiedergeöffnet') {
      await zugrunde.abschliessen();
      await zugrunde.starten();
      await warteAuf(() => expect(offen()).toEqual(['dateiImport']));
      expect(text(overlay('dateiImport'))).toContain('Importbericht');
    }

    const neuerImport =
      fall === 'ersetzt' || fall === 'anderer Bericht offen'
        ? starteImportMitAusstehenderDatei()
        : undefined;
    if (neuerImport) {
      await neuerImport.starten();
      if (fall === 'anderer Bericht offen') {
        await neuerImport.abschliessen();
        expect(text(overlay('dateiImport'))).toContain('Importbericht');
      } else {
        await klicke(knopf(overlay('dateiImport'), 'Zurück'));
      }
    }

    await klicke(rueckkehrbanner());
    await klicke(knopf(offenesDetail(), 'Schließen'));
    await klicke(knopf(overlay('markierungskonflikte'), 'Zurück'));
    if (fall === 'laufend' || fall === 'wiedergeöffnet') {
      expect(offen()).toEqual(['dateiImport']);
      if (fall === 'laufend') {
        expect(text(overlay('dateiImport'))).toContain('Dateien werden gelesen');
        await zugrunde.abschliessen();
      }
      expect(text(overlay('dateiImport'))).toContain('Importbericht');
      await klicke(knopf(overlay('dateiImport'), 'Zurück'));
      expect(leseDateiImportZustand().art).toBe('kein');
    } else {
      expect(offen()).toEqual([]);
      expect(leseDateiImportZustand().art).toBe(fall === 'ersetzt' ? 'laeuft' : 'kein');
    }
    if (neuerImport && fall === 'ersetzt') {
      await neuerImport.abschliessen();
      await klicke(knopf(overlay('dateiImport'), 'Zurück'));
    }
    expect(offen()).toEqual([]);
  },
);

it.each(['weitere Zeile', 'Markierung entfallen'])(
  'restauriert den aktuellen Prüfstand bei %s',
  async (fall) => {
    const verweis = await oeffneZielkonflikt();
    await springeZurZielnorm();
    if (fall === 'weitere Zeile') {
      io.dateien.set(ZIEL_PFAD, gesetzXml('GG', normXml('a2', 'Art. 2', 'Andere Norm.')));
    } else {
      await entferneMarkierung(bgb, verweis);
    }
    await klicke(rueckkehrbanner());
    if (fall === 'weitere Zeile') {
      expect(offen()).toEqual(konfliktstapel);
      expect(text(offenesDetail())).toContain('fehlt');
      expect(zielknopf()).toBeUndefined();
      await klicke(knopf(offenesDetail(), 'Schließen'));
      expect(document.activeElement).toBe(
        overlay('markierungskonflikte')?.querySelector('[role="dialog"]'),
      );
    } else {
      expect(offen()).toEqual(['menue', 'markierungskonflikte']);
      expect(text(overlay('markierungskonflikte'))).toContain(
        'Keine Markierungskonflikte vorhanden.',
      );
    }
    expect(rueckkehrIds()).toEqual([]);
  },
);

it('behält den Kontext bei einem Ladefehler und konsumiert ihn bei der doppelten Folgeaktion nur einmal', async () => {
  await oeffneZielkonflikt();
  await springeZurZielnorm();
  const ids = rueckkehrIds();
  io.vorLesen = (pfad) => {
    if (pfad.endsWith(DATEI)) throw new Error('Test: Prüfstand ist nicht lesbar');
    return undefined;
  };
  await klicke(rueckkehrbanner());
  expect(dom.host.textContent).toContain(
    'Die Markierungskonflikte konnten nicht wieder geöffnet werden.',
  );
  expect(offen()).toEqual([]);
  expect(rueckkehrIds()).toEqual(ids);
  io.vorLesen = () => undefined;
  const aktion = rueckkehrbanner();
  assert(aktion);
  await act(async () => {
    aktion.click();
    aktion.click();
  });
  expect(offen()).toEqual(konfliktstapel);
  expect(rueckkehrIds()).toEqual([]);
});

it('achtet Sperre und Dirty-Rückfrage beim Ersetzen eines fremden Kommentars', async () => {
  await oeffneZielkonflikt();
  await springeZurZielnorm();
  await klicke(finde('[data-xml-id="a1"] .gt-klapp-zeile'));
  await drueckeMobileTaste('K', { metaKey: true, shiftKey: true });
  const formular = markierungsformularBedienung(() => dom.host, 'kommentar');
  expect(offen()).toEqual(['kommentar']);
  await formular.schreibe('Kommentar am Ziel');
  io.message.mockResolvedValueOnce('Abbrechen');
  await klicke(rueckkehrbanner());
  expect(offen()).toEqual(['kommentar']);
  expect(formular.feld()?.value).toBe('Kommentar am Ziel');

  const speichern = ausstehendesPromise<void>();
  const schreibt = ausstehendesPromise<void>();
  const bisher = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (befehl, argumente) => {
    if (
      befehl === 'atomar_datei_schreiben' &&
      argumente.relativerPfad === 'markierungen/GG_de-bund-markierungen.xml'
    ) {
      schreibt.resolve();
      await speichern.promise;
    }
    return bisher?.(befehl, argumente);
  });
  await klicke(knopf(formular.overlay(), 'Speichern'));
  await schreibt.promise;
  try {
    await klicke(rueckkehrbanner());
    expect(offen()).toEqual(['kommentar']);
    expect(io.message).toHaveBeenCalledTimes(1);
    expect(rueckkehrbanner()).toBeDefined();
  } finally {
    await act(async () => speichern.resolve());
  }
  await warteAuf(() => expect(offen()).toEqual([]));
  await klicke(rueckkehrbanner());
  expect(offen()).toEqual(konfliktstapel);
  expect(finde('[aria-label="GG – Gesetzesinformation öffnen"]')).not.toBeNull();
});

it.each(['Kreuz', 'Wischen', 'Alle löschen', 'Kaltstart'])(
  'verwirft den Rückkehrkontext durch %s',
  async (weg) => {
    await oeffneZielkonflikt();
    await springeZurZielnorm();
    if (weg === 'Kreuz') {
      await klicke(
        rueckkehrbanner()
          ?.closest('[role="status"]')
          ?.querySelector<HTMLElement>('[aria-label="Banner schließen"]'),
      );
    } else if (weg === 'Wischen') {
      await wischeBanner(rueckkehrbanner(), -90);
    } else if (weg === 'Alle löschen') {
      await act(async () => alleBannerSchliessen());
    } else {
      await act(async () => dom.root.render(null));
      await starten('lexlata://de-bund/gg/1');
    }
    expect(rueckkehrIds()).toEqual([]);
    await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
    await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
    expect(offen()).toEqual(['menue', 'markierungskonflikte']);
  },
);

it('ersetzt den Rückkehrkontext beim nächsten bestätigten Konfliktsprung', async () => {
  await oeffneZielkonflikt();
  await springeZurZielnorm();
  const ids = rueckkehrIds();
  const alteAktion = leseBannerStand().find((banner) => banner.id === ids[0])?.aktion;
  assert(alteAktion);
  await klicke(rueckkehrbanner());
  await warteAuf(() => expect(quellknopf()).toBeDefined());
  await klicke(quellknopf());
  await warteAuf(() => expect(offen()).toEqual([]));
  expect(aktiv('p1')).toBe(true);
  expect(rueckkehrIds()).toHaveLength(1);
  expect(rueckkehrIds()).not.toEqual(ids);
  await act(async () => alteAktion.onClick());
  expect(offen()).toEqual([]);
  await klicke(rueckkehrbanner());
  expect(offen()).toEqual(konfliktstapel);
  expect(aktiv('p1')).toBe(true);
});

it('entwertet eine bereits laufende Wiederherstellung beim Schließen des Banners', async () => {
  await oeffneZielkonflikt();
  await springeZurZielnorm();
  const lesen = ausstehendesPromise<void>();
  const gelesen = ausstehendesPromise<void>();
  io.vorLesen = (pfad) => {
    if (!pfad.endsWith(MARKIERUNGS_PFAD)) return undefined;
    gelesen.resolve();
    return lesen.promise;
  };
  await klicke(rueckkehrbanner());
  await gelesen.promise;
  try {
    await klicke(
      rueckkehrbanner()
        ?.closest('[role="status"]')
        ?.querySelector<HTMLElement>('[aria-label="Banner schließen"]'),
    );
  } finally {
    await act(async () => lesen.resolve());
  }
  expect(offen()).toEqual([]);
  expect(aktiv('a1')).toBe(true);
  expect(rueckkehrIds()).toEqual([]);
});

const HINWEIS = 'Neue Markierungskonflikte festgestellt';
const konfliktbanner = () => leseBannerStand().filter(({ art }) => art === 'markierungskonflikte');
const hinweisOeffnen = () => knopf(finde('[data-mobile-bannerhost]'), 'Öffnen');

async function erzeugeNeuenKonflikt(norm = '§ 1') {
  const alt = norm === '§ 1' ? 'Text.' : 'Lesestelle.';
  await act(async () => {
    const textstelle = { ...bezugstext().textstelle, zeichenbereichEnde: alt.length };
    const eintrag = markierungsEintrag({
      ausgangsstelle: normAusgangsstelle(norm),
      bezug: bezugstext({ bezugstext: alt, textstelle }),
    });
    expect((await hinzufuegenMarkierung(bgb, eintrag)).erfolgreich).toBe(true);
    await pruefeAlleMarkierungen(() => {});
    expect(io.dateien.get(DATEI)).not.toContain(`<bezugstext>${alt}</bezugstext>`);
    const gesetz = io.dateien.get(QUELL_PFAD);
    assert(gesetz);
    io.dateien.set(QUELL_PFAD, gesetz.replace(alt, 'Neue Fassung.'));
    await pruefeAlleMarkierungen(() => {});
  });
}

it('kündigt neue Befunde einmal und ohne automatisches Overlay an und öffnet die aktuelle Übersicht', async () => {
  await starteKonfliktnavigation();
  await erzeugeNeuenKonflikt();
  await warteAuf(() => expect(konfliktbanner()).toHaveLength(1));
  const [banner] = konfliktbanner();
  assert(banner);
  expect(offen()).toEqual([]);
  expect(aktiv('p2')).toBe(true);
  expect(text(finde('[data-mobile-bannerhost] [role="status"]'))).toBe(`${HINWEIS}Öffnen`);
  expect(hinweisOeffnen()?.disabled).toBe(false);

  await erzeugeNeuenKonflikt('§ 2');
  expect(konfliktbanner().map(({ id }) => id)).toEqual([banner.id]);
  expect(io.invoke.mock.calls.map(([befehl]) => befehl)).not.toContain(
    'markierungskonflikte_fenster_oeffnen',
  );
  await klicke(hinweisOeffnen());
  expect(offen()).toEqual(['markierungskonflikte']);
  expect(konfliktbanner()).toHaveLength(0);
});

it('öffnet den Hinweis ohne Rückkehrkontext über der vorhandenen Öffnen-Ansicht', async () => {
  await starteKonfliktnavigation();
  await klicke(finde('.mobile-seitenleiste [aria-label="Gesetz oder Norm öffnen"]'));
  const oeffnen = overlay('suche');
  const suchfeld = oeffnen?.querySelector('input');
  assert(suchfeld);
  await tippe(suchfeld, '§ 2 BGB');

  await erzeugeNeuenKonflikt();
  await warteAuf(() => expect(hinweisOeffnen()).toBeDefined());
  expect(offen()).toEqual(['suche']);
  await klicke(hinweisOeffnen());
  expect(offen()).toEqual(['suche', 'markierungskonflikte']);
  expect(oeffnen?.hasAttribute('inert')).toBe(true);
  expect(konfliktbanner()).toHaveLength(0);

  await klicke(knopf(overlay('markierungskonflikte'), 'Zurück'));
  expect(offen()).toEqual(['suche']);
  expect(overlay('suche')).toBe(oeffnen);
  expect(suchfeld.value).toBe('§ 2 BGB');
  expect(oeffnen?.hasAttribute('inert')).toBe(false);
});

it('meldet weder einen Befund bei geöffneter Konfliktverwaltung noch dessen erneute Prüfung', async () => {
  await oeffneZielkonflikt();
  const detail = offenesDetail();
  await erzeugeNeuenKonflikt();
  await warteAuf(() =>
    expect(zeile(overlay('markierungskonflikte'), 'Unterstrichener Text')).toBeDefined(),
  );
  expect(offenesDetail()).toBe(detail);
  expect(konfliktbanner()).toHaveLength(0);
  await drueckeMobileTaste('Escape');
  await drueckeMobileTaste('Escape');
  await drueckeMobileTaste('Escape');
  await act(async () => {
    await pruefeAlleMarkierungen(() => {});
  });
  expect(offen()).toEqual([]);
  expect(konfliktbanner()).toHaveLength(0);
});

it('aktualisiert den Rückkehrbanner beim neuen Befund und öffnet den ursprünglichen Stapel', async () => {
  await oeffneZielkonflikt();
  await springeZurZielnorm();
  const ids = rueckkehrIds();
  await erzeugeNeuenKonflikt();
  await warteAuf(() => expect(hinweisOeffnen()).toBeDefined());
  expect(konfliktbanner().map(({ id }) => id)).toEqual(ids);
  await klicke(hinweisOeffnen());
  expect(offen()).toEqual(konfliktstapel);
  expect(konfliktbanner()).toHaveLength(0);
  expect(aktiv('a1')).toBe(true);
});

it('verwendet einen schon vorhandenen Hinweis als Banner für den bestätigten Rückkehrkontext', async () => {
  await oeffneZielkonflikt();
  let id = '';
  await act(async () => {
    id = zeigeBanner({
      art: 'markierungskonflikte',
      text: HINWEIS,
      aktion: { label: 'Öffnen', onClick: () => {} },
    });
  });
  await klicke(zielknopf());
  await warteAuf(() => expect(offen()).toEqual([]));
  expect(konfliktbanner().map(({ id }) => id)).toEqual([id]);
  expect(text(finde('[data-mobile-bannerhost] [role="status"]'))).toBe(`${HINWEIS}Öffnen`);
  await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
  expect(offen()).toEqual(konfliktstapel);
  expect(konfliktbanner()).toHaveLength(0);
});

it.each(['Kreuz', 'Wischen', 'Alle löschen'])(
  'verwirft nach der Umwandlung den Rückkehrkontext durch %s',
  async (weg) => {
    if (weg === 'Alle löschen') {
      const rechteck = HTMLElement.prototype.getBoundingClientRect;
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.matches('.mobile-bannerliste')
          ? new DOMRect(0, 0, 390, 900)
          : rechteck.call(this);
      });
    }
    await oeffneZielkonflikt();
    await springeZurZielnorm();
    await erzeugeNeuenKonflikt();
    await warteAuf(() => expect(hinweisOeffnen()).toBeDefined());
    const hinweis = finde('[data-mobile-bannerhost] [role="status"]');
    if (weg === 'Kreuz') {
      await klicke(hinweis?.querySelector<HTMLElement>('[aria-label="Banner schließen"]'));
    } else if (weg === 'Wischen') {
      await wischeBanner(hinweis, -90);
    } else {
      await act(async () => {
        zeigeBanner({ art: 'systemfehler', text: 'Zweite Meldung' });
      });
      const host = finde('[data-mobile-bannerhost]');
      expect(host?.querySelector('[role="region"][aria-label="Meldungen"]')).not.toBeNull();
      await wischeBanner(hinweis, -90);
      expect(hinweisOeffnen()).toBeDefined();
      await klicke(knopf(host, 'Alle löschen'));
      expect(finde('[data-mobile-bannerhost]')).toBeNull();
    }
    await klicke(finde('.mobile-seitenleiste [aria-label="Menü"]'));
    await klicke(zeile(overlay('menue'), 'Markierungskonflikte'));
    expect(offen()).toEqual(['menue', 'markierungskonflikte']);
    expect(konfliktbanner()).toHaveLength(0);
  },
  10_000,
);

it('stellt Suchmodus, Suchbereich und Suchtext der Suchebene per Rückkehrbanner her', async () => {
  const suchfeld = () => overlay('suche')?.querySelector('input');
  const gruppenknopf = (beschriftung: string) =>
    [...(overlay('suche')?.querySelectorAll<HTMLElement>('[role="group"] button') ?? [])].find(
      (element) => text(element) === beschriftung,
    );
  await oeffneZielkonflikt(async () => {
    await klicke(finde('.mobile-seitenleiste [aria-label="Gesetz oder Norm öffnen"]'));
    const feld = suchfeld();
    assert(feld);
    await tippe(feld, 'Zieltext');
    await klicke(gruppenknopf('Volltextsuche'));
    await klicke(gruppenknopf('Alle Gesetze'));
    expect(gruppenknopf('Nur BGB')).toBeDefined();
  });
  await springeZurZielnorm();
  await klicke(rueckkehrbanner());
  await warteAuf(() => expect(offen()).toEqual(['suche', ...konfliktstapel]));
  expect(overlay('suche')?.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(
    'Volltextsuche',
  );
  // Der Suchbereich „alle Gesetze“ bleibt; das aktive Gesetz ist inzwischen das GG.
  expect(gruppenknopf('Nur GG')).toBeDefined();
  expect(suchfeld()?.value).toBe('Zieltext');
});
