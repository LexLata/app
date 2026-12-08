// @vitest-environment jsdom
// GesetzTextScreen.markierungen.test.tsx
// Markierungsanzeige im echten Mobil-Screen: alle vier Markierungsarten wie am
// Desktop; Aktualisierung über die gemeinsame Änderungsmeldung (eigene wie
// externe Änderung), Deaktivierung/Reaktivierung und Gesetzeswechsel, ohne den
// Gesetzestext bei reiner Markierungsänderung neu aufzubauen; kein Kontextmenü.
// Ersetzt sind nur Fenstergeometrie, Dateizugriff (Laden) und Tauri-Ereignisse.
import { normtextPfad } from '@/test/gesetz/textpfadFabrik';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi, type Mock } from 'vitest';
import { gesetzTextScreenDom } from '@/test/mobile/gesetzTextScreenDom';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import {
  GESETZ_TEXT_SCREEN_TESTPROPS,
  textpraeferenzen,
} from '@/test/mobile/gesetzTextScreenTestprops';
import { GesetzTextScreen } from './GesetzTextScreen';

const io: {
  laden: Mock<(gesetz: GesetzDarstellung) => Promise<Map<string, MarkierungsEintrag[]>>>;
  melden: ((ereignis: unknown) => void)[];
} = vi.hoisted(() => ({ laden: vi.fn(), melden: [] }));
vi.mock('@/lib/markierungen/eintrag/eintrag.index', async (original) => ({
  ...(await original<typeof import('@/lib/markierungen/eintrag/eintrag.index')>()),
  ladeMarkierungenNachXmlId: io.laden,
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (_name: string, callback: (ereignis: unknown) => void) => {
    io.melden.push(callback);
    return () => {};
  }),
}));
vi.mock(
  '@tanstack/react-virtual',
  async () => (await import('@/test/mobile/gesetzTextScreenDom')).virtualisiererAttrappe,
);

const dom = gesetzTextScreenDom();
beforeEach(() => {
  io.melden = [];
});
afterEach(() => io.laden.mockReset());

function gesetzXml(kurztitel: string): GesetzDarstellung {
  const gesetz = parseGesetzesXML(
    `<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>${kurztitel}</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz><satz zahl="1">Inhalt eins zwei drei.</satz></absatz></text></norm></inhalt></gesetz>`,
  );
  if (!gesetz) throw new Error('Testgesetz unlesbar');
  return gesetz;
}

const textstelle = (start: number, ende: number) => ({
  pfad: normtextPfad({ satz: 1 }),
  zeichenbereichStart: start,
  zeichenbereichEnde: ende,
});
const alleVierArten = (): MarkierungsEintrag[] => [
  markierungsEintrag({
    typ: 'unterstreichung',
    textstelle: textstelle(0, 6),
    bezugstext: 'Inhalt',
  }),
  markierungsEintrag({ typ: 'hervorhebung', textstelle: textstelle(7, 11), bezugstext: 'eins' }),
  markierungsEintrag({
    typ: 'kommentar',
    textstelle: textstelle(12, 16),
    bezugstext: 'zwei',
    kommentarText: 'Notiz',
  }),
  markierungsEintrag({
    typ: 'verweismarkierung',
    textstelle: textstelle(17, 21),
    bezugstext: 'drei',
    verweisinhalt: {
      verweistext: '§ 2',
      verweisziele: [
        verweisziel({
          typ: 'zielnormOhneElementstand',
          bezeichnung: '§ 2',
          verweistextZeichenbereich: [0, 3],
        }),
      ],
    },
  }),
];

async function rendere(gesetz: GesetzDarstellung, markierungenDeaktiviert = false) {
  await act(async () => {
    dom.root.render(
      <UiGroesseContext.Provider value={{ faktor: 1, plattformart: 'mobile' }}>
        <GesetzTextScreen
          gesetz={gesetz}
          seitenleistenGroesse={44}
          seitenleisteLinks={false}
          {...GESETZ_TEXT_SCREEN_TESTPROPS}
          textDarstellung={textpraeferenzen({ schriftgroesse: 15 })}
          markierungenDeaktiviert={markierungenDeaktiviert}
        />
      </UiGroesseContext.Provider>,
    );
    await vi.dynamicImportSettled();
  });
}

