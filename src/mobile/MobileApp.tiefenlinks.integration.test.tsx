// @vitest-environment jsdom
// Echte Mobile-Wurzel, Parser, Dateilader und Anzeige; nur native Grenzen ersetzt.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import {
  mobileAppTestumgebung,
  tippe,
  kontrollierteUhr,
  warteAufRuhendeTextansicht,
} from '@/test/mobile/mobileAppTestumgebung';
import { act } from 'react';
import { assert, expect, it, vi } from 'vitest';
import { leseBannerStand, zeigeBanner } from '@/lib/banner/banner.index';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { sendeGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import MobileApp from './MobileApp';
import { ladeAnzeigezeitpunkte } from '@/lib/persistenz/nutzerdaten/zuletztAngezeigtSpeicher';
const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten, warm, zustellen, richteResizeObserverEin } = mobileAppTestumgebung(native);
for (const art of ['kalt', 'warm'] as const) {
  it.each([
    'de-bund',
    'DE-Bund',
    'bund',
    'Bund' /* normgeber-link: Großschreibung ausschließlich in der Linkeingabe. */,
  ])(`${art}: öffnet %s in der echten Textansicht`, async (code) => {
    await zustellen(`lexlata://${code}/bgb/433`, art);
    await vi.waitFor(() =>
      expect(dom.host.textContent?.replaceAll('\u00a0', ' ')).toContain(
        `Ziel ${code.toLowerCase()}`,
      ),
    );
    expect(dom.host.textContent).not.toContain(
      `Ziel ${code.toLowerCase() === 'bund' ? 'de-bund' : 'bund'}`,
    );
    expect(dom.host.querySelector('[aria-label="Gesetz oder Norm öffnen"]')).not.toBeNull();
    expect(
      dom.host.querySelector('[data-xml-id="p433"] [style*="var(--aktiv-element)"]'),
    ).not.toBeNull();
    expect(dom.host.querySelector('[data-xml-id="p1"] [style*="var(--aktiv-element)"]')).toBeNull();
  });
  it.each(['de_bund', 'İ'])(`${art}: zeigt den Formathinweis für %s im DOM`, async (code) => {
    await zustellen(`lexlata://${code}/bgb/433`, art);
    await vi.waitFor(() => expect(dom.host.textContent).toContain('Das gültige Format'));
    expect(dom.host.textContent).toContain('lexlata://de-bund/bgb/433');
    expect(dom.host.textContent).not.toContain('Ziel de-bund');
  });
  it.each(['bund/bgb/433', 'de-bund/fehlt/433', 'de-bund/bgb/999'])(
    `${art}: meldet fehlendes Ziel %s und öffnet ein lesbares Gesetz`,
    async (ziel) => {
      io.dateien.delete('gesetze/BGB_bund.xml');
      await zustellen(`lexlata://${ziel}`, art);
      await vi.waitFor(() =>
        expect(dom.host.textContent).toContain('Das Linkziel konnte nicht geöffnet werden'),
      );
      expect(dom.host.textContent).toContain('lexlata://de-bund/bgb/433');
      if (ziel.endsWith('/999')) {
        expect(dom.host.textContent).toContain('Ziel de-bund');
        expect(
          dom.host.querySelector('[data-xml-id="p1"] [style*="var(--aktiv-element)"]'),
        ).not.toBeNull();
      } else expect(dom.host.textContent).not.toContain('Ziel de-bund');
    },
  );
}
// 999: Startelementregeln greifen auf das zuletzt gespeicherte aktive Element (§ 433) zurück.
it.each([
  ['1', 'p1', 'p433'],
  ['999', 'p433', 'p1'],
])(
  'öffnet das erneute Linkziel %s im bereits behaltenen Gesetz ohne weiteres XML',
  async (ziel, aktiv, inaktiv) => {
    await starten('lexlata://de-bund/bgb/433');
    expect(
      dom.host.querySelector('[data-xml-id="p433"] [style*="var(--aktiv-element)"]'),
    ).not.toBeNull();
    const gelesen: string[] = [];
    io.vorLesen = (pfad) => {
      if (pfad.includes('/gesetze/')) gelesen.push(pfad);
      return undefined;
    };
    await warm(`lexlata://de-bund/bgb/${ziel}`);
    expect(
      dom.host.querySelector(`[data-xml-id="${aktiv}"] [style*="var(--aktiv-element)"]`),
    ).not.toBeNull();
    expect(
      dom.host.querySelector(`[data-xml-id="${inaktiv}"] [style*="var(--aktiv-element)"]`),
    ).toBeNull();
    expect(gelesen).toEqual([]);
    if (ziel === '999')
      expect(dom.host.textContent).toContain('Das Linkziel konnte nicht geöffnet werden');
  },
);

