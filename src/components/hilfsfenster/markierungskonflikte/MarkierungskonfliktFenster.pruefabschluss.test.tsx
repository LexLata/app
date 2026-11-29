// @vitest-environment jsdom
// Echte Integration von Fenster und Konfliktseitenleiste: Prüfabschluss und zusammenhängende Ladeergebnisse.
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MarkierungskonfliktAnzeigeErgebnis } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
const m = vi.hoisted(() => ({
  laden: vi.fn(),
  pruefen: vi.fn(),
  verknuepfen: vi.fn(),
  neuLaden: undefined as (() => void) | undefined,
}));
vi.mock('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index', async () => ({
  // Reine Zeilenauffächerung ohne Dateizugriff bleibt echt.
  ...(await (await import('@/test/markierungen/konfliktzeilenEcht')).konfliktzeilenEcht()),
  ladeMarkierungskonflikteFuerAnzeige: m.laden,
  // Reine Ableitung aus gespeicherten Befunden, ohne Quellenzugriff.
  bietetSammelverknuepfungAn: (
    await vi.importActual<
      typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index')
    >('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index')
  ).bietetSammelverknuepfungAn,
  pruefeAlleMarkierungen: m.pruefen,
  verknuepfeMitAktuellenNormen: m.verknuepfen,
  ermittleFehlendeGesetze: () => [],
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (_name: string, callback: () => void) => {
    m.neuLaden = callback;
    return () => {};
  },
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setTitle: async () => {} }),
}));
vi.mock('@/hooks/fenster/useSchliessenAnfrageSchliesstFenster', () => ({
  useSchliessenAnfrageSchliesstFenster: () => {},
}));
vi.mock('@/hooks/fenster/useFensterSichtbarMachen', () => ({ useFensterSichtbarMachen: () => {} }));
vi.mock('@/hooks/einstellungen/useAppAkzentfarbe', () => ({ useAppAkzentfarbe: () => {} }));
vi.mock('@/hooks/einstellungen/UiGroesseProvider', () => ({ UiGroesseProvider: 'div' }));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
}));
vi.mock('@/hooks/stil/useTextRollen', () => ({
  useIconGroessen: () => ({ standard: 16 }),
  useTextRollen: () => ({}),
}));
vi.mock('@/hooks/stil/useButtonRollen', () => ({
  useButtonRollen: () => ({
    sekundaerKompakt: () => ({}),
    paddingFaktorKompakt: () => '5px 8px',
  }),
}));
vi.mock('./KonfliktListe', () => ({
  GesetzZeile: () => <div>Konfliktliste</div>,
}));
import Fenster from './MarkierungskonfliktFenster';
let root: Root;
let container: HTMLDivElement;
const pauschalUnpassend = {
  schluessel: 'm',
  ausgangsstelle: normAusgangsstelle('§ 1'),
  bezeichnungAnzeige: '§ 1',
  markierungstyp: 'kommentar' as const,
  eigenerKonflikt: 'pauschalerBezugUnpassend' as const,
  zielKonflikte: [],
};
const bestand: MarkierungskonfliktAnzeigeErgebnis = {
  pruefstatus: 'aktuell',
  gesetze: [{ gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), eintraege: [pauschalUnpassend] }],
};
/** Verweis mit genau einem Zielkonflikt der angegebenen Art. */
function verweisMitZielkonflikt(typ: 'zielNormUnpassend' | 'zielNormFehlt') {
  return {
    eintraege: [
      {
        ...pauschalUnpassend,
        eigenerKonflikt: undefined,
        markierungstyp: 'verweismarkierung' as const,
        zielKonflikte: [
          { gesetz: gesetzesreferenz({ kurztitel: 'GG' }), typ, bezeichnungenAnzeige: [] },
        ],
      },
    ],
  };
}
function offen<T>() {
  let resolve!: (wert: T) => void;
  let reject!: (fehler: Error) => void;
  const promise = new Promise<T>((ja, nein) => {
    resolve = ja;
    reject = nein;
  });
  return { promise, resolve, reject };
}
function button(text: string) {
  return [...container.querySelectorAll('button')].find((b) => b.textContent === text);
}
beforeEach(async () => {
  // Browser-Geometrie als externe Grenze; diese Tests beginnen nach der Erklärung.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  localStorage.setItem('lexlata.markierungskonfliktErklaerungGelesen', 'true');
  vi.resetAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  m.laden.mockImplementation(async () => structuredClone(bestand));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Fenster />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
it('zeigt den Haken nach dem Neuladen ohne gesonderte Angebotsermittlung', async () => {
  const laden = offen<MarkierungskonfliktAnzeigeErgebnis>();
  m.laden.mockReturnValue(laden.promise);
  m.pruefen.mockImplementation(async () => m.neuLaden!());
  await act(async () => button('Alle Markierungen neu prüfen')!.click());
  expect(button('Prüfung durchgeführt ✓')).toBeUndefined();
  expect(button('Prüfung läuft …')?.disabled).toBe(true);
  await act(async () => laden.resolve(structuredClone(bestand)));
  expect(button('Prüfung durchgeführt ✓')).toBeDefined();
  expect(button('Mit aktuellen Normen verknüpfen')?.disabled).toBe(false);
  expect(m.verknuepfen).not.toHaveBeenCalled();
});
it('behält den Verknüpfungsbutton beim Nachladen und gibt ihn mit der Liste frei', async () => {
  const vorher = button('Mit aktuellen Normen verknüpfen');
  expect(vorher).toBeDefined();
  const laden = offen<MarkierungskonfliktAnzeigeErgebnis>();
  m.laden.mockReturnValue(laden.promise);
  await act(async () => m.neuLaden!());
  expect(button('Mit aktuellen Normen verknüpfen')).toBe(vorher);
  expect(vorher!.disabled).toBe(true);
  await act(async () => laden.resolve(structuredClone(bestand)));
  expect(button('Mit aktuellen Normen verknüpfen')).toBe(vorher);
  expect(vorher!.disabled).toBe(false);
});

it.each([
  ['nur fehlendem Gesetz', 'aktuell', { fehlendesGesetz: true as const, eintraege: [] }, false],
  ['unpassender Zielnorm', 'aktuell', verweisMitZielkonflikt('zielNormUnpassend'), true],
  [
    'ausschließlich fehlenden Zielnormen',
    'aktuell',
    verweisMitZielkonflikt('zielNormFehlt'),
    false,
  ],
  ['ausstehender Prüfung', 'ausstehend', { eintraege: [pauschalUnpassend] }, false],
  ['fehlgeschlagener Prüfung', 'fehlgeschlagen', { eintraege: [pauschalUnpassend] }, true],
] as const)(
  'bietet die Sammelverknüpfung bei %s allein aus gespeicherten Befunden an',
  async (_fall, pruefstatus, block, angeboten) => {
    m.laden.mockResolvedValue({
      pruefstatus,
      gesetze: [{ gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), ...block }],
    });
    await act(async () => m.neuLaden?.());
    expect(button('Mit aktuellen Normen verknüpfen') !== undefined).toBe(angeboten);
    expect(m.verknuepfen).not.toHaveBeenCalled();
  },
);

it.each(['Ergebnis', 'Fehler'] as const)(
  'bündelt gleichzeitige Auslöser und verwirft überholtes %s',
  async (art) => {
    const vorher = button('Mit aktuellen Normen verknüpfen');
    const alt = offen<MarkierungskonfliktAnzeigeErgebnis>();
    m.laden.mockReturnValueOnce(alt.promise).mockResolvedValueOnce(structuredClone(bestand));
    await act(async () => {
      m.neuLaden!();
      m.neuLaden!();
      m.neuLaden!();
    });
    expect(m.laden).toHaveBeenCalledTimes(2); // Erstöffnung und ein laufender Auftrag.
    await act(async () => {
      if (art === 'Ergebnis') alt.resolve({ pruefstatus: 'aktuell', gesetze: [] });
      else alt.reject(new Error('überholter Lesefehler'));
    });
    expect(m.laden).toHaveBeenCalledTimes(3); // Ein gemeinsamer Nachlauf für beide weiteren Auslöser.
    expect(button('Mit aktuellen Normen verknüpfen')).toBe(vorher);
    expect(container.textContent).not.toContain('Keine Markierungskonflikte vorhanden.');
    expect(container.textContent).not.toContain('konnten nicht geladen werden');
  },
);

it('bestätigt nach gescheiterter Aktualisierung der Liste keinen Prüfabschluss', async () => {
  const melden = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    m.laden.mockRejectedValue(new Error('unlesbar'));
    await act(async () => button('Alle Markierungen neu prüfen')!.click());
    expect(button('Prüfung durchgeführt ✓')).toBeUndefined();
    expect(container.textContent).toContain(
      'Die Markierungen konnten nicht vollständig geprüft werden.',
    );
    expect(container.textContent).toContain(
      'Die Markierungskonflikte konnten nicht geladen werden.',
    );
    expect(button('Alle Markierungen neu prüfen')!.disabled).toBe(false);
  } finally {
    melden.mockRestore();
  }
});

