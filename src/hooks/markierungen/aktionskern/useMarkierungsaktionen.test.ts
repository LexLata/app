// Prüft den gemeinsamen Aktions- und Historienkern über sein Interface:
// Konkurrenz von Rückgängig/Wiederholen mit neuen bestätigten Aktionen,
// Doppelauslösung, Fehler, nicht auffindbare Stelle und Verfügbarkeit.
// Persistenz (Dateizugriff) ist durch steuerbare Promises ersetzt; der Kern
// nutzt nur useRef, daher genügt ein einzelner Aufruf ohne Render.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  entferneMarkierung,
  fuehreRueckgaengigAus,
  fuehreWiederholenAus,
  legeDirekteMarkierungAn,
  meldeMarkierungsaenderungNachBearbeitung,
  type MarkierungsAktion,
} from '@/lib/markierungen/eintrag/eintrag.index';
import { zeigeBanner } from '@/lib/banner/banner.index';
import { useMarkierungsaktionen } from './aktionskern.index';
import type { AuswahlErgebnis } from '@/lib/domain/textpfad/textpfad.index';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { normtextPfad } from '@/test/gesetz/textpfadFabrik';

vi.mock('react', () => ({ useRef: (current: unknown) => ({ current }) }));
vi.mock('@/lib/markierungen/eintrag/eintrag.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/markierungen/eintrag/eintrag.index')>()),
  fuehreRueckgaengigAus: vi.fn(),
  fuehreWiederholenAus: vi.fn(),
  entferneMarkierung: vi.fn(),
  legeDirekteMarkierungAn: vi.fn(),
  zeigeUeberlappungsBanner: vi.fn(async () => undefined),
  meldeMarkierungsaenderungNachBearbeitung: vi.fn(async () => undefined),
}));
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeBanner: vi.fn(),
}));

const gesetz = { kurztitel: 'TestG', normgeber: 'de-bund' };
const darstellung = gesetzDarstellung(gesetz);
const auswahl: AuswahlErgebnis = {
  textstelle: { pfad: normtextPfad({}), zeichenbereichStart: 0, zeichenbereichEnde: 1 },
  xmlId: 'n1',
  bezugstext: 'A',
};

function aktion(name: string): MarkierungsAktion {
  return { art: 'entfernen', gesetz, eintrag: markierungsEintrag({ kommentarText: name }) };
}

function steuerbar<T>() {
  let erfuellen!: (wert: T) => void;
  let ablehnen!: (fehler: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    erfuellen = res;
    ablehnen = rej;
  });
  return { promise, erfuellen, ablehnen };
}

function useKernMitMeldung() {
  const meldung = vi.fn();
  return { kern: useMarkierungsaktionen({ onVerfuegbarkeitAendern: meldung }), meldung };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fuehreRueckgaengigAus).mockReset();
  vi.mocked(fuehreWiederholenAus).mockReset();
  vi.mocked(entferneMarkierung).mockReset();
  vi.mocked(legeDirekteMarkierungAn).mockReset();
});

