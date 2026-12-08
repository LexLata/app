// desktopHilfsfensterAttrappen.ts
// Desktop-Fenstergrenzen der Hilfsfenstertests zusätzlich zu markierungsFensterNativeAttrappe:
// Bannerhost (meldet jede Darstellung an die native Attrappe), Sichtbarmachen und
// fensterweite Schließanfrage. Nur für Tests unter src/desktop/.
import { vi } from 'vitest';
import { markierungsFensterNativeAttrappe } from './markierungsFensterNativeAttrappe';

vi.mock('@/desktop/components/hauptfenster/meldungsanzeige/meldungsanzeige.index', () => ({
  BannerHost: () => {
    markierungsFensterNativeAttrappe().bannerHost();
    return null;
  },
}));
vi.mock('@/desktop/hooks/fenster/useFensterSichtbarMachen', () => ({
  useFensterSichtbarMachen: vi.fn(),
}));
vi.mock('@/desktop/hooks/fenster/useSchliessenAnfrageSchliesstFenster', () => ({
  useSchliessenAnfrageSchliesstFenster: vi.fn(),
}));