const erklaerung =
  'Diese Aktion aktualisiert nur Verknüpfungen von Verweisen und Kommentaren, die sich auf die gesamte Norm beziehen, sowie Verknüpfungen zu Zielnormen, die in den Gesetzen auf dem Gerät vorhanden sind. Konflikte an spezifischen Textstellen müssen einzeln geprüft werden.';
const erfolgreicheVerknuepfung = {
  zahlen: { elementstaende: 2, verweisziele: 4, markierungen: 5 },
  gesetze: [],
  fehler: [],
  unbearbeiteteGesetze: [],
};
it.each([
  { verknuepfung: 'Erfolg', pruefabschluss: 'Erfolg' },
  { verknuepfung: 'Erfolg', pruefabschluss: 'Fehler' },
  { verknuepfung: 'unerwarteter Fehler', pruefabschluss: 'Erfolg' },
  { verknuepfung: 'unerwarteter Fehler', pruefabschluss: 'Fehler' },
] as const)(
  'behält Rückmeldung und Fragezeichen nach Verknüpfung mit $verknuepfung bei erneuter Prüfung mit $pruefabschluss gemeinsam',
  async ({ verknuepfung, pruefabschluss }) => {
    const melden = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      if (verknuepfung === 'Erfolg') m.verknuepfen.mockResolvedValue(erfolgreicheVerknuepfung);
      else m.verknuepfen.mockRejectedValue(new Error('Schreiben'));
      const rueckmeldung =
        verknuepfung === 'Erfolg'
          ? '2 Elementstände und 4 Zielnormen in 5 Markierungen neu verknüpft.'
          : 'Die Aktion konnte nicht vollständig gespeichert werden.';
      await act(async () => button('Mit aktuellen Normen verknüpfen')!.click());
      const hilfe = container.querySelector<HTMLButtonElement>(
        '[aria-label="Erklärung zur allgemeinen Verknüpfung"]',
      )!;
      expect(container.textContent).toContain(rueckmeldung);
      expect(hilfe).not.toBeNull();
      const pruefung = offen<void>();
      m.pruefen.mockReturnValue(pruefung.promise);
      await act(async () => button('Alle Markierungen neu prüfen')!.click());
      expect(container.textContent).toContain(rueckmeldung);
      expect(container.querySelector('[aria-label="Erklärung zur allgemeinen Verknüpfung"]')).toBe(
        hilfe,
      );
      await act(async () => {
        if (pruefabschluss === 'Erfolg') pruefung.resolve(undefined);
        else pruefung.reject(new Error('Prüfung fehlgeschlagen'));
      });
      expect(container.textContent).toContain(rueckmeldung);
      expect(container.querySelector('[aria-label="Erklärung zur allgemeinen Verknüpfung"]')).toBe(
        hilfe,
      );
      expect(
        container.querySelectorAll('[aria-label="Erklärung zur allgemeinen Verknüpfung"]'),
      ).toHaveLength(1);
      await act(async () => hilfe.click());
      expect(container.querySelector('[role="tooltip"]')!.textContent).toBe(erklaerung);
    } finally {
      melden.mockRestore();
    }
  },
);
it('zeigt die allgemeine Erklärung vor der Aktion nur als Button-Tooltip', () => {
  expect(button('Mit aktuellen Normen verknüpfen')!.title).toBe(
    'Aktualisiert Verknüpfungen von Verweisen und Kommentaren, die sich auf die gesamte Norm beziehen, sowie Verknüpfungen zu Zielnormen, die in den Gesetzen auf dem Gerät vorhanden sind. Konflikte an spezifischen Textstellen müssen einzeln geprüft werden.',
  );
  expect(container.textContent).not.toContain('Konflikte an spezifischen Textstellen');
  expect(
    container.querySelector('[aria-label="Erklärung zur allgemeinen Verknüpfung"]'),
  ).toBeNull();
});
it.each(['Hover', 'Fokus', 'Klick'] as const)(
  'öffnet die Rückmeldungshilfe mit %s und schließt mit Escape',
  async (art) => {
    m.verknuepfen.mockResolvedValue(erfolgreicheVerknuepfung);
    await act(async () => button('Mit aktuellen Normen verknüpfen')!.click());
    const hilfe = container.querySelector<HTMLButtonElement>(
      '[aria-label="Erklärung zur allgemeinen Verknüpfung"]',
    )!;
    expect(hilfe).not.toBeNull();
    expect(container.textContent).toContain(
      '2 Elementstände und 4 Zielnormen in 5 Markierungen neu verknüpft.',
    );
    expect(container.querySelector('[role="tooltip"]')).toBeNull();
    await act(async () => {
      if (art === 'Hover') hilfe.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      else if (art === 'Fokus') hilfe.focus();
      else hilfe.click();
    });
    expect(container.querySelector('[role="tooltip"]')!.textContent).toBe(erklaerung);
    if (art === 'Hover') {
      const tooltip = container.querySelector('[role="tooltip"]')!;
      await act(async () =>
        hilfe.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: tooltip })),
      );
      expect(container.querySelector('[role="tooltip"]')).not.toBeNull();
    }
    const fensterEscape = vi.fn();
    window.addEventListener('keydown', fensterEscape);
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    expect(fensterEscape).not.toHaveBeenCalled();
    expect(container.querySelector('[role="tooltip"]')).toBeNull();
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    expect(fensterEscape).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', fensterEscape);
    expect(m.verknuepfen).toHaveBeenCalledTimes(1);
  },
);

