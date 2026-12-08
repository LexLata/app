// @vitest-environment jsdom
// GesetzTextScreen.anzeige.test.tsx
// Mobil-Screen rendert den echten gemeinsamen Textbaum; nur Fenstergeometrie ist ersetzt.
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { normtextPfad } from '@/test/gesetz/textpfadFabrik';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { gesetzTextScreenDom } from '@/test/mobile/gesetzTextScreenDom';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import {
  GESETZ_TEXT_SCREEN_TESTPROPS,
  textpraeferenzen,
} from '@/test/mobile/gesetzTextScreenTestprops';
import { GesetzTextScreen } from './GesetzTextScreen';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import type { ReactElement } from 'react';
import { ladeAktivierungXmlId } from '@/lib/persistenz/nutzerdaten/aktivierungSpeicher';
import { ermittleAuswahl, textAnTextpfad } from '@/lib/domain/textpfad/textpfad.index';

vi.mock(
  '@tanstack/react-virtual',
  async () => (await import('@/test/mobile/gesetzTextScreenDom')).virtualisiererAttrappe,
);
const dom = gesetzTextScreenDom();

it('schützt Titel und getaggte Verweisgrenzen im echten Mobil-Screen und navigiert mit Originalzielen', async () => {
  const gesetz = parseGesetzesXML(
    '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>TestG</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><titel>😀 Art. 1 Abs. 2 I 3</titel><text><absatz><satz zahl="1">😀 §<verweis norm="§ 9999"> 9999</verweis> Abs. 1 I 2</satz></absatz></text></norm></inhalt></gesetz>',
  )!;
  const anderes = parseGesetzesXML(
    '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>ZielG</kurztitel></infos><inhalt><norm id="ziel"><bezeichnung>§ 9999</bezeichnung><text><absatz>Originalziel</absatz></text></norm></inhalt></gesetz>',
  )!;
  const el = gesetz.elemente[0]!;
  if (el.typ !== 'norm') throw new Error('Norm fehlt');
  const norm = el.data;
  norm.getaggteVerweise![0]!.zielgesetz = gesetzesreferenz({ kurztitel: anderes.kurztitel });
  const vorher = structuredClone({ gesetz, anderes });
  const oeffnen = vi.fn();
  await act(async () =>
    dom.root.render(
      <GesetzTextScreen
        gesetz={gesetz}

        seitenleistenGroesse={36}
        seitenleisteLinks={false}
        {...GESETZ_TEXT_SCREEN_TESTPROPS}
        textDarstellung={textpraeferenzen({ schriftgroesse: 18 })}
        onVerweisZiel={oeffnen}
      />,
    ),
  );
  expect(dom.host.querySelector('[data-bereich="amtlicherTitel"]')!.textContent).toBe(
    '😀 Art.\u00a01 Abs.\u00a02 I 3',
  );
  const blatt = dom.host.querySelector('[data-leaf][data-satz="1"]')!;
  expect(blatt.textContent).toBe('😀 §\u00a09999 Abs.\u00a01 I 2');
  const gruppe = [...blatt.querySelectorAll<HTMLElement>('span')].find(
    (s) => s.style.whiteSpace === 'nowrap' && s.textContent === '§\u00a09999',
  )!;
  expect(gruppe).toBeDefined();
  const zahl = [...gruppe.querySelectorAll<HTMLElement>('span')].find(
    (s) => s.textContent === '9999',
  )!;
  const range = document.createRange();
  range.selectNodeContents(zahl);
  const selection = window.getSelection()!;
  selection.addRange(range);
  expect(ermittleAuswahl(selection)).toMatchObject({
    textstelle: {
      pfad: { typ: 'normtext' as const, satz: 1 },
      zeichenbereichStart: 5,
      zeichenbereichEnde: 9,
    },
    xmlId: norm.xmlId,
  });
  expect(
    textAnTextpfad(norm, {
      pfad: normtextPfad({ satz: 1 }),
      zeichenbereichStart: 5,
      zeichenbereichEnde: 9,
    }),
  ).toBe('9999');
  await act(async () => zahl.click());
  expect(oeffnen).not.toHaveBeenCalled();
  selection.removeAllRanges();
  await act(async () => zahl.click());
  expect(oeffnen).toHaveBeenCalledExactlyOnceWith({
    gesetzesreferenz: { kurztitel: 'ZielG', normgeber: 'de-bund' },
    bezeichnung: '§ 9999',
    ausgangsVerlaufEintrag: {
      gesetzesreferenz: { kurztitel: 'TestG', normgeber: 'de-bund' },
      xmlId: 'n1',
    },
  });

  expect({ gesetz, anderes }).toEqual(vorher);
});

