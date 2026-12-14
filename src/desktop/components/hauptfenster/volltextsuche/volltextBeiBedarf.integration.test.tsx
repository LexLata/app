// @vitest-environment jsdom
// Öffentliche Suche mit echten Hooks, React, Parser und Fensterbestand; nur native Grenzen ersetzt.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act, useLayoutEffect, useState, type ComponentProps } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { erzeugeGeladeneGesetze } from '@/lib/gesetz-laden/gesetz-laden.index';
import { sendeGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import {
  useVolltextSuchtext,
  type VolltextSuchstand,
} from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import { VolltextSuchProbe } from '@/test/suchansicht/VolltextSuchProbe';
import { Suchoverlay } from '@/desktop/components/hauptfenster/Suchoverlay';
import type { Suchziel } from '@/hooks/suchsteuerung/suchsteuerung.index';
import { erstelleSpeicherbericht } from '@/lib/utils/speicherMessung';
const dom = domTestWurzel();
const VOLLTEXT_GESETZ = { modus: 'volltextmodus', bereich: 'aktivesGesetz' } as const;
const VOLLTEXT_ALLE = { modus: 'volltextmodus', bereich: 'alleGesetze' } as const;
type Volltextziel = typeof VOLLTEXT_GESETZ | typeof VOLLTEXT_ALLE | null;
const auftragFuer = (ziel: Suchziel) =>
  ziel.modus === 'normmodus' ? 1 : ziel.bereich === 'aktivesGesetz' ? 2 : 3;
const alsVolltextziel = (ziel: Suchziel): Volltextziel =>
  ziel.modus === 'normmodus'
    ? null
    : ziel.bereich === 'aktivesGesetz'
      ? VOLLTEXT_GESETZ
      : VOLLTEXT_ALLE;

/** Desktop-Suchoverlay mit eigener Suchsitzung: Schließen beginnt die nächste Suche leer. */
function SuchoverlayProbe({
  suchziel,
  setSuchziel,
  gesetz,
  eintraege,
  ladeGesetz,
  ausgangsTabId,
  onNormNavigieren,
}: {
  suchziel: Volltextziel;
  setSuchziel: (ziel: Volltextziel) => void;
  gesetz: ComponentProps<typeof Suchoverlay>['aktivesGesetz'];
  eintraege: ComponentProps<typeof Suchoverlay>['suchverzeichnis']['eintraege'];
  ladeGesetz: ComponentProps<typeof Suchoverlay>['ladeGesetz'];
  ausgangsTabId?: string;
  onNormNavigieren: ComponentProps<typeof Suchoverlay>['onNormNavigieren'];
}) {
  const [suchtext, setSuchtext] = useState('');
  // Wie die Suchsteuerung: jedes Suchziel ist ein eigener Auftrag, ohne Sitzung keiner.
  const suchauftrag = suchziel ? auftragFuer(suchziel) : undefined;
  return (
    <Suchoverlay
      suchziel={suchziel}
      suchauftrag={suchauftrag}
      sucheingabe={{ suchtext, setSuchtext }}
      vorbelegung=""
      suchverzeichnis={{
        eintraege,
        gelesen: true,
        wirdVorbereitet: false,
        wirdAktualisiert: false,
        vorbereitungsText: '',
      }}
      ladeGesetz={ladeGesetz}
      aktivesGesetz={gesetz}
      normmodusKontext={{ gesetz: null }}
      ausgangsTabId={ausgangsTabId}
      minimalistischerModus={false}
      gesetzeskurzbefehle={{}}
      onSuchmodusWechseln={(ziel) => setSuchziel(alsVolltextziel(ziel))}
      onSchliessen={() => {
        setSuchtext('');
        setSuchziel(null);
      }}
      onInstalliertOeffnen={() => {}}
      onImportangebotOeffnen={() => () => {}}
      onNormNavigieren={onNormNavigieren}
    />
  );
}

const xml = (titel: string, text: string) =>
  `<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>${titel}</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><titel>Titel</titel><text><absatz><satz>${text}</satz></absatz></text></norm></inhalt></gesetz>`;
function erstelleGesetz(titel: string, text: string) {
  const gesetz = parseGesetzesXML(xml(titel, text));
  assert(gesetz);
  return gesetz;
}
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
});
async function eingeben(text: string) {
  const input = dom.host.querySelector('input');
  if (!(input instanceof HTMLInputElement)) throw new Error('Suchfeld fehlt');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
it('zeigt Teilergebnisse, behält nur Suchtext und erneuert ausschließlich das geänderte Gesetz', async () => {
  const gesetze = [
    erstelleGesetz('A', 'Kündigung Frist'),
    erstelleGesetz('B', 'Kündigung Vertrag'),
  ];
  for (const g of gesetze)
    io.dateien.set(
      `gesetze/${g.kurztitel}_de-bund.xml`,
      xml(g.kurztitel, g.kurztitel === 'A' ? 'Kündigung Frist' : 'Kündigung Vertrag'),
    );
  const [a, b] = gesetze;
  assert(a && b);
  const eintraege = alsSuchverzeichniseintraege(gesetze);
  const gelesen: string[] = [];
  let freigeben = () => {};
  const wartet = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  io.vorLesen = (pfad) => {
    if (!pfad.includes('/gesetze/')) return undefined;
    gelesen.push(pfad);
    return pfad.includes('B_de-bund') ? wartet : undefined;
  };
  const bestand = erzeugeGeladeneGesetze();
  let stand: VolltextSuchstand | undefined;
  function Fenster({ offen }: { offen: boolean }) {
    const aktuell = useVolltextSuchtext(eintraege, false, bestand.ladeGesetz, offen);
    useLayoutEffect(() => {
      stand = aktuell;
    });
    return offen ? (
      <VolltextSuchProbe suchstand={aktuell} onSchliessen={() => {}} onNormNavigieren={() => {}} />
    ) : null;
  }
  const zeichnen = async (offen: boolean) => {
    await act(async () => dom.root.render(<Fenster offen={offen} />));
  };
  try {
    await zeichnen(true);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(stand?.erledigt).toBe(1);
    });
    await eingeben('Kündigung');
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
    expect(dom.host.textContent).toContain('Durchsucht 1 von 2 Gesetzen');
    await eingeben('unbekannt');
    expect(dom.host.textContent).not.toContain('Kein Treffer');
    freigeben();
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(stand?.vollstaendig).toBe(true);
    });
    for (const [query, anzahl] of [
      ['KÜNDIGUNG', 2],
      ['künd frist', 1],
      ['titel vertrag', 1],
      ['frist vertrag', 0],
      ['unbekannt', 0],
    ] as const) {
      await eingeben(query);
      expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(anzahl);
    }
    expect(dom.host.textContent).toContain('Kein Treffer');
    expect(bestand.holeGeladenes(a)).toBeUndefined();
    expect(bestand.holeGeladenes(b)).toBeUndefined();
    expect(stand?.eintraege[0]?.gesetz).not.toHaveProperty('elemente');
    expect(stand?.eintraege[0]?.norm).not.toHaveProperty('absaetze');
    await zeichnen(false);
    await zeichnen(true);
    await eingeben('Kündigung');
    expect(gelesen).toHaveLength(2);
    io.dateien.set('gesetze/A_de-bund.xml', xml('A', 'Neufassung'));
    await act(async () => {
      await sendeGlobal('gesetze-geaendert', [a]);
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(stand?.eintraege.some((e) => e.volltext.includes('Neufassung'))).toBe(true);
    });
    expect(gelesen.filter((p) => p.includes('A_de-bund'))).toHaveLength(2);
    expect(gelesen.filter((p) => p.includes('B_de-bund'))).toHaveLength(1);
  } finally {
    freigeben();
    await act(async () => dom.root.render(null));
    bestand.beenden();
  }
});
it('behauptet bei nicht lesbarem Gesetz und unabgeglichenem Verzeichnis keinen vollständigen Suchbestand', async () => {
  const gesetz = erstelleGesetz('A', 'Text');
  const eintraege = alsSuchverzeichniseintraege([gesetz]);
  io.dateien.set('gesetze/A_de-bund.xml', '');
  const bestand = erzeugeGeladeneGesetze();
  let stand: VolltextSuchstand | undefined;
  function Fenster() {
    const aktuell = useVolltextSuchtext(eintraege, true, bestand.ladeGesetz, true);
    useLayoutEffect(() => {
      stand = aktuell;
    });
    return (
      <VolltextSuchProbe suchstand={aktuell} onSchliessen={() => {}} onNormNavigieren={() => {}} />
    );
  }
  try {
    await act(async () => dom.root.render(<Fenster />));
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(stand?.erledigt).toBe(1);
    });
    await eingeben('unbekannt');
    expect(stand?.vollstaendig).toBe(false);
    expect(dom.host.textContent).toContain('Suchbestand unvollständig');
    expect(dom.host.textContent).not.toContain('Kein Treffer');
  } finally {
    await act(async () => dom.root.render(null));
    bestand.beenden();
  }
});
it('führt den aufgebauten Volltextsuchindex im Speicherbericht, solange das Fenster ihn hält', async () => {
  const gesetz = erstelleGesetz('A', 'Kündigung Frist');
  io.dateien.set('gesetze/A_de-bund.xml', xml('A', 'Kündigung Frist'));
  const eintraege = alsSuchverzeichniseintraege([gesetz]);
  const bestand = erzeugeGeladeneGesetze();
  let stand: VolltextSuchstand | undefined;
  function Fenster() {
    const aktuell = useVolltextSuchtext(eintraege, false, bestand.ladeGesetz, true);
    useLayoutEffect(() => {
      stand = aktuell;
    });
    return null;
  }
  const volltextposten = () =>
    erstelleSpeicherbericht().posten.find((p) => p.name === 'Volltextsuchindex');
  try {
    await act(async () => dom.root.render(<Fenster />));
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(stand?.vollstaendig).toBe(true);
    });
    expect(volltextposten()?.zeichen).toBeGreaterThanOrEqual('Kündigung Frist'.length);
    await act(async () => dom.root.render(null));
    expect(volltextposten()).toBeUndefined();
  } finally {
    await act(async () => dom.root.render(null));
    bestand.beenden();
  }
});

