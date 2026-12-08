// @vitest-environment jsdom
// Durchgängige Kette „Verweis bearbeiten“: Aufruf im Gesetzestext des Hauptfensters,
// abgelegter Hilfsfensterkontext, Bestätigung im echten Verweisformular und Rückgängig
// in der Markierungshistorie des aufrufenden Hauptfensters. Ersetzt nur native Grenzen.
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import {
  bereiteMarkierungsFensterDateienVor,
  markierungsFensterBedienung,
  markierungsFensterNativeAttrappe,
} from '@/test/markierungen/markierungsFensterNativeAttrappe';
import '@/test/markierungen/desktopHilfsfensterAttrappen';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { markierungsFensterGesetzLader } from '@/test/markierungen/markierungsFensterGesetzLader';
import { holeTabGesetzFuerTest } from '@/test/tabs/tabBestandFuerTest';
import {
  type VerweismarkierungKontext,
  speichereVerweismarkierung,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { ladeMarkierungen } from '@/lib/markierungen/eintrag/eintrag.index';
import { useVerweismarkierungUndKommentarHilfsfenster } from '@/desktop/hooks/markierungen/useVerweismarkierungUndKommentarHilfsfenster';
import { useMarkierungen } from '@/desktop/hooks/markierungen/useMarkierungen';
import VerweismarkierungFenster from './VerweismarkierungFenster';

// Fenstergröße ist eine unabhängige Darstellungswirkung des nativen Fensters.
vi.mock('@/desktop/components/hilfsfenster/gemeinsam/hilfsfensterGroesse', async (echt) =>
  Object.assign({}, await echt(), { useDynamischeFensterGroesse: () => {} }),
);

function vorhanden<T>(wert: T | null | undefined): T {
  if (wert === null || wert === undefined) throw new Error('Testvoraussetzung fehlt');
  return wert;
}

const m = markierungsFensterNativeAttrappe<VerweismarkierungKontext>();
const dom = domTestWurzel();
const ladeGesetz = markierungsFensterGesetzLader();
const gesetz = gesetzesreferenz({ kurztitel: 'BGB' });
const { feld, knopf, warteAufAbschluss } = markierungsFensterBedienung(() => dom.host);

type Hauptfenster = ReturnType<typeof useVerweismarkierungUndKommentarHilfsfenster> &
  ReturnType<typeof useMarkierungen>;
const griff: { hauptfenster?: Hauptfenster } = {};
function HauptfensterHooks() {
  const refs = {
    tabsRef: { current: [] },
    aktiverTabIdRef: { current: null },
    markierungenDeaktiviertRef: { current: false },
  };
  const hauptfenster: Hauptfenster = {
    ...useVerweismarkierungUndKommentarHilfsfenster({
      ...refs,
      ladeGesetz,
      holeTabGesetz: holeTabGesetzFuerTest,
      einklappZustandRef: { current: {} },
    }),
    ...useMarkierungen({ ...refs, holeTabGesetz: holeTabGesetzFuerTest }),
  };
  useEffect(() => {
    griff.hauptfenster = hauptfenster;
  });
  return null;
}
const hauptHost = () => document.createElement('div');
let hauptRoot: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  for (const bestand of [m.dateien, m.empfang, m.historie]) bestand.clear();
  m.bestaetigen = true;
  m.label = 'fenster-1';
  bereiteMarkierungsFensterDateienVor();
  const nativ = vorhanden(m.invoke.getMockImplementation());
  m.invoke.mockImplementation(async (befehl, args) =>
    ['verweismarkierung_kontext_ablegen', 'verweismarkierung_fenster_oeffnen'].includes(befehl)
      ? undefined
      : nativ(befehl, args),
  );
  m.dateien.set(
    'gesetze/BGB_de-bund.xml',
    vorhanden(m.dateien.get('gesetze/BGB_de-bund.xml')).replace(
      '</inhalt>',
      '<norm id="p2"><bezeichnung>§ 2</bezeichnung><text><absatz>Mehr</absatz></text></norm></inhalt>',
    ),
  );
});
afterEach(async () => {
  await act(async () => hauptRoot?.unmount());
  hauptRoot = undefined;
  griff.hauptfenster = undefined;
});

async function verweistexte() {
  return (await ladeMarkierungen(gesetz)).map((e) => e.verweisinhalt?.verweistext);
}

it('macht eine im Gesetzestext angestoßene und bestätigte Verweisbearbeitung im aufrufenden Hauptfenster rückgängig', async () => {
  await speichereVerweismarkierung(
    { gesetz, openerLabel: 'fenster-1', ausgangsstelle: normAusgangsstelle('§ 1') },
    ladeGesetz,
    '§ 1 BGB',
    false,
    false,
    new Map(),
  );
  const eintrag = vorhanden((await ladeMarkierungen(gesetz))[0]);
  m.historie.clear();
  const wurzel = createRoot(hauptHost());
  hauptRoot = wurzel;
  await act(async () => wurzel.render(<HauptfensterHooks />));
  await vi.waitFor(() => expect(m.empfang.has('markierung-historie-uebertragen')).toBe(true));

  // Hauptfenster: „Verweis bearbeiten“ legt den Kontext nativ ab und öffnet das Fenster.
  await vorhanden(griff.hauptfenster).handleVerweismarkierungBearbeiten(gesetz, eintrag);
  const ablage = m.invoke.mock.calls.find(([b]) => b === 'verweismarkierung_kontext_ablegen');
  expect(m.invoke).toHaveBeenCalledWith('verweismarkierung_fenster_oeffnen', expect.anything());
  const kontext: VerweismarkierungKontext = JSON.parse(vorhanden(ablage)[1].payload);
  expect(kontext).toMatchObject({ openerLabel: 'fenster-1', bearbeiten: {} });
  expect(kontext).not.toHaveProperty('ausKonfliktfenster');

  // Hilfsfenster: holt den gespeicherten Kontext und bestätigt die Änderung.
  m.label = 'verweismarkierung-1';
  m.kontext = kontext;
  await act(async () => dom.root.render(<VerweismarkierungFenster />));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(feld().value).toBe('§ 1 BGB');
  });
  const setter = vorhanden(
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set,
  );
  await act(() => {
    setter.call(feld(), '§ 2 BGB');
    feld().dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => knopf('Speichern').click());
  await warteAufAbschluss();
  expect(await verweistexte()).toEqual(['§ 2 BGB']);
  // Die Attrappe von emitTo stellt sicher, dass nur 'fenster-1' adressiert wurde.
  const [kennung, aktion] = vorhanden([...m.historie.entries()][0]);
  expect(aktion).toMatchObject({ art: 'verweisBearbeiten' });

  // Native Zustellung an das aufrufende Hauptfenster, dort Rückgängig.
  await act(async () =>
    vorhanden(m.empfang.get('markierung-historie-uebertragen'))({
      payload: {
        kennung,
        aktion,
        senderLabel: 'verweismarkierung-1',
        empfaengerLabel: 'fenster-1',
      },
    }),
  );
  await act(() => vorhanden(griff.hauptfenster).handleMarkierungRueckgaengig());
  expect(await verweistexte()).toEqual(['§ 1 BGB']);
});