function inMobileWurzel(faktor: number, element: ReactElement) {
  return (
    <UiGroesseContext.Provider value={{ faktor, plattformart: 'mobile' }}>
      {element}
    </UiGroesseContext.Provider>
  );
}

function rendereGesetz(gesetz: GesetzDarstellung) {
  return act(async () =>
    dom.root.render(
      inMobileWurzel(
        1,
        <GesetzTextScreen
          gesetz={gesetz}
          seitenleistenGroesse={44}
          seitenleisteLinks={false}
          {...GESETZ_TEXT_SCREEN_TESTPROPS}
          textDarstellung={textpraeferenzen({ schriftgroesse: 15 })}
        />,
      ),
    ),
  );
}

it('zeigt auf Mobile keine Klapp-Chevrons, behält aber Klappen, Normzeiger und Einzug ohne Chevron-Spalte', async () => {
  // jsdom misst keine Layouthöhen; der AktivZeiger braucht eine Zeilenhöhe > 0.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
  const gesetz = parseGesetzesXML(
    '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>TestG</kurztitel></infos><inhalt><gliederungseinheit id="u1" gliederungskennzahl="010" ebene="1"><bezeichnung>Erster Teil</bezeichnung></gliederungseinheit><norm id="n1"><bezeichnung>§ 1</bezeichnung><titel>Titel</titel><text><absatz>Inhalt eins.</absatz></text></norm></inhalt></gesetz>',
  )!;
  await rendereGesetz(gesetz);
  const zeile =
    dom.host.querySelector<HTMLElement>('[data-xml-id="n1"] .gt-klapp-zeile') ?? fehlt();
  expect(dom.host.querySelector('.gt-chevron')).toBeNull();
  // Einzug nur Zeigerspalte (4 + 5), keine reservierte Chevron-Spalte (sonst 21).
  expect(zeile.style.paddingLeft).toBe('9px');
  expect(dom.host.textContent).toContain('Inhalt eins.');
  await act(async () => zeile.click());
  expect(dom.host.textContent).not.toContain('Inhalt eins.');
  const neu = () =>
    dom.host.querySelector<HTMLElement>('[data-xml-id="n1"] .gt-klapp-zeile') ?? fehlt();
  // Normzeiger: AktivZeiger-Span der angetippten Zeile (wie im Farben-Test der Ansicht).
  const zeigerIn = (el: HTMLElement) =>
    el.querySelectorAll('span[aria-hidden="true"][style*="position: absolute"]').length;
  expect(zeigerIn(neu())).toBe(1);
  await act(async () => neu().click());
  expect(dom.host.textContent).toContain('Inhalt eins.');
  expect(zeigerIn(neu())).toBe(1);
  expect(dom.host.querySelector('.gt-chevron')).toBeNull();
});