it('öffnet in beiden Suchmodi das richtige Ziel und hält den Index je Hauptfenster', async () => {
  const gesetz = erstelleGesetz('A', 'Kündigung Frist');
  io.dateien.set('gesetze/A_de-bund.xml', xml('A', 'Kündigung Frist'));
  const eintraege = alsSuchverzeichniseintraege([gesetz]);
  const bestand = erzeugeGeladeneGesetze();
  const zweiterBestand = erzeugeGeladeneGesetze();
  const dateilesungen = vi.fn();
  io.vorLesen = (pfad) => {
    if (pfad.includes('/gesetze/')) dateilesungen(pfad);
    return undefined;
  };
  const normmodusOeffnen = vi.fn();

  function Fenster({ ladeGesetz }: { ladeGesetz: typeof bestand.ladeGesetz }) {
    const [modus, setModus] = useState<Volltextziel>(null);
    return (
      <>
        <button onClick={() => setModus(VOLLTEXT_GESETZ)}>Einzel öffnen</button>
        <button onClick={() => setModus(VOLLTEXT_ALLE)}>Alle öffnen</button>
        <SuchoverlayProbe
          suchziel={modus}
          setSuchziel={setModus}
          gesetz={gesetz}
          eintraege={eintraege}
          ladeGesetz={ladeGesetz}
          onNormNavigieren={(referenz, xmlId, suchmodus, bestaetigen) => {
            normmodusOeffnen(referenz, xmlId, suchmodus);
            bestaetigen();
            return () => {};
          }}
        />
      </>
    );
  }

  async function oeffnen(fenster: number, titel: string) {
    const container = dom.host.querySelectorAll('section')[fenster];
    const button = [...(container?.querySelectorAll('button') ?? [])].find(
      (element) => element.textContent === titel,
    );
    assert(button);
    await act(async () => button.click());
  }

  async function trefferOeffnen() {
    const treffer = dom.host.querySelector<HTMLElement>('[data-idx]');
    assert(treffer);
    await act(async () => treffer.click());
    expect(dom.host.querySelector('input')).toBeNull();
  }

  async function warteAufDateilesungen(anzahl: number) {
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(dateilesungen).toHaveBeenCalledTimes(anzahl);
      expect(dom.host.textContent).not.toContain('Durchsucht');
    });
  }

  try {
    await act(async () =>
      dom.root.render(
        <>
          <section>
            <Fenster ladeGesetz={bestand.ladeGesetz} />
          </section>
          <section>
            <Fenster ladeGesetz={zweiterBestand.ladeGesetz} />
          </section>
        </>,
      ),
    );
    await oeffnen(0, 'Einzel öffnen');
    await eingeben('Kündigung');
    await trefferOeffnen();
    expect(normmodusOeffnen).toHaveBeenCalledExactlyOnceWith(
      { kurztitel: 'A', normgeber: 'de-bund' },
      'n1',
      'aktivesGesetz',
    );
    expect(dateilesungen).not.toHaveBeenCalled();

    await oeffnen(0, 'Einzel öffnen');
    const umschalter = [...dom.host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Alle Gesetze',
    );
    assert(umschalter);
    await act(async () => umschalter.click());
    await warteAufDateilesungen(1);
    await eingeben('Kündigung');
    await trefferOeffnen();
    expect(normmodusOeffnen).toHaveBeenLastCalledWith(
      { kurztitel: 'A', normgeber: 'de-bund' },
      'n1',
      'alleGesetze',
    );

    await oeffnen(0, 'Alle öffnen');
    expect(dom.host.querySelector('input')?.value).toBe('');
    await eingeben('Kündigung');
    await trefferOeffnen();
    expect(dateilesungen).toHaveBeenCalledTimes(1);

    await oeffnen(1, 'Alle öffnen');
    await warteAufDateilesungen(2);
    await eingeben('Kündigung');
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
  } finally {
    await act(async () => dom.root.render(null));
    bestand.beenden();
    zweiterBestand.beenden();
  }
});

