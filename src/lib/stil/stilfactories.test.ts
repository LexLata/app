// stilfactories.test.ts
// Prüft die plattformgerechten Stilfactories (Text, Icons, Abstände, Padding,
// Mindestbedienfläche) für beide Plattformarten und alle UI-Größen.
import { describe, expect, it } from 'vitest';
import {
  erzeugeIconGroessen,
  erzeugeTextRollen,
  iconGroessen,
  iconGroesseSkaliert,
  textRollen,
} from './textRollen';
import { erzeugeAbstandRollen } from './abstandRollen';
import {
  overlayAussenPadding,
  overlayAussenRoh,
  overlayKopfPadding,
  zeilePadding,
} from './paddingRollen';

const FAKTOREN = [0.9, 1, 1.15];

// Größentabelle aus dem Plan (Rohwerte bei UI-Größe Normal).
const TEXT_ROH = {
  desktop: {
    startbildschirmName: 22,
    mikrotext: 10,
    hinweistext: 11,
    standardtext: 13,
    eingabetext: 14,
    leererZustandText: 14,
    abschnittsUeberschrift: 15,
    overlayUeberschrift: 17,
  },
  mobile: {
    startbildschirmName: 22,
    mikrotext: 12,
    hinweistext: 13,
    standardtext: 15,
    eingabetext: 16,
    leererZustandText: 15,
    abschnittsUeberschrift: 15,
    overlayUeberschrift: 17,
  },
} as const;
const AUS_STANDARDTEXT = [
  'standardtextBetont',
  'fehlertext',
  'berichtGruppe',
  'reglerWert',
  'aktiverListeneintrag',
  'destruktiverAktionstext',
];
const ICON_ROH = {
  desktop: { klein: 11, standard: 16, iconButton: 18, status: 20 },
  mobile: { klein: 13, standard: 18, iconButton: 22, status: 24 },
} as const;

describe.each(['desktop', 'mobile'] as const)('Plattformart %s', (plattformart) => {
  it.each(FAKTOREN)('skaliert jede Textrolle bei Faktor %s einmal aus dem Rohwert', (faktor) => {
    const rollen = erzeugeTextRollen(faktor, plattformart);
    const roh = TEXT_ROH[plattformart];
    const groessen = Object.fromEntries(
      Object.entries(rollen).map(([rolle, stil]) => [rolle, stil.fontSize]),
    );
    expect(groessen).toEqual({
      ...Object.fromEntries(
        Object.entries(roh).map(([rolle, groesse]) => [rolle, Math.round(groesse * faktor)]),
      ),
      ...Object.fromEntries(
        AUS_STANDARDTEXT.map((rolle) => [rolle, Math.round(roh.standardtext * faktor)]),
      ),
      // Vereinbarte Ausnahme: mobiler eingabetext nie unter 16 px (iOS-Fokus-Zoom).
      ...(plattformart === 'mobile'
        ? { eingabetext: Math.max(16, Math.round(roh.eingabetext * faktor)) }
        : {}),
    });
    expect(Object.keys(rollen).sort()).toEqual([...Object.keys(roh), ...AUS_STANDARDTEXT].sort());
  });

  it('leitet die semantischen Rollen nur in ihrer Abweichung vom Standardtext ab', () => {
    const rollen = erzeugeTextRollen(1, plattformart);
    const { standardtext } = rollen;
    expect(rollen.standardtextBetont).toEqual({ ...standardtext, fontWeight: 600 });
    expect(rollen.fehlertext).toEqual({ ...standardtext, color: 'var(--akzent-warnung)' });
    expect(rollen.berichtGruppe).toEqual({ ...standardtext, paddingLeft: '1.5em' });
    expect(rollen.reglerWert).toEqual({ ...standardtext, color: 'var(--text-sekundaer)' });
    // Aktivrolle ohne Zusatzfettung/Fläche, destruktive Beschriftung in Warnfarbe.
    expect(rollen.aktiverListeneintrag).toEqual({ ...standardtext, color: 'var(--akzent)' });
    expect(rollen.destruktiverAktionstext).toEqual({
      ...standardtext,
      color: 'var(--akzent-warnung)',
    });
    expect(rollen.eingabetext).toEqual({
      ...standardtext,
      fontSize: TEXT_ROH[plattformart].eingabetext,
    });
  });

  it.each(FAKTOREN)('skaliert die bisherigen Iconrollen bei Faktor %s', (faktor) => {
    const erwartet = Object.fromEntries(
      Object.entries(ICON_ROH[plattformart]).map(([name, px]) => [name, Math.round(px * faktor)]),
    );
    expect(erzeugeIconGroessen(faktor, plattformart)).toMatchObject(erwartet);
  });

  it.each(FAKTOREN)('hält Overlay-Kopf und Zeile bei Faktor %s bündig', (faktor) => {
    const aussen = overlayAussenPadding(faktor, plattformart);
    expect(overlayKopfPadding(faktor, plattformart)).toBe(
      `${Math.round(14 * faktor)}px ${aussen}px`,
    );
    expect(zeilePadding(faktor, plattformart)).toBe(`${Math.round(10 * faktor)}px ${aussen}px`);
  });
});

