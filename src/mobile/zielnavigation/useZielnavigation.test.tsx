// @vitest-environment jsdom
import { kleinesGesetz } from '@/test/gesetz/gesetzFabriken';
import { act } from 'react';
import { assert, expect, it, vi } from 'vitest';
import { leseBannerStand } from '@/lib/banner/banner.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { GesetzLeseErgebnis } from '@/lib/persistenz/gesetz/gesetz.index';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useZielnavigation } from './useZielnavigation';

const dom = domTestWurzel();

it('teilt laufende Öffnungen mit derselben Ziel- und Ausgangsreferenz und unterscheidet den Suchkontext', async () => {
  const lesen = ausstehendesPromise<GesetzLeseErgebnis>();
  const ladeGesetz = vi.fn<GesetzLader>().mockReturnValue(lesen.promise);
  let oeffne!: ReturnType<typeof useZielnavigation>['oeffne'];

  function Ansicht() {
    ({ oeffne } = useZielnavigation(ladeGesetz, async () => true, {
      liesAktivesElement: () => undefined,
      sprung: () => {},
      entferneGesetze: () => {},
      meldeFallback: () => {},
    }));
    return null;
  }

  await act(async () => dom.root.render(<Ansicht />));
  const bgb = { kurztitel: 'BGB', normgeber: 'de-bund' };
  const gg = { kurztitel: 'GG', normgeber: 'de-bund' };
  const ziel = {
    gesetzesreferenz: bgb,
    bezeichnung: '§ 433',
    ausgangsVerlaufEintrag: { gesetzesreferenz: gg, xmlId: 'art1' },
  };
  const suche = {
    anfrage: {
      suchtext: '433 bgb',
      artikelNummer: null,
      normNummer: '433',
      erwaegungsgrundNummer: null,
      gesetzQuery: 'bgb',
    },
    abrufkennung: 'bgb',
  };

  await act(async () => {
    const ersteOeffnung = oeffne(ziel, { besitzer: 1, suche });
    const geladeneReferenz = { ...bgb, kurztitel: 'bgb', elemente: [{ text: 'Gesetzestext' }] };
    const geladeneAusgangsreferenz = { ...gg, elemente: [{ text: 'Anderer Gesetzestext' }] };
    const wiederholt = oeffne(
      {
        ...ziel,
        gesetzesreferenz: geladeneReferenz,
        ausgangsVerlaufEintrag: {
          ...ziel.ausgangsVerlaufEintrag,
          gesetzesreferenz: geladeneAusgangsreferenz,
        },
      },
      { besitzer: 1, suche },
    );
    expect(wiederholt.fertig).toBe(ersteOeffnung.fertig);
    expect(ladeGesetz).toHaveBeenCalledTimes(1);

    const andererKontext = oeffne(ziel, {
      besitzer: 1,
      suche: { ...suche, abrufkennung: 'bgb-alt' },
    });
    expect(andererKontext.fertig).not.toBe(ersteOeffnung.fertig);
    expect(ladeGesetz).toHaveBeenCalledTimes(2);
    andererKontext.abbrechen();
    lesen.resolve({ status: 'nicht-lesbar', befunde: [] });
  });
});

it('bricht auch eine Banner-Wiederholung über den ursprünglichen gezielten Abbruch ab', async () => {
  const wiederversuch = ausstehendesPromise<GesetzLeseErgebnis>();
  const nichtLesbar: GesetzLeseErgebnis = { status: 'nicht-lesbar', befunde: [] };
  const ladeGesetz = vi
    .fn<GesetzLader>()
    .mockResolvedValueOnce(nichtLesbar)
    .mockReturnValueOnce(wiederversuch.promise);
  const melden = vi.fn();
  const alleSchliessen = vi.fn(async () => true);
  let abbrechen: (() => void) | undefined;

  function Ansicht() {
    const navigation = useZielnavigation(ladeGesetz, alleSchliessen, {
      liesAktivesElement: () => undefined,
      sprung: () => {},
      entferneGesetze: () => {},
      meldeFallback: () => {},
    });
    return (
      <button
        onClick={() => {
          const oeffnung = navigation.oeffne(
            {
              gesetzesreferenz: { kurztitel: 'BGB', normgeber: 'de-bund' },
            },
            { melden },
          );
          abbrechen = oeffnung.abbrechen;
        }}
      >
        Öffnen
      </button>
    );
  }

  await act(async () => dom.root.render(<Ansicht />));
  await act(async () => dom.host.querySelector('button')?.click());
  expect(melden.mock.calls).toEqual([[false, 'nicht-lesbar']]);
  const wiederholen = leseBannerStand().find(
    (banner) => banner.aktion?.label === 'Erneut versuchen',
  )?.aktion;
  assert(wiederholen);
  await act(async () => wiederholen.onClick());
  expect(ladeGesetz).toHaveBeenCalledTimes(2);

  assert(abbrechen);
  await act(async () => abbrechen?.());
  await act(async () => wiederversuch.resolve(nichtLesbar));
  expect(melden.mock.calls).toEqual([
    [false, 'nicht-lesbar'],
    [false, 'abgebrochen'],
  ]);
  expect(leseBannerStand().some((banner) => banner.aktion?.label === 'Erneut versuchen')).toBe(
    false,
  );
  expect(alleSchliessen).not.toHaveBeenCalled();
});

