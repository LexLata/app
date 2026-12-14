// @vitest-environment jsdom
// Anbindung der Importanzeige im Desktop-Öffnen (P3.1): echtes Overlay, echte Tab-Öffnung und
// Öffnungssteuerung; nur der Quellenimport ist Grenze (Zeitpunkt, Sperre, Befunde, Ergebnis).
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act, useLayoutEffect, useState } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useAppTabs } from '@/desktop/hooks/tabs/useAppTabs';
import { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import { gesetzOeffnenFixture } from '@/test/hauptfenster/gesetzOeffnenFixture';
import { OverlayHostMitSucheingabe } from '@/test/hauptfenster/OverlayHostMitSucheingabe';
import { appOverlayHostFixture } from '@/test/hauptfenster/appOverlayHostFixture';
import { setzeSuchverzeichnisTestdaten } from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  beendeImportlauf,
  importerfolgFuerTest,
  importfehlerFuerTest,
  importiereMitBefund,
  neuerImportlauf,
  type Importlauf,
} from '@/test/import/importlaufAttrappe';

const laeufe = vi.hoisted((): Importlauf[] => []);
vi.mock('@/lib/import/gesetzesimport/gesetzesimport.index', async (original) => ({
  ...(await original<object>()),
  importiereGesetzesreferenz: (
    referenz: Gesetzesreferenz,
    _fortschritt: unknown,
    meldungEmpfangen: AktionsMeldungEmpfaenger | undefined,
    optionen: { beiWartenAufSperre?: () => void } = {},
  ) => new Promise((beenden) => laeufe.push({ referenz, meldungEmpfangen, beenden, ...optionen })),
}));
vi.mock('@/lib/import/importindex/importindex.index', async (original) => ({
  ...(await original<typeof import('@/lib/import/importindex/importindex.index')>()),
  istImportindexSuchbestandAktuell: () => true,
  sucheKandidatenAlleQuellen: async () => ({
    'de-bund': ['Neuges', 'Zweitges'].map((kurztitel) => ({
      kurztitel,
      langtitel: `${kurztitel} Langtitel`,
      abrufkennung: `${kurztitel}.xml`,
    })),
    'de-bw': [],
    eu: [],
  }),
}));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));

const dom = domTestWurzel();
let tabs: ReturnType<typeof useAppTabs>;
function Probe() {
  const t = useAppTabs();
  const n = useGesetzOeffnen(gesetzOeffnenFixture(t));
  const [suche, setSuche] = useState(true);
  useLayoutEffect(() => {
    tabs = t;
  });
  return suche ? (
    <OverlayHostMitSucheingabe
      {...appOverlayHostFixture({
        aktivesOverlay: 'suche',
        gesetzesreferenzOeffnen: n.gesetzesreferenzOeffnen,
        onSchliessen: () => setSuche(false),
      })}
    />
  ) : null;
}

beforeEach(async () => {
  laeufe.length = 0;
  nativeAttrappeZuruecksetzen();
  alleBannerSchliessen();
  localStorage.clear();
  Element.prototype.scrollIntoView = () => {};
  vi.spyOn(console, 'error').mockImplementation(() => {});
  setzeSuchverzeichnisTestdaten([]);
  await act(async () => dom.root.render(<Probe />));
});

const geoeffnet = () => tabs.tabs.flatMap((tab) => tab.gesetzesreferenz?.kurztitel ?? []);
const zeile = (kurztitel: string) =>
  [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith(kurztitel),
  );
