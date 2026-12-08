// useAuswahlleiste.mobil.test.ts
// Mobiler Auswahllebenszyklus: native Auswahländerungen, Scrollen, Außentap,
// Abbruch, Überdeckung und Kopierschutz über das öffentliche Hook-Interface.

import { normtextPfad } from '@/test/gesetz/textpfadFabrik';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { auswahlAttrappe } from '@/test/plattform/auswahlAttrappe';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { erfassteAuswahl, type useAuswahlleiste } from './useAuswahlleiste';
import { Auswahlleiste } from './auswahlleiste';
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'mobile',
}));
vi.mock('@/hooks/stil/useTextRollen', () => ({ useTextRollen: () => ({ standardtext: {} }) }));

const { mehrere } = vi.hoisted(() => ({ mehrere: { aktuell: false } }));
vi.mock('@/lib/domain/textpfad/textpfad.index', () => ({
  ermittleAuswahl: (selection: Selection) =>
    mehrere.aktuell
      ? { fehler: 'ueberspannt-mehrere' }
      : {
          textstelle: { pfad: normtextPfad({}), zeichenbereichStart: 0, zeichenbereichEnde: 2 },
          xmlId: selection.toString(),
        },
  ermittleMehrfachAuswahl: (selection: Selection) => ({
    xmlId: selection.toString(),
    pfad: normtextPfad({}),
  }),
}));

function spaeter<T>() {
  let fertig: (wert: T) => void = () => {};
  const promise = new Promise<T>((resolve) => {
    fertig = resolve;
  });
  return { promise, fertig };
}

function element(id: string): HTMLElement {
  const gefunden = document.getElementById(id);
  if (!gefunden) throw new Error(`Element ${id} fehlt`);
  return gefunden;
}

function kopierknopf(): Element {
  const knopf = document.querySelector('[title="Zitat kopieren"]');
  if (!knopf) throw new Error('Kopierknopf fehlt');
  return knopf;
}

