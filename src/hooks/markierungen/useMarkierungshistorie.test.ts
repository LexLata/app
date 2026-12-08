// useMarkierungshistorie.test.ts
// Rückgängig/Wiederholen mit gemeinsamer Erfolgsrückmeldung über dem Aktionskern.
// Persistenz ist durch steuerbare Attrappen ersetzt; der Kern nutzt nur useRef,
// daher genügt ein einzelner Aufruf ohne Render.

import { beforeEach, expect, it, vi } from 'vitest';
import {
  fuehreRueckgaengigAus,
  fuehreWiederholenAus,
  type MarkierungsAktion,
} from '@/lib/markierungen/eintrag/eintrag.index';
import { zeigeBanner } from '@/lib/banner/banner.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { useMarkierungshistorie } from './useMarkierungshistorie';

vi.mock('react', () => ({ useRef: (current: unknown) => ({ current }) }));
vi.mock('@/lib/markierungen/eintrag/eintrag.index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/markierungen/eintrag/eintrag.index')>()),
  fuehreRueckgaengigAus: vi.fn(),
  fuehreWiederholenAus: vi.fn(),
  meldeMarkierungsaenderungNachBearbeitung: vi.fn(async () => undefined),
}));
vi.mock('@/lib/banner/banner.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  zeigeBanner: vi.fn(),
}));

const testG = { kurztitel: 'TestG', normgeber: 'de-bund' };
const andereG = { kurztitel: 'AndereG', normgeber: 'de-bund' };

function aktion(): MarkierungsAktion {
  return { art: 'entfernen', gesetz: testG, eintrag: markierungsEintrag({}) };
}

function useHistorie(aktiv: Gesetzesreferenz | null) {
  const meldung = vi.fn();
  const h = useMarkierungshistorie({
    onVerfuegbarkeitAendern: meldung,
    liesAktivesGesetz: () => aktiv,
  });
  h.aktionen.uebernimmBestaetigteAktion(aktion());
  return { ...h, meldung };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fuehreRueckgaengigAus).mockResolvedValue(true);
  vi.mocked(fuehreWiederholenAus).mockResolvedValue(true);
});

it('meldet erfolgreiches Rückgängig und Wiederholen im aktiven Gesetz ohne Kurztitel', async () => {
  const h = useHistorie(testG);
  await expect(h.fuehreAus('rueckgaengig')).resolves.toBe(true);
  await expect(h.fuehreAus('wiederholen')).resolves.toBe(true);
  expect(vi.mocked(zeigeBanner).mock.calls).toEqual([
    [{ art: 'erfolg', text: 'Markierungsänderung rückgängig gemacht' }],
    [{ art: 'erfolg', text: 'Markierungsänderung wiederholt' }],
  ]);
});

it.each([
  ['anderem', andereG],
  ['keinem', null],
])('nennt bei %s aktivem Gesetz den Kurztitel des betroffenen Gesetzes', async (_, aktiv) => {
  const h = useHistorie(aktiv);
  await h.fuehreAus('rueckgaengig');
  expect(zeigeBanner).toHaveBeenCalledWith({
    art: 'erfolg',
    text: 'Markierungsänderung rückgängig gemacht (TestG)',
  });
});

it('liest das aktive Gesetz erst nach Abschluss der Historienaktion', async () => {
  let aktiv: Gesetzesreferenz = andereG;
  const h = useMarkierungshistorie({ liesAktivesGesetz: () => aktiv });
  h.aktionen.uebernimmBestaetigteAktion(aktion());
  const laufend = h.fuehreAus('rueckgaengig');
  aktiv = testG;
  await laufend;
  expect(zeigeBanner).toHaveBeenCalledWith({
    art: 'erfolg',
    text: 'Markierungsänderung rückgängig gemacht',
  });
});

it('wartet vor der Rückmeldung auf den übergebenen Abschluss', async () => {
  const h = useHistorie(testG);
  const reihenfolge: string[] = [];
  vi.mocked(zeigeBanner).mockImplementation(() => {
    reihenfolge.push('banner');
    return '';
  });
  await h.fuehreAus('rueckgaengig', async () => {
    await Promise.resolve();
    reihenfolge.push('vorher');
  });
  expect(reihenfolge).toEqual(['vorher', 'banner']);
});

it('meldet nichts und ruft keinen Abschluss, wenn die Historienaktion scheitert oder leer ist', async () => {
  const leer = useMarkierungshistorie({ liesAktivesGesetz: () => testG });
  const vorher = vi.fn(async () => undefined);
  await expect(leer.fuehreAus('rueckgaengig', vorher)).resolves.toBe(false);
  vi.mocked(fuehreRueckgaengigAus).mockResolvedValue(false);
  const h = useHistorie(testG);
  await expect(h.fuehreAus('rueckgaengig', vorher)).resolves.toBe(false);
  expect(vorher).not.toHaveBeenCalled();
  expect(zeigeBanner).not.toHaveBeenCalledWith(expect.objectContaining({ art: 'erfolg' }));
});

it('gibt die Verfügbarkeit an den Aufrufer weiter', async () => {
  const h = useHistorie(testG);
  await vi.waitFor(() =>
    expect(h.meldung).toHaveBeenLastCalledWith({ kannRueckgaengig: true, kannWiederholen: false }),
  );
  await h.fuehreAus('rueckgaengig');
  expect(h.meldung).toHaveBeenLastCalledWith({ kannRueckgaengig: false, kannWiederholen: true });
});