async function meldeAenderung(kurztitel: string) {
  await act(async () => {
    for (const melden of io.melden)
      melden({ payload: { gesetz: { kurztitel, normgeber: 'de-bund' } } });
    await vi.dynamicImportSettled();
  });
}

const blatt = () => dom.host.querySelector<HTMLElement>('[data-leaf][data-satz="1"]');
const spans = () => [...(blatt()?.querySelectorAll<HTMLElement>('span') ?? [])];
const anzeige = () => ({
  unterstrichen: spans().some(
    (s) => s.style.textDecoration === 'underline' && s.textContent === 'Inhalt',
  ),
  hervorgehoben: spans().some(
    (s) => s.style.background === 'var(--hervorheben-bg)' && s.textContent === 'eins',
  ),
  // Kommentarsymbol und Verweisangabe als Anzeigeanhänge, Verweis-Bezugstext unterstrichen.
  anhaenge: blatt()?.querySelectorAll('[data-anzeigeanhang]').length ?? 0,
  verweis: spans().some((s) => s.style.textDecoration === 'underline' && s.textContent === 'drei'),
});

const KEINE = { unterstrichen: false, hervorgehoben: false, anhaenge: 0, verweis: false };

it('zeigt alle vier Markierungsarten und aktualisiert sie ohne Neuaufbau des Gesetzestexts', async () => {
  const gesetz = gesetzXml('TestG');
  io.laden.mockResolvedValue(new Map([['n1', alleVierArten()]]));
  await rendere(gesetz);
  expect(anzeige()).toEqual({
    unterstrichen: true,
    hervorgehoben: true,
    anhaenge: 2,
    verweis: true,
  });
  const textbereich = dom.host.querySelector('[aria-label="Gesetzestext"]');
  const blattVorher = blatt();

  // Eigene oder externe Änderung: dieselbe gemeinsame Änderungsmeldung.
  io.laden.mockResolvedValue(new Map([['n1', alleVierArten().slice(0, 1)]]));
  await meldeAenderung('TestG');
  expect(io.laden).toHaveBeenCalledTimes(2);
  expect(anzeige()).toEqual({
    unterstrichen: true,
    hervorgehoben: false,
    anhaenge: 0,
    verweis: false,
  });
  // Meldungen anderer Gesetze laden nicht neu.
  await meldeAenderung('AnderesG');
  expect(io.laden).toHaveBeenCalledTimes(2);
  expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).toBe(textbereich);
  expect(blatt()?.isConnected).toBe(true);
  expect(blattVorher?.closest('[aria-label="Gesetzestext"]')).toBe(textbereich);

  // Deaktivieren blendet aus, Reaktivieren lädt den gespeicherten Stand erneut.
  io.laden.mockResolvedValue(new Map([['n1', alleVierArten()]]));
  await rendere(gesetz, true);
  expect(anzeige()).toEqual(KEINE);
  await rendere(gesetz, false);
  expect(anzeige()).toEqual({
    unterstrichen: true,
    hervorgehoben: true,
    anhaenge: 2,
    verweis: true,
  });
  expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).toBe(textbereich);

  // Gesetzeswechsel lädt die Markierungen des neuen Gesetzes.
  const anderes = gesetzXml('ZielG');
  io.laden.mockResolvedValue(new Map());
  await rendere(anderes);
  expect(io.laden.mock.lastCall?.[0]).toBe(anderes);
  expect(anzeige()).toEqual(KEINE);
});

it('öffnet auf Mobile kein Kontextmenü auf Markierungen; das native Kontextereignis bleibt unberührt', async () => {
  io.laden.mockResolvedValue(new Map([['n1', alleVierArten()]]));
  await rendere(gesetzXml('TestG'));
  const ziel = spans().find((s) => s.style.background === 'var(--hervorheben-bg)');
  const ereignis = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  await act(async () => void ziel?.dispatchEvent(ereignis));
  expect(ereignis.defaultPrevented).toBe(false);
  expect(document.querySelector('[role="menu"]')).toBeNull();
});