const VIEWPORT: DOMRect = {
  top: 0,
  bottom: 500,
  left: 0,
  right: 300,
  width: 300,
  height: 500,
  x: 0,
  y: 0,
  toJSON: () => ({}),
};
let aufraeumen: () => Promise<void>;
beforeEach(() => {
  vi.resetModules();
  mehrere.aktuell = false;
  const { window } = parseHTML(
    '<html><body><div id="root"></div><div id="text"><p id="absatz">Text</p></div>' +
      '<input id="feld"><nav id="leiste"><button id="knopf">X</button></nav></body></html>',
  );
  window.HTMLElement.prototype.getBoundingClientRect = () => VIEWPORT;
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});
afterEach(async () => {
  await aufraeumen?.();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function render(mitLeiste = false) {
  const kopie = spaeter<boolean>();
  const importiert = spaeter<void>();
  const pruefen = vi.fn(() => ({ ueberlappende: [], blockiertNeueMarkierung: false }));
  vi.doMock('@/lib/markierungen/eintrag/eintrag.index', async () => {
    await importiert.promise;
    return { beurteileMarkierungsauswahl: pruefen };
  });
  const { useAuswahlleiste: useLeiste } = await import('./useAuswahlleiste');
  const root = createRoot(element('root'));
  const container = document.querySelector<HTMLDivElement>('div#text');
  if (!container) throw new Error('Textcontainer fehlt');
  const zustand: { text: string; knoten: Node; top: number; entfernt: number } = {
    text: 'a',
    knoten: element('absatz'),
    top: 100,
    entfernt: 0,
  };
  const range = () => ({
    commonAncestorContainer: zustand.knoten,
    getBoundingClientRect: () => ({
      top: zustand.top,
      bottom: zustand.top + 20,
      left: 20,
      right: 80,
    }),
    getClientRects: () => [
      { top: zustand.top, bottom: zustand.top + 20, left: 20, right: 80, width: 60, height: 20 },
    ],
    cloneRange: range,
  });
  window.getSelection = () =>
    auswahlAttrappe({
      isCollapsed: !zustand.text,
      rangeCount: zustand.text ? 1 : 0,
      toString: () => zustand.text,
      getRangeAt: range,
      removeAllRanges: () => {
        zustand.entfernt++;
        zustand.text = '';
      },
    });
  let hook: ReturnType<typeof useAuswahlleiste> | undefined;
  const params = {
    containerRef: { current: container },
    gesetz: gesetzMitNormen(['§ 1', '§ 2'], { kennung: ['a', 'b'] }),
    markierungenNachXmlId: new Map(),
    markierungenDeaktiviert: false,
    plattform: 'mobile' as const,
    bedienbar: true,
  };
  function Probe() {
    const aktuell = useLeiste(params);
    hook = aktuell;
    if (!mitLeiste || !aktuell.leiste) return null;
    return createElement(
      'div',
      null,
      createElement(Auswahlleiste, {
        leiste: aktuell.leiste,
        darstellung: 'mobile',
        onZitatKopieren: () => kopie.promise,
        onKopierenLaeuftAendern: aktuell.setKopierenLaeuft,
        onAusgefuehrt: aktuell.ausblenden,
      }),
    );
  }
  const anzeigen = () => act(async () => root.render(createElement(Probe)));
  await anzeigen();
  aufraeumen = async () => {
    await act(async () => root.unmount());
    aufraeumen = async () => {};
  };
  const ereignis = async (ziel: EventTarget, typ: string, werte = {}) => {
    await act(async () =>
      ziel.dispatchEvent(
        Object.assign(new window.Event(typ, { bubbles: true, cancelable: true }), werte),
      ),
    );
  };
  const fertig = async () => {
    await act(async () => {
      importiert.fertig();
      await vi.dynamicImportSettled();
    });
  };
  const waehle = async (text: string) => {
    zustand.text = text;
    await ereignis(document, 'selectionchange');
  };
  const tippe = async (ziel: EventTarget, bewegung = 0) => {
    await ereignis(ziel, 'pointerdown', { pointerId: 1, clientX: 10, clientY: 10 });
    if (bewegung)
      await ereignis(ziel, 'pointermove', { pointerId: 1, clientX: 10, clientY: 10 + bewegung });
    await ereignis(ziel, 'pointerup', { pointerId: 1, clientX: 10, clientY: 10 + bewegung });
  };
  return {
    kopie,
    params,
    anzeigen,
    pruefen,
    zustand,
    container,
    fertig,
    waehle,
    tippe,
    ereignis,
    get hook() {
      if (!hook) throw new Error('Hook nicht gerendert');
      return hook;
    },
    scroll: () => ereignis(container, 'scroll'),
    escape: () => ereignis(document, 'keydown', { key: 'Escape' }),
  };
}

describe('mobiler Auswahllebenszyklus', () => {
  it('zeigt die Leiste aus der nativen Auswahl ohne Mouseup und folgt Griffbewegungen', async () => {
    const h = await render();
    await h.waehle('a');
    await h.fertig();
    expect(h.hook.leiste?.xmlId).toBe('a');
    // Griffbewegung: neue native Auswahl, ohne Pointer-/Mouse-Ereignisse.
    await h.waehle('ab');
    await vi.waitFor(() => expect(h.hook.leiste?.xmlId).toBe('ab'));
  });

  it('erfasst den fachlichen Auswahlkontext für Unterstreichen/Hervorheben unabhängig vom späteren DOM-Zustand', async () => {
    const h = await render();
    await h.waehle('a');
    await h.fertig();
    const leiste = h.hook.leiste ?? {};
    expect(erfassteAuswahl(leiste)).toMatchObject({
      xmlId: 'a',
      textstelle: { zeichenbereichEnde: 2 },
    });
    mehrere.aktuell = true;
    await h.waehle('b');
    expect(erfassteAuswahl(h.hook.leiste ?? {})).toEqual({ fehler: 'ueberspannt-mehrere' });
    // Der früher erfasste Zustand bleibt unverändert.
    expect(erfassteAuswahl(leiste)).toMatchObject({ xmlId: 'a' });
  });

  it('verwirft bei schnellem Wechsel das verspätete Ergebnis der älteren Auswahl', async () => {
    const h = await render();
    await h.waehle('a');
    mehrere.aktuell = true;
    await h.waehle('b');
    expect(h.hook.leiste?.ueberspannt).toBe(true);
    await h.fertig();
    expect(h.hook.leiste?.kopierZiel?.xmlId).toBe('b');
    expect(h.pruefen).not.toHaveBeenCalled();
  });

  it('ermittelt Mehrfachauswahl derselben Norm mit Kopierziel', async () => {
    const h = await render();
    mehrere.aktuell = true;
    await h.waehle('a');
    expect(h.hook.leiste).toMatchObject({ ueberspannt: true, kopierZiel: { xmlId: 'a' } });
  });

  it('ignoriert Auswahlen außerhalb des Textcontainers, z. B. in Eingabefeldern', async () => {
    const h = await render();
    h.zustand.knoten = element('feld');
    await h.waehle('a');
    await h.fertig();
    expect(h.hook.leiste).toBeNull();
  });

  it('beendet bei aufgehobener Auswahl, auch mit noch ausstehender Ermittlung', async () => {
    const h = await render();
    await h.waehle('a');
    await h.waehle('');
    await h.fertig();
    expect(h.hook.leiste).toBeNull();
  });

  it('erhält die Leiste beim Scrollen mit sichtbarer Auswahl und beendet sie vollständig außerhalb ohne Wiederkehr', async () => {
    const h = await render();
    await h.waehle('a');
    await h.fertig();
    h.zustand.top = 490; // teilweise sichtbar
    await h.scroll();
    expect(h.hook.leiste?.xmlId).toBe('a');
    h.zustand.top = 600; // vollständig außerhalb
    await h.scroll();
    expect(h.hook.leiste).toBeNull();
    h.zustand.top = 100; // zurückgescrollt
    await h.scroll();
    expect(h.hook.leiste).toBeNull();
    expect(h.zustand.entfernt).toBe(0);
  });

  it('prüft die Sichtbarkeit auch bei Viewportänderung', async () => {
    const h = await render();
    await h.waehle('a');
    await h.fertig();
    h.zustand.top = -100;
    await h.ereignis(window, 'resize');
    expect(h.hook.leiste).toBeNull();
  });

  it('beendet bei Außentap (z. B. Seitenleiste), nicht bei Scrollgeste, Tap im Text oder in der Leiste', async () => {
    const h = await render(true);
    await h.waehle('a');
    await h.fertig();
    await h.tippe(element('knopf'), 30);
    expect(h.hook.leiste?.xmlId).toBe('a');
    await h.tippe(element('absatz'));
    expect(h.hook.leiste?.xmlId).toBe('a');
    await h.tippe(kopierknopf());
    expect(h.hook.leiste?.xmlId).toBe('a');
    await h.tippe(element('knopf'));
    expect(h.hook.leiste).toBeNull();
  });

  it('bricht per Escape und über abbrechen() ab und hebt die native Auswahl auf', async () => {
    const h = await render();
    await h.waehle('a');
    await h.fertig();
    await h.escape();
    expect(h.hook.leiste).toBeNull();
    expect(h.zustand.entfernt).toBe(1);
    await h.waehle('b');
    await vi.waitFor(() => expect(h.hook.leiste?.xmlId).toBe('b'));
    await act(async () => h.hook.abbrechen());
    expect(h.hook.leiste).toBeNull();
    expect(h.zustand.entfernt).toBe(2);
  });

  it('beendet bei modaler Überdeckung und ermittelt währenddessen nicht', async () => {
    const h = await render();
    await h.waehle('a');
    await h.fertig();
    h.params.bedienbar = false;
    await h.anzeigen();
    expect(h.hook.leiste).toBeNull();
    await h.waehle('b');
    expect(h.hook.leiste).toBeNull();
    h.params.bedienbar = true;
    await h.anzeigen();
    expect(h.hook.leiste).toBeNull();
  });

  it('zeigt bei deaktivierten Markierungen keine Leiste; die native Auswahl bleibt unberührt', async () => {
    const h = await render();
    h.params.markierungenDeaktiviert = true;
    await h.anzeigen();
    await h.waehle('a');
    await h.fertig();
    expect(h.hook.leiste).toBeNull();
    expect(h.zustand.entfernt).toBe(0);
    expect(window.getSelection()?.toString()).toBe('a');
  });

  it('schützt die Kopierrückmeldung bei Fokusverlust, verwirft sie aber bei neuer Auswahl', async () => {
    const h = await render(true);
    await h.waehle('a');
    await h.fertig();
    vi.useFakeTimers();
    const knopf = kopierknopf();
    await h.ereignis(knopf, 'mousedown');
    await h.ereignis(knopf, 'click');
    await h.waehle(''); // durch Buttonfokus kollabierte Auswahl
    expect(h.hook.leiste?.xmlId).toBe('a');
    mehrere.aktuell = true; // synchrone Ermittlung der neuen Auswahl
    await h.waehle('b'); // neue Auswahl vor dem Kopierabschluss
    await act(async () => h.kopie.fertig(true));
    await act(async () => vi.advanceTimersByTime(1200));
    const text = document.querySelector('[data-auswahlleiste]')?.textContent ?? '';
    expect(h.hook.leiste?.kopierZiel?.xmlId).toBe('b');
    // Rückmeldung bleibt (gemessen, aber unsichtbar) und wird nicht gezeigt.
    expect(text).toContain('Zitat kopiert');
    expect(document.querySelector('[data-auswahlleiste] [aria-hidden="true"]')?.textContent).toBe(
      'Zitat kopiert',
    );
  });
});