it('ersetzt beim Folgetreffer den vorigen Öffnungsauftrag und entwertet ihn bei Bereichs-, Tabwechsel und Schließen', async () => {
  const gesetz = erstelleGesetz('A', 'Kündigung Frist');
  io.dateien.set('gesetze/A_de-bund.xml', xml('A', 'Kündigung Frist'));
  const eintraege = alsSuchverzeichniseintraege([gesetz]);
  const bestand = erzeugeGeladeneGesetze();
  const abbrueche: string[] = [];
  let auftrag = 0;
  let steuerung: {
    setModus: (modus: Volltextziel) => void;
    setTab: (tab: string) => void;
  } = { setModus: () => {}, setTab: () => {} };
  function Fenster() {
    const [modus, setModus] = useState<Volltextziel>(VOLLTEXT_GESETZ);
    const [tab, setTab] = useState('t1');
    useLayoutEffect(() => {
      steuerung = { setModus, setTab };
    }, []);
    return (
      <SuchoverlayProbe
        suchziel={modus}
        setSuchziel={setModus}
        gesetz={gesetz}
        eintraege={eintraege}
        ladeGesetz={bestand.ladeGesetz}
        ausgangsTabId={tab}
        onNormNavigieren={() => {
          const nummer = ++auftrag;
          return () => abbrueche.push(`auftrag ${nummer}`);
        }}
      />
    );
  }
  async function trefferWaehlen() {
    await eingeben('Kündigung');
    await vi.waitFor(() => expect(dom.host.querySelector('[data-idx]')).toBeTruthy());
    await act(async () => dom.host.querySelector<HTMLElement>('[data-idx]')?.click());
  }
  try {
    await act(async () => dom.root.render(<Fenster />));
    await trefferWaehlen();
    await trefferWaehlen();
    expect(abbrueche).toEqual(['auftrag 1']);
    await act(async () => steuerung.setModus(VOLLTEXT_ALLE));
    expect(abbrueche).toEqual(['auftrag 1', 'auftrag 2']);
    await trefferWaehlen();
    await act(async () => steuerung.setTab('t2'));
    expect(abbrueche.at(-1)).toBe('auftrag 3');
    await trefferWaehlen();
    await act(async () => steuerung.setModus(null));
    expect(abbrueche).toEqual(['auftrag 1', 'auftrag 2', 'auftrag 3', 'auftrag 4']);
  } finally {
    await act(async () => dom.root.render(null));
    bestand.beenden();
  }
});