it('skaliert Kopf und Titel ohne Zurück-Knopf mit der UI-Größe, die Seitenleiste nur mit ihrer eigenen Größe', async () => {
  const gesetz =
    parseGesetzesXML(
      '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>TestG</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz>Inhalt.</absatz></text></norm></inhalt></gesetz>',
    ) ?? fehlt();
  const rendere = (faktor: number, seitenleistenGroesse: 44 | 56) =>
    act(async () =>
      dom.root.render(
        inMobileWurzel(
          faktor,
          <GesetzTextScreen
            gesetz={gesetz}
            seitenleistenGroesse={seitenleistenGroesse}
            seitenleisteLinks={false}
            {...GESETZ_TEXT_SCREEN_TESTPROPS}
            textDarstellung={textpraeferenzen({ schriftgroesse: 15 })}
          />,
        ),
      ),
    );
  const knopf = (name: string) =>
    dom.host.querySelector<HTMLElement>(`[aria-label="${name}"]`) ?? fehlt();
  const titel = () => knopf('TestG – Gesetzesinformation öffnen');
  await rendere(1, 44);
  // Kein Zurück-Knopf: Öffnen ist ausschließlich über die Seitenleiste erreichbar.
  expect(knopf('Zurück').matches(':disabled')).toBe(true);
  expect(titel().style.fontSize).toBe('15px');
  expect(titel().style.minHeight).toBe('44px');
  expect(titel().style.textAlign).toBe('left');
  expect(knopf('Menü').style.width).toBe('44px');
  expect(
    knopf('Gesetz oder Norm öffnen').querySelector<HTMLElement>('[aria-hidden="true"]')?.style
      .fontSize,
  ).toBe('22px');
  await rendere(1.15, 44);
  expect(titel().style.fontSize).toBe('17px');
  // Seitenleiste: eigene Geometrie, nicht nochmals mit dem UI-Faktor skaliert.
  expect(knopf('Menü').style.width).toBe('44px');
  await rendere(1.15, 56);
  expect(knopf('Menü').style.width).toBe('56px');
  expect(
    knopf('Gesetz oder Norm öffnen').querySelector<HTMLElement>('[aria-hidden="true"]')?.style
      .fontSize,
  ).toBe('28px');
  expect(knopf('Menü').querySelector('svg')?.getAttribute('width')).toBe('28');
});

function fehlt(): never {
  throw new Error('Element fehlt');
}

