// @vitest-environment jsdom
// Die Sucheingabe überlebt Funktions- und Bereichswechsel im Desktopfenster.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { europaRessourceFixture, importindexFixture } from '@/test/import/europaImportFixtures';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { AppOverlayHost } from './OverlayHost';
import { useAppEingabe } from '@/desktop/hooks/eingabe/useAppEingabe';
import { useAktivesOverlay } from '@/desktop/hooks/fenster/useAktivesOverlay';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { appOverlayHostFixture } from '@/test/hauptfenster/appOverlayHostFixture';
import { menueUndTastenAktionenFuerTest } from '@/test/plattform/menueUndTastenAktionenFuerTest';
import { setzeSuchverzeichnisTestdaten } from '@/test/suchverzeichnis/suchverzeichnisSuchdaten';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';

vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }));
const dom = domTestWurzel();
beforeEach(async () => {
  await holePlattform();
  nativeAttrappeZuruecksetzen();
  for (const datei of ['EMRK_europarat.xml', 'europaKuratiert.json'])
    io.dateien.set(`resources/europa/${datei}`, europaRessourceFixture(datei));
  for (const datei of ['de-bund.xml', 'de-bw.xml', 'eu.xml'])
    io.dateien.set(`resources/importindizes/${datei}`, europaRessourceFixture(datei));
  io.dateien.set(
    'importindizes/de-bund.xml',
    importindexFixture(
      'de-bund',
      '<gesetz><kurztitel>VersammlG</kurztitel><langtitel>Versammlungsgesetz</langtitel><abrufkennung>versammlg</abrufkennung></gesetz>',
    ),
  );
  document.body.append(dom.host);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  dom.host.remove();
  vi.restoreAllMocks();
});

const oeffnenPlatzhalter = 'Gesetz oder Norm eingeben …';

function suchbereichAktion() {
  return dom.host.querySelector<HTMLButtonElement>('[role="group"] button:not([aria-pressed])');
}

function eingabe() {
  const feld = dom.host.querySelector<HTMLInputElement>('input:not([type="checkbox"])');
  assert(feld);
  return feld;
}