it('erneuert den geklammerten Volltexttreffer nach einer Änderung der nichtamtlicheTitelXML', async () => {
  const gesetzesXML =
    '<gesetz><infos><kurztitel>G</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="10"><bezeichnung>§ 10</bezeichnung><text>Alle Versammlungsteilnehmer müssen folgen.</text></norm></inhalt></gesetz>';
  const gesetz = parseGesetzesXML(gesetzesXML);
  assert(gesetz);
  io.dateien.set('gesetze/G_de-bund.xml', gesetzesXML);
  const titeldatei = 'nichtamtliche-titel/G_de-bund-nichtamtliche-titel.xml';
  const titelXML = (titel: string) =>
    `<nichtamtlicheTitel version="1"><infos><gesetz normgeber="de-bund">G</gesetz><geaendert>2026-05-26T00:00:00Z</geaendert></infos><inhalt><norm><bezeichnung>§ 10</bezeichnung><titel>${titel}</titel></norm></inhalt></nichtamtlicheTitel>`;
  io.dateien.set(titeldatei, titelXML('Anordnungen'));
  const eintraege = alsSuchverzeichniseintraege([gesetz]);
  const bestand = erzeugeGeladeneGesetze();
  function Fenster() {
    const suchstand = useVolltextSuchtext(eintraege, false, bestand.ladeGesetz, true);
    return (
      <VolltextSuchProbe
        suchstand={suchstand}
        onSchliessen={() => {}}
        onNormNavigieren={() => {}}
      />
    );
  }
  try {
    await act(async () => dom.root.render(<Fenster />));
    await eingeben('§ 10');
    const trefferkopf = () => dom.host.querySelector('[data-idx]')?.firstElementChild?.textContent;
    await vi.waitFor(() => expect(trefferkopf()).toBe('§\u00a010G[Anordnungen]'));
    io.dateien.set(titeldatei, titelXML('Teilnahme'));
    await act(async () => {
      await sendeGlobal('gesetze-geaendert', [{ kurztitel: 'G', normgeber: 'de-bund' }]);
    });
    await vi.waitFor(() => expect(trefferkopf()).toBe('§\u00a010G[Teilnahme]'));
    await eingeben('[Teilnahme]');
    expect(dom.host.querySelector('[data-idx] strong')?.textContent).toBe('[Teilnahme]');
    await eingeben('Anordnungen');
    expect(dom.host.querySelector('[data-idx]')).toBeNull();
    expect(dom.host.textContent).toContain('Kein Treffer');
  } finally {
    await act(async () => dom.root.render(null));
    bestand.beenden();
  }
});