const statusmeldung = () => dom.host.querySelector('[role="status"]')?.textContent;
async function tippen(text: string) {
  const input = dom.host.querySelector('input');
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(input && setzen);
  await act(async () => {
    setzen.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function waehle(kurztitel: string) {
  await vi.waitFor(() => expect(zeile(kurztitel)).toBeDefined());
  return neuerImportlauf(laeufe, kurztitel, () => act(async () => zeile(kurztitel)?.click()));
}
const beende = beendeImportlauf;

it('zeigt Ladesymbol und Sperrhinweis in der Trefferzeile und öffnet das importierte Gesetz', async () => {
  await tippen('Neuges');
  const lauf = await waehle('Neuges');
  await vi.waitFor(() =>
    expect(zeile('Neuges')?.querySelector('[role="progressbar"]')).not.toBeNull(),
  );
  expect(statusmeldung()).toBe('„Neuges“ wird importiert …');
  expect(leseBannerStand()).toEqual([]);

  await act(async () => lauf.beiWartenAufSperre?.());
  const sperrhinweis =
    '„Neuges“ wird gerade an anderer Stelle gespeichert. Es wird danach geöffnet …';
  expect(zeile('Neuges')?.textContent).toContain(sperrhinweis);
  expect(statusmeldung()).toBe(sperrhinweis);

  const gesetz = gesetzMitNormen(['1'], { kurztitel: 'Neuges' });
  io.dateien.set('gesetze/Neuges_de-bund.xml', gesetzXml('Neuges'));
  await beende(lauf, importerfolgFuerTest(gesetz));
  await vi.waitFor(() => expect(geoeffnet()).toEqual(['Neuges']));
  expect(dom.host.querySelector('input')).toBeNull();
});

it('zeigt den Fehler in der Trefferzeile; erneutes Wählen versucht es erneut', async () => {
  await tippen('Neuges');
  const erster = await waehle('Neuges');
  const meldung =
    'Keine Verbindung zu gesetze-im-internet.de möglich. Bitte später erneut versuchen.';
  await beende(erster, importfehlerFuerTest('keineVerbindung', meldung));
  await vi.waitFor(() => expect(zeile('Neuges')?.textContent).toContain(meldung));
  expect(statusmeldung()).toBe(meldung);
  expect(leseBannerStand()).toEqual([]);

  const zweiter = await waehle('Neuges');
  expect(zweiter).not.toBe(erster);
  expect(zeile('Neuges')?.textContent).not.toContain(meldung);
  expect(zeile('Neuges')?.querySelector('[role="progressbar"]')).not.toBeNull();
});

it('bleibt während des Imports bedienbar; eine andere Wahl löst die Öffnung ohne Fehler ab', async () => {
  await tippen('Neuges');
  const erster = await waehle('Neuges');
  await tippen('Zweitges');
  expect(dom.host.querySelector<HTMLInputElement>('input')?.value).toBe('Zweitges');
  await waehle('Zweitges');
  expect(zeile('Zweitges')?.querySelector('[role="progressbar"]')).not.toBeNull();

  await beende(erster, importfehlerFuerTest('keineVerbindung', 'Keine Verbindung.'));
  expect(dom.host.textContent).not.toContain('Keine Verbindung');
  expect(statusmeldung()).toBe('„Zweitges“ wird importiert …');
  expect(leseBannerStand()).toEqual([]);
  expect(zeile('Zweitges')?.querySelector('[role="progressbar"]')).not.toBeNull();
  expect(geoeffnet()).toEqual([]);
});

it('zeigt Befunde eines abgelösten Imports als Banner „Importiert“, ohne das Gesetz zu öffnen', async () => {
  await tippen('Neuges');
  const erster = await waehle('Neuges');
  await tippen('Zweitges');
  await waehle('Zweitges');

  await importiereMitBefund(erster);
  expect(zeile('Zweitges')?.querySelector('[role="progressbar"]')).not.toBeNull();
  expect(geoeffnet()).toEqual([]);
});

it('verwirft die Öffnung beim Schließen: kein Fehler, Befunde als Banner „Importiert“, kein Tab', async () => {
  await tippen('Neuges');
  const lauf = await waehle('Neuges');
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  );
  expect(dom.host.querySelector('input')).toBeNull();

  await importiereMitBefund(lauf);
  expect(geoeffnet()).toEqual([]);
});

it('zeigt nach dem Schließen keinen Fehler des verworfenen Imports', async () => {
  await tippen('Neuges');
  const lauf = await waehle('Neuges');
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  );
  await beende(lauf, importfehlerFuerTest('keineVerbindung', 'Keine Verbindung.'));
  expect(leseBannerStand()).toEqual([]);
  expect(geoeffnet()).toEqual([]);
});

function gesetzXml(kurztitel: string) {
  return `<gesetz version="1"><infos><kurztitel>${kurztitel}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><titel>Titel</titel><text><absatz>Text</absatz></text></norm></inhalt></gesetz>`;
}
