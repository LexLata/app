// entwicklerlaufAuftrag.test.ts
// Desktop-Auftragsgrenze gegen Browser, Mobile und fehlerhafte native Antworten.
import { beforeEach, expect, it, vi } from 'vitest';
const nativ = vi.hoisted(() => ({ tauri: true, mobile: false, invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => nativ.tauri, invoke: nativ.invoke }));
vi.mock('./tauriHelpers', () => ({ istMobilePlattform: async () => nativ.mobile }));
import { holeEntwicklerlaufAuftrag } from './entwicklerlaufAuftrag';
beforeEach(() => {
  vi.clearAllMocks();
  nativ.tauri = true;
  nativ.mobile = false;
});
it.each(['browser', 'mobile'])('fragt in %s keinen Auftrag ab', async (plattform) => {
  nativ.tauri = plattform !== 'browser';
  nativ.mobile = plattform === 'mobile';
  expect(await holeEntwicklerlaufAuftrag()).toBeNull();
  expect(nativ.invoke).not.toHaveBeenCalled();
});
it.each([
  null,
  undefined,
  {},
  'de-bund',
  // Frühere Modusaufträge ohne Dateiauftrag starten keinen Lauf mehr.
  { modus: 'praefix', normgeber: 'de-bund', anzahl: 10, kurztitel: ['GG'] },
  { modus: 'praefix', normgeber: 'de-bw', anzahl: 10, gescheitert: true },
  { modus: 'auswerten', normgeber: 'de-bw' },
])('startet mit ungültiger Antwort %j keinen Lauf', async (antwort) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  nativ.invoke.mockResolvedValue(antwort);
  expect(await holeEntwicklerlaufAuftrag()).toBeNull();
  if (antwort !== null) expect(log).toHaveBeenCalled();
  log.mockRestore();
});

const gesetz = (kurztitel: string) => ({ kurztitel, langtitel: '', abrufkennung: 'x' });
const dateiauftrag = {
  modus: 'gesetzesxml',
  normgeber: 'eu',
  kennung: 'k-1',
  gesetze: [gesetz('A, B')],
};
it('übernimmt einen gültigen Dateiauftrag mit Komma im Kurztitel und großer Liste', async () => {
  for (const auftrag of [
    dateiauftrag,
    { ...dateiauftrag, modus: 'quelldateien' },
    { ...dateiauftrag, modus: 'praefixstrukturen', normgeber: 'de-bw' },
    {
      ...dateiauftrag,
      debug: true,
      gesetze: Array.from({ length: 3000 }, (_, i) => gesetz(`G ${i}`)),
    },
  ]) {
    nativ.invoke.mockResolvedValue(auftrag);
    expect(await holeEntwicklerlaufAuftrag()).toEqual(auftrag);
  }
});
it.each([
  { ...dateiauftrag, anzahl: 1 },
  { ...dateiauftrag, kurztitel: ['A'] },
  { ...dateiauftrag, neu: true },
  { ...dateiauftrag, kennung: '../x' },
  { ...dateiauftrag, modus: 'kopieren' },
  { ...dateiauftrag, modus: 'praefix' },
  { ...dateiauftrag, modus: 'praefixstrukturen' },
  { ...dateiauftrag, normgeber: 'de-by' },
  { ...dateiauftrag, gesetze: [] },
  { ...dateiauftrag, gesetze: [gesetz('A'), gesetz('a')] },
  { ...dateiauftrag, gesetze: [{ ...gesetz('A'), dateien: {} }] },
  { ...dateiauftrag, gesetze: [{ ...gesetz('A'), abrufkennung: '' }] },
  { ...dateiauftrag, gesetze: [gesetz(' ')] },
])('verweigert ungültigen Dateiauftrag %j', async (auftrag) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  nativ.invoke.mockResolvedValue(auftrag);
  expect(await holeEntwicklerlaufAuftrag()).toBeNull();
  log.mockRestore();
});

it('übernimmt Debug als bestätigte Option und verweigert andere Werte', async () => {
  const auftrag = { ...dateiauftrag, debug: true };
  nativ.invoke.mockResolvedValue(auftrag);
  expect(await holeEntwicklerlaufAuftrag()).toEqual(auftrag);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    for (const debug of [false, '1', 1]) {
      nativ.invoke.mockResolvedValue({ ...auftrag, debug });
      expect(await holeEntwicklerlaufAuftrag()).toBeNull();
    }
  } finally {
    log.mockRestore();
  }
});