describe('Desktop-Bestand', () => {
  it('enthält die statischen Rohrollen und Rohicons', () => {
    expect(textRollen).toEqual({
      startbildschirmName: {
        fontSize: 22,
        fontWeight: 500,
        color: 'var(--text-primaer)',
        lineHeight: 1.2,
      },
      overlayUeberschrift: {
        fontSize: 17,
        fontWeight: 600,
        color: 'var(--text-primaer)',
        lineHeight: 1.2,
      },
      standardtext: {
        fontSize: 13,
        fontWeight: 400,
        color: 'var(--text-primaer)',
        lineHeight: 1.4,
      },
      hinweistext: {
        fontSize: 11,
        fontWeight: 400,
        color: 'var(--text-sekundaer)',
        lineHeight: 1.4,
      },
      abschnittsUeberschrift: {
        fontSize: 15,
        fontWeight: 600,
        color: 'var(--text-primaer)',
        lineHeight: 1.2,
      },
      standardtextBetont: {
        fontSize: 13,
        fontWeight: 600,
        color: 'var(--text-primaer)',
        lineHeight: 1.4,
      },
      fehlertext: {
        fontSize: 13,
        fontWeight: 400,
        color: 'var(--akzent-warnung)',
        lineHeight: 1.4,
      },
      berichtGruppe: {
        fontSize: 13,
        fontWeight: 400,
        color: 'var(--text-primaer)',
        lineHeight: 1.4,
        paddingLeft: '1.5em',
      },
      aktiverListeneintrag: {
        fontSize: 13,
        fontWeight: 400,
        color: 'var(--akzent)',
        lineHeight: 1.4,
      },
      destruktiverAktionstext: {
        fontSize: 13,
        fontWeight: 400,
        color: 'var(--akzent-warnung)',
        lineHeight: 1.4,
      },
      mikrotext: { fontSize: 10, fontWeight: 500, color: 'var(--text-sekundaer)', lineHeight: 1.2 },
      leererZustandText: {
        fontSize: 14,
        fontWeight: 400,
        color: 'var(--text-sekundaer)',
        lineHeight: 1.4,
      },
      reglerWert: {
        fontSize: 13,
        fontWeight: 400,
        color: 'var(--text-sekundaer)',
        lineHeight: 1.4,
      },
      eingabetext: { fontSize: 14, fontWeight: 400, color: 'var(--text-primaer)', lineHeight: 1.4 },
    });
    expect(erzeugeTextRollen(1, 'desktop')).toEqual(textRollen);
    expect(iconGroessen).toMatchObject(ICON_ROH.desktop);
  });

  it('verwendet für Desktop weiterhin den 20er und für Mobile den 16er Außenrand', () => {
    expect(overlayAussenRoh('desktop')).toBe(20);
    expect(overlayAussenRoh('mobile')).toBe(16);
    expect(overlayAussenPadding(1.15)).toBe(23);
    expect(zeilePadding(1.15)).toBe('12px 23px');
    expect(overlayKopfPadding(0.9)).toBe('13px 18px');
    expect(overlayKopfPadding(1.15, 'mobile')).toBe('16px 18px');
  });

  it('rundet relative Icongrößen nur einmal aus dem Rohwert', () => {
    // 13 × 0,5 × 1,15 = 7,48 → 7; über den bereits skalierten Wert 15 wären es 7,5 → 8.
    expect(iconGroesseSkaliert(ICON_ROH.mobile.klein, 0.5 * 1.15)).toBe(7);
    expect(Math.round(erzeugeIconGroessen(1.15, 'mobile').klein * 0.5)).toBe(8);
  });
});

describe('gemeinsame Rollen', () => {
  it.each([
    [0.9, { sehrKompakt: 4, kompakt: 5, standard: 7, gross: 11, abschnitt: 22 }],
    [1, { sehrKompakt: 4, kompakt: 6, standard: 8, gross: 12, abschnitt: 24 }],
    [1.15, { sehrKompakt: 5, kompakt: 7, standard: 9, gross: 14, abschnitt: 28 }],
  ])('liefert die Abstandsrollen bei Faktor %s', (faktor, erwartet) => {
    expect(erzeugeAbstandRollen(faktor)).toEqual(erwartet);
  });
});