describe('useMarkierungsaktionen: Konkurrenz von Rückgängig/Wiederholen', () => {
  it('belebt den durch eine neue Aktion verworfenen Redo-Zweig nach verspätetem Rückgängig nicht wieder', async () => {
    const { kern } = useKernMitMeldung();
    const a = aktion('A');
    const n = aktion('N');
    kern.uebernimmBestaetigteAktion(a);
    const undo = steuerbar<boolean>();
    vi.mocked(fuehreRueckgaengigAus).mockReturnValueOnce(undo.promise);
    const laufend = kern.rueckgaengig();
    await vi.waitFor(() => expect(fuehreRueckgaengigAus).toHaveBeenCalledWith(a));
    kern.uebernimmBestaetigteAktion(n);
    undo.erfuellen(true);
    await laufend;
    expect(kern.verfuegbarkeit()).toEqual({ kannRueckgaengig: true, kannWiederholen: false });
    await kern.wiederholen();
    expect(fuehreWiederholenAus).not.toHaveBeenCalled();
    // Die tatsächliche Mutation wurde gemeldet.
    expect(meldeMarkierungsaenderungNachBearbeitung).toHaveBeenCalledWith(gesetz);
  });

  it('führt bei Doppelauslösung nur einen Auftrag aus', async () => {
    const { kern, meldung } = useKernMitMeldung();
    kern.uebernimmBestaetigteAktion(aktion('A'));
    kern.uebernimmBestaetigteAktion(aktion('B'));
    const undo = steuerbar<boolean>();
    vi.mocked(fuehreRueckgaengigAus).mockReturnValueOnce(undo.promise);
    const erster = kern.rueckgaengig();
    expect(meldung).toHaveBeenLastCalledWith({ kannRueckgaengig: false, kannWiederholen: false });
    await expect(kern.rueckgaengig()).resolves.toBeUndefined();
    await expect(kern.wiederholen()).resolves.toBeUndefined();
    undo.erfuellen(true);
    await expect(erster).resolves.toEqual(gesetz);
    expect(fuehreRueckgaengigAus).toHaveBeenCalledTimes(1);
    expect(fuehreWiederholenAus).not.toHaveBeenCalled();
    expect(kern.verfuegbarkeit()).toEqual({ kannRueckgaengig: true, kannWiederholen: true });
  });

  it('legt ein verspätet erfolgreiches Wiederholen in Abschlussreihenfolge über die neue Aktion', async () => {
    const { kern } = useKernMitMeldung();
    const a = aktion('A');
    const n = aktion('N');
    kern.uebernimmBestaetigteAktion(a);
    vi.mocked(fuehreRueckgaengigAus).mockResolvedValue(true);
    await kern.rueckgaengig();
    const redo = steuerbar<boolean>();
    vi.mocked(fuehreWiederholenAus).mockReturnValueOnce(redo.promise);
    const laufend = kern.wiederholen();
    await vi.waitFor(() => expect(fuehreWiederholenAus).toHaveBeenCalledWith(a));
    kern.uebernimmBestaetigteAktion(n);
    redo.erfuellen(true);
    await laufend;
    vi.mocked(fuehreRueckgaengigAus).mockClear();
    await kern.rueckgaengig();
    await kern.rueckgaengig();
    expect(vi.mocked(fuehreRueckgaengigAus).mock.calls.map(([x]) => x)).toEqual([a, n]);
  });

  it('stellt nach fehlgeschlagenem Wiederholen einen inzwischen verworfenen Zweig nicht wieder her', async () => {
    const { kern } = useKernMitMeldung();
    const a = aktion('A');
    kern.uebernimmBestaetigteAktion(a);
    vi.mocked(fuehreRueckgaengigAus).mockResolvedValue(true);
    await kern.rueckgaengig();
    const redo = steuerbar<boolean>();
    vi.mocked(fuehreWiederholenAus).mockReturnValueOnce(redo.promise);
    const laufend = kern.wiederholen();
    await vi.waitFor(() => expect(fuehreWiederholenAus).toHaveBeenCalled());
    kern.uebernimmBestaetigteAktion(aktion('N'));
    redo.ablehnen(new Error('Platte voll'));
    await laufend;
    expect(kern.verfuegbarkeit()).toEqual({ kannRueckgaengig: true, kannWiederholen: false });
    expect(zeigeBanner).toHaveBeenCalledWith(expect.objectContaining({ typ: 'fehler' }));
  });

  it('behält ein fehlgeschlagenes Rückgängig unter der währenddessen neuen Aktion', async () => {
    const { kern } = useKernMitMeldung();
    const a = aktion('A');
    const n = aktion('N');
    kern.uebernimmBestaetigteAktion(a);
    const undo = steuerbar<boolean>();
    vi.mocked(fuehreRueckgaengigAus).mockReturnValueOnce(undo.promise);
    const laufend = kern.rueckgaengig();
    await vi.waitFor(() => expect(fuehreRueckgaengigAus).toHaveBeenCalled());
    kern.uebernimmBestaetigteAktion(n);
    undo.ablehnen(new Error('Platte voll'));
    await laufend;
    vi.mocked(fuehreRueckgaengigAus).mockReset().mockResolvedValue(true);
    await kern.rueckgaengig();
    await kern.rueckgaengig();
    expect(vi.mocked(fuehreRueckgaengigAus).mock.calls.map(([x]) => x)).toEqual([n, a]);
  });

  it('verwirft eine nicht mehr auffindbare Stelle ohne Redo-Eintrag und ohne Meldung', async () => {
    const { kern, meldung } = useKernMitMeldung();
    kern.uebernimmBestaetigteAktion(aktion('A'));
    vi.mocked(fuehreRueckgaengigAus).mockResolvedValue(false);
    await expect(kern.rueckgaengig()).resolves.toBeUndefined();
    expect(kern.verfuegbarkeit()).toEqual({ kannRueckgaengig: false, kannWiederholen: false });
    expect(meldung).toHaveBeenLastCalledWith({ kannRueckgaengig: false, kannWiederholen: false });
    expect(meldeMarkierungsaenderungNachBearbeitung).not.toHaveBeenCalled();
  });
});