it('bedient die gemeinsamen Klappstufen per Leiste und Pfeiltaste nur in der sichtbaren Textansicht', async () => {
  const gesetz =
    parseGesetzesXML(
      '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>TestG</kurztitel></infos><inhalt><gliederungseinheit id="u1" gliederungskennzahl="010" ebene="1"><bezeichnung>Erster Teil</bezeichnung></gliederungseinheit><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz>Inhalt eins.</absatz></text></norm></inhalt></gesetz>',
    ) ?? fehlt();
  const anderes = { ...gesetz, kurztitel: 'AnderesG' };
  const rendere = (anzeige = gesetz, aktiv = true) =>
    act(async () =>
      dom.root.render(
        inMobileWurzel(
          1,
          <GesetzTextScreen
            gesetz={anzeige}
            seitenleistenGroesse={44}
            seitenleisteLinks={false}
            bedienbar={aktiv}
            {...GESETZ_TEXT_SCREEN_TESTPROPS}
            textDarstellung={textpraeferenzen({ schriftgroesse: 15 })}
          />,
        ),
      ),
    );
  const knopf = (name: string) =>
    dom.host.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`) ?? fehlt();
  await rendere();
  expect(knopf('Ausklappen').disabled).toBe(true);
  expect(knopf('Einklappen').disabled).toBe(false);
  await act(async () => knopf('Einklappen').click());
  expect(dom.host.textContent).not.toContain('Inhalt eins.');
  expect(knopf('Ausklappen').disabled).toBe(false);
  await act(async () => knopf('Ausklappen').click());
  expect(dom.host.textContent).toContain('Inhalt eins.');

  expect(await taste('ArrowLeft', { metaKey: true, repeat: true })).toBe(true);
  expect(dom.host.textContent).toContain('Inhalt eins.');
  expect(await taste('ArrowLeft', { metaKey: true })).toBe(true);
  expect(dom.host.textContent).not.toContain('Inhalt eins.');
  expect(await taste('ArrowRight', { metaKey: true })).toBe(true);
  expect(dom.host.textContent).toContain('Inhalt eins.');

  const eingabe = document.createElement('input');
  dom.host.append(eingabe);
  eingabe.focus();
  expect(await taste('ArrowLeft', { metaKey: true })).toBe(false);
  expect(await taste('ArrowLeft')).toBe(false);
  expect(dom.host.textContent).toContain('Inhalt eins.');
  eingabe.remove();

  await rendere(gesetz, false);
  expect(await taste('ArrowLeft')).toBe(false);
  expect(await taste('ArrowLeft', { metaKey: true })).toBe(false);
  expect(dom.host.textContent).toContain('Inhalt eins.');
  await rendere();
  await act(async () => knopf('Einklappen').click());
  await rendere(anderes);
  expect(knopf('Ausklappen').disabled).toBe(true);
  expect(dom.host.textContent).toContain('Inhalt eins.');
  await act(async () => knopf('Einklappen').click());
  expect(dom.host.textContent).not.toContain('Inhalt eins.');
});

async function taste(key: string, optionen: KeyboardEventInit = {}) {
  const ereignis = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...optionen,
  });
  await act(async () => (document.activeElement ?? document.body).dispatchEvent(ereignis));
  return ereignis.defaultPrevented;
}

it('scrollt ohne sofortige Aktivierung und bedient Elternelement, Normtexte und Überschriftensprünge', async () => {
  const gesetz =
    parseGesetzesXML(
      '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>TestG</kurztitel></infos><inhalt>' +
        '<gliederung gliederungskennzahl="001"><bezeichnung>Erster Teil</bezeichnung></gliederung>' +
        '<norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz>Inhalt eins.</absatz></text></norm>' +
        '<norm id="n2"><bezeichnung>§ 2</bezeichnung><text><absatz>Inhalt zwei.</absatz></text></norm>' +
        '<gliederung gliederungskennzahl="002"><bezeichnung>Zweiter Teil</bezeichnung></gliederung>' +
        '<norm id="n3"><bezeichnung>§ 3</bezeichnung><text><absatz>Inhalt drei.</absatz></text></norm>' +
        '</inhalt></gesetz>',
    ) ?? fehlt();
  await rendereGesetz(gesetz);
  const ansicht = dom.host.querySelector<HTMLDivElement>('[aria-label="Gesetzestext"]') ?? fehlt();
  ansicht.scrollBy = vi.fn();

  const tippeNormtext = async (xmlId: string) => {
    const text =
      dom.host.querySelector<HTMLElement>(`[data-xml-id="${xmlId}"] [data-scroll-koerper]`) ??
      fehlt();
    await act(async () => text.click());
  };

  await tippeNormtext('n1');
  expect(ladeAktivierungXmlId(gesetz)).toBe('n1');
  expect(await taste('ArrowDown')).toBe(true);
  expect(ansicht.scrollBy).toHaveBeenLastCalledWith({
    top: expect.any(Number),
    behavior: 'instant',
  });
  expect(ladeAktivierungXmlId(gesetz)).toBe('n1');
  expect(await taste('ArrowDown', { altKey: true })).toBe(true);
  expect(ladeAktivierungXmlId(gesetz)).toBe('n2');
  expect(await taste('ArrowUp', { altKey: true })).toBe(true);
  expect(ladeAktivierungXmlId(gesetz)).toBe('n1');
  expect(await taste('ArrowDown', { metaKey: true })).toBe(true);
  expect(ladeAktivierungXmlId(gesetz)).toBe('ueberschrift:002');
  expect(await taste('ArrowUp', { metaKey: true })).toBe(true);
  expect(ladeAktivierungXmlId(gesetz)).toBe('ueberschrift:001');

  await tippeNormtext('n1');
  expect(await taste('ArrowLeft')).toBe(true);
  expect(ladeAktivierungXmlId(gesetz)).toBe('ueberschrift:001');
  expect(dom.host.textContent).toContain('Inhalt eins.');
  await tippeNormtext('n1');
  expect(await taste('ArrowLeft', { shiftKey: true })).toBe(true);
  expect(dom.host.textContent).not.toContain('Inhalt eins.');
  expect(await taste('ArrowRight')).toBe(true);
  const normzeile =
    dom.host.querySelector<HTMLElement>('[data-xml-id="n1"] .gt-klapp-zeile') ?? fehlt();
  await act(async () => normzeile.click());
  expect(dom.host.textContent).not.toContain('Inhalt eins.');
  expect(await taste('ArrowRight', { shiftKey: true })).toBe(true);
  expect(dom.host.textContent).toContain('Inhalt eins.');
});