it('öffnet nach dem Schließen kein verspätet empfangenes App-Startziel', async () => {
  let freigeben = () => {};
  const warten = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  native.getCurrent.mockImplementation(async () => {
    await warten;
    return ['lexlata://de-bund/bgb/433'];
  });
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalledTimes(1));
  await act(async () => dom.root.render(null));
  const gelesen: string[] = [];
  io.vorLesen = (pfad) => {
    if (pfad.includes('/gesetze/')) gelesen.push(pfad);
    return undefined;
  };
  await act(async () => {
    freigeben();
    await warten;
  });
  expect(gelesen).toEqual([]);
  expect(leseBannerStand()).toEqual([]);
});

it('zeigt Warmfehler über der geöffneten Textansicht und schließt den Hinweis per Bedienung', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await warm('lexlata://de-bund/bgb/999');
  await vi.waitFor(() =>
    expect(dom.host.textContent).toContain('Das Linkziel konnte nicht geöffnet werden'),
  );
  expect(dom.host.textContent?.replaceAll('\u00a0', ' ')).toContain('Ziel de-bund');
  const schliessen = dom.host.querySelector<HTMLButtonElement>('[aria-label="Banner schließen"]');
  assert(schliessen);
  await act(async () => schliessen.click());
  expect(dom.host.textContent).not.toContain('Das Linkziel konnte nicht geöffnet werden');
  expect(dom.host.textContent?.replaceAll('\u00a0', ' ')).toContain('Ziel de-bund');
});

for (const art of ['kalt', 'warm'] as const) {
  it(`${art}: erfasst das per Tiefenlink angezeigte Gesetz`, async () => {
    await zustellen('lexlata://de-bund/bgb/433', art);
    expect(ladeAnzeigezeitpunkte().has(JSON.stringify(['de-bund', 'bgb']))).toBe(true);
  });
}

