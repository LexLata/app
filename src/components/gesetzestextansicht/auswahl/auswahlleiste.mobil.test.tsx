// auswahlleiste.mobil.test.tsx
// Mobile Rahmung der gemeinsamen Auswahlleiste: angebundene Aktionen,
// Reihenfolge, Touch-Größen mit 36-px-Grenze und stabile Kopierrückmeldung.
import { normtextPfad } from '@/test/gesetz/textpfadFabrik';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Auswahlleiste } from './auswahlleiste';
import { symbolmasse } from './auswahlleisteMasse';
import type { AuswahlleisteState } from './useAuswahlleiste';
const ui = vi.hoisted(() => ({ faktor: 1 }));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => ui.faktor,
  useStilPlattformart: () => 'mobile',
}));

const leiste: AuswahlleisteState = {
  position: { x: 0, y: 0 },
  selectionRect: { top: 100, bottom: 120, left: 20, right: 80 },
  ueberspannt: false,
  blockiert: false,
  einzeilig: true,
  xmlId: 'a',
  ueberlappende: [markierungsEintrag()],
  kopierZiel: { xmlId: 'a', pfad: normtextPfad({}) },
};
let bereichBreite = 0;
let aufraeumen: () => void = () => {};
beforeEach(() => {
  ui.faktor = 1;
  bereichBreite = 0;
  const { window } = parseHTML('<html><body><div id="bereich"></div></body></html>');
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.id === 'bereich' ? bereichBreite : 0;
    },
  });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});