it.each(['Teilfehler', 'unerwarteter Fehler'] as const)(
  'erhält Erklärung und konkrete Fehlerrückmeldung bei allgemeinem %s',
  async (art) => {
    const melden = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      if (art === 'Teilfehler')
        m.verknuepfen.mockResolvedValue({
          zahlen: { elementstaende: 1, verweisziele: 0, markierungen: 1 },
          gesetze: [],
          fehler: [
            { gesetz: gesetzesreferenz({ kurztitel: 'BGB' }), fehler: new Error('Prüfabschluss') },
          ],
          unbearbeiteteGesetze: [],
        });
      else m.verknuepfen.mockRejectedValue(new Error('Schreiben'));
      await act(async () => button('Mit aktuellen Normen verknüpfen')!.click());
      expect(container.textContent).toContain(
        art === 'Teilfehler'
          ? 'Bereits gespeicherte Änderungen bleiben erhalten.'
          : 'Die Aktion konnte nicht vollständig gespeichert werden.',
      );
      const hilfe = container.querySelector<HTMLButtonElement>(
        '[aria-label="Erklärung zur allgemeinen Verknüpfung"]',
      )!;
      expect(hilfe).not.toBeNull();
      await act(async () => hilfe.click());
      expect(container.querySelector('[role="tooltip"]')!.textContent).toBe(erklaerung);
    } finally {
      melden.mockRestore();
    }
  },
);