it.each(['Zielgesetz', 'Ausgangsgesetz'])(
  'verwirft nach bestätigter Löschung des %s eine verspätete Navigation',
  async (fall) => {
    const lesen = ausstehendesPromise<GesetzLeseErgebnis>();
    const ladeGesetz = vi.fn<GesetzLader>().mockReturnValue(lesen.promise);
    const alleSchliessen = vi.fn(async () => true);
    const sprung = vi.fn();
    const entferneGesetze = vi.fn();
    const melden = vi.fn();
    let navigation: ReturnType<typeof useZielnavigation> | undefined;
    function Ansicht() {
      navigation = useZielnavigation(ladeGesetz, alleSchliessen, {
        liesAktivesElement: () => undefined,
        sprung,
        entferneGesetze,
        meldeFallback: () => {},
      });
      return null;
    }
    await act(async () => dom.root.render(<Ansicht />));
    const bgb = { kurztitel: 'BGB', normgeber: 'de-bund' };
    const ausgang = { kurztitel: 'GG', normgeber: 'de-bund' };
    const geloescht = fall === 'Zielgesetz' ? bgb : ausgang;
    assert(navigation);
    const ansicht = navigation;
    await act(async () => {
      const oeffnung = ansicht.oeffne(
        {
          gesetzesreferenz: bgb,
          ausgangsVerlaufEintrag: { gesetzesreferenz: ausgang, xmlId: 'art1' },
        },
        { melden },
      );
      ansicht.bestaetigeLoeschung(geloescht);
      lesen.resolve({ status: 'geladen', gesetz: kleinesGesetz(), befunde: [] });
      await oeffnung.fertig;
    });
    expect(melden).toHaveBeenCalledExactlyOnceWith(false, 'abgebrochen');
    expect(entferneGesetze).toHaveBeenCalledWith([geloescht]);
    expect(sprung).not.toHaveBeenCalled();
    expect(alleSchliessen).not.toHaveBeenCalled();
    expect(navigation.hauptansicht.art).toBe('oeffnen');
  },
);

it('übernimmt nach unveränderter Prüfung die neue Prüfzeit ohne neuen Lesekontext oder Verlauf', async () => {
  const alt = { ...kleinesGesetz(), verarbeitungszeit: new Date('2026-01-02T00:00:00Z') };
  const ladeGesetz = vi.fn<GesetzLader>().mockResolvedValue({
    status: 'geladen',
    gesetz: alt,
    befunde: [],
  });
  const sprung = vi.fn();
  let navigation!: ReturnType<typeof useZielnavigation>;

  function Ansicht() {
    navigation = useZielnavigation(ladeGesetz, async (wechsleZiel) => wechsleZiel(), {
      liesAktivesElement: () => undefined,
      sprung,
      entferneGesetze: () => {},
      meldeFallback: () => {},
    });
    return null;
  }

  await act(async () => dom.root.render(<Ansicht />));
  await act(async () => {
    await navigation.oeffne({
      gesetzesreferenz: { kurztitel: alt.kurztitel, normgeber: alt.normgeber },
      nurInstalliert: true,
    }).fertig;
  });
  const vorher = navigation.hauptansicht;
  assert(vorher.art === 'textansicht');
  const verarbeitungszeit = new Date('2026-09-10T00:00:00Z');
  const frisch = { ...alt, verarbeitungszeit, elemente: [...alt.elemente] };
  await act(async () => navigation.aktualisierePruefzeitpunkt([frisch]));

  const nachher = navigation.hauptansicht;
  assert(nachher.art === 'textansicht');
  expect(nachher.gesetz.verarbeitungszeit).toEqual(verarbeitungszeit);
  expect(nachher.gesetz.elemente).toBe(vorher.gesetz.elemente);
  expect(nachher.zielKennung).toBe(vorher.zielKennung);
  expect(nachher.reloadVersion).toBe(vorher.reloadVersion);
  expect(sprung).toHaveBeenCalledOnce();
  expect(ladeGesetz).toHaveBeenCalledOnce();
});
