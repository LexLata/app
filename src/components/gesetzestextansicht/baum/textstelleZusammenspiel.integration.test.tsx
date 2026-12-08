// @vitest-environment jsdom
// Derselbe Textbezug läuft durch Auswahl, XML, Anzeige und Rückweg; Kommentarfenster und
// Historie prüft desktop/components/hilfsfenster/kommentar/kommentarTextstelle.integration.test.tsx.
import * as aufbau from '@/test/markierungen/markierungsZusammenspielTestAufbau';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { normtextPfad } from '@/test/gesetz/textpfadFabrik';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { AbsatzListe } from './baum.index';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { ermittleAuswahl, textAnTextpfad } from '@/lib/domain/textpfad/textpfad.index';
import { TextBlatt } from './textBlatt';
import { MarkierungCtx } from '@/components/gesetzestextansicht/markierung/markierung.index';
import { ladeAlleGesetze } from '@/test/tabs/gesetzSpeicherTestzugang';

import { hinzufuegenMarkierung, ladeMarkierungen } from '@/lib/markierungen/eintrag/eintrag.index';
import { type MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';

const neueWurzel = aufbau.zusammenspielTestfenster();

it('erhält die gespeicherte UTF-16-Textstelle über Auswahl, XML, Anzeige und Kommentarklick bis zur Anzeige nach Bearbeitung', async () => {
  aufbau.native.texte.set(
    aufbau.basis + 'gesetze/TestG_de-bund.xml',
    `<gesetz version="1"><infos><kurztitel>TestG</kurztitel><normgeber>de-bund</normgeber><langtitel>Testgesetz</langtitel></infos><inhalt>
    <norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)"><satz zahl="1"><nummer zahl="1."><litera buchstabe="a)">😀 Wort danach</litera></nummer></satz></absatz></text></norm>
    </inhalt></gesetz>`,
  );
  const [gesetz] = await ladeAlleGesetze();
  const textstelle = structuredClone(aufbau.beispielTextstelle);
  const anzeige = neueWurzel();
  anzeige.host.setAttribute('data-xml-id', 'n1');
  const bearbeiten = vi.fn();
  async function anzeigen(markierungen: MarkierungsEintrag[]) {
    await act(async () =>
      anzeige.root.render(
        <MarkierungCtx.Provider
          value={{ markierungenNachXmlId: new Map(), onKommentarKlick: bearbeiten }}
        >
          <TextBlatt
            text="😀 Wort danach"
            pfad={textstelle.pfad}
            markierungen={markierungen}
            style={{}}
            ausgangsXmlId="n1"
          />
        </MarkierungCtx.Provider>,
      ),
    );
  }
  await anzeigen([]);
  const blatt = anzeige.host.querySelector('[data-leaf]')!;
  aufbau.waehleTextImBlatt(blatt, 'Wort');
  const auswahl = ermittleAuswahl(window.getSelection());
  expect(auswahl).toEqual({ xmlId: 'n1', textstelle, bezugstext: 'Wort' });
  if ('fehler' in auswahl) throw Error('Auswahl fehlgeschlagen');
  const original: MarkierungsEintrag = markierungsEintrag({
    typ: 'kommentar',
    ausgangsstelle: normAusgangsstelle('§ 1'),

    kommentarText: 'Vorher',
    bezug: {
      typ: 'bezugstext' as const,
      textstelle: auswahl.textstelle,
      bezugstext: auswahl.bezugstext,
    },
  });
  expect((await hinzufuegenMarkierung(gesetz!, original)).erfolgreich).toBe(true);
  const geladen = await ladeMarkierungen(gesetz!);
  expect(geladen).toEqual([{ ...original, erstellt: expect.any(String) }]);
  window.getSelection()!.removeAllRanges();
  await anzeigen(geladen);
  const symbol = anzeige.host.querySelector('[data-anzeigeanhang]')!;
  expect(symbol).not.toBeNull();
  expect(anzeige.host.textContent).toBe('😀 Wortⓘ danach');
  await act(async () => symbol.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  expect(bearbeiten).toHaveBeenCalledExactlyOnceWith('n1', geladen[0]);
  // Gestalt nach bestätigter Bearbeitung im Kommentarfenster (Desktop-Ablauf:
  // desktop/components/hilfsfenster/kommentar/kommentarTextstelle.integration.test.tsx).
  const gespeichert = geladen[0];
  if (gespeichert?.typ !== 'kommentar') throw Error('Kommentar fehlt');
  await anzeigen([
    { ...gespeichert, geaendert: new Date().toISOString(), kommentarText: 'Nachher' },
  ]);
  expect(anzeige.host.querySelector('[data-anzeigeanhang]')).not.toBeNull();
  expect(anzeige.host.textContent).toBe('😀 Wortⓘ danach');
});

async function zeigeAbsaetze(absaetze: Parameters<typeof AbsatzListe>[0]['absaetze']) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const anzeige = neueWurzel();
  anzeige.host.setAttribute('data-xml-id', 'n1');
  await act(async () =>
    anzeige.root.render(
      <AbsatzListe absaetze={absaetze} schrift={14} satzNeuZeile={true} ausgangsXmlId="n1" />,
    ),
  );
  return anzeige;
}

it.each([undefined, '[2]', '[10]'])(
  'erhält gedruckte Labels über Parser, Darstellung, Auswahl, MarkierungsXML und Rückweg (Unterabsatz %s)',
  async (unterabsatz) => {
    const liste =
      '<satz zahl="1"><nummer zahl="1."><litera buchstabe="a)">Erster Text</litera></nummer><nummer zahl="1."><litera buchstabe="a)">Zweiter Text</litera></nummer></satz>';
    const inhalt =
      unterabsatz === undefined
        ? liste
        : Array.from(
            { length: 10 },
            (_, i) => `<unterabsatz zahl="[${i + 1}]">${liste}</unterabsatz>`,
          ).join('');
    const quellXML = `<gesetz version="1"><infos><normgeber>de-bund</normgeber><kurztitel>TestG</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)">${inhalt}</absatz></text></norm></inhalt></gesetz>`;
    aufbau.native.texte.set(aufbau.basis + 'gesetze/TestG_de-bund.xml', quellXML);
    const gesetz = parseGesetzesXML(quellXML)!;
    const element = gesetz.elemente[0]!;
    if (element.typ !== 'norm') throw Error('Norm fehlt');
    const anzeige = await zeigeAbsaetze(element.data.absaetze);
    if (unterabsatz) expect(anzeige.host.textContent).toContain('[10]');
    const blatt = [...anzeige.host.querySelectorAll('[data-leaf]')].find(
      (el) =>
        el.textContent === 'Zweiter Text' &&
        el.getAttribute('data-unterabsatz') === (unterabsatz ?? null),
    )!;
    expect(blatt, anzeige.host.innerHTML).toBeDefined();
    aufbau.waehleTextImBlatt(blatt, 'Text');
    const auswahl = ermittleAuswahl(window.getSelection());
    if ('fehler' in auswahl) throw Error(auswahl.fehler);
    expect(auswahl.textstelle.pfad).toEqual(
      normtextPfad({
        absatz: '(1)',
        ...(unterabsatz ? { unterabsatz } : {}),
        satz: 1,
        eintraege: [
          { ebene: 'nummer', bezeichnung: '1.', wiederholung: 1 },
          { ebene: 'litera', bezeichnung: 'a)' },
        ],
      }),
    );
    expect(
      (
        await hinzufuegenMarkierung(
          gesetz,
          markierungsEintrag({
            typ: 'unterstreichung',
            ausgangsstelle: normAusgangsstelle('§ 1'),

            bezug: {
              typ: 'bezugstext' as const,
              textstelle: auswahl.textstelle,
              bezugstext: auswahl.bezugstext,
            },
          }),
        )
      ).erfolgreich,
    ).toBe(true);
    const xml = [...aufbau.native.texte.entries()].find(([pfad]) =>
      pfad.startsWith(aufbau.basis + 'markierungen/'),
    )![1];
    expect(xml).toContain('<absatz>(1)</absatz>');
    expect(xml).toContain('<nummer wiederholung="1">1.</nummer>');
    expect(xml).toContain('<litera>a)</litera>');
    if (unterabsatz) expect(xml).toContain(`<unterabsatz>${unterabsatz}</unterabsatz>`);
    const [gelesen] = await ladeMarkierungen(gesetz);
    expect(gelesen!.bezug.textstelle).toEqual(auswahl.textstelle);
    expect(textAnTextpfad(element.data, gelesen!.bezug.textstelle!)).toBe('Text');
  },
);

it('erhält zwei gleich bezeichnete Absätze und unveränderte Unterabsatzadressen über DOM und XML', async () => {
  const quellXML =
    '<gesetz><infos><normgeber>de-bund</normgeber><kurztitel>TestG</kurztitel></infos><inhalt><norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)"><unterabsatz zahl="[2]">Alpha</unterabsatz></absatz><absatz zahl="(1)"><unterabsatz zahl="[2]">Beta</unterabsatz></absatz></text></norm></inhalt></gesetz>';
  aufbau.native.texte.set(aufbau.basis + 'gesetze/TestG_de-bund.xml', quellXML);
  const gesetz = parseGesetzesXML(quellXML);
  if (!gesetz) throw Error('Gesetz fehlt');
  const element = gesetz.elemente[0];
  if (!element) throw Error('Element fehlt');
  if (element.typ !== 'norm') throw Error('Norm fehlt');
  const anzeige = await zeigeAbsaetze(element.data.absaetze);
  for (const [index, text] of ['Alpha', 'Beta'].entries()) {
    const blatt = [...anzeige.host.querySelectorAll('[data-leaf]')].find(
      (el) => el.textContent === text,
    );
    if (!blatt) throw Error('Blatt fehlt');
    window.getSelection()?.removeAllRanges();
    aufbau.waehleTextImBlatt(blatt, text);
    const auswahl = ermittleAuswahl(window.getSelection());
    if ('fehler' in auswahl) throw Error(auswahl.fehler);
    expect(auswahl.textstelle.pfad).toEqual(
      normtextPfad({
        absatz: '(1)',
        ...(index ? { absatzWiederholung: index } : {}),
        unterabsatz: '[2]',
      }),
    );
    expect(
      (
        await hinzufuegenMarkierung(
          gesetz,
          markierungsEintrag({
            typ: 'unterstreichung',
            ausgangsstelle: normAusgangsstelle('§ 1'),
            bezug: { typ: 'bezugstext' as const, textstelle: auswahl.textstelle, bezugstext: text },
          }),
        )
      ).erfolgreich,
    ).toBe(true);
  }
  const datei = [...aufbau.native.texte.entries()].find(([pfad]) =>
    pfad.startsWith(aufbau.basis + 'markierungen/'),
  );
  if (!datei) throw Error('Markierungsdatei fehlt');
  const xml = datei[1];
  expect(xml).toContain('<absatz wiederholung="1">(1)</absatz>');
  const textstellen = (await ladeMarkierungen(gesetz)).map((eintrag) => {
    if (!eintrag.bezug.textstelle) throw Error('Textbezug fehlt');
    return eintrag.bezug.textstelle;
  });
  expect(textstellen.map((textstelle) => textstelle.pfad.absatzWiederholung ?? 0)).toEqual([0, 1]);
  expect(textstellen.map((textstelle) => textstelle.pfad.unterabsatz)).toEqual(['[2]', '[2]']);
  expect(textstellen.map((textstelle) => textAnTextpfad(element.data, textstelle))).toEqual([
    'Alpha',
    'Beta',
  ]);
});
