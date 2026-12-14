// @vitest-environment jsdom
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// Gesetzesuebersicht.test.tsx
// Drag&Drop-Registrierungen werden entfernt; Gesetzesnavigation erfolgt erst nach dem Schließen.
import { gesetzesreferenz, gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { act } from 'react';
import { Gesetzesuebersicht } from './Gesetzesuebersicht';
import { gesetzesreferenzSchluessel, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

const registrieren = vi.hoisted(() => vi.fn());
const dateizugriff = vi.hoisted(() => vi.fn());
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  appDatenLesenGeschuetzt: dateizugriff,
  mitDateiSperre: dateizugriff,
  nutzerdatenSchreiben: dateizugriff,
  appDatenLoeschen: dateizugriff,
}));
let plattform: 'macos' | 'windows';
vi.mock('@/lib/plattform/tauriHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plattform/tauriHelpers')>()),
  holePlattform: async () => plattform,
  plattformFallsBekannt: () => plattform,
}));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: registrieren }),
}));
vi.mock('@/hooks/stil/useRadiusRollen', () => ({ useRadiusRollen: () => ({}) }));
vi.mock('@/hooks/stil/useButtonRollen', () => ({
  useButtonRollen: () => ({
    sekundaerKompakt: (deaktiviert: boolean) => ({
      cursor: deaktiviert ? 'not-allowed' : 'pointer',
    }),
  }),
}));
vi.mock('@/hooks/stil/useAbstandRollen', () => ({ useAbstandRollen: () => ({}) }));
vi.mock('@/hooks/stil/useTextRollen', () => ({
  useTextRollen: () => ({}),
  useIconGroessen: () => ({}),
}));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));
const dom = domTestWurzel();
const props = {
  gesetze: [] as GesetzDarstellung[],
  gesetzeskurzbefehle: {},
  onSchliessen: vi.fn(),
  onOeffnen: vi.fn(),
  onLoeschen: vi.fn(),
  onExportieren: vi.fn(),
  onExportAktionAnmelden: vi.fn(),
  onDateienAbgelegt: vi.fn(),
  onGesetzeskurzbefehleGeaendert: vi.fn(),
};
beforeEach(() => {
  registrieren.mockReset();
  dateizugriff.mockReset();
  plattform = 'windows';
  document.body.append(dom.host);
});
afterEach(() => dom.host.remove());
async function anzeigen(offen: boolean, neueProps = props) {
  await act(async () =>
    dom.root.render(
      offen ? (
        <Gesetzesuebersicht
          {...neueProps}
          gesetze={alsSuchverzeichniseintraege(neueProps.gesetze)}
        />
      ) : null,
    ),
  );
  await act(async () => {
    await vi.dynamicImportSettled();
  });
}
it('benennt den leeren Gesetzesbestand auf dem Gerät', async () => {
  await anzeigen(true);
  expect(document.body.textContent).toContain('Noch keine Gesetze auf dem Gerät.');
  expect(document.body.textContent).toContain('0 Gesetze');
  expect(
    [...document.querySelectorAll('button')]
      .filter((b) => /Öffnen|Exportieren|Löschen/.test(b.textContent ?? ''))
      .map((b) => b.textContent),
  ).toEqual(['ÖffnenEnter', 'ExportierenStrg+E', 'LöschenRücktaste']);
  expect(
    [...document.querySelectorAll('button')].filter((b) =>
      /Öffnen|Exportieren|Löschen/.test(b.textContent ?? ''),
    ),
  ).toHaveLength(3);
  expect(
    [...document.querySelectorAll('button')]
      .filter((b) => /Öffnen|Exportieren|Löschen/.test(b.textContent ?? ''))
      .every((b) => b.disabled),
  ).toBe(true);
});
describe('Lebensdauer des Drag&Drop-Listeners', () => {
  it('meldet eine normale Registrierung beim Schließen genau einmal ab', async () => {
    const abmelden = vi.fn();
    registrieren.mockResolvedValueOnce(abmelden);
    await anzeigen(true);
    expect(registrieren).toHaveBeenCalledOnce();
    expect(abmelden).not.toHaveBeenCalled();
    await anzeigen(false);
    expect(abmelden).toHaveBeenCalledOnce();
    await anzeigen(false);
    expect(abmelden).toHaveBeenCalledOnce();
  });
  it('meldet die erst nach dem Schließen abgeschlossene Registrierung sofort ab', async () => {
    let fertig!: (abmelden: () => void) => void;
    registrieren.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          fertig = resolve;
        }),
    );
    await anzeigen(true);
    expect(registrieren).toHaveBeenCalledOnce();
    await anzeigen(false);
    const abmelden = vi.fn();
    await act(async () => {
      fertig(abmelden);
    });
    expect(abmelden).toHaveBeenCalledOnce();
    await anzeigen(false);
    expect(abmelden).toHaveBeenCalledOnce();
  });
  it('ordnet verspätete Abschlüsse nach erneutem Öffnen ihrer Sitzung zu', async () => {
    const abschluesse: Array<(abmelden: () => void) => void> = [];
    registrieren.mockImplementation(
      () =>
        new Promise((resolve) => {
          abschluesse.push(resolve);
        }),
    );
    await anzeigen(true);
    await anzeigen(false);
    await anzeigen(true);
    expect(registrieren).toHaveBeenCalledTimes(2);
    const altAbmelden = vi.fn();
    const neuAbmelden = vi.fn();
    await act(async () => {
      abschluesse[1]!(neuAbmelden);
    });
    await act(async () => {
      abschluesse[0]!(altAbmelden);
    });
    expect(altAbmelden).toHaveBeenCalledOnce();
    expect(neuAbmelden).not.toHaveBeenCalled();
    await anzeigen(false);
    expect(altAbmelden).toHaveBeenCalledOnce();
    expect(neuAbmelden).toHaveBeenCalledOnce();
  });
  it('räumt beim Wechsel der Importfunktion den alten Effekt auf', async () => {
    let fertig!: (abmelden: () => void) => void;
    const neuAbmelden = vi.fn();
    registrieren
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            fertig = resolve;
          }),
      )
      .mockResolvedValueOnce(neuAbmelden);
    await anzeigen(true);
    await anzeigen(true, { ...props, onDateienAbgelegt: vi.fn() });
    const altAbmelden = vi.fn();
    await act(async () => {
      fertig(altAbmelden);
    });
    expect(altAbmelden).toHaveBeenCalledOnce();
    expect(neuAbmelden).not.toHaveBeenCalled();
    await anzeigen(false);
    expect(neuAbmelden).toHaveBeenCalledOnce();
  });
});

