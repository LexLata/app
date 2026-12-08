// @vitest-environment jsdom
// kommentarTextstelle.integration.test.tsx
// Ein gespeicherter Kommentar mit UTF-16-Textstelle läuft über das Kommentarfenster,
// die bestätigte Bearbeitung und Undo/Redo bis zum Konfliktabgleich. Auswahl, XML und
// Anzeige derselben Textstelle prüft
// components/gesetzestextansicht/baum/textstelleZusammenspiel.integration.test.tsx.
import * as aufbau from '@/test/markierungen/markierungsZusammenspielTestAufbau';
import { holeTabGesetzFuerTest } from '@/test/tabs/tabBestandFuerTest';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { ladeHilfsfensterWurzel } from '@/desktop/components/hilfsfenster/hilfsfensterWurzel';
import { useVerweismarkierungUndKommentarHilfsfenster } from '@/desktop/hooks/markierungen/useVerweismarkierungUndKommentarHilfsfenster';
import { ladeAlleGesetze } from '@/test/tabs/gesetzSpeicherTestzugang';
import {
  hinzufuegenMarkierung,
  fuehreRueckgaengigAus,
  fuehreWiederholenAus,
  ladeMarkierungen,
  type MarkierungsAktion,
} from '@/lib/markierungen/eintrag/eintrag.index';
import { pruefeAlleMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { registriereMarkierungsHistorienEmpfang } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { type MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import { markierungsEinzelzugriffFuerTest } from '@/test/markierungen/markierungsEinzelzugriffFuerTest';

const neueWurzel = aufbau.zusammenspielTestfenster();

it('erhält die gespeicherte UTF-16-Textstelle über Kommentarfenster, bestätigte Bearbeitung und Undo/Redo bis zum Konfliktabgleich', async () => {
  aufbau.native.texte.set(
    aufbau.basis + 'gesetze/TestG_de-bund.xml',
    `<gesetz version="1"><infos><kurztitel>TestG</kurztitel><normgeber>de-bund</normgeber><langtitel>Testgesetz</langtitel></infos><inhalt>
    <norm id="n1"><bezeichnung>§ 1</bezeichnung><text><absatz zahl="(1)"><satz zahl="1"><nummer zahl="1."><litera buchstabe="a)">😀 Wort danach</litera></nummer></satz></absatz></text></norm>
    </inhalt></gesetz>`,
  );
  const [gesetz] = await ladeAlleGesetze();
  if (!gesetz) throw Error('Gesetz fehlt');
  const textstelle = structuredClone(aufbau.beispielTextstelle);
  const handler = useVerweismarkierungUndKommentarHilfsfenster({
    ladeGesetz: markierungsEinzelzugriffFuerTest,
    holeTabGesetz: holeTabGesetzFuerTest,
    tabsRef: { current: [] },
    aktiverTabIdRef: { current: null },
    einklappZustandRef: { current: {} },
    markierungenDeaktiviertRef: { current: false },
  });
  const original: MarkierungsEintrag = markierungsEintrag({
    typ: 'kommentar',
    ausgangsstelle: normAusgangsstelle('§ 1'),
    kommentarText: 'Vorher',
    bezug: { typ: 'bezugstext' as const, textstelle, bezugstext: 'Wort' },
  });
  expect((await hinzufuegenMarkierung(gesetz, original)).erfolgreich).toBe(true);
  const geladen = await ladeMarkierungen(gesetz);
  await act(async () => {
    void handler.handleKommentarBearbeiten(gesetz, geladen[0]!);
    await vi.waitFor(() => expect(aufbau.native.kontexte.size).toBe(1));
  });
  const [label, payload] = [...aufbau.native.kontexte.entries()][0]!;
  expect(JSON.parse(payload).bearbeiten.textbezug).toEqual({ textstelle, bezugstext: 'Wort' });
  expect(aufbau.native.invoke).toHaveBeenCalledWith(
    'kommentar_fenster_oeffnen',
    expect.objectContaining({ label }),
  );
  const aktionen: MarkierungsAktion[] = [];
  const abmelden = await registriereMarkierungsHistorienEmpfang((aktion) => aktionen.push(aktion));
  try {
    aufbau.native.label = label;
    const KommentarFenster = await ladeHilfsfensterWurzel(label);
    if (!KommentarFenster) throw Error('Kommentarfenster fehlt');
    const hilfe = neueWurzel();
    await act(async () => hilfe.root.render(<KommentarFenster />));
    expect(hilfe.host.querySelector('textarea')).not.toBeNull();
    const feld = hilfe.host.querySelector('textarea')!;
    expect(feld.value).toBe('Vorher');
    expect(hilfe.host.textContent).toContain('Wort');
    expect(hilfe.host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(
      true,
    );
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        feld,
        'Nachher',
      );
      feld.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const fertig = [...hilfe.host.querySelectorAll('button')].find(
      (button) => button.textContent === 'Speichern',
    )!;
    await act(async () => {
      fertig.click();
      await vi.waitFor(() => expect(aufbau.native.schliessen).toHaveBeenCalledOnce());
    });
    expect(aktionen).toHaveLength(1);
    expect(aktionen[0]).not.toHaveProperty('staende');
    expect(aktionen[0]).toMatchObject({
      vorher: { erstellt: geladen[0]?.erstellt },
      nachher: { erstellt: geladen[0]?.erstellt, geaendert: expect.any(String) },
    });
    expect(aktionen[0]).toMatchObject({
      art: 'kommentarBearbeiten',
      vorher: { textstelle, bezugstext: 'Wort' },
      nachher: {
        textstelle,
        bezugstext: 'Wort',
        kommentarText: 'Nachher',
      },
    });
    aufbau.native.label = 'main';
    const nachher = await ladeMarkierungen(gesetz);
    expect(nachher).toEqual([
      { ...geladen[0], geaendert: expect.any(String), kommentarText: 'Nachher' },
    ]);
    const [aktion] = aktionen;
    if (!aktion) throw Error('Historienaktion fehlt');
    await fuehreRueckgaengigAus(aktion);
    expect(await ladeMarkierungen(gesetz)).toEqual(geladen);
    await fuehreWiederholenAus(aktion);
    expect(await ladeMarkierungen(gesetz)).toEqual(nachher);
    await pruefeAlleMarkierungen();
    const konfliktpfad = aufbau.basis + 'markierungskonflikte.xml';
    const konfliktanzahl = () =>
      new DOMParser()
        .parseFromString(aufbau.native.texte.get(konfliktpfad)!, 'application/xml')
        .querySelectorAll('unterstreichung, hervorhebung, kommentar, verweismarkierung').length;
    expect(konfliktanzahl()).toBe(0);
    const gesetzpfad = aufbau.basis + 'gesetze/TestG_de-bund.xml';
    aufbau.native.texte.set(
      gesetzpfad,
      aufbau.native.texte.get(gesetzpfad)!.replace('😀 Wort danach', '😀 Neu! danach'),
    );
    await pruefeAlleMarkierungen();
    expect(konfliktanzahl()).toBe(1);
  } finally {
    abmelden();
  }
});
