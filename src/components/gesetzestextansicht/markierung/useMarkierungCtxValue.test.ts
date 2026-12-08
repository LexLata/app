// useMarkierungCtxValue.test.ts
// Mobile trennt die Kontextmenüauslösung von Tap-, Bearbeitungs- und
// Löschcallbacks: ohne Kontextmenü bleibt Rechtsklick/Langdruck unbehandelt.
import { expect, it, vi } from 'vitest';
import { useMarkierungCtxValue } from './markierung.index';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useMemo: <T>(erzeugen: () => T) => erzeugen(),
}));

const callbacks = {
  markierungenNachXmlId: new Map(),
  onVerweisKlick: vi.fn(),
  onKommentarKlick: vi.fn(),
  onMarkierungLoeschen: vi.fn(),
};

it('bietet das Kontextmenü standardmäßig (Desktop) an', () => {
  expect(useMarkierungCtxValue(callbacks).onMarkierungRechtsklick).toBeTypeOf('function');
});

it('lässt ohne Kontextmenü (Mobile) den Rechtsklick unbehandelt und behält die übrigen Callbacks', () => {
  const wert = useMarkierungCtxValue({ ...callbacks, kontextmenue: false });
  expect(wert.onMarkierungRechtsklick).toBeUndefined();
  expect(wert.onVerweisKlick).toBe(callbacks.onVerweisKlick);
  expect(wert.onKommentarKlick).toBe(callbacks.onKommentarKlick);
});