it.each(['Enter', 'Doppelklick', 'Button'])('schließt vor dem Öffnen per %s', async (bedienung) => {
  const gesetz: GesetzDarstellung = gesetzDarstellung({
    kurztitel: 'BGB',
    langtitel: 'Bürgerliches Gesetzbuch',
    hatGliederungsartikel: false,
    elemente: [],
  });
  const ablauf: string[] = [];
  registrieren.mockResolvedValueOnce(vi.fn());
  await anzeigen(true, {
    ...props,
    gesetze: [gesetz],
    onSchliessen: vi.fn(() => {
      ablauf.push('schliessen');
    }),
    onOeffnen: vi.fn(() => {
      ablauf.push('oeffnen');
    }),
  });
  const zeile = [...document.querySelectorAll('div')].find(
    (element) => element.textContent === 'BGB',
  )!.parentElement!;
  await act(async () => {
    zeile.dispatchEvent(new window.Event('click', { bubbles: true }));
  });
  await act(async () => {
    if (bedienung === 'Enter') {
      const ereignis = new window.Event('keydown', { bubbles: true });
      Object.defineProperty(ereignis, 'key', { value: 'Enter' });
      zeile.dispatchEvent(ereignis);
    } else if (bedienung === 'Button') {
      const button = [...document.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Öffnen'),
      );
      assert(button);
      button.click();
    } else {
      zeile.dispatchEvent(new window.Event('dblclick', { bubbles: true }));
    }
  });
  expect(ablauf).toEqual(['schliessen', 'oeffnen']);
});

