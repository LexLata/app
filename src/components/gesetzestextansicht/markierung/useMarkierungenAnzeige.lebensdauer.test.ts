// useMarkierungenAnzeige.lebensdauer.test.ts
// Kontrollierte Import- und Registrierungsabschlüsse prüfen die Effektlebensdauer.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';

function spaeter<T>() {
  let fertig!: (wert: T) => void;
  let ablehnen!: (fehler: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    fertig = resolve;
    ablehnen = reject;
  });
  return { promise, fertig, ablehnen };
}
let aufraeumen: () => Promise<void>;
const laden = vi.hoisted(() => vi.fn().mockResolvedValue(new Map()));
vi.mock('@/lib/markierungen/eintrag/eintrag.index', async (original) => ({
  ...(await original<typeof import('@/lib/markierungen/eintrag/eintrag.index')>()),
  ladeMarkierungenNachXmlId: laden,
}));
beforeEach(() => {
  vi.doUnmock('@tauri-apps/api/event');
  vi.resetModules();
  vi.clearAllMocks();
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});
afterEach(async () => {
  await aufraeumen?.();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function render(markierungenDeaktiviert = false) {
  const importiert = spaeter<void>();
  const registrierungen: Array<{
    callback: (event: { payload: { gesetz: Gesetzesreferenz } }) => void;
    ende: ReturnType<typeof spaeter<() => void>>;
  }> = [];
  const listen = vi.fn((_name: string, callback: (typeof registrierungen)[number]['callback']) => {
    const ende = spaeter<() => void>();
    registrierungen.push({ callback, ende });
    return ende.promise;
  });
  const { useMarkierungenAnzeige } = await import('./useMarkierungenAnzeige');
  // Nur der verzögerte Import im Effekt wartet auf den kontrollierten Abschluss.
  vi.doMock('@tauri-apps/api/event', async () => {
    await importiert.promise;
    return { listen };
  });
  const root = createRoot(document.getElementById('root')!);
  const entfernen = vi.fn();
  window.getSelection = () => ({ removeAllRanges: entfernen }) as unknown as Selection;
  let anzeige = new Map<string, MarkierungsEintrag[]>();
  function Probe({
    titel = 'Test',
    normgeber = 'de-bund',
  }: {
    titel?: string;
    normgeber?: string;
  }) {
    anzeige = useMarkierungenAnzeige(
      {
        kurztitel: titel,
        normgeber,
        elemente: [],
      } as unknown as GesetzDarstellung,
      markierungenDeaktiviert,
    ).markierungenNachXmlId;
    return null;
  }
  const anzeigen = async (titel = 'Test', normgeber = 'de-bund') => {
    await act(async () => root.render(createElement(Probe, { titel, normgeber })));
  };
  await anzeigen();
  aufraeumen = async () => {
    await act(async () => root.unmount());
    aufraeumen = async () => {};
  };
  return { importiert, registrierungen, listen, entfernen, anzeigen, liesAnzeige: () => anzeige };
}
it('zeigt beim Gesetzwechsel bis zum Ladeabschluss keine Markierungen des vorherigen Gesetzes', async () => {
  const alt = markierungsEintrag({ typ: 'kommentar', kommentarText: 'Alt' });
  const neu = markierungsEintrag({ typ: 'kommentar', kommentarText: 'Neu' });
  const neueZuordnung = spaeter<Map<string, MarkierungsEintrag[]>>();
  laden.mockResolvedValueOnce(new Map([['n1', [alt]]])).mockReturnValueOnce(neueZuordnung.promise);
  const h = await render();
  await act(async () => {
    h.importiert.fertig();
    await vi.dynamicImportSettled();
  });
  expect(h.liesAnzeige().get('n1')).toEqual([alt]);

  await h.anzeigen('Anderes');
  const waehrendLaden = h.liesAnzeige();
  expect(waehrendLaden.size).toBe(0);
  await h.anzeigen('Anderes');
  expect(h.liesAnzeige()).toBe(waehrendLaden);
  await act(async () => neueZuordnung.fertig(new Map([['n1', [neu]]])));
  expect(h.liesAnzeige().get('n1')).toEqual([neu]);
});

it('behält eine gleiche Anzeigezuordnung beim Nachladen und ersetzt sie bei geändertem Kommentar', async () => {
  const alt = markierungsEintrag({ typ: 'kommentar', kommentarText: 'Alt' });
  const neu = markierungsEintrag({ typ: 'kommentar', kommentarText: 'Neu' });
  laden
    .mockResolvedValueOnce(new Map([['n1', [alt]]]))
    .mockResolvedValueOnce(new Map([['n1', [{ ...alt }]]]))
    .mockResolvedValueOnce(new Map([['n1', [neu]]]));
  const h = await render();
  await act(async () => {
    h.importiert.fertig();
    await vi.dynamicImportSettled();
  });
  const registrierung = h.registrierungen[0];
  if (!registrierung) throw new Error('Markierungslistener fehlt');
  await act(async () => registrierung.ende.fertig(vi.fn()));
  const ereignis = { payload: { gesetz: { kurztitel: 'Test', normgeber: 'de-bund' as const } } };
  const vorher = h.liesAnzeige();
  expect(vorher.get('n1')).toEqual([alt]);

  await act(async () => registrierung.callback(ereignis));
  expect(h.liesAnzeige()).toBe(vorher);

  await act(async () => registrierung.callback(ereignis));
  expect(h.liesAnzeige().get('n1')).toEqual([neu]);
});

describe('Markierungslistener-Lebensdauer', () => {
  it('beginnt nach Effektende keinen verspätet importierten Listener', async () => {
    const h = await render();
    await aufraeumen();
    await act(async () => {
      h.importiert.fertig();
      await vi.dynamicImportSettled();
    });
    expect(h.listen).not.toHaveBeenCalled();
  });
  it.each(['Unmount', 'Gesetzwechsel', 'Normgeberwechsel'])(
    'meldet während listen beendete Registrierung bei %s genau einmal ab',
    async (ende) => {
      const h = await render();
      await act(async () => {
        h.importiert.fertig();
        await vi.dynamicImportSettled();
      });
      const alt = h.registrierungen[0]!;
      if (ende === 'Unmount') await aufraeumen();
      if (ende === 'Gesetzwechsel') await h.anzeigen('Neu');
      if (ende === 'Normgeberwechsel') await h.anzeigen('Test', 'land');
      const abmelden = vi.fn();
      await act(async () => alt.ende.fertig(abmelden));
      const vorher = laden.mock.calls.length;
      await act(async () =>
        alt.callback({ payload: { gesetz: { kurztitel: 'Test', normgeber: 'de-bund' } } }),
      );
      expect(abmelden).toHaveBeenCalledOnce();
      expect(h.entfernen).not.toHaveBeenCalled();
      expect(laden).toHaveBeenCalledTimes(vorher);
      await aufraeumen();
      expect(abmelden).toHaveBeenCalledOnce();
    },
  );
  it('räumt registrierte Listener auf und behält den Gesetzesfilter einschließlich Normgeber', async () => {
    const h = await render();
    await act(async () => {
      h.importiert.fertig();
      await vi.dynamicImportSettled();
    });
    const aktuell = h.registrierungen[0]!;
    const abmelden = vi.fn();
    await act(async () => aktuell.ende.fertig(abmelden));
    await act(async () => {
      aktuell.callback({ payload: { gesetz: { kurztitel: 'Test', normgeber: 'land' } } });
      aktuell.callback({ payload: { gesetz: { kurztitel: 'Anderes', normgeber: 'de-bund' } } });
    });
    expect(h.entfernen).not.toHaveBeenCalled();
    await act(async () =>
      aktuell.callback({ payload: { gesetz: { kurztitel: 'Test', normgeber: 'de-bund' } } }),
    );
    expect(h.entfernen).toHaveBeenCalledOnce();
    await aufraeumen();
    expect(abmelden).toHaveBeenCalledOnce();
    aktuell.callback({ payload: { gesetz: { kurztitel: 'Test', normgeber: 'de-bund' } } });
    expect(h.entfernen).toHaveBeenCalledOnce();
  });
  it('erhält die Registrierungsfehlermeldung', async () => {
    const h = await render();
    const fehler = new Error('Registrierung fehlgeschlagen');
    const meldung = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      h.importiert.fertig();
      await vi.dynamicImportSettled();
    });
    await act(async () => h.registrierungen[0]!.ende.ablehnen(fehler));
    expect(meldung).toHaveBeenCalledWith(
      'Listener für Markierungs-Updates konnte nicht eingerichtet werden:',
      fehler,
    );
  });
  it('hört auch bei deaktivierten Markierungen zu, ohne Markierungen zu laden', async () => {
    const h = await render(true);
    await act(async () => {
      h.importiert.fertig();
      await vi.dynamicImportSettled();
    });
    expect(h.listen).toHaveBeenCalledOnce();
    const abmelden = vi.fn();
    await act(async () => h.registrierungen[0]!.ende.fertig(abmelden));
    await act(async () =>
      h.registrierungen[0]!.callback({
        payload: { gesetz: { kurztitel: 'Test', normgeber: 'de-bund' } },
      }),
    );
    expect(laden).not.toHaveBeenCalled();
    expect(h.entfernen).toHaveBeenCalledOnce();
  });
});
