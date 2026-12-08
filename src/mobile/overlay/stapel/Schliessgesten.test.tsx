// @vitest-environment jsdom
// Schliessgesten.test.tsx
// Interaktive Schließgesten des gemeinsamen Overlay-Rahmens auf iOS (Plan Mobile 1,
// Phase 1d): Randgeste bei Vollbild, Abwärtsgeste bei Teiloverlay nur bei
// Scrollanfang zu Gestenbeginn, Distanz/Geschwindigkeit, Rückfedern, Abbruch,
// Sperre, Bestätigung und Entfernen-Rückruf über die gemeinsamen Schließwege,
// nur aus der aktiven Ebene.
import { act, useEffect, type ReactElement } from 'react';
import { afterEach, assert, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { MobileOverlayHost } from '@/mobile/overlay/MobileOverlayHost';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import type { Schliessvertrag } from './schliessvertrag';
import { useOverlaySteuerung, type OverlaySteuerung } from './useOverlaySteuerung';

const dialog = vi.hoisted(() => ({ confirm: vi.fn() }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ confirm: dialog.confirm }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));

const DARSTELLUNG = { vollbild: 'vollbild', teil: 'teiloverlay' } as const;
type OverlayArt = keyof typeof DARSTELLUNG;
const dom = domTestWurzel();
let steuerung: OverlaySteuerung<OverlayArt>;
let vertraege: Partial<Record<OverlayArt, Schliessvertrag>> = {};

function Pruefling() {
  const eigene = useOverlaySteuerung(DARSTELLUNG);
  useEffect(() => void (steuerung = eigene));
  return (
    <UiGroesseProvider plattformart="mobile">
      <MobileOverlayHost
        steuerung={eigene}
        rendereInhalt={(ebene): ReactElement => (
          <MobileOverlayRahmen titel={`Titel ${ebene.art}`} {...vertraege[ebene.art]}>
            <div data-scroll={ebene.art} style={{ overflowY: 'auto' }}>
              <TextAnzeige element="p" text={`Inhalt ${ebene.art}`} />
              <input aria-label={`Eingabe ${ebene.art}`} />
            </div>
          </MobileOverlayRahmen>
        )}
      />
    </UiGroesseProvider>
  );
}

beforeAll(async () => {
  expect(await holePlattform()).toBe('ios');
});
beforeEach(async () => {
  vertraege = {};
  dialog.confirm.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  HTMLElement.prototype.getBoundingClientRect = () => ({
    left: 0,
    top: 200,
    width: 390,
    height: 600,
    right: 390,
    bottom: 800,
    x: 0,
    y: 200,
    toJSON() {},
  });
  document.body.appendChild(dom.host);
  await act(async () => dom.root.render(<Pruefling />));
});
afterEach(() => dom.host.remove());

const arten = () =>
  [
    ...dom.host.querySelectorAll<HTMLElement>('[data-overlay-art]:not([data-overlay-schliessend])'),
  ].map((e) => e.dataset.overlayArt);
const oeffne = (art: OverlayArt, beimEntfernen?: () => void) =>
  act(async () => void steuerung.oeffne(art, beimEntfernen));
function flaeche(art: OverlayArt) {
  const el = dom.host.querySelector<HTMLElement>(
    `[data-overlay-art="${art}"]:not([data-overlay-schliessend]) [role="dialog"]`,
  );
  assert(el);
  return el;
}
const innen = (art: OverlayArt) => {
  const el = flaeche(art).querySelector<HTMLElement>('p');
  assert(el);
  return el;
};