it('P3-A5: bleibt nach dem Ablegen von Dateien bedienbar und schließbar', async () => {
  const abgelegt = vi.fn();
  const schliessen = vi.fn();
  const oeffnen = vi.fn();
  registrieren.mockResolvedValue(vi.fn());
  await anzeigen(true, {
    ...props,
    gesetze: [
      gesetzDarstellung({
        kurztitel: 'BGB',
        langtitel: 'Bürgerliches Gesetzbuch',
        hatGliederungsartikel: false,
        elemente: [],
      }),
    ],
    onSchliessen: schliessen,
    onOeffnen: oeffnen,
    onDateienAbgelegt: abgelegt,
  });
  const zeile = [...document.querySelectorAll('div')].find(
    (el) => el.textContent === 'BGB',
  )!.parentElement!;
  await act(async () => {
    zeile.dispatchEvent(new window.Event('click', { bubbles: true }));
  });
  await act(async () => {
    registrieren.mock.calls.at(-1)![0]({ payload: { type: 'drop', paths: ['/bgb.xml'] } });
  });
  expect(abgelegt).toHaveBeenCalledExactlyOnceWith(['/bgb.xml']);
  expect(document.body.textContent).not.toContain('Lädt …');
  expect([...document.querySelectorAll('button')].every((b) => !b.disabled)).toBe(true);
  await act(async () => {
    zeile.dispatchEvent(new window.Event('dblclick', { bubbles: true }));
  });
  expect(oeffnen).toHaveBeenCalledOnce();
  await act(async () => {
    document.querySelector('button')!.dispatchEvent(new window.Event('click', { bubbles: true }));
  });
  expect(schliessen).toHaveBeenCalledTimes(2);
  await anzeigen(false);
});

it('schützt Titel und öffnet das unveränderte Gesetz', async () => {
  const gesetz: GesetzDarstellung = gesetzDarstellung({
    kurztitel: '§ 12 BGB',
    langtitel: 'Titel zu Art. 3 GG',
    hatGliederungsartikel: false,
    elemente: [],
  });
  const oeffnen = vi.fn();
  registrieren.mockResolvedValueOnce(vi.fn());
  await anzeigen(true, {
    ...props,
    gesetze: [gesetz],
    onOeffnen: oeffnen,
  });
  expect(document.body.textContent).toContain('§\u00a012 BGB');
  expect(document.body.textContent).toContain('Art.\u00a03 GG');
  const titel = [...document.querySelectorAll('div')].find(
    (el) => el.textContent === '§\u00a012 BGB',
  )!;
  await act(async () =>
    titel.parentElement!.parentElement!.dispatchEvent(
      new window.Event('dblclick', { bubbles: true }),
    ),
  );
  expect(oeffnen).toHaveBeenCalledWith(referenzVon(gesetz));
  expect(gesetz.kurztitel).toBe('§ 12 BGB');
  expect(document.querySelector('input')!.getAttribute('placeholder')).toBe('Suchen …');
});

