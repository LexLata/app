// @vitest-environment jsdom
// VolltextErgebnisse.test.tsx
// Bedienung der Volltextergebnisse in der Suchansicht und Typvertrag ihrer beiden exklusiven Suchbereiche.
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { afterEach, assert, beforeEach, expect, expectTypeOf, it, vi } from 'vitest';
import { act } from 'react';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import * as nachbearbeitung from '@/lib/domain/gesetz/darstellung/textNachbearbeitung';
import { VolltextSuchProbe } from '@/test/suchansicht/VolltextSuchProbe';
import { baueSuchIndexFuerGesetz } from '@/lib/domain/volltextsuche/volltextsucheLogik';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { VolltextErgebnisseProps } from './VolltextErgebnisse';

it('erlaubt genau Einzel- oder Alle-Modus mit den gemeinsamen Callbacks', () => {
  const gesetz: GesetzDarstellung = gesetzDarstellung({
    kurztitel: 'BGB',
    langtitel: 'Bürgerliches Gesetzbuch',
    hatGliederungsartikel: false,
    elemente: [],
  });
  const gemeinsam = {
    inputRef: { current: null },
    sucheingabe: { suchtext: '', setSuchtext: () => {} },
    onNormNavigieren: (_gesetz: Gesetzesreferenz, _normXmlId: string) => {},
    onZumOeffnen: () => {},
  };
  expectTypeOf({ ...gemeinsam, gesetz }).toExtend<VolltextErgebnisseProps>();
  expectTypeOf({
    ...gemeinsam,
    onNormNavigieren: () => {},
    suchstand: suchstand([gesetz]),
  }).toExtend<VolltextErgebnisseProps>();
  expectTypeOf({
    ...gemeinsam,
    onNormNavigieren: () => {},
    suchstand: suchstand([]),
  }).toExtend<VolltextErgebnisseProps>();
  expectTypeOf({
    ...gemeinsam,
    gesetz,
    suchstand: suchstand([gesetz]),
    // @ts-expect-error Beide Suchbereiche zugleich sind kein gültiger Vertrag.
  }).toExtend<VolltextErgebnisseProps>();
  // @ts-expect-error Ohne Suchbereich ist kein Modus bestimmt.
  expectTypeOf(gemeinsam).toExtend<VolltextErgebnisseProps>();
});

function suchstand(gesetze: GesetzDarstellung[]) {
  return {
    eintraege: gesetze.flatMap((gesetz) =>
      gesetz.elemente.flatMap((element) =>
        element.typ === 'norm'
          ? [
              {
                gesetz: referenzVon(gesetz),
                norm: element.data,
                volltext: `${element.data.titel ?? ''} ${element.data.absaetze
                  .flatMap((a) => a.saetze)
                  .map((satz) => satz.text)
                  .join(' ')}`,
              },
            ]
          : [],
      ),
    ),
    erledigt: gesetze.length,
    gesamt: gesetze.length,
    vollstaendig: true,
  };
}

const dom = domTestWurzel();
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

function suchGesetz(text = '😀 § 9999 Abs. 1 ZPO I 2') {
  return parseGesetzesXML(
    `<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>Art. 2 TestG</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 7</bezeichnung><titel>Art. 3</titel><text><absatz zahl="(1)"><satz zahl="1">${text}</satz></absatz></text></norm></inhalt></gesetz>`,
  )!;
}

async function suche(query: string) {
  const input =
    dom.host.querySelector('input[type="text"]') ??
    dom.host.querySelector('input:not([type="checkbox"])');
  if (!(input instanceof HTMLInputElement)) throw new Error('Suchfeld fehlt');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(input.value).toBe(query);
}