async function klicke(selector: string) {
  const element = dom.host.querySelector<HTMLElement>(selector);
  assert(element);
  await act(async () => element.click());
}
/** Nie angezeigte Gesetze außerhalb der Gesetzesrangliste fehlen bei leerer Eingabe; die Normeingabe findet A. */
async function waehleGesetzA() {
  const input = dom.host.querySelector('input');
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(input && setzen);
  await act(async () => {
    setzen.call(input, '1');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const zeile = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find(
    (e) => e.textContent?.includes('A') && !e.textContent.includes('BGB'),
  );
  assert(zeile);
  await act(async () => zeile.click());
}
it('erfasst Suchauswahl und Verweis; Suche und erneute Anzeige schreiben nichts', async () => {
  io.dateien.set(
    'gesetze/A_de-bund.xml',
    '<gesetz><infos><kurztitel>A</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Siehe <verweis gesetz="BGB" normgeber="de-bund" norm="§ 433">Kaufrecht</verweis></text></norm></inhalt></gesetz>',
  );
  await starten();
  const schreiben = vi.spyOn(Storage.prototype, 'setItem');
  await waehleGesetzA();
  expect(ladeAnzeigezeitpunkte().has(JSON.stringify(['de-bund', 'a']))).toBe(true);
  const verweis = [...dom.host.querySelectorAll<HTMLElement>('span')].find(
    (e) => e.textContent === 'Kaufrecht' && e.onclick,
  );
  assert(verweis);
  await act(async () => verweis.click());
  expect(ladeAnzeigezeitpunkte().has(JSON.stringify(['de-bund', 'bgb']))).toBe(true);
  const anzahlSchreibzugriffe = () =>
    schreiben.mock.calls.filter(([key]) => key === 'lexlata.zuletztAngezeigt').length;
  const vorher = anzahlSchreibzugriffe();
  await klicke('[aria-label="Gesetz oder Norm öffnen"]');
  expect(anzahlSchreibzugriffe()).toBe(vorher);
  const zeile = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
    e.textContent?.startsWith('BGB'),
  );
  assert(zeile);
  await act(async () => zeile.click());
  expect(anzahlSchreibzugriffe()).toBe(vorher);
});

it('erzeugt beim mobilen Start ohne Cachedatei das Suchverzeichnis im Hintergrund und zeigt installierte Treffer', async () => {
  expect(io.dateien.has('cache/suchverzeichnis.json')).toBe(false);
  const abgleichLesen: string[] = [];
  io.vorLesen = (pfad) => {
    // Bis einschließlich Suchverzeichnisabgleich (Schritt 1); danach lesen Titelabgleich
    // und Markierungsprüfung beim Start.
    if (pfad.includes('/gesetze/') && io.startschritte() <= 1)
      abgleichLesen.push(pfad.split('/').at(-1) ?? pfad);
    return undefined;
  };
  await starten();
  expect(abgleichLesen).toEqual(['BGB_de-bund.xml', 'BGB_bund.xml']);
  await act(async () => {
    await vi.waitFor(() => {
      const datei = io.dateien.get('cache/suchverzeichnis.json');
      expect(datei).toBeDefined();
      assert(datei);
      expect(JSON.parse(datei).abgeglichen).toBe(true);
    });
  });
  // Beide lesbaren BGB-Dateien erscheinen mit ihrer jeweiligen Gesetzesreferenz.
  const zeilen = [...dom.host.querySelectorAll('[data-idx]')];
  expect(zeilen.map((zeile) => zeile.textContent)).toEqual([
    expect.stringContaining('BGB'),
    expect.stringContaining('BGB'),
  ]);
  expect(dom.host.textContent).not.toContain('Gesetzesliste wird vorbereitet');
});

it('verwirft einen noch laufenden Einzelzugriff nach dem Schließen der mobilen Ansicht', async () => {
  await starten();
  let freigeben = () => {};
  const warten = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  let liest = false;
  io.vorLesen = (pfad) => {
    if (!pfad.endsWith('/gesetze/BGB_de-bund.xml')) return;
    liest = true;
    return warten;
  };
  try {
    await warm('lexlata://de-bund/bgb/433');
    await vi.waitFor(() => expect(liest).toBe(true));
    await act(async () => dom.root.render(null));
  } finally {
    await act(async () => freigeben());
  }
  expect(leseBannerStand()).toEqual([]);
});
it('erhält beim fehlenden Fremdgesetz die bisherige Textstelle über den Ladezustand und zeigt den Importhinweis', async () => {
  // Native Geometrie: Textzeilen sind 40px hoch, der sichtbare Bereich 800px.
  // Die übrigen Tiefenlinktests benötigen keine tatsächliche Scrollposition.
  richteResizeObserverEin(true);
  const geometrie = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const block = this.closest<HTMLElement>('[data-index]');
    if (!block) return geometrie.call(this);
    const scroll = block.closest<HTMLElement>('[aria-label="Gesetzestext"]');
    const top = Number(block.dataset.index) * 40 - (scroll?.scrollTop ?? 0);
    return {
      top,
      bottom: top + 40,
      left: 0,
      right: 390,
      width: 390,
      height: 40,
      x: 0,
      y: top,
      toJSON() {},
    };
  });
  io.dateien.set(
    'gesetze/A_de-bund.xml',
    `<gesetz><infos><kurztitel>A</kurztitel><normgeber>de-bund</normgeber></infos><inhalt>${Array.from({ length: 30 }, (_, index) => `<norm id="p${index + 1}"><bezeichnung>§ ${index + 1}</bezeichnung><text>Ausgang <verweis gesetz="Fehlt" normgeber="de-bund" norm="§ 2">Fremdziel</verweis></text></norm>`).join('')}</inhalt></gesetz>`,
  );
  kontrollierteUhr();
  await starten();
  await waehleGesetzA();
  await warteAufRuhendeTextansicht(dom.host);
  const textstelle = dom.host.querySelector<HTMLElement>('[aria-label="Gesetzestext"]');
  assert(textstelle);
  await act(async () => {
    textstelle.scrollTop = 237;
    textstelle.dispatchEvent(new Event('scroll'));
  });
  const verweis = [...dom.host.querySelectorAll<HTMLElement>('span')].find(
    (e) => e.textContent === 'Fremdziel' && e.onclick,
  );
  assert(verweis);
  let freigeben = () => {};
  const halten = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  const nativ = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'gesetz_dateistempel_lesen') await halten;
    return nativ?.(name, args);
  });
  await act(async () => verweis.click());
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Fehlt wird geladen'));
  expect(textstelle.closest('[inert]')).toBeNull();
  await act(async () => {
    freigeben();
    await halten;
  });
  await vi.waitFor(() =>
    expect(dom.host.textContent).toContain('ist für den Import nicht verfügbar.'),
  );
  expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).toBe(textstelle);
  expect(textstelle.scrollTop).toBe(237);
  expect(dom.host.textContent).toContain('Ausgang');
  expect(dom.host.textContent).toContain('„Fehlt“ ist für den Import nicht verfügbar.');
});