it.each([
  { kurztitel: 'BGB', normgeber: 'de-bund' },
  { kurztitel: 'BGB', normgeber: 'de-bw' },
  gesetzesreferenz({ kurztitel: 'Xyz' }),
])('behält Auswahl, Hover, Aufnahme und Aktionen für %j bei', async (referenz) => {
  // Reihenfolge der Anzeige: Kurztitel, dann Normgeber (Baden-Württemberg vor Bund).
  const gesetze = [
    { kurztitel: 'BGB', normgeber: 'de-bw' },
    { kurztitel: 'BGB', normgeber: 'de-bund' },
    gesetzesreferenz({ kurztitel: 'Xyz' }),
  ].map((ref) => ({
    ...ref,

    langtitel: ref.normgeber ?? 'Ohne Normgeber',
    elemente: [],
    hatGliederungsartikel: false,
  }));
  const loeschen = vi.fn(async () => {});
  const exportieren = vi.fn(async () => {});
  const oeffnen = vi.fn();
  const testProps = {
    ...props,
    gesetze,
    onLoeschen: loeschen,
    onExportieren: exportieren,
    onOeffnen: oeffnen,
  };
  registrieren.mockResolvedValue(vi.fn());
  await anzeigen(true, testProps);
  const index = gesetze.findIndex(
    (g) => gesetzesreferenzSchluessel(g) === gesetzesreferenzSchluessel(referenz),
  );
  const chips = [
    ...document.querySelectorAll<HTMLElement>('[title="Klicken, um Kurzbefehl festzulegen"]'),
  ];
  const chip = chips[index]!;
  const zeile = chip.parentElement!;
  const andererChip = chips[(index + 1) % chips.length]!;
  const ausloesen = async (element: EventTarget, typ: string) => {
    await act(async () => element.dispatchEvent(new window.Event(typ, { bubbles: true })));
  };
  expect(chip.style.opacity).toBe('0');
  await ausloesen(zeile, 'mouseover');
  expect(chip.style.opacity).toBe('0.7');
  expect(chip.style.color).toBe('var(--text-primaer)');
  await ausloesen(zeile, 'click');
  expect(chip.style.opacity).toBe('1');
  expect(chip.style.color).toBe('var(--auswahl-text)');
  expect(chip.style.border).toBe('1px dashed var(--auswahl-text)');
  await ausloesen(chip, 'click');
  await ausloesen(andererChip.parentElement!, 'mouseover');
  expect(andererChip.style.opacity).toBe('0');
  expect(
    [...document.querySelectorAll('button')]
      .filter((b) => /Öffnen|Exportieren|Löschen/.test(b.textContent ?? ''))
      .every((b) => b.disabled),
  ).toBe(true);
  const gesperrteExportAktion = props.onExportAktionAnmelden.mock.lastCall?.[0];
  assert(gesperrteExportAktion);
  gesperrteExportAktion();
  expect(exportieren).not.toHaveBeenCalled();
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });
  // Eine neu geladene Schreibweise behält dieselbe Auswahl.
  const neueGesetze = gesetze.map((g) => ({
    ...g,
    kurztitel: g.kurztitel.toLowerCase(),
    normgeber: g.normgeber?.toLowerCase(),
  }));
  await anzeigen(true, { ...testProps, gesetze: neueGesetze });
  const taste = async (key: string, ctrlKey = false) => {
    await act(async () => {
      const e = new window.Event('keydown', { bubbles: true });
      Object.defineProperties(e, { key: { value: key }, ctrlKey: { value: ctrlKey } });
      zeile.dispatchEvent(e);
    });
  };
  const exportAktion = props.onExportAktionAnmelden.mock.lastCall?.[0];
  assert(exportAktion);
  exportAktion();
  expect(exportieren).toHaveBeenCalledExactlyOnceWith({
    kurztitel: referenz.kurztitel.toLowerCase(),
    normgeber: referenz.normgeber,
  });
  await taste('Enter');
  expect(oeffnen).toHaveBeenCalledExactlyOnceWith({
    kurztitel: referenz.kurztitel.toLowerCase(),
    normgeber: referenz.normgeber,
  });
  await taste('Delete');
  expect(loeschen).toHaveBeenCalledExactlyOnceWith(referenzVon(neueGesetze[index]!));
});

it.each([
  ['macos', '⌃\u202f⇧\u202fB'],
  ['windows', 'Strg+Umschalt+B'],
] as const)('zeigt einen gespeicherten Kurzbefehl auf %s im Chip', async (system, beschriftung) => {
  plattform = system;
  const gesetz = gesetzDarstellung({ kurztitel: 'BGB' });
  await anzeigen(true, {
    ...props,
    gesetze: [gesetz],
    gesetzeskurzbefehle: {
      [gesetzesreferenzSchluessel(gesetz)]: {
        taste: 'b',
        ctrl: true,
        shift: true,
        meta: false,
        alt: false,
      },
    },
  });
  const chip = document.querySelector('[title^="Klicken, um Kurzbefehl zu ändern"]');
  expect(chip?.textContent).toBe(beschriftung);
});

it('zeigt keine Importbuttons und behält Drag-and-drop als Importweg', async () => {
  registrieren.mockResolvedValueOnce(vi.fn());
  await anzeigen(true);
  const texte = [...document.querySelectorAll('button')].map((el) => el.textContent);
  expect(texte).not.toContain('+ Aus dem Internet');
  expect(texte).not.toContain('+ Aus Datei');
  expect(registrieren).toHaveBeenCalledOnce();
});