it.each(['§', '9999', 'Abs.', '§ 9999 Abs. 1', '9999 Abs.', '😀', 'I'])(
  'schützt zusammenhängenden Originalkontext beim Treffer %s vor der Hervorhebung',
  async (query) => {
    const gesetz = suchGesetz();
    const vorher = structuredClone(gesetz);
    const formatter = vi.spyOn(nachbearbeitung, 'schuetzeLeerzeichen');
    await act(async () =>
      dom.root.render(
        <VolltextSuchProbe
          suchstand={suchstand([gesetz])}
          onSchliessen={() => {}}
          onNormNavigieren={() => {}}
        />,
      ),
    );
    await suche(query);
    const zeile = dom.host.querySelector('[data-idx="0"]')!;
    const kontext = zeile.lastElementChild!;
    expect(formatter).toHaveBeenCalledWith('Art. 3 😀 § 9999 Abs. 1 ZPO I 2');
    expect(kontext.textContent).toBe('Art.\u00a03 😀 §\u00a09999 Abs.\u00a01 ZPO I 2');
    const markiert = [...kontext.querySelectorAll('strong')].map((s) => s.textContent);
    for (const token of query.split(' ')) expect(markiert).toContain(token);
    for (const text of ['§\u00a09999', 'Abs.\u00a01']) {
      expect(
        [...kontext.querySelectorAll<HTMLElement>('span')].some(
          (s) => s.style.whiteSpace === 'nowrap' && s.textContent === text,
        ),
      ).toBe(true);
    }
    expect(zeile.firstElementChild!.textContent).toBe('§\u00a07Art.\u00a02 TestGArt.\u00a03');
    expect(gesetz).toEqual(vorher);
  },
);

it.each([
  ['anfang', 'x'.repeat(100) + '§ 9999 ' + 'y'.repeat(86) + 'ziel ' + 'z'.repeat(150), 'ziel'],
  ['ende', 'ziel ' + 'x'.repeat(82) + ' Abs. 123456 ' + 'y'.repeat(150), 'ziel'],
  ['unvollständig', '😀 § Abs. Art. Nr. I 2', '😀'],
] as const)('erhält Ausschnittbegrenzung und Originalzeichen am %s', async (_fall, text, query) => {
  const gesetz = suchGesetz(text);
  await act(async () =>
    dom.root.render(
      <VolltextSuchProbe gesetz={gesetz} onSchliessen={() => {}} onNormNavigieren={() => {}} />,
    ),
  );
  await suche(query);
  const kontext = dom.host.querySelector('[data-idx="0"]')!.lastElementChild!;
  expect(kontext.textContent).toContain(query);
  if (_fall === 'anfang') expect(kontext.textContent?.startsWith('…')).toBe(true);
  if (_fall === 'ende') expect(kontext.textContent?.endsWith('…')).toBe(true);
  expect([...kontext.querySelectorAll('strong')].map((s) => s.textContent).join('')).toBe(query);
});

it.each(['Enter', 'Klick'] as const)(
  'erhält Suchwert, Moduswechsel und originale Navigation bei %s',
  async (aktion) => {
    const gesetz = suchGesetz();
    const schliessen = vi.fn();
    const navigation = vi.fn();
    const modus = vi.fn();
    await act(async () =>
      dom.root.render(
        <VolltextSuchProbe
          gesetz={gesetz}
          onSchliessen={schliessen}
          onNormNavigieren={navigation}
          onZumOeffnen={() => {}}
          suchbereichAktion={{ kurztitel: gesetz.kurztitel, wechseln: modus }}
        />,
      ),
    );
    const bereichsknopf = [...dom.host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Alle Gesetze',
    );
    assert(bereichsknopf);
    await act(async () => bereichsknopf.click());
    expect(modus).toHaveBeenCalledTimes(1);
    await suche('§');
    expect(dom.host.querySelector('[data-idx="0"]')?.textContent).toContain(
      'Gesetz oder Norm öffnen',
    );
    const zeile = dom.host.querySelector<HTMLElement>('[data-idx="1"]')!;
    await act(async () => {
      if (aktion === 'Enter')
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      else zeile.click();
    });
    expect(navigation).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetz), 'n1');
    expect(schliessen).not.toHaveBeenCalled();
  },
);

it.each(['Einzel', 'Alle'] as const)(
  'öffnet im %s-Modus den direkt angeklickten Treffer ohne vorherige Mausbewegung',
  async (modus) => {
    const gesetz = suchGesetz();
    const norm = gesetz.elemente[0]!;
    if (norm.typ !== 'norm') throw new Error('Norm fehlt');
    gesetz.elemente.push({ typ: 'norm', data: { ...norm.data, xmlId: 'n2' } });
    const schliessen = vi.fn();
    const navigation = vi.fn();
    const suchbereich = modus === 'Einzel' ? { gesetz } : { suchstand: suchstand([gesetz]) };
    await act(async () =>
      dom.root.render(
        <VolltextSuchProbe
          {...suchbereich}
          onSchliessen={schliessen}
          onNormNavigieren={navigation}
        />,
      ),
    );
    await suche('9999');
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(2);
    await act(async () => dom.host.querySelector<HTMLElement>('[data-idx="1"]')!.click());
    expect(navigation).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetz), 'n2');
    expect(schliessen).not.toHaveBeenCalled();
  },
);