it('liest mit abgeglichenem Suchverzeichnis vor der ersten Anzeige kein XML und beim Öffnen nur das gewählte Gesetz', async () => {
  const { gleicheSuchverzeichnisAb } = await import('@/lib/persistenz/gesetz/gesetz.index');
  await gleicheSuchverzeichnisAb();
  const gelesen: string[] = [];
  const vorTitelabgleich: string[] = [];
  io.vorLesen = (pfad) => {
    if (!pfad.includes('/gesetze/')) return undefined;
    gelesen.push(pfad.split('/').at(-1) ?? pfad);
    // Vor der ersten Anzeige und im Suchverzeichnisabgleich (Schritte 0–1) kein XML; erst
    // Titelabgleich und Markierungsprüfung beim Start (ab Schritt 2) dürfen lesen.
    if (io.startschritte() <= 1) vorTitelabgleich.push(pfad);
    return undefined;
  };
  await starten();
  expect(vorTitelabgleich).toEqual([]);
  gelesen.length = 0;
  const zeile =
    [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
      e.textContent?.includes('de-bund'),
    ) ?? dom.host.querySelector<HTMLElement>('[data-idx]');
  assert(zeile);
  await act(async () => zeile.click());
  await vi.waitFor(() =>
    expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).not.toBeNull(),
  );
  expect(gelesen).toHaveLength(1);
});

it('initialisiert nur beim Mount, auch wenn die mobile Wurzel erneut gerendert wird', async () => {
  await starten();
  expect(native.getCurrent).toHaveBeenCalledTimes(1);
  const gelesen: string[] = [];
  io.vorLesen = (pfad) => {
    gelesen.push(pfad);
    return undefined;
  };
  await act(async () => dom.root.render(<MobileApp />));
  expect(native.getCurrent).toHaveBeenCalledTimes(1);
  expect(gelesen.filter((pfad) => pfad.includes('importindizes/'))).toEqual([]);
});

// Stilgrundlage (Phase 0a): Die Mobile-Wurzel versorgt auch den Bannerhost mit
// der gespeicherten UI-Größe und mobilen Rohwerten (Standardtext 15).
it('skaliert gemeinsame Verbraucher in der Mobile-Wurzel mit UI-Größe und mobilen Rohwerten', async () => {
  localStorage.setItem('lexlata.uiGroesse', 'gross');
  await starten();
  await act(async () => {
    zeigeBanner({ art: 'bedienhinweis', text: 'Stilprobe', typ: 'warnung' });
  });
  const banner = [...dom.host.querySelectorAll<HTMLElement>('[style*="font-size"]')].find(
    (element) => element.textContent?.includes('Stilprobe') && element.style.fontSize === '17px',
  );
  expect(banner).toBeDefined();
});

it('eine Zustellung während der Startabfrage verdrängt die Wiederherstellung und die Start-URL', async () => {
  const abfrage = ausstehendesPromise<string[]>();
  native.getCurrent.mockReturnValue(abfrage.promise);
  localStorage.setItem('lexlata.zuletztAngezeigt', JSON.stringify({ '["bund","bgb"]': 1 }));
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalledTimes(1));
  await warm('lexlata://de-bund/bgb/433');
  await act(async () => abfrage.resolve(['lexlata://bund/bgb/433']));
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Ziel de-bund'));
  expect(dom.host.textContent).not.toContain('Ziel bund');
});