it('zeigt den Drop-Hinweis und übergibt abgelegte Pfade ohne eigene Import- oder Ladeanzeige', async () => {
  const abgelegt = vi.fn();
  registrieren.mockResolvedValueOnce(vi.fn());
  await anzeigen(true, { ...props, onDateienAbgelegt: abgelegt });
  const drop = (payload: object) => registrieren.mock.calls.at(-1)![0]({ payload });
  await act(async () => drop({ type: 'over' }));
  expect(document.body.textContent).toContain('Dateien zum Importieren hier loslassen');
  await act(async () => drop({ type: 'drop', paths: ['/bgb.xml'] }));
  expect(abgelegt).toHaveBeenCalledExactlyOnceWith(['/bgb.xml']);
  expect(document.body.textContent).not.toContain('Dateien zum Importieren hier loslassen');
  expect(document.body.textContent).not.toContain('Lädt …');
  expect(document.body.textContent).not.toContain('importiert');
});

it('zeigt die Fußzeile dauerhaft und sperrt die Aktionen ohne gefilterte Auswahl', async () => {
  registrieren.mockResolvedValue(vi.fn());
  await anzeigen(true, {
    ...props,
    gesetze: [
      gesetzDarstellung({
        kurztitel: 'MKH',
        langtitel: 'Hauptgesetz',
        elemente: [],
        hatGliederungsartikel: false,
      }),
    ],
  });
  const fusszeile = () => {
    const element = [...document.querySelectorAll('div')].find(
      (el) => el.style.borderTop === '1px solid var(--rahmen)',
    );
    assert(element);
    return element;
  };
  expect(fusszeile()?.querySelectorAll('button')).toHaveLength(3);
  expect([...fusszeile().querySelectorAll('button')].every((b) => b.disabled)).toBe(true);
  const zeile = [...document.querySelectorAll('div')].find((el) => el.style.cursor === 'pointer')!;
  await act(async () => zeile.dispatchEvent(new window.Event('click', { bubbles: true })));
  expect(fusszeile()?.textContent).toContain('Exportieren');
  expect([...fusszeile().querySelectorAll('button')].every((b) => !b.disabled)).toBe(true);
  await anzeigen(true, { ...props, gesetze: [] });
  expect(fusszeile()?.querySelectorAll('button')).toHaveLength(3);
  expect([...fusszeile().querySelectorAll('button')].every((b) => b.disabled)).toBe(true);
});

it('exportiert per Button ohne Schließen, sperrt während des Löschens und leert die Auswahl danach', async () => {
  const gesetz = gesetzDarstellung({ kurztitel: 'BGB' });
  const exportieren = vi.fn(async () => {});
  let fertig!: () => void;
  const loeschen = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        fertig = resolve;
      }),
  );
  const schliessen = vi.fn();
  registrieren.mockResolvedValue(vi.fn());
  await anzeigen(true, {
    ...props,
    gesetze: [gesetz],
    onExportieren: exportieren,
    onLoeschen: loeschen,
    onSchliessen: schliessen,
  });
  const zeile = [...document.querySelectorAll('div')].find((el) => el.style.cursor === 'pointer');
  assert(zeile);
  await act(async () => zeile.dispatchEvent(new window.Event('click', { bubbles: true })));
  const button = (text: string) => {
    const b = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
    assert(b);
    return b;
  };
  await act(async () => button('Exportieren').click());
  expect(exportieren).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetz));
  expect(schliessen).not.toHaveBeenCalled();
  await act(async () => button('Löschen').click());
  expect(loeschen).toHaveBeenCalledExactlyOnceWith(referenzVon(gesetz));
  // Bis zum Ende des Löschens bleiben alle Aktionen gesperrt; Entf löscht nicht erneut.
  expect(button('Öffnen').disabled).toBe(true);
  expect(button('Exportieren').disabled).toBe(true);
  expect(button('Löschen').disabled).toBe(true);
  await act(async () => {
    const e = new window.Event('keydown', { bubbles: true });
    Object.defineProperty(e, 'key', { value: 'Delete' });
    zeile.dispatchEvent(e);
  });
  expect(loeschen).toHaveBeenCalledOnce();
  await act(async () => fertig());
  expect(button('Öffnen').disabled).toBe(true);
  expect(button('Exportieren').disabled).toBe(true);
  expect(button('Löschen').disabled).toBe(true);
  expect(schliessen).not.toHaveBeenCalled();
});