it('begrenzt Treffer auf 200, erhält Zählhinweis, Tastatur-/Mausauswahl und Kein-Ergebnis-Anzeige', async () => {
  const gesetz = suchGesetz();
  const norm = gesetz.elemente[0]!;
  if (norm.typ !== 'norm') throw new Error('Norm fehlt');
  gesetz.elemente = Array.from({ length: 202 }, (_, i) => ({
    typ: 'norm' as const,
    data: { ...norm.data, xmlId: `n${i}` },
  }));
  const vorher = structuredClone(gesetz);
  const navigation = vi.fn();
  const schliessen = vi.fn();
  await act(async () =>
    dom.root.render(
      <VolltextSuchProbe gesetz={gesetz} onSchliessen={schliessen} onNormNavigieren={navigation} />,
    ),
  );
  await suche('9999');
  expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(200);
  expect(dom.host.textContent).toContain('2 weitere Treffer – Suche verfeinern');
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
  );
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
  );
  expect(navigation).toHaveBeenLastCalledWith(referenzVon(gesetz), 'n1');
  await act(async () => {
    for (let i = 0; i < 205; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  });
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
  expect(navigation).toHaveBeenLastCalledWith(referenzVon(gesetz), 'n199');
  const zeile = dom.host.querySelector<HTMLElement>('[data-idx="2"]')!;
  await act(async () => zeile.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })));
  await act(async () => zeile.click());
  expect(navigation).toHaveBeenLastCalledWith(referenzVon(gesetz), 'n2');
  await suche('kein-treffer');
  expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(0);
  expect(dom.host.textContent).toContain('Kein Treffer im Art.\u00a02 TestG');
  await act(async () => {
    for (const key of ['ArrowDown', 'Enter'])
      window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  });
  expect(navigation).toHaveBeenCalledTimes(3);
  await suche('9999');
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
  expect(navigation).toHaveBeenLastCalledWith(referenzVon(gesetz), 'n0');
  expect(gesetz).toEqual(vorher);
});

it('hält gleiche Norm-XML-IDs in namensgleichen Gesetzen verschiedener Normgeber getrennt', async () => {
  const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const gesetze = ['de-bund', 'de-bw', 'unbekannt'].map((normgeber) => ({
    ...suchGesetz('Suchwort'),

    normgeber,
  }));
  const navigieren = vi.fn();
  await act(async () =>
    dom.root.render(
      <VolltextSuchProbe
        suchstand={suchstand(gesetze)}
        onSchliessen={vi.fn()}
        onNormNavigieren={navigieren}
      />,
    ),
  );
  await suche('suchwort');
  for (let i = 0; i < gesetze.length; i++) {
    if (i > 0)
      await act(async () =>
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
      );
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    );
    expect(navigieren).toHaveBeenLastCalledWith(referenzVon(gesetze[i]!), 'n1');
  }
  expect(fehler).not.toHaveBeenCalled();
});

it('springt beim Treffer ausschließlich im Zusatztext zur Norm ohne Markierungsaktion', async () => {
  const gesetz = parseGesetzesXML(
    '<gesetz><infos><kurztitel>G</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="n"><bezeichnung>§ 1</bezeichnung><text><absatz>A</absatz><tabelle>Tabellenwort</tabelle><absatz>B</absatz></text></norm></inhalt></gesetz>',
  );
  if (!gesetz) throw Error('Gesetz fehlt');
  const navigation = vi.fn();
  await act(async () =>
    dom.root.render(
      <VolltextSuchProbe gesetz={gesetz} onSchliessen={() => {}} onNormNavigieren={navigation} />,
    ),
  );
  await suche('Tabellenwort');
  const zeile = dom.host.querySelector<HTMLElement>('[data-idx="0"]');
  if (!zeile) throw Error('Treffer fehlt');
  expect(zeile.textContent).toContain('Tabellenwort');
  await act(async () => zeile.click());
  expect(navigation).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetz), 'n');
  expect(dom.host.querySelector('[data-leaf]')).toBeNull();
  expect(
    [...dom.host.querySelectorAll('button')].some((b) =>
      /unterstreich|hervorheb|kommentar|markier/i.test(b.textContent ?? ''),
    ),
  ).toBe(false);
});

