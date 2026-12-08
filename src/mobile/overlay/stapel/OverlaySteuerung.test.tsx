// @vitest-environment jsdom
// OverlaySteuerung.test.tsx
// Stapel- und Renderingtests der mobilen Overlay-Grundarchitektur über Host
// und gemeinsamen Rahmen: zulässige Kombinationen (auch noch nicht produktiv
// genutzte), Modalität/inert, Kopfaktionen, Außentippen, Sperre, native
// Bestätigung, interne Zurück-Aktion und Fokuswiederherstellung.
import { act, useLayoutEffect, type ReactElement } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { leseBannerStand } from '@/lib/banner/banner.index';
import { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { pruefeMarkierungsSchliessentscheidung } from '@/hooks/markierungen/schliessschutz/schliessentscheidung/schliessentscheidung.index';
import { MobileOverlayHost } from '@/mobile/overlay/MobileOverlayHost';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import type { Schliessvertrag } from './schliessvertrag';
import { AUSBLEND_MS, useOverlaySteuerung, type OverlaySteuerung } from './useOverlaySteuerung';

const dialog = vi.hoisted(() => ({ confirm: vi.fn(), message: vi.fn() }));
vi.mock('@tauri-apps/plugin-dialog', () => dialog);

const DARSTELLUNG = { vollbild: 'vollbild', teil: 'teiloverlay' } as const;
type OverlayArt = keyof typeof DARSTELLUNG;
const dom = domTestWurzel();
let steuerung: OverlaySteuerung<OverlayArt>;
let zielnavigation: ReturnType<typeof useZielnavigation>;
let vertraege: Partial<Record<OverlayArt, Schliessvertrag>> = {};
const hintergrundKlick = vi.fn();
const ladeGesetz: GesetzLader = async (referenz) => ({
  status: 'geladen',
  gesetz: gesetzDarstellung(referenz),
  befunde: [],
});

function Pruefling() {
  const eigene = useOverlaySteuerung(DARSTELLUNG);
  const ziele = useZielnavigation(ladeGesetz, eigene.alleSchliessen, {
    liesAktivesElement: () => undefined,
    sprung: () => {},
    entferneGesetze: () => {},
    meldeFallback: () => {},
  });
  useLayoutEffect(() => {
    steuerung = eigene;
    zielnavigation = ziele;
  });
  return (
    <UiGroesseProvider plattformart="mobile">
      <div onClick={hintergrundKlick}>
        <button id="ausloeser" type="button">
          <TextAnzeige text="Auslöser" />
        </button>
        {ziele.hauptansicht.art === 'textansicht' ? (
          <TextAnzeige element="p" text={ziele.hauptansicht.gesetz.kurztitel} />
        ) : null}
        <MobileOverlayHost
          steuerung={eigene}
          rendereInhalt={(ebene): ReactElement => (
            <MobileOverlayRahmen titel={`Titel ${ebene.art}`} {...vertraege[ebene.art]}>
              <button type="button" data-inhalt={ebene.art}>
                <TextAnzeige text={`Inhalt ${ebene.art}`} />
              </button>
            </MobileOverlayRahmen>
          )}
        />
      </div>
    </UiGroesseProvider>
  );
}

beforeEach(async () => {
  vertraege = {};
  dialog.confirm.mockReset();
  dialog.message.mockReset();
  hintergrundKlick.mockReset();
  document.body.appendChild(dom.host);
  await act(async () => dom.root.render(<Pruefling />));
});
afterEach(() => dom.host.remove());

const ebenen = () => [
  ...dom.host.querySelectorAll<HTMLElement>('[data-overlay-art]:not([data-overlay-schliessend])'),
];
const arten = () => ebenen().map((e) => e.dataset.overlayArt);
const oeffne = (art: OverlayArt) => act(async () => void steuerung.oeffne(art));
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
const oberste = () => ebenen().at(-1);

it('lässt Vollbild über allem und Teiloverlay nur über Hauptansicht oder Vollbild zu', async () => {
  await oeffne('vollbild');
  await oeffne('vollbild');
  expect(arten()).toEqual(['vollbild', 'vollbild']);
  await oeffne('teil');
  expect(arten()).toEqual(['vollbild', 'vollbild', 'teil']);
  let zulaessig = true;
  await act(async () => void (zulaessig = steuerung.oeffne('teil')));
  expect(zulaessig).toBe(false);
  expect(arten()).toEqual(['vollbild', 'vollbild', 'teil']);
  await oeffne('vollbild');
  expect(arten()).toEqual(['vollbild', 'vollbild', 'teil', 'vollbild']);
  await act(async () => steuerung.alleSchliessen(() => true));
  expect(arten()).toEqual([]);
  await oeffne('teil');
  expect(arten()).toEqual(['teil']);
});

it('hält überdeckte Ebenen eingehängt, aber inert; nur die oberste ist bedienbar', async () => {
  await oeffne('vollbild');
  const unten = dom.host.querySelector('[data-inhalt="vollbild"]');
  await oeffne('teil');
  const [vollbild, teil] = ebenen();
  assert(vollbild && teil);
  expect(vollbild.hasAttribute('inert')).toBe(true);
  expect(teil.hasAttribute('inert')).toBe(false);
  expect(ebenen().every((e) => e.dataset.overlayAktiv === 'true')).toBe(true);
  expect(Number(teil.style.zIndex)).toBeGreaterThan(Number(vollbild.style.zIndex));
  await act(async () => void (await steuerung.schliesseOberste()));
  expect(dom.host.querySelector('[data-inhalt="vollbild"]')).toBe(unten);
  expect(oberste()?.hasAttribute('inert')).toBe(false);
});

it('zeigt im Vollbild den Pfeil links, im Teiloverlay Griff und Kreuz rechts', async () => {
  await oeffne('vollbild');
  const vollbild = oberste();
  expect(vollbild?.querySelector('[aria-label="Zurück"]')).not.toBeNull();
  expect(vollbild?.querySelector('[aria-label="Schließen"]')).toBeNull();
  expect(vollbild?.querySelector('h1')?.textContent).toBe('Titel vollbild');
  await klicke(vollbild?.querySelector('[aria-label="Zurück"]'));
  expect(arten()).toEqual([]);
  await oeffne('teil');
  const teil = oberste();
  expect(teil?.querySelector('[aria-label="Zurück"]')).toBeNull();
  expect(teil?.querySelector('[aria-hidden]')).not.toBeNull();
  const dialogFlaeche = teil?.querySelector<HTMLElement>('[role="dialog"]');
  // Radius 16 und Höchstbreite 640 im gemeinsamen Rahmen.
  expect(dialogFlaeche?.style.borderTopLeftRadius).toBe('16px');
  expect(dialogFlaeche?.style.maxWidth).toBe('640px');
  await klicke(teil?.querySelector('[aria-label="Schließen"]'));
  expect(arten()).toEqual([]);
});

it('schließt das Teiloverlay bei Tippen außerhalb ohne Klick auf den Hintergrund', async () => {
  await oeffne('teil');
  await klicke(oberste()?.querySelector('[data-inhalt="teil"]'));
  expect(arten()).toEqual(['teil']);
  await klicke(oberste()?.querySelector('[data-overlay-hintergrund]'));
  expect(arten()).toEqual([]);
  expect(hintergrundKlick).not.toHaveBeenCalled();
});

it('beachtet die Sperre für Kopfaktion, Außentippen und Zurück', async () => {
  vertraege = { teil: { gesperrt: true }, vollbild: { gesperrt: true } };
  await oeffne('teil');
  const kreuz = oberste()?.querySelector<HTMLButtonElement>('[aria-label="Schließen"]');
  expect(kreuz?.disabled).toBe(true);
  await klicke(oberste()?.querySelector('[data-overlay-hintergrund]'));
  let ergebnis = true;
  await act(async () => void (ergebnis = await steuerung.zurueck()));
  expect(ergebnis).toBe(false);
  await act(async () => void (ergebnis = await steuerung.schliesseOberste()));
  expect(ergebnis).toBe(false);
  expect(arten()).toEqual(['teil']);
  // Auch Zielnavigation darf die Ebene bei einer Sperre nicht schließen.
  await act(async () => steuerung.alleSchliessen(() => true));
  expect(arten()).toEqual(['teil']);
});

it('schließt bei geforderter Bestätigung nur nach nativer Zustimmung', async () => {
  vertraege = { vollbild: { bestaetigung: 'Eingaben verwerfen?' } };
  await oeffne('vollbild');
  dialog.confirm.mockResolvedValueOnce(false);
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  // Native Anzeige schützt Leerzeichen (gemeinsamer Plattformhelfer).
  expect(dialog.confirm.mock.calls[0]?.[0]).toMatch(/^Eingaben\sverwerfen\?$/);
  expect(arten()).toEqual(['vollbild']);
  dialog.confirm.mockResolvedValueOnce(true);
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  expect(arten()).toEqual([]);
});

it('nutzt zuerst die interne Zurück-Aktion der obersten Ebene', async () => {
  let unteransicht = true;
  const zurueck = vi.fn(() => {
    const hatte = unteransicht;
    unteransicht = false;
    return hatte;
  });
  vertraege = { vollbild: { zurueck } };
  await oeffne('vollbild');
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  expect(zurueck).toHaveBeenCalledTimes(1);
  expect(arten()).toEqual(['vollbild']);
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  expect(arten()).toEqual([]);
});

it('holt den Fokus in die neue Ebene und stellt ihn nach dem Schließen wieder her', async () => {
  const ausloeser = dom.host.querySelector<HTMLButtonElement>('#ausloeser');
  assert(ausloeser);
  const fokussieren = vi.spyOn(ausloeser, 'focus');
  ausloeser.focus();
  await oeffne('vollbild');
  expect(oberste()?.contains(document.activeElement)).toBe(true);
  await oeffne('teil');
  const teilFlaeche = oberste()?.querySelector('[role="dialog"]');
  expect(document.activeElement).toBe(teilFlaeche);
  await act(async () => void (await steuerung.schliesseOberste()));
  expect(oberste()?.querySelector('[role="dialog"]')).toBe(document.activeElement);
  await act(async () => void (await steuerung.schliesseOberste()));
  expect(document.activeElement).toBe(ausloeser);
  expect(fokussieren).toHaveBeenLastCalledWith();
  // Auch beim Schließen des ganzen Stapels gilt der Ursprung.
  await oeffne('vollbild');
  await oeffne('teil');
  await act(async () => steuerung.alleSchliessen(() => true));
  expect(document.activeElement).toBe(ausloeser);
});

const alleEbenen = () => [...dom.host.querySelectorAll<HTMLElement>('[data-overlay-art]')];
function reduzierteBewegungSetzen(reduziert: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduziert, media: query }));
}