describe('useMarkierungsaktionen: direkte Aktionen', () => {
  it('registriert nur bestätigte Anlagen und leert dabei Redo', async () => {
    const { kern, meldung } = useKernMitMeldung();
    kern.uebernimmBestaetigteAktion(aktion('A'));
    vi.mocked(fuehreRueckgaengigAus).mockResolvedValue(true);
    await kern.rueckgaengig();
    vi.mocked(legeDirekteMarkierungAn).mockResolvedValueOnce({
      erfolgreich: false,
      ablehnungsgrund: 'ueberlappung',
    });
    await kern.markieren(darstellung, auswahl, 'unterstreichung');
    expect(kern.verfuegbarkeit()).toEqual({ kannRueckgaengig: false, kannWiederholen: true });
    vi.mocked(legeDirekteMarkierungAn).mockResolvedValueOnce({
      erfolgreich: true,
      aktion: { art: 'hinzufuegen', gesetz, eintrag: markierungsEintrag() },
    });
    await kern.markieren(darstellung, auswahl, 'hervorhebung');
    expect(legeDirekteMarkierungAn).toHaveBeenLastCalledWith(darstellung, auswahl, 'hervorhebung');
    expect(meldung).toHaveBeenLastCalledWith({ kannRueckgaengig: true, kannWiederholen: false });
  });

  it('erklärt eine über mehrere Normteile reichende Auswahl ohne Speicherversuch', async () => {
    const { kern } = useKernMitMeldung();
    await kern.markieren(darstellung, { fehler: 'ueberspannt-mehrere' }, 'unterstreichung');
    expect(legeDirekteMarkierungAn).not.toHaveBeenCalled();
    expect(zeigeBanner).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Eine Markierung kann nicht über mehrere Normteile hinweg reichen.',
      }),
    );
  });

  it('merkt den tatsächlich entfernten Eintrag für Rückgängig vor', async () => {
    const { kern } = useKernMitMeldung();
    const eintrag = markierungsEintrag({ typ: 'kommentar', kommentarText: 'A' });
    const entfernt = { ...eintrag, kommentarText: 'B' };
    vi.mocked(entferneMarkierung).mockResolvedValueOnce(undefined);
    await kern.loeschen(gesetz, eintrag);
    expect(kern.verfuegbarkeit().kannRueckgaengig).toBe(false);
    vi.mocked(entferneMarkierung).mockResolvedValueOnce(entfernt);
    await kern.loeschen(darstellung, eintrag);
    expect(entferneMarkierung).toHaveBeenLastCalledWith(gesetz, eintrag, { rueckgabe: 'eintrag' });
    expect(kern.verfuegbarkeit().kannRueckgaengig).toBe(true);
    expect(meldeMarkierungsaenderungNachBearbeitung).toHaveBeenCalledTimes(1);
    vi.mocked(fuehreRueckgaengigAus).mockResolvedValueOnce(true);
    await kern.rueckgaengig();
    expect(fuehreRueckgaengigAus).toHaveBeenCalledWith({
      art: 'entfernen',
      gesetz,
      eintrag: entfernt,
    });
  });
});