it('zeigt den Gesetzeskurztitel im Treffer genauso blau wie die Normbezeichnung', async () => {
  await act(async () =>
    dom.root.render(
      <VolltextSuchProbe
        suchstand={suchstand([suchGesetz('Suchwort')])}
        onSchliessen={() => {}}
        onNormNavigieren={() => {}}
      />,
    ),
  );
  await suche('Suchwort');
  const kopf = dom.host.querySelector('[data-idx="0"]')?.firstElementChild;
  assert(kopf);
  const norm = kopf.children[0];
  const gesetz = kopf.children[1];
  assert(norm instanceof HTMLElement);
  assert(gesetz instanceof HTMLElement);
  expect(norm.style.color).toBe('var(--akzent)');
  expect(gesetz.style.color).toBe('var(--akzent)');
});

it('meldet den Fortschritt der Gesamtsuche als Statusmeldung und verschweigt bis dahin „Kein Treffer“', async () => {
  const gesetz = suchGesetz('Suchwort');
  const render = (stand: ReturnType<typeof suchstand>) =>
    act(async () =>
      dom.root.render(
        <VolltextSuchProbe suchstand={stand} onSchliessen={() => {}} onNormNavigieren={() => {}} />,
      ),
    );
  await render({ ...suchstand([gesetz]), gesamt: 2, vollstaendig: false });
  expect(dom.host.querySelector('[role="status"]')?.textContent).toBe(
    'Durchsucht 1 von 2 Gesetzen …',
  );
  await suche('anderes');
  expect(dom.host.textContent).not.toContain('Kein Treffer');
  await render(suchstand([gesetz]));
  expect(dom.host.querySelector('[role="status"]')).toBeNull();
  expect(dom.host.textContent).toContain('Kein Treffer');
});

it.each([
  { alle: false, minimalistischerModus: false },
  { alle: true, minimalistischerModus: false },
  { alle: false, minimalistischerModus: true },
  { alle: true, minimalistischerModus: true },
])(
  'zeigt die Normangaben in allen Desktop-Suchansichten (%o)',
  async ({ alle, minimalistischerModus }) => {
    const gesetz = parseGesetzesXML(
      '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>VersammlG</kurztitel></infos><inhalt><norm id="10"><bezeichnung>§ 10</bezeichnung><text>Alle Versammlungsteilnehmer müssen folgen.</text></norm><norm id="art5"><bezeichnung>Art. 5</bezeichnung><titel>Versammlungsfreiheit</titel></norm></inhalt></gesetz>',
    );
    assert(gesetz);
    const el = gesetz.elemente[0];
    assert(el?.typ === 'norm');
    el.data.titel = 'Anordnungen';
    el.data.titelIstNichtamtlich = true;
    const bereich = alle
      ? { suchstand: { ...suchstand([gesetz]), eintraege: baueSuchIndexFuerGesetz(gesetz) } }
      : { gesetz };
    const navigation = vi.fn();
    await act(async () =>
      dom.root.render(
        <VolltextSuchProbe
          {...bereich}
          minimalistischerModus={minimalistischerModus}
          onSchliessen={() => {}}
          onNormNavigieren={navigation}
        />,
      ),
    );
    expect(dom.host.textContent).not.toContain('Kein Treffer');
    const zeile = () => dom.host.querySelector<HTMLElement>('[data-idx="0"]');
    await suche('§ 10');
    expect(zeile()?.firstElementChild?.textContent).toBe('§\u00a010VersammlG[Anordnungen]');
    expect(zeile()?.lastElementChild?.textContent).toContain('[Anordnungen]');
    expect([...(zeile()?.querySelectorAll('strong') ?? [])].map((e) => e.textContent)).toEqual([
      '§',
      '10',
    ]);
    await act(async () => zeile()?.click());
    expect(navigation).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetz), '10');

    await suche('[Anordnungen]');
    expect(zeile()?.querySelector('strong')?.textContent).toBe('[Anordnungen]');
    await suche('Art. 5');
    expect(zeile()?.firstElementChild?.textContent).toBe(
      'Art.\u00a05VersammlGVersammlungsfreiheit',
    );
    await suche('fehlender Testbegriff');
    const meldungsanfang = alle ? 'Kein Treffer' : 'Kein Treffer im VersammlG';
    expect(
      [...dom.host.querySelectorAll('div')].some((el) =>
        el.textContent?.startsWith(meldungsanfang),
      ),
    ).toBe(true);
  },
);
