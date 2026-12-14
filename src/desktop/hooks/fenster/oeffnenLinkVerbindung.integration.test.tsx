// @vitest-environment jsdom
import { setzeSuchverzeichnisTestdaten } from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
// Öffnen-Link mit echter Öffnungssteuerung und echtem Import; Fehler entstehen an nativen
// Grenzen und erscheinen als Suchfehler mit der Linkeingabe.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act, useEffect } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useOeffnenLinkNavigation } from '@/hooks/useOeffnenLinkNavigation';
import { artikelkontextGesetz } from '@/test/gesetz/artikelkontext';
import { useOeffnenLinkSteuerung } from '@/test/suchverzeichnis/oeffnenLinkSteuerung';
const { abruf } = vi.hoisted(() => ({ abruf: vi.fn() }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: abruf }));
const dom = domTestWurzel();
let steuerungOeffnen: ReturnType<typeof useOeffnenLinkSteuerung>;
let oeffnenLink: ReturnType<typeof useOeffnenLinkNavigation>;
const fehler = vi.fn();
const angezeigt = vi.fn();
function Probe() {
  const oeffnen = useOeffnenLinkSteuerung(angezeigt);
  const navigieren = useOeffnenLinkNavigation({
    zeigeSuchfehler: fehler,
  });
  useEffect(() => {
    steuerungOeffnen = oeffnen;
    oeffnenLink = navigieren;
  });
  return null;
}
beforeEach(async () => {
  nativeAttrappeZuruecksetzen();
  angezeigt.mockReset();
  fehler.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  io.dateien.set(
    'importindizes/de-bw.xml',
    '<?xml version="1.0"?><importindex version="1"><infos><quellabrufzeit>2026-10-26T00:00:00Z</quellabrufzeit><letzteNeuerung herkunft="nutzer">2026-10-26T00:00:00Z</letzteNeuerung><normgeber>de-bw</normgeber><datenquelle name="Landesrecht BW"/></infos><inhalt><gesetz><kurztitel>TestG</kurztitel><langtitel>Testgesetz</langtitel><abrufkennung>test</abrufkennung></gesetz></inhalt></importindex>',
  );
  await act(async () => dom.root.render(<Probe />));
});
afterEach(() => vi.restoreAllMocks());
// Eine geworfene Ausnahme gilt als sonstiger Importfehler, auch wenn sie nach Verbindung klingt.
it.each(['Verbindung', 'Berechtigung'])(
  'zeigt bei geworfenem Fehler %s den Importfehler mit der Linkeingabe',
  async (art) => {
    const meldung =
      art === 'Verbindung'
        ? 'Request canceled'
        : 'command not allowed on any window/webview/URL context';
    vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockImplementation(() => {
      throw meldung;
    });
    await act(async () => {
      expect(
        await oeffnenLink(
          { type: 'oeffnen', suchtext: 'TestG' },
          async () => true,
          steuerungOeffnen,
        ),
      ).toBe('erledigt');
    });
    expect(angezeigt).not.toHaveBeenCalled();
    expect(fehler).toHaveBeenCalledExactlyOnceWith({
      suchtext: 'TestG',
      meldung: 'Das Gesetz konnte nicht importiert werden.',
      ohneAktivesGesetz: true,
    });
  },
);

it('zeigt einen Verbindungsfehler des Imports quellbezogen mit der Linkeingabe', async () => {
  io.dateien.set(
    'importindizes/de-bund.xml',
    '<?xml version="1.0"?><importindex version="1"><infos><quellabrufzeit>2026-10-26T00:00:00Z</quellabrufzeit><letzteNeuerung herkunft="nutzer">2026-10-26T00:00:00Z</letzteNeuerung><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/></infos><inhalt><gesetz><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><abrufkennung>bgb</abrufkennung></gesetz></inhalt></importindex>',
  );
  abruf.mockRejectedValue(new TypeError('Failed to fetch'));
  await act(async () => {
    expect(
      await oeffnenLink({ type: 'oeffnen', suchtext: 'BGB' }, async () => true, steuerungOeffnen),
    ).toBe('erledigt');
  });
  expect(angezeigt).not.toHaveBeenCalled();
  expect(fehler).toHaveBeenCalledExactlyOnceWith({
    suchtext: 'BGB',
    meldung:
      'Keine Verbindung zu gesetze-im-internet.de möglich. Bitte später erneut versuchen. Ursache: TypeError: Failed to fetch',
    ohneAktivesGesetz: true,
  });
});

it('öffnet per Öffnen-Link ohne Artikelkontext Art. 4 statt Art. 246a § 4', async () => {
  const eg = artikelkontextGesetz();
  setzeSuchverzeichnisTestdaten([eg]);

  const oeffnen = vi.fn();
  await act(async () => {
    expect(
      await oeffnenLink(
        { type: 'oeffnen', suchtext: '§ 4 EG' },

        async () => true,
        oeffnen,
      ),
    ).toBe('erledigt');
  });
  expect(oeffnen).toHaveBeenCalledWith({
    gesetzesreferenz: { kurztitel: eg.kurztitel, normgeber: eg.normgeber },
    xmlId: '4',
    nurInstalliert: true,
  });
});