async function taste(key: string, shiftKey = false) {
  await act(async () => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        code: /^\d$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`,
        metaKey: /^[a-z]$/i.test(key),
        shiftKey,
        cancelable: true,
      }),
    );
  });
}

async function menue(ereignis: string) {
  await act(async () => {
    const listener = io.listener.get(ereignis);
    assert(listener?.size === 1);
    for (const empfaenger of listener) empfaenger({ payload: undefined });
  });
}

async function tippe(text: string) {
  await act(async () => {
    const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    assert(setzen);
    setzen.call(eingabe(), text);
    eingabe().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function starte(
  kontext: 'gesetz' | 'leerer-tab' | 'willkommen',
  ansicht: 'normal' | 'minimalistisch' | 'einfuehrung' = 'normal',
) {
  const gesetz = parseGesetzesXML(
    '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>BGB</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz>Suchwort steht bei Treu und Glauben.</absatz></text></norm><norm id="p433"><bezeichnung>§ 433</bezeichnung><text><absatz>Hinweis auf 433</absatz></text></norm></inhalt></gesetz>',
  );
  assert(gesetz);
  const einfuehrungsgesetz = parseGesetzesXML(
    '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>EGBGB</kurztitel></infos><inhalt><norm id="229" gliederungskennzahl="229"><bezeichnung>Art. 229</bezeichnung></norm><norm id="229-3" gliederungskennzahl="229030"><bezeichnung>Art. 229 § 3</bezeichnung></norm></inhalt></gesetz>',
  );
  assert(einfuehrungsgesetz);
  const gesetze = [gesetz, einfuehrungsgesetz];
  setzeSuchverzeichnisTestdaten(gesetze);
  const props = appOverlayHostFixture({
    gesetze,
    aktivesGesetz: kontext === 'gesetz' ? gesetz : undefined,
  });

  function Probe() {
    const {
      aktivesOverlay,
      suchziel,
      setAktivesOverlay,
      sucheAufrufen,
      belegeSucheVor,
      suchvorbelegung,
      sucheingabe,
      suchauftrag,
      setSuchwechselGesperrt,
    } = useAktivesOverlay({ gesetzAktiv: !!props.aktivesGesetz });
    const rufeSucheAuf = sucheAufrufen;
    useAppEingabe({
      ...menueUndTastenAktionenFuerTest(),
      setAktivesOverlay,
      belegeSucheVor,
      sucheAufrufen: rufeSucheAuf,
      tabsRef: { current: [] },
      aktiverTabIdRef: { current: kontext === 'willkommen' ? null : 'tab' },
      gesetzeskurzbefehle: {},
      gesetze: [],
      lesezeichenEintraege: [],
      elementOeffnen: vi.fn(),
      gesetzesreferenzOeffnen: props.gesetzesreferenzOeffnen,
      setAktiverTabId: vi.fn(),
      handleLesezeichenOeffnen: vi.fn(),
      verlaufSchrittUndOeffnen: vi.fn(),
      handleZuklappen: vi.fn(),
      handleAufklappen: vi.fn(),
      einfuehrungNeuStarten: vi.fn(),
      einfuehrungAktiv: false,
      einfuehrungTeilaktion: 0,
    });
    return (
      <AppOverlayHost
        {...props}
        aktivesOverlay={aktivesOverlay}
        suchziel={suchziel}
        onSchliessen={() => setAktivesOverlay(null)}
        suchvorbelegung={suchvorbelegung}
        sucheingabe={sucheingabe}
        onSuchmodusWechseln={rufeSucheAuf}
        onSuchwechselSperren={setSuchwechselGesperrt}
        suchauftrag={suchauftrag}
        minimalistischerModus={ansicht === 'minimalistisch'}
        einfuehrungTeilaktion={ansicht === 'einfuehrung' ? 1 : undefined}
      />
    );
  }
  await act(async () => dom.root.render(<Probe />));
  return vi.mocked(props.gesetzesreferenzOeffnen);
}

it.each([
  ['gesetz', '433 BGB'],
  ['leerer-tab', '  433 BgB  '],
  ['willkommen', '  433 BgB  '],
] as const)('wechselt per Tastatur aus Öffnen und zurück (%s)', async (kontext, text) => {
  await starte(kontext);
  await taste('o');
  expect(document.activeElement).toBe(eingabe());
  expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
  await tippe(text);
  await taste('f');
  expect(eingabe().value).toBe(text);
  await vi.waitFor(() => expect(document.activeElement).toBe(eingabe()));
  await taste('o');
  expect(document.activeElement).toBe(eingabe());
  expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
  expect(eingabe().value).toBe(text);
  await taste('o');
  expect(dom.host.querySelector('input')).toBeNull();
  await taste('o');
  expect(eingabe().value).toBe('');
});

it.each(['gesetz', 'willkommen'] as const)(
  'übernimmt die Eingabe auch beim Aufruf aus dem Menü (%s)',
  async (kontext) => {
    await starte(kontext);
    await menue('oeffnen-overlay-oeffnen');
    await tippe('  Suchwort  ');
    await menue('volltext-alle-oeffnen');
    expect(suchbereichAktion()?.textContent).toBe(kontext === 'gesetz' ? 'Nur BGB' : undefined);
    expect(eingabe().value).toBe('  Suchwort  ');
    await vi.waitFor(() =>
      expect(dom.host.querySelector('[data-idx="0"]')?.textContent).toContain('Suchwort'),
    );
    await menue('volltext-suche-oeffnen');
    expect(suchbereichAktion()?.textContent).toBe(
      kontext === 'gesetz' ? 'Alle Gesetze' : undefined,
    );
    expect(eingabe().value).toBe('  Suchwort  ');
    await menue('oeffnen-overlay-oeffnen');
    expect(eingabe().value).toBe('  Suchwort  ');
    expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
  },
);

it('wechselt per Tastatur zwischen Volltextsuchbereichen und beginnt nach Schließen mit der Ziffer', async () => {
  await starte('gesetz');
  await taste('f', true);
  expect(suchbereichAktion()?.textContent).toBe('Nur BGB');
  const gesamtPlatzhalter = eingabe().placeholder;
  await tippe('  Suchwort  ');
  for (const gesamt of [false, true, false]) {
    await taste('f', gesamt);
    expect(suchbereichAktion()?.textContent).toBe(gesamt ? 'Nur BGB' : 'Alle Gesetze');
    if (gesamt) expect(eingabe().placeholder).toBe(gesamtPlatzhalter);
    else expect(eingabe().placeholder).not.toBe(gesamtPlatzhalter);
    expect(eingabe().value).toBe('  Suchwort  ');
    await vi.waitFor(() =>
      expect(dom.host.querySelector('[data-idx="0"]')?.textContent).toContain('Suchwort'),
    );
  }
  await taste('f');
  expect(dom.host.querySelector('input')).toBeNull();
  await taste('7');
  expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
  expect(eingabe().value).toBe('7');
});

it.each([
  ['gesetz', 'Enter'],
  ['willkommen', 'Klick'],
] as const)(
  'bietet bei abgeschlossener Öffnen-Suche den Wechsel an (%s, %s)',
  async (kontext, aktion) => {
    await starte(kontext);
    await taste('o');
    const suchtext = `  Treu und Glauben  –  ${'§ 3 😀 '.repeat(30)}  `;
    await tippe(suchtext);
    await vi.waitFor(() =>
      expect(dom.host.querySelector('[role="button"][data-idx="0"]')).toBeTruthy(),
    );
    const wechsel = dom.host.querySelector<HTMLElement>('[role="button"][data-idx="0"]');
    assert(wechsel);
    // Die Meldung steht direkt vor der Aktion.
    const meldung = wechsel.previousElementSibling?.textContent ?? '';
    expect(meldung).toContain('Keine Gesetze oder Normen gefunden');
    expect(wechsel.nextElementSibling).toBeNull();
    expect(wechsel.textContent).toContain('im Volltext suchen');
    expect(wechsel.textContent).toContain('↩');
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
    expect(dom.host.querySelector('[role="group"] button[aria-pressed="true"]')?.textContent).toBe(
      'Norm öffnen⌘ O',
    );
    if (aktion === 'Klick') await act(async () => wechsel.click());
    else {
      await taste('ArrowDown');
      await taste('Enter');
    }
    expect(eingabe().value).toBe(suchtext);
    if (kontext === 'gesetz') {
      expect(suchbereichAktion()?.textContent).toBe('Alle Gesetze');
      const aktion = suchbereichAktion();
      assert(aktion);
      await act(async () => aktion.click());
      expect(suchbereichAktion()?.textContent).toBe('Nur BGB');
      expect(eingabe().value).toBe(suchtext);
      await act(async () => aktion.click());
      expect(suchbereichAktion()?.textContent).toBe('Alle Gesetze');
    } else expect(suchbereichAktion()).toBeNull();
    const oeffnen = dom.host.querySelector<HTMLButtonElement>(
      '[role="group"] button[aria-pressed="false"]',
    );
    assert(oeffnen);
    await act(async () => oeffnen.click());
    expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
    expect(eingabe().value).toBe(suchtext);
    await tippe('BGB');
    await vi.waitFor(() =>
      expect(dom.host.querySelector('[data-idx]')?.textContent).toContain('BGB'),
    );
    expect(dom.host.textContent).not.toContain('im Volltext suchen');
  },
);

it.each(['minimalistisch', 'einfuehrung'] as const)(
  'zeigt bei %s kein Wechselangebot im Öffnen',
  async (ansicht) => {
    await starte('gesetz', ansicht);
    await taste('o');
    await tippe('Treu und Glauben');
    await vi.waitFor(() => expect(dom.host.textContent).toContain('Kein Treffer'));
    const knoepfe = [...dom.host.querySelectorAll<HTMLButtonElement>('[role="group"] button')];
    if (ansicht === 'minimalistisch') expect(knoepfe).toHaveLength(0);
    else {
      // Die Einführung zeigt die Leiste unverändert, sperrt aber den Wechsel.
      expect(knoepfe.map((knopf) => knopf.disabled)).toEqual([true, true]);
      await act(async () => knoepfe[1]?.click());
    }
    expect(dom.host.textContent).not.toContain('im Volltext suchen');
    await taste('Enter');
    expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
    if (ansicht === 'minimalistisch') {
      await taste('f');
      await vi.waitFor(() =>
        expect(dom.host.querySelector('[data-idx="0"]')?.textContent).toContain('Treu und Glauben'),
      );
      expect(dom.host.querySelector('[role="group"], input[type="checkbox"]')).toBeNull();
    }
  },
);

const oeffnenWechselzeile = () =>
  [...dom.host.querySelectorAll<HTMLElement>('[role="button"][data-idx]')].find(
    (zeile) =>
      zeile.getAttribute('data-idx') === '0' &&
      zeile.textContent?.includes('Gesetz oder Norm öffnen'),
  );

it('wählt bei Volltexttreffern zuerst die Norm und erreicht Öffnen per Pfeil, Maus und Enter', async () => {
  const navigiere = await starte('gesetz');
  await taste('f');
  await tippe('433');
  expect(oeffnenWechselzeile()?.textContent).toBe('§Gesetz oder Norm öffnen');
  expect(dom.host.querySelector('[data-idx="1"]')?.textContent).toContain('Hinweis auf 433');
  await taste('Enter');
  expect(navigiere).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ xmlId: 'p433', exaktesNormziel: true }),
    'aktiver-tab',
    undefined,
    expect.any(Function),
  );
  navigiere.mockClear();
  await taste('ArrowUp');
  expect(oeffnenWechselzeile()?.textContent).toBe('§Gesetz oder Norm öffnen↩');
  expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  await taste('ArrowDown');
  expect(oeffnenWechselzeile()?.textContent).toBe('§Gesetz oder Norm öffnen');
  await act(async () =>
    oeffnenWechselzeile()?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })),
  );
  expect(oeffnenWechselzeile()?.textContent).toBe('§Gesetz oder Norm öffnen↩');
  await taste('ArrowDown');
  await taste('ArrowUp');
  await taste('Enter');
  expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
  expect(eingabe().value).toBe('433');
  expect(navigiere).not.toHaveBeenCalled();
});

it('wechselt mit 433 BGB ohne Volltexttreffer und öffnet die Norm erst nach weiterer Auswahl', async () => {
  const navigiere = await starte('gesetz');
  await taste('f');
  const suchtext = '  433 BGB  ';
  await tippe(suchtext);
  expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
  expect(oeffnenWechselzeile()?.textContent).toBe('§Gesetz oder Norm öffnen↩');
  expect(dom.host.textContent).toContain('Kein Treffer');
  await taste('Enter');
  expect(eingabe().value).toBe(suchtext);
  expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
  expect(navigiere).not.toHaveBeenCalled();
  await vi.waitFor(() =>
    expect(dom.host.querySelector('[data-idx]')?.textContent?.replaceAll('\u00a0', ' ')).toContain(
      '§ 433',
    ),
  );
  await taste('Enter');
  expect(navigiere).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ xmlId: 'p433', nurInstalliert: true }),
    'aktiver-tab',
  );
});

it.each(['VersammlG', '10 VersammlG', 'BGB', '14 Tage'])(
  'zeigt für %s die gemeinsame Aktion und übergibt das Ziel erst nach weiterer Auswahl',
  async (suchtext) => {
    const navigiere = await starte('gesetz');
    await taste('f');
    await tippe(suchtext);
    await vi.waitFor(() =>
      expect(oeffnenWechselzeile()?.textContent).toBe('§Gesetz oder Norm öffnen↩'),
    );
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
    expect(navigiere).not.toHaveBeenCalled();
    await act(async () => oeffnenWechselzeile()?.click());
    expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
    expect(eingabe().value).toBe(suchtext);
    expect(navigiere).not.toHaveBeenCalled();
    if (suchtext === 'BGB') {
      await vi.waitFor(() =>
        expect(dom.host.querySelector('[data-idx]')?.textContent).toContain('BGB'),
      );
      await taste('Enter');
      expect(navigiere).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          gesetzesreferenz: { kurztitel: 'BGB', normgeber: 'de-bund' },
          xmlId: undefined,
          nurInstalliert: true,
        }),
        'aktiver-tab',
      );
    } else if (suchtext.includes('VersammlG')) {
      await vi.waitFor(() =>
        expect(dom.host.querySelector('[data-idx]')?.textContent).toContain('VersammlG'),
      );
      await taste('Enter');
      expect(navigiere).toHaveBeenCalledExactlyOnceWith(
        { gesetzesreferenz: { kurztitel: 'VersammlG', normgeber: 'de-bund' } },
        'aktiver-tab',
        undefined,
        expect.any(Function),
        undefined,
        expect.objectContaining({
          suche: {
            abrufkennung: 'versammlg',
            anfrage: expect.objectContaining({
              suchtext,
              normNummer: suchtext.startsWith('10 ') ? '10' : null,
            }),
          },
        }),
      );
    }
  },
);

it.each(['minimalistisch', 'einfuehrung'] as const)(
  'bietet im Volltextmodus bei %s keinen Wechsel an',
  async (ansicht) => {
    const navigiere = await starte('gesetz', ansicht);
    const gelesen: string[] = [];
    io.vorLesen = (pfad) => {
      if (pfad.includes('importindizes/')) gelesen.push(pfad);
      return undefined;
    };
    await taste('f');
    await tippe('VersammlG');
    expect(oeffnenWechselzeile()).toBeUndefined();
    await tippe('433');
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
    expect(dom.host.querySelector('[data-idx]')?.textContent).toContain('Hinweis auf 433');
    await taste('Enter');
    expect(navigiere).toHaveBeenCalledTimes(1);
    expect(gelesen).toEqual([]);
  },
);

it.each(['229 3 EGBGB', 'Art. 229 § 3 EGBGB'])(
  'öffnet aus Volltext erst nach dem Wechsel und ausdrücklicher Auswahl § 3 des Artikels 229 (%s)',
  async (suchtext) => {
    const navigiere = await starte('gesetz');
    await taste('f');
    await tippe(suchtext);
    expect(oeffnenWechselzeile()?.textContent).toBe('§Gesetz oder Norm öffnen↩');
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
    await taste('Enter');
    expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
    expect(eingabe().value).toBe(suchtext);
    expect(navigiere).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(
        dom.host.querySelector('[data-idx]')?.textContent?.replaceAll('\u00a0', ' '),
      ).toContain('Art. 229 § 3'),
    );
    await taste('Enter');
    expect(navigiere).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        gesetzesreferenz: { kurztitel: 'EGBGB', normgeber: 'de-bund' },
        xmlId: '229-3',
        nurInstalliert: true,
      }),
      'aktiver-tab',
    );
  },
);

it.each(['gesetz', 'willkommen'] as const)(
  'findet Treu und Glauben nach der erfolglosen Öffnen-Suche (%s)',
  async (kontext) => {
    const navigiere = await starte(kontext);
    await taste('o');
    await tippe('Treu und Glauben');
    await vi.waitFor(() =>
      expect(dom.host.textContent).toContain('Keine Gesetze oder Normen gefunden'),
    );
    expect(dom.host.querySelectorAll('[data-idx]')).toHaveLength(1);
    expect(dom.host.querySelector('[data-idx]')?.textContent).toContain('im Volltext suchen');
    await taste('Enter');
    expect(eingabe().value).toBe('Treu und Glauben');
    expect(navigiere).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(dom.host.querySelector('[data-idx="0"]')?.textContent).toContain('§\u00a01BGB'),
    );
    await taste('Enter');
    expect(navigiere).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ xmlId: 'n1', exaktesNormziel: true }),
      kontext === 'gesetz' ? 'aktiver-tab' : undefined,
      undefined,
      expect.any(Function),
    );
  },
);

it('behält über alle Moduswechsel Eingabefeld, Rahmen, Fokus und Cursor und schließt ohne Zurück-Ziel', async () => {
  await starte('gesetz');
  await taste('o');
  const feld = eingabe();
  const rahmen = dom.host.querySelector('[data-overlay-aktiv]');
  assert(rahmen);
  await tippe('Treu und Glauben');
  feld.setSelectionRange(2, 6);
  const pruefeStabil = () => {
    expect(eingabe()).toBe(feld);
    expect(dom.host.querySelector('[data-overlay-aktiv]')).toBe(rahmen);
    expect(dom.host.querySelectorAll('[data-overlay-aktiv]')).toHaveLength(1);
    expect(document.activeElement).toBe(feld);
    expect([feld.selectionStart, feld.selectionEnd]).toEqual([2, 6]);
    expect(feld.value).toBe('Treu und Glauben');
  };
  await taste('f');
  pruefeStabil();
  expect(suchbereichAktion()?.textContent).toBe('Alle Gesetze');
  await menue('volltext-alle-oeffnen');
  pruefeStabil();
  expect(suchbereichAktion()?.textContent).toBe('Nur BGB');
  // Ein Klick in die Modusleiste gibt den Fokus an das unveränderte Eingabefeld zurück.
  const zumOeffnen = [
    ...dom.host.querySelectorAll<HTMLButtonElement>('[role="group"] button'),
  ].find((knopf) => knopf.textContent?.startsWith('Norm öffnen'));
  assert(zumOeffnen);
  zumOeffnen.focus();
  await act(async () => zumOeffnen.click());
  pruefeStabil();
  expect(zumOeffnen.getAttribute('aria-pressed')).toBe('true');
  // Escape schließt die ganze Suche statt zum vorigen Modus zurückzukehren.
  await taste('Escape');
  expect(dom.host.querySelector('input')).toBeNull();
  await taste('o');
  expect(eingabe().placeholder).toBe(oeffnenPlatzhalter);
  expect(eingabe().value).toBe('');
  expect(document.activeElement).toBe(eingabe());
});

it('sperrt Moduswechsel per Menü, Tastenkürzel und Modusleiste, solange ein Import läuft', async () => {
  const navigiere = await starte('gesetz');
  await taste('o');
  const feld = eingabe();
  await tippe('VersammlG');
  await vi.waitFor(() =>
    expect(dom.host.querySelector('[data-idx]')?.textContent).toContain('VersammlG'),
  );
  await taste('Enter');
  const abschluss = navigiere.mock.calls[0]?.[3];
  assert(abschluss, 'Importöffnung nicht gestartet');
  const leiste = () => [...dom.host.querySelectorAll<HTMLButtonElement>('[role="group"] button')];
  expect(leiste().map((knopf) => knopf.disabled)).toEqual([true, true]);
  await menue('volltext-suche-oeffnen');
  await taste('f');
  await taste('f', true);
  expect(eingabe()).toBe(feld);
  expect(feld.placeholder).toBe(oeffnenPlatzhalter);
  expect(feld.value).toBe('VersammlG');
  // Der Import endet nach seinem eigenen Vertrag; danach ist der Wechsel wieder frei.
  await act(async () => abschluss(false, 'fehlt'));
  expect(leiste().map((knopf) => knopf.disabled)).toEqual([false, false]);
  await taste('f');
  expect(eingabe()).toBe(feld);
  expect(suchbereichAktion()?.textContent).toBe('Alle Gesetze');
  expect(feld.value).toBe('VersammlG');
});