it('blendet geschlossene Ebenen inert aus und entfernt sie nach der Übergangsdauer', async () => {
  vi.useFakeTimers();
  try {
    reduzierteBewegungSetzen(false);
    await oeffne('vollbild');
    await oeffne('teil');
    await act(async () => void (await steuerung.schliesseOberste()));
    const schliessend = alleEbenen().at(-1);
    expect(schliessend?.dataset.overlayArt).toBe('teil');
    expect(schliessend?.hasAttribute('data-overlay-schliessend')).toBe(true);
    expect(schliessend?.hasAttribute('inert')).toBe(true);
    expect(schliessend?.dataset.overlayAktiv).toBeUndefined();
    // Darunterliegende Ebene ist sofort aktiv und hat den Fokus.
    expect(oberste()?.hasAttribute('inert')).toBe(false);
    expect(oberste()?.contains(document.activeElement)).toBe(true);
    await act(async () => void vi.advanceTimersByTime(AUSBLEND_MS - 1));
    expect(alleEbenen()).toHaveLength(2);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(alleEbenen().map((e) => e.dataset.overlayArt)).toEqual(['vollbild']);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('blendet beim Schließen des ganzen Stapels alle Ebenen in einem Übergang aus', async () => {
  vi.useFakeTimers();
  try {
    reduzierteBewegungSetzen(false);
    await oeffne('vollbild');
    await oeffne('teil');
    await act(async () => steuerung.alleSchliessen(() => true));
    expect(arten()).toEqual([]);
    expect(alleEbenen().every((e) => e.hasAttribute('data-overlay-schliessend'))).toBe(true);
    expect(alleEbenen()).toHaveLength(2);
    await act(async () => void vi.advanceTimersByTime(AUSBLEND_MS));
    expect(alleEbenen()).toHaveLength(0);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('entfernt bei reduzierter Bewegung sofort', async () => {
  reduzierteBewegungSetzen(true);
  try {
    const nachAusblenden = vi.fn();
    let id: number | undefined;
    await act(async () => void (id = steuerung.oeffneMitId('vollbild', nachAusblenden)));
    expect(id).toBe(steuerung.stapel.at(-1)?.id);
    expect(nachAusblenden).not.toHaveBeenCalled();
    await act(async () => void (await steuerung.schliesseOberste(id)));
    expect(alleEbenen()).toHaveLength(0);
    expect(nachAusblenden).toHaveBeenCalledExactlyOnceWith(id);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('schließt bei Mehrfachtippen auf Zurück oder Kreuz nur eine Ebene', async () => {
  vi.useFakeTimers();
  try {
    reduzierteBewegungSetzen(false);
    await oeffne('vollbild');
    await oeffne('vollbild');
    const zurueck = oberste()?.querySelector('[aria-label="Zurück"]');
    await klicke(zurueck);
    await klicke(zurueck);
    expect(arten()).toEqual(['vollbild']);
    await oeffne('teil');
    const kreuz = oberste()?.querySelector('[aria-label="Schließen"]');
    const hintergrund = oberste()?.querySelector('[data-overlay-hintergrund]');
    await klicke(kreuz);
    await klicke(kreuz);
    await klicke(hintergrund);
    expect(arten()).toEqual(['vollbild']);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('ruft beimEntfernen je Schließweg genau einmal synchron auf, nicht bei abgelehntem Schließen', async () => {
  const entfernt = vi.fn();
  const oeffneMitRueckruf = (art: OverlayArt) =>
    act(async () => void steuerung.oeffne(art, () => entfernt(art)));
  // Sperre: Zurück und Schließen abgelehnt.
  vertraege = { vollbild: { gesperrt: true } };
  await oeffneMitRueckruf('vollbild');
  await act(async () => void (await steuerung.zurueck()));
  await act(async () => void (await steuerung.schliesseOberste()));
  expect(entfernt).not.toHaveBeenCalled();
  // alleSchliessen: synchron im Aufruf, jede Ebene einmal.
  vertraege = {};
  await oeffneMitRueckruf('teil');
  act(() => {
    void steuerung.alleSchliessen(() => true);
    expect(entfernt.mock.calls).toEqual([['vollbild'], ['teil']]);
  });
  // Bestätigung abgelehnt, dann zugestimmt (Zurück).
  vertraege = { vollbild: { bestaetigung: 'Verwerfen?' } };
  entfernt.mockClear();
  await oeffneMitRueckruf('vollbild');
  dialog.confirm.mockResolvedValueOnce(false);
  await act(async () => void (await steuerung.zurueck()));
  expect(entfernt).not.toHaveBeenCalled();
  dialog.confirm.mockResolvedValueOnce(true);
  await act(async () => void (await steuerung.zurueck()));
  expect(entfernt).toHaveBeenCalledTimes(1);
  // schliesseOberste; erneutes Schließen ohne Ebene ruft nichts mehr auf.
  vertraege = {};
  entfernt.mockClear();
  await oeffneMitRueckruf('vollbild');
  await act(async () => void (await steuerung.schliesseOberste()));
  await act(async () => void (await steuerung.schliesseOberste()));
  await act(async () => steuerung.alleSchliessen(() => true));
  expect(entfernt).toHaveBeenCalledTimes(1);
});

it('bietet außerhalb von iOS keine Randgeste für Vollbildoverlays', async () => {
  await oeffne('vollbild');
  const ziel = oberste()?.querySelector('[data-inhalt]');
  assert(ziel);
  await act(async () => {
    for (const [typ, x, zeit] of [
      ['pointerdown', 5, 0],
      ['pointermove', 150, 300],
      ['pointermove', 300, 600],
      ['pointerup', 300, 600],
    ] as const) {
      const event = new MouseEvent(typ, { bubbles: true, clientX: x, clientY: 300 });
      Object.assign(event, { pointerId: 1, isPrimary: true });
      Object.defineProperty(event, 'timeStamp', { value: zeit });
      ziel.dispatchEvent(event);
    }
  });
  expect(arten()).toEqual(['vollbild']);
  expect(oberste()?.querySelector<HTMLElement>('[role="dialog"]')?.style.transform).toBe('');
});

it('prüft Sperre und Bestätigung vor der internen Zurück-Aktion und blockiert paralleles Schließen', async () => {
  const zurueck = vi.fn(() => true);
  const bestaetigung = 'Unteransicht verlassen?';
  vertraege = { teil: { gesperrt: true, bestaetigung, zurueck } };
  await oeffne('teil');
  await act(async () => expect(await steuerung.zurueck()).toBe(false));
  expect(dialog.confirm).not.toHaveBeenCalled();
  expect(zurueck).not.toHaveBeenCalled();

  vertraege = { teil: { bestaetigung, zurueck } };
  await act(async () => dom.root.render(<Pruefling />));
  dialog.confirm.mockResolvedValueOnce(false);
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  expect(zurueck).not.toHaveBeenCalled();
  expect(arten()).toEqual(['teil']);

  const antwort = ausstehendesPromise<boolean>();
  dialog.confirm.mockReturnValueOnce(antwort.promise);
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  await vi.waitFor(() => expect(dialog.confirm).toHaveBeenCalledTimes(2));
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  await klicke(oberste()?.querySelector('[aria-label="Schließen"]'));
  expect(dialog.confirm).toHaveBeenCalledTimes(2);
  expect(zurueck).not.toHaveBeenCalled();
  await act(async () => antwort.resolve(true));
  expect(zurueck).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['teil']);
});

it('akzeptiert für eine geänderte Bestätigungsbedingung keine frühere Zustimmung', async () => {
  const zurueck = vi.fn(() => true);
  const antwort = ausstehendesPromise<boolean>();
  vertraege = { vollbild: { bestaetigung: 'Alte Eingaben verwerfen?', zurueck } };
  dialog.confirm.mockReturnValueOnce(antwort.promise);
  await oeffne('vollbild');
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  await vi.waitFor(() => expect(dialog.confirm).toHaveBeenCalledOnce());
  vertraege = { vollbild: { bestaetigung: 'Weitere Eingaben verwerfen?', zurueck } };
  await act(async () => dom.root.render(<Pruefling />));
  await act(async () => antwort.resolve(true));
  expect(arten()).toEqual(['vollbild']);
  expect(zurueck).not.toHaveBeenCalled();
});

function navigiere(kurztitel: string, xmlId?: string) {
  return zielnavigation.oeffne(
    {
      gesetzesreferenz: { kurztitel, normgeber: 'de-bund' },
      xmlId,
    },
    { besitzer: steuerung.stapel.at(-1)?.id },
  ).fertig;
}

it('wechselt nach Zustimmung das Gesetz und schließt alle Ebenen samt Entfernen-Rückruf', async () => {
  await act(async () => navigiere('Ausgangsgesetz'));
  vertraege = { vollbild: { gesperrt: true, bestaetigung: 'Öffnen verlassen?' } };
  await act(async () =>
    steuerung.oeffne('vollbild', (id) => zielnavigation.entwerte((besitzer) => besitzer === id)),
  );
  await oeffne('teil');

  const banner = leseBannerStand();
  await act(async () => navigiere('Zielgesetz', 'unbekannt'));
  expect(dialog.confirm).not.toHaveBeenCalled();
  expect(arten()).toEqual(['vollbild', 'teil']);
  expect(dom.host.querySelector('p')?.textContent).toBe('Ausgangsgesetz');
  expect(leseBannerStand()).toEqual(banner);

  vertraege = {
    vollbild: { bestaetigung: 'Öffnen verlassen?' },
    teil: { bestaetigung: 'Auswahl schließen?' },
  };
  await act(async () => dom.root.render(<Pruefling />));
  dialog.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await act(async () => navigiere('Zielgesetz', 'unbekannt'));
  expect(arten()).toEqual(['vollbild', 'teil']);
  expect(dom.host.querySelector('p')?.textContent).toBe('Ausgangsgesetz');
  expect(leseBannerStand()).toEqual(banner);

  dialog.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
  await act(async () => navigiere('Zielgesetz', 'unbekannt'));
  expect(dialog.confirm.mock.calls.map(([text]) => text.replaceAll('\u00a0', ' '))).toEqual([
    'Auswahl schließen?',
    'Öffnen verlassen?',
    'Auswahl schließen?',
    'Öffnen verlassen?',
  ]);
  expect(arten()).toEqual([]);
  expect(dom.host.querySelector('p')?.textContent).toBe('Zielgesetz');
  expect(leseBannerStand()).not.toEqual(banner);
});

it('wendet nach der Bestätigung nur die jüngere Navigationsabsicht an', async () => {
  await act(async () => navigiere('Ausgangsgesetz'));
  vertraege = { vollbild: { bestaetigung: 'Öffnen verlassen?' } };
  await act(async () =>
    steuerung.oeffne('vollbild', (id) => zielnavigation.entwerte((besitzer) => besitzer === id)),
  );
  const antwort = ausstehendesPromise<boolean>();
  dialog.confirm.mockReturnValueOnce(antwort.promise);
  const banner = leseBannerStand();
  await act(async () => void navigiere('Erstes Zielgesetz', 'unbekannt'));
  await vi.waitFor(() => expect(dialog.confirm).toHaveBeenCalledOnce());
  await act(async () => void navigiere('Zweites Zielgesetz'));
  expect(dom.host.querySelector('p')?.textContent).toBe('Ausgangsgesetz');
  await act(async () => antwort.resolve(true));
  expect(dialog.confirm).toHaveBeenCalledOnce();
  expect(arten()).toEqual([]);
  expect(dom.host.querySelector('p')?.textContent).toBe('Zweites Zielgesetz');
  expect(leseBannerStand()).toEqual(banner);
});

it('lässt nach einem Fehler des nativen Dialogs einen weiteren Schließversuch zu', async () => {
  vertraege = { vollbild: { bestaetigung: 'Öffnen verlassen?' } };
  await oeffne('vollbild');
  const fehler = new Error('Dialog nicht erreichbar');
  const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    dialog.confirm.mockRejectedValueOnce(fehler);
    await act(async () => expect(await steuerung.zurueck()).toBe(false));
    expect(protokoll).toHaveBeenCalledWith('Overlay-Bestätigung fehlgeschlagen:', fehler);
    expect(arten()).toEqual(['vollbild']);
  } finally {
    protokoll.mockRestore();
  }

  dialog.confirm.mockResolvedValueOnce(true);
  await act(async () => expect(await steuerung.zurueck()).toBe(true));
  expect(arten()).toEqual([]);
});

it('lässt einen inzwischen entwerteten Zielwechsel trotz Zustimmung aus', async () => {
  await act(async () => navigiere('Ausgangsgesetz'));
  vertraege = { vollbild: { bestaetigung: 'Öffnen verlassen?' } };
  await oeffne('vollbild');
  const antwort = ausstehendesPromise<boolean>();
  dialog.confirm.mockReturnValueOnce(antwort.promise);
  const banner = leseBannerStand();
  await act(async () => void navigiere('Vormals gewähltes Gesetz', 'unbekannt'));
  await vi.waitFor(() => expect(dialog.confirm).toHaveBeenCalledOnce());
  // Eine neuere Auswahl wurde getroffen, ihr Ladeauftrag liefert noch kein Ziel.
  await act(async () => void zielnavigation.entwerte());
  await act(async () => antwort.resolve(true));
  expect(arten()).toEqual(['vollbild']);
  expect(dom.host.querySelector('p')?.textContent).toBe('Ausgangsgesetz');
  expect(leseBannerStand()).toEqual(banner);
});

function schliessentscheidungFuer(speichern: () => Promise<boolean>, istGeaendert = true) {
  return (signal: AbortSignal) =>
    pruefeMarkierungsSchliessentscheidung({
      istGeaendert,
      speichern,
      fehlerAnzeigen: vi.fn(),
      signal,
    });
}

it.each([
  { geaendert: false, antwort: undefined, erwartet: true, speichert: false },
  { geaendert: true, antwort: 'Verwerfen', erwartet: true, speichert: false },
  { geaendert: true, antwort: 'Abbrechen', erwartet: false, speichert: false },
  { geaendert: true, antwort: 'Speichern', erwartet: true, speichert: true },
])(
  'schließt über den Pfeil entsprechend der Formularantwort $antwort',
  async ({ geaendert, antwort, erwartet, speichert }) => {
    const speichern = vi.fn(async () => true);
    dialog.message.mockResolvedValue(antwort);
    vertraege = {
      vollbild: { entscheideSchliessen: schliessentscheidungFuer(speichern, geaendert) },
    };
    await oeffne('vollbild');
    await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
    expect(arten()).toEqual(erwartet ? [] : ['vollbild']);
    expect(dialog.message).toHaveBeenCalledTimes(geaendert ? 1 : 0);
    expect(speichern).toHaveBeenCalledTimes(speichert ? 1 : 0);
  },
);

it('behält beim gesperrten oder fehlgeschlagenen Speichern das Formular und unterdrückt Mehrfachauslösung', async () => {
  const speicherung = ausstehendesPromise<boolean>();
  const speichern = vi.fn(() => speicherung.promise);
  const entscheideSchliessen = schliessentscheidungFuer(speichern);
  vertraege = { vollbild: { gesperrt: true, entscheideSchliessen } };
  await oeffne('vollbild');
  await act(async () => expect(await steuerung.zurueck()).toBe(false));
  expect(dialog.message).not.toHaveBeenCalled();

  vertraege = { vollbild: { entscheideSchliessen } };
  await act(async () => dom.root.render(<Pruefling />));
  dialog.message.mockResolvedValue('Speichern');
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  await vi.waitFor(() => expect(speichern).toHaveBeenCalledOnce());
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  expect(arten()).toEqual(['vollbild']);
  await act(async () => speicherung.resolve(false));
  expect(arten()).toEqual(['vollbild']);
  expect(dialog.message).toHaveBeenCalledOnce();
  expect(speichern).toHaveBeenCalledOnce();
});

it('entfernt bei einer abgelehnten tieferen Ebene oder einem gescheiterten Zielwechsel keine Ebene', async () => {
  const tiefer = vi.fn(async () => false);
  const oben = vi.fn(async () => true);
  vertraege = {
    vollbild: { entscheideSchliessen: tiefer },
    teil: { entscheideSchliessen: oben },
  };
  await oeffne('vollbild');
  await oeffne('teil');
  const zielwechsel = vi.fn(() => false);
  await act(async () => expect(await steuerung.alleSchliessen(zielwechsel)).toBe(false));
  expect(zielwechsel).not.toHaveBeenCalled();
  expect(oben).toHaveBeenCalledBefore(tiefer);
  expect(arten()).toEqual(['vollbild', 'teil']);

  tiefer.mockResolvedValueOnce(true);
  await act(async () => expect(await steuerung.alleSchliessen(zielwechsel)).toBe(false));
  expect(zielwechsel).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['vollbild', 'teil']);
});

it('entwertet die alte Rückfrage bei neuem Stapel und prüft das jüngere Ziel erst danach', async () => {
  const antwort = ausstehendesPromise<string>();
  const speichern = vi.fn(async () => true);
  const entscheideSchliessen = vi.fn(schliessentscheidungFuer(speichern));
  vertraege = { vollbild: { entscheideSchliessen } };
  await oeffne('vollbild');
  dialog.message.mockReturnValueOnce(antwort.promise).mockResolvedValue('Verwerfen');
  const erstesZiel = vi.fn(() => true);
  const zweitesZiel = vi.fn(() => true);
  await act(async () => void steuerung.alleSchliessen(erstesZiel));
  await vi.waitFor(() => expect(dialog.message).toHaveBeenCalledOnce());
  await oeffne('teil');
  await act(async () => void steuerung.alleSchliessen(zweitesZiel));
  expect(entscheideSchliessen.mock.calls[0]?.[0].aborted).toBe(true);
  expect(dialog.message).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['vollbild', 'teil']);

  await act(async () => antwort.resolve('Speichern'));
  expect(speichern).not.toHaveBeenCalled();
  expect(erstesZiel).not.toHaveBeenCalled();
  expect(zweitesZiel).toHaveBeenCalledOnce();
  expect(dialog.message).toHaveBeenCalledTimes(2);
  expect(arten()).toEqual([]);
});

it('verhindert eine verspätete Speicherung nach Entwertung des Öffnungsauftrags', async () => {
  const antwort = ausstehendesPromise<string>();
  const speichern = vi.fn(async () => true);
  vertraege = { vollbild: { entscheideSchliessen: schliessentscheidungFuer(speichern) } };
  await oeffne('vollbild');
  dialog.message.mockReturnValueOnce(antwort.promise);
  await act(async () => void navigiere('Altes Ziel'));
  await vi.waitFor(() => expect(dialog.message).toHaveBeenCalledOnce());
  await act(async () => zielnavigation.entwerte());

  await act(async () => antwort.resolve('Speichern'));
  expect(speichern).not.toHaveBeenCalled();
  expect(dom.host.querySelector('p')).toBeNull();
  expect(arten()).toEqual(['vollbild']);
});

it('lässt eine bereits bestätigte Speicherung nach Entwertung enden und hält das Formular offen', async () => {
  const persistenz = ausstehendesPromise<void>();
  const bestaetigteAktion = vi.fn();
  const speichern = vi.fn(async () => {
    await persistenz.promise;
    bestaetigteAktion();
    return true;
  });
  vertraege = { vollbild: { entscheideSchliessen: schliessentscheidungFuer(speichern) } };
  await oeffne('vollbild');
  dialog.message.mockResolvedValue('Speichern');
  const zielwechsel = vi.fn(() => true);
  const absicht = new AbortController();
  await act(async () => void steuerung.alleSchliessen(zielwechsel, absicht.signal));
  await vi.waitFor(() => expect(speichern).toHaveBeenCalledOnce());
  absicht.abort();
  await act(async () => persistenz.resolve());
  expect(bestaetigteAktion).toHaveBeenCalledOnce();
  expect(zielwechsel).not.toHaveBeenCalled();
  expect(arten()).toEqual(['vollbild']);
});

it('schließt erst nach Freigabe aller Ebenen ab und nie bei abgelehnter tieferer Ebene', async () => {
  const tiefer = vi.fn(async () => false);
  const abschliessen = vi.fn(async () => true);
  vertraege = { vollbild: { entscheideSchliessen: tiefer }, teil: { abschliessen } };
  await oeffne('vollbild');
  await oeffne('teil');
  const zielwechsel = vi.fn(() => false);
  await act(async () => expect(await steuerung.alleSchliessen(zielwechsel)).toBe(false));
  expect(tiefer).toHaveBeenCalledOnce();
  expect(abschliessen).not.toHaveBeenCalled();
  expect(arten()).toEqual(['vollbild', 'teil']);

  // Freigegeben, aber abgelöster Zielwechsel: Übernahme bleibt bestehen, keine Ebene entfernt.
  tiefer.mockResolvedValue(true);
  await act(async () => expect(await steuerung.alleSchliessen(zielwechsel)).toBe(false));
  expect(abschliessen).toHaveBeenCalledOnce();
  expect(abschliessen).toHaveBeenCalledBefore(zielwechsel);
  expect(arten()).toEqual(['vollbild', 'teil']);

  zielwechsel.mockReturnValue(true);
  await act(async () => expect(await steuerung.alleSchliessen(zielwechsel)).toBe(true));
  expect(abschliessen).toHaveBeenCalledTimes(2);
  expect(arten()).toEqual([]);
});

it('hält die Ebene bei gescheitertem Abschluss offen und schließt bei Mehrfachtippen nur einmal ab', async () => {
  const ergebnis = ausstehendesPromise<boolean>();
  const abschliessen = vi.fn(() => ergebnis.promise);
  vertraege = { vollbild: { abschliessen } };
  await oeffne('vollbild');
  await oeffne('vollbild');
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  await klicke(oberste()?.querySelector('[aria-label="Zurück"]'));
  await act(async () => void steuerung.schliesseOberste());
  expect(abschliessen).toHaveBeenCalledOnce();
  await act(async () => ergebnis.resolve(false));
  expect(arten()).toEqual(['vollbild', 'vollbild']);

  abschliessen.mockResolvedValueOnce(true);
  await act(async () => expect(await steuerung.zurueck()).toBe(true));
  expect(abschliessen).toHaveBeenCalledTimes(2);
  expect(arten()).toEqual(['vollbild']);
});

it('schließt bei entwerteter Absicht oder geworfenem Fehler nicht', async () => {
  const abschliessen = vi.fn(async (signal: AbortSignal) => !signal.aborted);
  vertraege = { vollbild: { abschliessen } };
  await oeffne('vollbild');
  const absicht = new AbortController();
  absicht.abort();
  await act(async () =>
    expect(await steuerung.alleSchliessen(() => true, absicht.signal)).toBe(false),
  );
  expect(abschliessen).not.toHaveBeenCalled();

  const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
  abschliessen.mockRejectedValueOnce(new Error('kaputt'));
  await act(async () => expect(await steuerung.zurueck()).toBe(false));
  expect(arten()).toEqual(['vollbild']);
  fehler.mockRestore();
});

it('tauscht nur die oberste Ebene unter ihrem Schließvertrag aus und vererbt ihr Rückkehrziel', async () => {
  const untererAbschluss = vi.fn(async () => true);
  const obererAbschluss = vi.fn(async () => true);
  const entfernt = vi.fn();
  vertraege = {
    vollbild: { abschliessen: untererAbschluss },
    teil: { abschliessen: obererAbschluss },
  };
  await oeffne('vollbild');
  const unten = steuerung.liesStapel()[0];
  const ursprung = oberste()?.querySelector('button[data-inhalt]');
  assert(unten && ursprung instanceof HTMLButtonElement);
  ursprung.focus();
  await act(async () => void steuerung.oeffne('teil', entfernt));
  const oben = steuerung.liesStapel().at(-1);
  assert(oben);
  await act(async () => {
    expect(
      await steuerung.ersetzeOberste(oben.id, 'vollbild', undefined, { suchtext: '  433 BGB  ' }),
    ).toBe(true);
  });
  const stapel = steuerung.liesStapel();
  expect(stapel).toHaveLength(2);
  expect(stapel[0]).toBe(unten);
  expect(stapel[1]?.id).not.toBe(oben.id);
  expect(stapel[1]?.oberflaeche?.suchtext).toBe('  433 BGB  ');
  expect(obererAbschluss).toHaveBeenCalledOnce();
  expect(untererAbschluss).not.toHaveBeenCalled();
  expect(entfernt).toHaveBeenCalledExactlyOnceWith(oben.id);
  await act(async () => void (await steuerung.schliesseOberste()));
  expect(document.activeElement).toBe(ursprung);
});

it('behält Ebene und Vorbelegung bei Ablehnung und verwirft einen überholten Austausch', async () => {
  const entscheidung = ausstehendesPromise<boolean>();
  const entfernt = vi.fn();
  await act(async () => void steuerung.oeffne('vollbild', entfernt, { suchtext: 'Original' }));
  const oben = steuerung.liesStapel().at(-1);
  assert(oben);
  await act(async () => {
    steuerung.meldeVertrag(oben.id, { entscheideSchliessen: async () => false });
    expect(await steuerung.ersetzeOberste(oben.id, 'teil')).toBe(false);
  });
  expect(steuerung.liesStapel()).toEqual([oben]);
  let ersatz: Promise<boolean> | undefined;
  await act(async () => {
    steuerung.meldeVertrag(oben.id, { entscheideSchliessen: () => entscheidung.promise });
    ersatz = steuerung.ersetzeOberste(oben.id, 'teil', undefined, { suchtext: 'Veraltet' });
  });
  await oeffne('teil');
  await act(async () => entscheidung.resolve(true));
  expect(await ersatz).toBe(false);
  expect(steuerung.liesStapel()[0]).toBe(oben);
  expect(steuerung.liesStapel()[1]?.oberflaeche).toBeUndefined();
  expect(entfernt).not.toHaveBeenCalled();
});