it('ein ungültiger, früh zugestellter Link wird gemeldet und unterdrückt die Wiederherstellung nicht', async () => {
  const abfrage = ausstehendesPromise<string[]>();
  native.getCurrent.mockReturnValue(abfrage.promise);
  localStorage.setItem('lexlata.zuletztAngezeigt', JSON.stringify({ '["de-bund","bgb"]': 1 }));
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalledTimes(1));
  await warm('lexlata://de_bund/bgb/433');
  await act(async () => abfrage.resolve(['lexlata://bund/bgb/433']));
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Ziel de-bund'));
  expect(leseBannerStand().map((b) => b.text)).toEqual([
    'Der Link konnte nicht geöffnet werden. Das gültige Format ist: lexlata://[normgeber]/[gesetz]/[norm], z. B. lexlata://de-bund/bgb/433, oder lexlata://oeffnen/433%20BGB.',
  ]);
});

it.each(['lexlata://bund/bgb/433', 'lexlata://ungültig'])(
  'eine Zustellung während der Startabfrage verdrängt deren Ergebnis %s',
  async (startUrl) => {
    const abfrage = ausstehendesPromise<string[]>();
    native.getCurrent.mockReturnValue(abfrage.promise);
    await act(async () => dom.root.render(<MobileApp />));
    await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalledTimes(1));
    await warm('lexlata://de-bund/bgb/433');
    await act(async () => abfrage.resolve([startUrl]));
    await vi.waitFor(() => expect(dom.host.textContent).toContain('Ziel de-bund'));
    expect(dom.host.textContent).not.toContain('Ziel bund');
    expect(dom.host.textContent).not.toContain('Das gültige Format');
  },
);

it('öffnet einen doppelt zugestellten Startlink einmal und denselben Link später erneut', async () => {
  const url = 'lexlata://de-bund/bgb/999';
  const abfrage = ausstehendesPromise<string[]>();
  native.getCurrent.mockReturnValue(abfrage.promise);
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalledTimes(1));
  await warm(url);
  await warm(url);
  await act(async () => abfrage.resolve([url]));
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Ziel de-bund'));
  const linkhinweis = () =>
    leseBannerStand().find((b) => b.text.startsWith('Das Linkziel konnte nicht geöffnet werden'));
  expect(linkhinweis()?.zeitNeustarts).toBe(0);
  await warm(url);
  expect(linkhinweis()?.zeitNeustarts).toBe(1);
});

it('berücksichtigt eine native Zustellung vor Verfügbarkeit des Bestands', async () => {
  io.beiWebviewAnmeldung = (name, callback) => {
    if (name === 'tiefenlink-oeffnen') callback({ payload: ['lexlata://de-bund/bgb/433'] });
  };
  await starten('lexlata://bund/bgb/1');
  expect(dom.host.textContent).toContain('Ziel de-bund');
  expect(dom.host.textContent).not.toContain('Ziel bund');
  expect(
    dom.host.querySelector('[data-xml-id="p433"] [style*="var(--aktiv-element)"]'),
  ).not.toBeNull();
});

const TITELDATEI = 'nichtamtliche-titel/BGB_de-bund-nichtamtliche-titel.xml';

function nichtamtlicherTitel(titel: string) {
  return `<nichtamtlicheTitel version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz><geaendert>2026-05-26T00:00:00Z</geaendert></infos><inhalt><norm><bezeichnung>§ 433</bezeichnung><titel>${titel}</titel></norm></inhalt></nichtamtlicheTitel>`;
}