afterEach(() => {
  aufraeumen();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function finde(selektor: string): HTMLElement {
  const gefunden = document.querySelector<HTMLElement>(selektor);
  if (!gefunden) throw new Error(`${selektor} fehlt`);
  return gefunden;
}

function render(props: Partial<Parameters<typeof Auswahlleiste>[0]> = {}) {
  const root = createRoot(finde('#bereich'));
  aufraeumen = () => act(() => root.unmount());
  const onZitatKopieren = vi.fn(async () => true);
  act(() =>
    root.render(
      <Auswahlleiste
        leiste={leiste}
        darstellung="mobile"
        onZitatKopieren={onZitatKopieren}
        onKopierenLaeuftAendern={() => {}}
        onAusgefuehrt={() => {}}
        {...props}
      />,
    ),
  );
  return { onZitatKopieren };
}
const titel = () =>
  [...document.querySelectorAll('[data-auswahlleiste] button')].map((b) => b.getAttribute('title'));
const seite = () => finde('[data-auswahlleiste] button').style.width;
const kopierknopf = () => finde('[title="Zitat kopieren"]');

describe('mobile Auswahlleiste', () => {
  it('zeigt ohne Markierungshandler nur "Zitat kopieren" als zugängliche Werkzeugleiste', () => {
    render();
    expect(titel()).toEqual(['Zitat kopieren']);
    const el = finde('[data-auswahlleiste]');
    expect(el.getAttribute('role')).toBe('toolbar');
    expect(el.getAttribute('aria-label')).toBe('Auswahlaktionen');
  });

  it('übernimmt Reihenfolge und Sichtbarkeit des Desktops für angebundene Aktionen', () => {
    const fn = () => {};
    render({
      onUnterstreichen: fn,
      onHervorheben: fn,
      onVerweismarkierungAnfrage: fn,
      onKommentarAnfrage: fn,
      onEntfernen: fn,
    });
    expect(titel()).toEqual([
      'Unterstreichen',
      'Hervorheben',
      'Verweis hinzufügen',
      'Kommentar hinzufügen',
      'Markierung löschen',
      'Zitat kopieren',
    ]);
  });

  it('liegt unten mittig im Bereich, ohne über ihn hinauszuragen', () => {
    render();
    const stil = finde('[data-auswahlleiste]').style;
    expect(stil.position).toBe('absolute');
    expect(stil.left).toBe('50%');
    expect(stil.bottom).toBe('8px');
    expect(stil.maxWidth).toBe('calc(100% - 16px)');
  });

  it('nutzt die reguläre Bediengröße 44/44/51 als quadratische Seite', () => {
    const faelle: [number, string][] = [
      [0.9, '44px'],
      [1, '44px'],
      [1.15, '51px'],
    ];
    for (const [faktor, erwartet] of faelle) {
      ui.faktor = faktor;
      render();
      expect(seite()).toBe(erwartet);
      expect(finde('[data-auswahlleiste] button').style.height).toBe(erwartet);
      aufraeumen();
    }
  });

  it('verkleinert bei Enge bis 36 px, darunter bleibt es bei 36 px (Überlauf scrollt)', () => {
    const fn = () => {};
    const alle = {
      onUnterstreichen: fn,
      onHervorheben: fn,
      onVerweismarkierungAnfrage: fn,
      onKommentarAnfrage: fn,
      onEntfernen: fn,
    };
    bereichBreite = 6 * 40 + 10 + 16;
    render(alle);
    expect(seite()).toBe('40px');
    aufraeumen();
    bereichBreite = 150;
    render(alle);
    expect(seite()).toBe('36px');
    expect(finde('[data-auswahlleiste] > div').style.overflowX).toBe('auto');
  });

  it('berechnet die Seite aus verfügbarer Breite und Anzahl', () => {
    const seiteBei = (verfuegbareBreite: number) =>
      symbolmasse(true, 1, { basis: 44, verfuegbareBreite, anzahl: 6, festerAnteil: 10 }).seite;
    expect(seiteBei(0)).toBe(44);
    expect(seiteBei(400)).toBe(44);
    expect(seiteBei(250)).toBe(40);
    expect(seiteBei(100)).toBe(36);
  });

  it('graut Kopieren bei Auswahl über mehrere Normen aus, lässt es aber erklärend auslösen', async () => {
    const onAusgefuehrt = vi.fn();
    const onZitatKopieren = vi.fn(async () => false);
    render({ leiste: { ...leiste, kopierZiel: null }, onZitatKopieren, onAusgefuehrt });
    const knopf = kopierknopf();
    expect(knopf.style.opacity).toBe('0.35');
    expect(knopf.hasAttribute('disabled')).toBe(false);
    await act(async () => knopf.click());
    expect(onZitatKopieren).toHaveBeenCalledExactlyOnceWith(null);
    // Fehlerweg: keine Rückmeldung, Leiste schließt sofort.
    expect(onAusgefuehrt).toHaveBeenCalledOnce();
  });

  it('übergibt das Kopierziel einer Mehrfachauswahl derselben Norm unverändert', async () => {
    const pfad = normtextPfad({});
    const onZitatKopieren = vi.fn(async () => true);
    render({
      leiste: { ...leiste, ueberspannt: true, kopierZiel: { xmlId: 'n', pfad } },
      onZitatKopieren,
    });
    await act(async () => kopierknopf().click());
    expect(onZitatKopieren).toHaveBeenCalledExactlyOnceWith({ xmlId: 'n', pfad });
  });

  it('zeigt "Zitat kopiert" 1200 ms in stabiler Größe statt der Symbole', async () => {
    vi.useFakeTimers();
    const onAusgefuehrt = vi.fn();
    render({ onUnterstreichen: () => {}, onAusgefuehrt });
    const rueckmeldung = () => {
      const span = [...document.querySelectorAll<HTMLElement>('[data-auswahlleiste] span')].find(
        (s) => s.textContent?.replace(/\s/g, ' ') === 'Zitat kopiert',
      );
      if (!span) throw new Error('Rückmeldung fehlt');
      return span;
    };
    expect(rueckmeldung().style.visibility).toBe('hidden');
    expect(rueckmeldung().getAttribute('aria-hidden')).toBe('true');
    await act(async () => kopierknopf().click());
    expect(rueckmeldung().style.visibility).toBe('visible');
    const symbole = rueckmeldung().previousElementSibling;
    if (!(symbole instanceof window.HTMLElement)) throw new Error('Symbolgruppe fehlt');
    expect(symbole.style.opacity).toBe('0');
    expect(symbole.style.gridArea).toBe(rueckmeldung().style.gridArea);
    await act(async () => vi.advanceTimersByTime(1199));
    expect(onAusgefuehrt).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));
    expect(onAusgefuehrt).toHaveBeenCalledOnce();
  });
});
