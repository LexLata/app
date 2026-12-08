// Gesetzestextansicht.weitergabe.test.tsx
// Produktionsanschluss des lokalen Darstellungsmodells an die Steuerung.
import { normaleNorm, gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { Gesetzestextansicht } from '@/components/gesetzestextansicht/Gesetzestextansicht';
import {
  GESETZ_TEXT_SCREEN_TESTPROPS,
  textpraeferenzen,
} from '@/test/mobile/gesetzTextScreenTestprops';
import { GesetzTextScreen } from '@/mobile/screens/GesetzTextScreen';
import type { AnsichtssteuerungOptionen } from '@/components/gesetzestextansicht/ansichtssteuerung/Ansichtssteuerung.types';
import { berechneTitelEinzug } from '@/components/gesetzestextansicht/Gesetzestextansicht.layout';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import type { Plattformart } from '@/lib/plattform/plattformart';
import type { ReactElement } from 'react';
import {
  erstelleItemKeyFunktion,
  ermittleHoehenIdentitaet,
  type HoehenKontext,
} from './virtualizer';
import type { DarstellungsElement } from '@/lib/domain/gesetz/gesetzTypes';
import { UI_SCHRIFT_FALLBACK } from '@/lib/stil/gesetzTextDarstellung';

const ermittleItemKey = (el: DarstellungsElement, kontext: HoehenKontext, schrift: number) =>
  erstelleItemKeyFunktion(
    [el],
    kontext.eingeklappteUeberschriften,
    kontext.eingeklappteNormen,
    ermittleHoehenIdentitaet(kontext, schrift),
  )(0);

const erfasst = vi.hoisted(() => [] as AnsichtssteuerungOptionen[]);
vi.mock(
  '@/components/gesetzestextansicht/ansichtssteuerung/ansichtssteuerung.index',
  async (importOriginal) => {
    const echt =
      await importOriginal<
        typeof import('@/components/gesetzestextansicht/ansichtssteuerung/ansichtssteuerung.index')
      >();
    return {
      ...echt,
      useAnsichtssteuerung(optionen: AnsichtssteuerungOptionen) {
        erfasst.push(optionen);
        return echt.useAnsichtssteuerung(optionen);
      },
    };
  },
);
beforeEach(() => {
  erfasst.length = 0;
});
const gesetz = gesetzDarstellung({
  kurztitel: 'G',
  langtitel: 'Gesetz',
  hatGliederungsartikel: false,
  elemente: [],
});

it('zwei Hauptansichten reichen tatsächliche Werte und gemeinsame CSS-/Canvasfamilie getrennt weiter', () => {
  const html = renderToStaticMarkup(
    <>
      <Gesetzestextansicht
        gesetz={gesetz}
        darstellung={{
          schriftgroesse: 22,
          schriftart: 'serif',
          zeilenabstand: 1.8,
          randInline: 88,
          blocksatz: false,
          silbentrennungAktiviert: false,
          satzNeuZeile: false,
          strukturKontextLeisteGroesse: 0.7,
        }}
      />
      <Gesetzestextansicht
        gesetz={{ ...gesetz, sprache: 'zz' }}
        darstellung={{
          schriftgroesse: 14,
          schriftart: 'sans',
          zeilenabstand: 1.2,
          randInline: 24,
          blocksatz: true,
          strukturKontextLeisteGroesse: 1,
        }}
        minimalistischerModus
      />
    </>,
  );
  expect(erfasst[0]).toMatchObject({
    schriftgroesse: 22,
    randInline: 88,
    zeilenabstand: 1.8,
    textAlign: 'left',
    hyphens: 'none',
    lang: 'de',
    satzNeuZeile: false,
    inhaltEinzug: berechneTitelEinzug(true, 22),
    strukturKontextLeisteGroesse: 0.7,
  });
  expect(erfasst[1]).toMatchObject({
    schriftgroesse: 14,
    randInline: 24,
    zeilenabstand: 1.2,
    textAlign: 'justify',
    hyphens: 'none',
    lang: 'zz',
    satzNeuZeile: true,
    inhaltEinzug: 9,
    strukturKontextLeisteGroesse: 1,
  });
  for (const einstellung of erfasst) {
    expect(html).toContain(
      `font-family:${einstellung.messung.schriftFamilie.replaceAll("'", '&#x27;')}`,
    );
    expect(html).toContain(
      `--text-align:${einstellung.textAlign};--hyphens:${einstellung.hyphens}`,
    );
  }
});

it('Mobile-Hülle wendet jede gemeinsame Textpräferenz an, ohne eigene Defaults', () => {
  renderToStaticMarkup(
    <GesetzTextScreen
      gesetz={{ ...gesetz, sprache: 'en' }}
      seitenleistenGroesse={36}
      seitenleisteLinks={false}
      {...GESETZ_TEXT_SCREEN_TESTPROPS}
      textDarstellung={textpraeferenzen({
        schriftgroesse: 19,
        schriftart: 'serif',
        zeilenabstand: 1.6,
        satzNeuZeile: false,
        blocksatz: false,
        silbentrennung: true,
        randbreite: 'breit',
        strukturKontextLeisteGroesse: 'gross',
        lesbareZeilenlaenge: true,
        lesbareZeilenlaengeBreite: 'breit',
      })}
    />,
  );
  expect(erfasst[0]).toMatchObject({
    schriftgroesse: 19,
    randInline: 32,
    zeilenabstand: 1.6,
    textAlign: 'left',
    hyphens: 'auto',
    lang: 'en',
    satzNeuZeile: false,
    strukturKontextLeisteGroesse: 1,
    lesbareZeilenlaenge: true,
    maxTextSpalteBreite: 750,
  });
  expect(erfasst[0]?.messung.schriftFamilie).toBe("'Source Serif 4', serif");
});

it('Mobile-Hülle: Silbentrennung je Sprache, schmale Breitenstufe und abgeschaltete Zeilenlänge', () => {
  for (const [sprache, silbentrennung, hyphens] of [
    ['de', true, 'auto'],
    ['zz', true, 'none'],
    ['de', false, 'none'],
  ] as const) {
    renderToStaticMarkup(
      <GesetzTextScreen
        gesetz={{ ...gesetz, sprache }}
        seitenleistenGroesse={36}
        seitenleisteLinks={false}
        {...GESETZ_TEXT_SCREEN_TESTPROPS}
        textDarstellung={textpraeferenzen({
          silbentrennung,
          randbreite: 'schmal',
          strukturKontextLeisteGroesse: 'klein',
          lesbareZeilenlaenge: false,
          lesbareZeilenlaengeBreite: 'schmal',
        })}
      />,
    );
    expect(erfasst.at(-1)).toMatchObject({
      schriftgroesse: 13,
      randInline: 8,
      hyphens,
      lang: sprache,
      strukturKontextLeisteGroesse: 0.7,
      lesbareZeilenlaenge: false,
      maxTextSpalteBreite: 500,
    });
    expect(erfasst.at(-1)?.messung.schriftFamilie).toBe(UI_SCHRIFT_FALLBACK);
  }
});

it('berücksichtigt den unterschiedlichen Einzug beider Modi im Höhenkey', () => {
  const key = (minimalistischerModus: boolean) => {
    renderToStaticMarkup(
      <Gesetzestextansicht gesetz={gesetz} minimalistischerModus={minimalistischerModus} />,
    );
    const o = erfasst.at(-1)!;
    return ermittleItemKey(
      { typ: 'norm', data: normaleNorm({ id: 'n', xmlId: 'n', bezeichnung: '§ 1', absaetze: [] }) },
      {
        messung: o.messung,
        eingeklappteNormen: new Set(),
        eingeklappteUeberschriften: new Set(),
        unterArtikelIds: new Set(),
        zeilenabstand: o.zeilenabstand!,
        textSpalteBreite: 720,
        inhaltEinzug: o.inhaltEinzug,
        satzNeuZeile: o.satzNeuZeile,
        textAlign: o.textAlign,
        hyphens: o.hyphens,
        lang: o.lang,
      },
      o.schriftgroesse!,
    );
  };
  expect(key(true)).not.toBe(key(false));
});

it('reicht die Aktivierungsmeldung unverändert an die Ansichtssteuerung weiter', () => {
  const onAktivierung = vi.fn();
  renderToStaticMarkup(<Gesetzestextansicht gesetz={gesetz} onAktivierung={onAktivierung} />);
  expect(erfasst[0]?.onAktivierung).toBe(onAktivierung);
});

function inPlattformart(plattformart: Plattformart, element: ReactElement) {
  return (
    <UiGroesseContext.Provider value={{ faktor: 1, plattformart }}>
      {element}
    </UiGroesseContext.Provider>
  );
}

it('reserviert auf Mobile unabhängig vom Minimalistischen Modus keine Chevron-Spalte', () => {
  for (const minimalistischerModus of [false, true]) {
    renderToStaticMarkup(
      inPlattformart(
        'mobile',
        <Gesetzestextansicht
          gesetz={gesetz}
          darstellung={{ schriftgroesse: 19 }}
          minimalistischerModus={minimalistischerModus}
        />,
      ),
    );
    expect(erfasst.at(-1)?.inhaltEinzug).toBe(berechneTitelEinzug(false, 19));
  }
  renderToStaticMarkup(
    inPlattformart(
      'mobile',
      <GesetzTextScreen
        gesetz={gesetz}
        seitenleistenGroesse={44}
        seitenleisteLinks={false}
        {...GESETZ_TEXT_SCREEN_TESTPROPS}
        textDarstellung={textpraeferenzen({ schriftgroesse: 19, randbreite: 'breit' })}
      />,
    ),
  );
  expect(erfasst.at(-1)).toMatchObject({ inhaltEinzug: 10, randInline: 32 });
});

it('Desktop leitet die Chevron-Spalte weiterhin aus dem Minimalistischen Modus ab', () => {
  for (const [minimalistischerModus, einzug] of [
    [false, 22],
    [true, 10],
  ] as const) {
    renderToStaticMarkup(
      inPlattformart(
        'desktop',
        <Gesetzestextansicht
          gesetz={gesetz}
          darstellung={{ schriftgroesse: 19 }}
          minimalistischerModus={minimalistischerModus}
        />,
      ),
    );
    expect(erfasst.at(-1)?.inhaltEinzug).toBe(einzug);
  }
});