it.each([
  ['resources/nichtamtliche-titel/de-bund/BGB.xml', 'Mitgelieferter Normtitel'],
  [TITELDATEI, 'Gespeicherter Normtitel'],
] as const)(
  'zeigt bei mobiler Öffnung den nichtamtlichen Normtitel aus %s',
  async (pfad, titel) => {
    initialisiereMarkierungen();
    const invoke = io.invoke.getMockImplementation();
    io.invoke.mockImplementation(async (name, args) => {
      if (name === 'pruefvorgang_registrieren') return 'pruefvorgang';
      if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
      if (name === 'datei_sperre_fortsetzen') return true;
      if (name === 'datei_sperre_unterbrechen') return;
      if (name.startsWith('pruefvorgang_'))
        return { offeneQuellen: 0, offenePruefungen: 0, vollbedarf: false };
      return invoke?.(name, args);
    });
    io.dateien.set(pfad, nichtamtlicherTitel(titel));
    await starten('lexlata://de-bund/bgb/433');
    expect(dom.host.querySelector('[data-xml-id="p433"]')?.textContent).toContain(titel);
    expect(io.dateien.get(TITELDATEI)).toBe(nichtamtlicherTitel(titel));

    io.dateien.set(TITELDATEI, nichtamtlicherTitel('Geänderter Normtitel'));
    await act(async () =>
      sendeGlobal('gesetze-geaendert', [{ kurztitel: 'BGB', normgeber: 'de-bund' }]),
    );
    await klicke('[aria-label="Gesetz oder Norm öffnen"]');
    const eingabe = dom.host.querySelector('input');
    assert(eingabe);
    await tippe(eingabe, '433 BGB');
    const treffer = dom.host.querySelector<HTMLElement>('[data-idx]');
    assert(treffer);
    await act(async () => treffer.click());
    expect(
      dom.host.querySelector('[data-xml-id="p433"] [style*="var(--aktiv-element)"]'),
    ).not.toBeNull();
    expect(dom.host.querySelector('[data-xml-id="p433"]')?.textContent).toContain(
      'Geänderter Normtitel',
    );
  },
);

it('meldet eine nicht lesbare Titeldatei und zeigt die gewählte Norm', async () => {
  io.dateien.set(TITELDATEI, nichtamtlicherTitel('Unlesbarer Titel'));
  io.vorLesen = async (pfad) => {
    if (pfad.endsWith(TITELDATEI)) throw new Error('Zugriff');
  };
  await starten('lexlata://de-bund/bgb/433');
  expect(dom.host.querySelector('[data-xml-id="p433"]')?.textContent).toContain('Ziel de-bund');
  expect(dom.host.textContent).toContain(
    'BGB_de-bund-nichtamtliche-titel.xml konnte nicht gelesen werden.',
  );
});

// Phase 3a: Titelabgleich beim Start und Markierungsprüfung nach der ersten Anzeige.
const MITGELIEFERT = 'resources/nichtamtliche-titel/de-bund/BGB.xml';
const startTitel = `<nichtamtlicheTitel version="1"><infos><gesetz normgeber="de-bund">BGB</gesetz><geaendert>2026-05-26T00:00:00Z</geaendert></infos><inhalt><norm><bezeichnung>§ 433</bezeichnung><titel>Titel beim Start</titel></norm></inhalt></nichtamtlicheTitel>`;

it('führt Titelabgleich beim Start und Markierungsprüfung erst nach der ersten Anzeige aus, ohne sie zu verzögern', async () => {
  initialisiereMarkierungen();
  io.dateien.set(MITGELIEFERT, startTitel);
  let freigeben = () => {};
  const freigabe = new Promise<void>((resolve) => (freigeben = resolve));
  const schritteBeimLesen: { titel: number[]; markierungskonflikte: number[] } = {
    titel: [],
    markierungskonflikte: [],
  };
  io.vorLesen = (pfad) => {
    if (pfad.endsWith(MITGELIEFERT)) {
      schritteBeimLesen.titel.push(io.startschritte());
      return freigabe;
    }
    if (pfad.includes('markierungskonflikte'))
      schritteBeimLesen.markierungskonflikte.push(io.startschritte());
    return undefined;
  };
  native.getCurrent.mockResolvedValue(null);
  await act(async () => dom.root.render(<MobileApp />));
  // Erste Anzeige, während der Titelabgleich beim Start in der Datei-I/O hängt.
  await vi.waitFor(() => expect(schritteBeimLesen.titel).toEqual([2]));
  await vi.waitFor(() => expect(dom.host.textContent).not.toContain('Lädt …'));
  expect(dom.host.querySelector('[data-idx]')).not.toBeNull();
  expect(io.startschritte()).toBe(2);
  expect(io.dateien.has(TITELDATEI)).toBe(false);
  expect(schritteBeimLesen.markierungskonflikte.filter((s) => s >= 2)).toEqual([]);

  await act(async () => freigeben());
  await vi.waitFor(() => expect(io.startaufgabenBeendet()).toBe(true));
  expect(io.startschritte()).toBe(5);
  // Titelkopie ohne Laden des Gesetzes; Markierungsprüfung als Schritt 3.
  expect(io.dateien.get(TITELDATEI)).toContain('Titel beim Start');
  expect(schritteBeimLesen.markierungskonflikte).toContain(3);
});