type Punkt = [x: number, y: number, zeit: number];
function zeiger(ziel: Element, typ: string, [x, y, zeit]: Punkt) {
  const event = new MouseEvent(typ, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
  Object.defineProperty(event, 'timeStamp', { value: zeit });
  ziel.dispatchEvent(event);
}
/** Zug über die Punkte; endet mit Loslassen oder Abbruch und dem folgenden Klick. */
async function ziehe(
  ziel: Element,
  punkte: [Punkt, ...Punkt[]],
  ende: 'pointerup' | 'pointercancel' = 'pointerup',
) {
  await act(async () => {
    const [erster, ...weitere] = punkte;
    zeiger(ziel, 'pointerdown', erster);
    for (const punkt of weitere) zeiger(ziel, 'pointermove', punkt);
    zeiger(ziel, ende, weitere.at(-1) ?? erster);
    if (ende === 'pointerup') ziel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}
/** Langsamer Zug (0,2 px/ms) in Gestenrichtung um `weite`. */
function langsam(start: [number, number], weite: number, achse: 'x' | 'y'): [Punkt, ...Punkt[]] {
  const punkt = (anteil: number, i: number): Punkt => [
    start[0] + (achse === 'x' ? weite * anteil : 0),
    start[1] + (achse === 'y' ? weite * anteil : 0),
    1000 + i * (Math.abs(weite) / 4 / 0.2),
  ];
  return [punkt(0, 0), punkt(0.25, 1), punkt(0.5, 2), punkt(0.75, 3), punkt(1, 4)];
}

it('schließt Vollbild per Randgeste über Zurück; außerhalb der Randzone keine Geste', async () => {
  await oeffne('vollbild');
  await ziehe(innen('vollbild'), langsam([100, 400], 250, 'x'));
  expect(arten()).toEqual(['vollbild']);
  expect(flaeche('vollbild').style.transform).toBe('');

  // Eine interne Zurück-Aktion hat Vorrang; die Geste federt dann zurück.
  const zurueck = vi.fn(() => true);
  vertraege = { vollbild: { zurueck } };
  await act(async () => dom.root.render(<Pruefling />));
  await ziehe(innen('vollbild'), langsam([8, 400], 250, 'x'));
  expect(zurueck).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['vollbild']);
  expect(flaeche('vollbild').style.transform).toBe('');

  vertraege = {};
  await act(async () => dom.root.render(<Pruefling />));
  await ziehe(innen('vollbild'), langsam([8, 400], 250, 'x'));
  expect(arten()).toEqual([]);
});

it('folgt dem Finger und federt bei kurzem oder abgebrochenem Zug zurück; schneller Zug schließt', async () => {
  await oeffne('vollbild');
  const ziel = innen('vollbild');
  await act(async () => {
    zeiger(ziel, 'pointerdown', [8, 400, 0]);
    zeiger(ziel, 'pointermove', [60, 402, 500]);
  });
  expect(flaeche('vollbild').style.transform).toBe('translateX(52px)');
  await act(async () => zeiger(ziel, 'pointerup', [60, 402, 1000]));
  expect(flaeche('vollbild').style.transform).toBe('');
  expect(flaeche('vollbild').dataset.schliessgeste).toBe('federnd');
  expect(arten()).toEqual(['vollbild']);

  await ziehe(ziel, langsam([8, 400], 300, 'x'), 'pointercancel');
  expect(arten()).toEqual(['vollbild']);
  expect(flaeche('vollbild').style.transform).toBe('');

  // 40 px in 40 ms: kurz, aber schnell genug.
  await ziehe(ziel, [
    [8, 400, 0],
    [28, 400, 20],
    [48, 400, 40],
  ]);
  expect(arten()).toEqual([]);
});

it('schließt Teiloverlays nach unten nur bei Scrollanfang zu Gestenbeginn; andere Richtungen bleiben unbeansprucht', async () => {
  await oeffne('teil');
  const scroll = flaeche('teil').querySelector<HTMLElement>('[data-scroll]');
  assert(scroll);
  scroll.scrollTop = 40;
  const punkte = langsam([200, 300], 300, 'y');
  await act(async () => {
    const [erster, ...weitere] = punkte;
    zeiger(innen('teil'), 'pointerdown', erster);
    // Inzwischen oben angekommen: maßgeblich bleibt der Gestenbeginn.
    scroll.scrollTop = 0;
    for (const punkt of weitere) zeiger(innen('teil'), 'pointermove', punkt);
    zeiger(innen('teil'), 'pointerup', weitere.at(-1) ?? erster);
  });
  expect(arten()).toEqual(['teil']);
  expect(flaeche('teil').style.transform).toBe('');

  // Waagerecht (z. B. Wischaktion einer Sammlungszeile) und aufwärts: keine Geste.
  await ziehe(innen('teil'), langsam([100, 300], 250, 'x'));
  await ziehe(innen('teil'), langsam([200, 500], -250, 'y'));
  // Aus Eingabefeldern beginnt keine Geste.
  const eingabe = flaeche('teil').querySelector('input');
  assert(eingabe);
  await ziehe(eingabe, langsam([200, 300], 300, 'y'));
  expect(arten()).toEqual(['teil']);

  await ziehe(innen('teil'), langsam([200, 300], 300, 'y'));
  expect(arten()).toEqual([]);
});

it('beachtet Sperre und Bestätigung; der Entfernen-Rückruf folgt nur dem tatsächlichen Schließen', async () => {
  const entfernt = vi.fn();
  vertraege = { teil: { gesperrt: true } };
  await oeffne('teil', entfernt);
  await ziehe(innen('teil'), langsam([200, 300], 300, 'y'));
  expect(flaeche('teil').style.transform).toBe('');
  expect(arten()).toEqual(['teil']);

  vertraege = { teil: { bestaetigung: 'Verwerfen?' } };
  await act(async () => dom.root.render(<Pruefling />));
  dialog.confirm.mockResolvedValueOnce(false);
  await ziehe(innen('teil'), langsam([200, 300], 300, 'y'));
  await vi.waitFor(() => expect(flaeche('teil').dataset.schliessgeste).toBe('federnd'));
  expect(flaeche('teil').style.transform).toBe('');
  expect(entfernt).not.toHaveBeenCalled();

  dialog.confirm.mockResolvedValueOnce(true);
  await ziehe(innen('teil'), langsam([200, 300], 300, 'y'));
  await vi.waitFor(() => expect(arten()).toEqual([]));
  expect(entfernt).toHaveBeenCalledOnce();
});

it('löst nur aus der aktiven Ebene aus; das Zugende gilt nicht als Außentippen', async () => {
  await oeffne('vollbild');
  await oeffne('teil');
  await ziehe(innen('vollbild'), langsam([8, 400], 250, 'x'));
  expect(arten()).toEqual(['vollbild', 'teil']);

  // Kurzer Zug, losgelassen über dem Hintergrund (Klick am gemeinsamen Vorfahren):
  // federt zurück und schließt nicht als Außentippen.
  const hintergrund = dom.host.querySelector(
    '[data-overlay-art="teil"] [data-overlay-hintergrund]',
  );
  assert(hintergrund);
  await act(async () => {
    for (const [i, punkt] of langsam([200, 300], 60, 'y').entries())
      zeiger(innen('teil'), i === 0 ? 'pointerdown' : 'pointermove', punkt);
    zeiger(innen('teil'), 'pointerup', [200, 360, 3000]);
  });
  await act(async () => hintergrund.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  expect(arten()).toEqual(['vollbild', 'teil']);
  await ziehe(innen('teil'), langsam([200, 300], 300, 'y'));
  expect(arten()).toEqual(['vollbild']);
});

it.each(['überdeckt', 'wieder freigelegt', 'gesperrt'] as const)(
  'verwirft die begonnene Randgeste, wenn die Ebene zwischenzeitlich %s war',
  async (hindernis) => {
    await oeffne('vollbild');
    const ziel = innen('vollbild');
    await act(async () => {
      zeiger(ziel, 'pointerdown', [8, 400, 0]);
      zeiger(ziel, 'pointermove', [180, 400, 800]);
    });
    expect(flaeche('vollbild').style.transform).toBe('translateX(172px)');

    if (hindernis === 'überdeckt' || hindernis === 'wieder freigelegt') {
      await oeffne('teil');
      if (hindernis === 'überdeckt') {
        await act(async () => zeiger(ziel, 'pointerup', [260, 400, 1300]));
        expect(arten()).toEqual(['vollbild', 'teil']);
      }
      await act(async () => steuerung.schliesseOberste());
    } else {
      vertraege = { vollbild: { gesperrt: true } };
      await act(async () => dom.root.render(<Pruefling />));
      vertraege = {};
      await act(async () => dom.root.render(<Pruefling />));
    }

    await act(async () => zeiger(ziel, 'pointerup', [320, 400, 1600]));
    expect(arten()).toEqual(['vollbild']);
    expect(flaeche('vollbild').style.transform).toBe('');
    await ziehe(ziel, langsam([8, 400], 250, 'x'));
    expect(arten()).toEqual([]);
  },
);

it('wartet bei der Randwischgeste auf die fachliche Schließentscheidung', async () => {
  const entscheideSchliessen = vi.fn(async () => false);
  vertraege = { vollbild: { entscheideSchliessen } };
  await oeffne('vollbild');
  await ziehe(innen('vollbild'), langsam([8, 400], 250, 'x'));
  expect(entscheideSchliessen).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['vollbild']);
  expect(flaeche('vollbild').style.transform).toBe('');

  entscheideSchliessen.mockResolvedValueOnce(true);
  await ziehe(innen('vollbild'), langsam([8, 400], 250, 'x'));
  expect(arten()).toEqual([]);
});

it('schließt per Randwischgeste erst nach erfolgreichem Abschluss; abgebrochene Geste schließt nicht ab', async () => {
  const abschliessen = vi.fn(async () => false);
  vertraege = { vollbild: { abschliessen } };
  await oeffne('vollbild');
  await ziehe(innen('vollbild'), langsam([8, 400], 300, 'x'), 'pointercancel');
  expect(abschliessen).not.toHaveBeenCalled();
  await ziehe(innen('vollbild'), langsam([8, 400], 250, 'x'));
  expect(abschliessen).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['vollbild']);
  expect(flaeche('vollbild').style.transform).toBe('');

  abschliessen.mockResolvedValueOnce(true);
  await ziehe(innen('vollbild'), langsam([8, 400], 250, 'x'));
  expect(arten()).toEqual([]);
});