it('zeigt den Singular bei genau einem installierten Gesetz', async () => {
  await anzeigen(true, { ...props, gesetze: [gesetzDarstellung({ kurztitel: 'BGB' })] });
  expect(document.body.textContent).toContain('1 Gesetz');
});

it('beschriftet das Suchfeld und unterscheidet gleiche Kurztitel über den Normgeber', async () => {
  await anzeigen(true, {
    ...props,
    gesetze: [
      gesetzDarstellung({ kurztitel: 'BGB' }),
      gesetzDarstellung({ kurztitel: 'BGB', normgeber: 'de-bw' }),
      gesetzDarstellung({ kurztitel: 'ZPO' }),
    ],
  });
  const suchfeld = document.querySelector('input');
  assert(suchfeld);
  expect(suchfeld.getAttribute('aria-label')).toBe('Gesetze suchen');
  const titel = [...document.querySelectorAll('[title="Klicken, um Kurzbefehl festzulegen"]')].map(
    (chip) => chip.parentElement?.firstElementChild?.textContent,
  );
  expect(titel).toEqual([
    'BGB (Baden-Württemberg)Bürgerliches Gesetzbuch',
    'BGB (Bund)Bürgerliches Gesetzbuch',
    'ZPOBürgerliches Gesetzbuch',
  ]);
});

it.each([
  ['macos', '⇧ ⌘ B'],
  ['windows', 'Strg+Umschalt+B'],
] as const)(
  'zeigt auf %s beim Aufnahmestart ein Beispiel und berechnet es beim erneuten Start aus dem aktuellen Bestand',
  async (system, beispiel) => {
    plattform = system;
    registrieren.mockResolvedValue(vi.fn());
    const anderesGesetz = gesetzDarstellung({ kurztitel: 'GG' });
    const gesetze = [gesetzDarstellung({ kurztitel: 'BGB' }), anderesGesetz];
    const testProps = { ...props, gesetze };
    await anzeigen(true, testProps);
    const leer = () =>
      document.querySelector<HTMLElement>('[title="Klicken, um Kurzbefehl festzulegen"]');
    await act(async () => leer()?.click());
    const aufnahme = document.activeElement;
    assert(aufnahme instanceof HTMLElement);
    expect(aufnahme.textContent).toBe(`Drücken Sie eine Tastenkombination, z. B. ${beispiel}`);
    expect(aufnahme.parentElement?.style.flexWrap).toBe('wrap');
    expect(aufnahme.lastElementChild?.getAttribute('style')).toContain('white-space: nowrap');
    expect(leer()?.parentElement?.style.flexWrap).toBe('');

    const mac = system === 'macos';
    const gesetzeskurzbefehle = {
      [gesetzesreferenzSchluessel(anderesGesetz)]: {
        taste: 'B',
        shift: true,
        ctrl: !mac,
        meta: mac,
        alt: false,
      },
    };
    await anzeigen(true, { ...testProps, gesetzeskurzbefehle });
    expect(aufnahme.textContent).toContain(beispiel);
    await act(async () => aufnahme.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await act(async () => leer()?.click());
    expect(document.activeElement?.textContent).toContain(mac ? '⇧ ⌘ G' : 'Strg+Umschalt+G');
    expect(dateizugriff).not.toHaveBeenCalled();
  },
);

it('zeigt bei vollständig belegter Vorschlagsmenge nur die Aufforderung', async () => {
  registrieren.mockResolvedValue(vi.fn());
  const gesetzeskurzbefehle = Object.fromEntries(
    [...'abcdefghijklmnopqrstuvwxyz0123456789'].flatMap((taste) =>
      [false, true].map((shift) => [
        `${taste}-${shift}`,
        { taste, shift, ctrl: true, meta: false, alt: false },
      ]),
    ),
  );
  await anzeigen(true, {
    ...props,
    gesetze: [gesetzDarstellung({ kurztitel: 'BGB' })],
    gesetzeskurzbefehle,
  });
  const chip = document.querySelector<HTMLElement>('[title="Klicken, um Kurzbefehl festzulegen"]');
  assert(chip);
  await act(async () => chip.click());
  expect(document.activeElement?.textContent).toBe('Drücken Sie eine Tastenkombination.');
});

it('gibt die Aufnahme nach dem Herausfiltern einer Zeile mit laufendem Auftrag frei', async () => {
  registrieren.mockResolvedValue(vi.fn());
  let abschliessen: (ergebnis: string) => void = () => {};
  const auftrag = new Promise<string>((resolve) => {
    abschliessen = resolve;
  });
  dateizugriff.mockReturnValueOnce(auftrag);
  await anzeigen(true, {
    ...props,
    gesetze: [gesetzDarstellung({ kurztitel: 'BGB' }), gesetzDarstellung({ kurztitel: 'GG' })],
  });
  const ersterChip = () =>
    document.querySelector<HTMLElement>('[title="Klicken, um Kurzbefehl festzulegen"]');
  await act(async () => ersterChip()?.click());
  expect(document.activeElement?.textContent).toContain('Strg+Umschalt+B');
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'B', code: 'KeyB', ctrlKey: true, shiftKey: true }),
    );
  });
  expect(dateizugriff).toHaveBeenCalledOnce();

  const suchfeld = document.querySelector('input');
  assert(suchfeld);
  const suche = async (text: string) => {
    await act(async () => {
      suchfeld.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        suchfeld,
        text,
      );
      suchfeld.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  await suche('GG');
  expect(dom.host.textContent).toContain('1 von 2 Gesetzen');
  await suche('');
  expect(dom.host.textContent).not.toContain('Drücken Sie eine Tastenkombination');
  await act(async () => ersterChip()?.click());
  expect(document.activeElement?.textContent).toContain('Strg+Umschalt+B');

  await act(async () => abschliessen('ok'));
  expect(document.activeElement?.textContent).toContain('Strg+Umschalt+B');
  await act(async () => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  expect(dom.host.textContent).not.toContain('Drücken Sie eine Tastenkombination');
});

it.each([false, true])(
  'bietet zur Aufnahme passende Fußzeilenaktionen an (vorhanden: %s)',
  async (vorhanden) => {
    registrieren.mockResolvedValue(vi.fn());
    dateizugriff.mockResolvedValue(undefined);
    const gesetz = gesetzDarstellung({ kurztitel: 'BGB' });
    const geaendert = vi.fn();
    await anzeigen(true, {
      ...props,
      gesetze: [gesetz],
      onGesetzeskurzbefehleGeaendert: geaendert,
      gesetzeskurzbefehle: vorhanden
        ? {
            [gesetzesreferenzSchluessel(referenzVon(gesetz))]: {
              taste: 'b',
              ctrl: true,
              shift: true,
              alt: false,
              meta: false,
            },
          }
        : {},
    });
    const chip = () => document.querySelector<HTMLElement>('[title^="Klicken, um Kurzbefehl"]');
    const button = (text: string) =>
      [...dom.host.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text));
    await act(async () => chip()?.click());
    expect(button('Öffnen')).toBeUndefined();
    expect(button('Exportieren')).toBeUndefined();
    const abbrechen = button('Abbrechen');
    assert(abbrechen);
    expect(abbrechen.style.cursor).toBe('pointer');
    expect(!!button('Kurzbefehl löschen')).toBe(vorhanden);
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }),
      );
      expect(document.activeElement).toBe(button('Kurzbefehl löschen') ?? abbrechen);
      abbrechen.click();
    });
    expect(button('Öffnen')).toBeDefined();
    expect(dateizugriff).not.toHaveBeenCalled();

    if (vorhanden) {
      await act(async () => chip()?.click());
      const loeschen = button('Kurzbefehl löschen');
      assert(loeschen);
      expect(loeschen.style.cursor).toBe('pointer');
      await act(async () => {
        const mouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        loeschen.dispatchEvent(mouseDown);
        expect(mouseDown.defaultPrevented).toBe(true);
        loeschen.click();
      });
      expect(dateizugriff).toHaveBeenCalledOnce();
      expect(geaendert).toHaveBeenCalledOnce();
      expect(button('Öffnen')).toBeDefined();
    }
  },
);
