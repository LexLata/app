// Charakterisiert die Übersichtszeilen aus der reinen Vorschau gegenüber dem
// bisherigen vollständigen Anzeigeeintrag (Vorschau + Detailangaben).
import { describe, expect, it } from 'vitest';
import {
  baueKonfliktDetail,
  baueKonfliktVorschau,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import type { GesetzDarstellung, NormDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzDarstellung, gesetzesreferenz, normDarstellung } from '@/test/gesetz/gesetzFabriken';
import { bereichPfad, normtextPfad } from '@/test/gesetz/textpfadFabrik';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import {
  erwaegungsgrundAusgangsstelle,
  normAusgangsstelle,
  ueberschriftAusgangsstelle,
} from '@/test/markierungen/ausgangsstelleFabrik';
import { zielnormTestdaten } from '@/test/markierungen/verweiszielFabrik';
import { zeilenVonEintrag } from './MarkierungskonfliktFenster.helpers';

let id = 0;
const norm = (xmlId: string, bezeichnung: string, werte: Partial<NormDarstellung> = {}) =>
  normDarstellung({ id: `n${++id}`, xmlId, bezeichnung, absaetze: [], ...werte });
const gesetz = (
  kurztitel: string,
  elemente: GesetzDarstellung['elemente'] = [],
  normgeber = 'de-bund',
): GesetzDarstellung => gesetzDarstellung({ kurztitel, langtitel: kurztitel, normgeber, elemente });
const normen = (...n: NormDarstellung[]) => n.map((data) => ({ typ: 'norm' as const, data }));
const ueberschrift = (titel?: string) => ({
  typ: 'ueberschrift' as const,
  data: {
    id: `u${++id}`,
    xmlId: `u${id}`,
    gliederungskennzahl: '010',
    bezeichnung: 'Erster Teil',
    titel,
    ebene: 1,
  },
});

type GespeicherterEintrag = Parameters<typeof baueKonfliktVorschau>[0];
/** Gespeicherte Konfliktarten; Zielnormbezeichnungen ermittelt die Vorschau hier noch live. */
type GespeicherterKonflikt = {
  eigenerKonflikt?: GespeicherterEintrag['eigenerKonflikt'];
  zielKonflikte?: Omit<GespeicherterEintrag['zielKonflikte'][number], 'bezeichnungen'>[];
};

/** Vorschauzeilen, vollständige Zeilen (Vorschau + Detail) und Detail eines Falls. */
function fall(
  live: MarkierungsEintrag,
  konflikt: GespeicherterKonflikt,
  ausgang: GesetzDarstellung | undefined,
  alle: GesetzDarstellung[],
) {
  const e: GespeicherterEintrag = {
    eigenerKonflikt: konflikt.eigenerKonflikt,
    zielKonflikte: (konflikt.zielKonflikte ?? []).map((z) => ({ ...z, bezeichnungen: [] })),
    ausgangsstelle: live.ausgangsstelle,
    markierungstyp: live.typ,
    schluessel: 'm',
  };
  const vorschau = baueKonfliktVorschau(e, live, ausgang, alle);
  const detail = baueKonfliktDetail(live, ausgang);
  return {
    vorschau,
    detail,
    zeilen: zeilenVonEintrag(vorschau),
    vollZeilen: zeilenVonEintrag({ ...vorschau, ...detail }),
  };
}
const kurz = (z: ReturnType<typeof zeilenVonEintrag>) =>
  z.map(({ vorschau, vorschauPunkt, symbol }) => [vorschau, vorschauPunkt, symbol]);

describe('Vorschauvertrag: Übersicht allein aus der Vorschau wie Bestand', () => {
  it('Verweis mit mehreren Zielkonflikten, fehlendem Zielgesetz und gleichem Kurztitel verschiedener Normgeber', () => {
    const bgb = gesetz('BGB', normen(norm('p1', '§ 1')));
    const polgBw = gesetz(
      'PolG',
      normen(norm('p7', '§ 7'), norm('p9a', '§ 9'), norm('p9b', '§ 9')),
      'de-bw',
    );
    const bw = gesetzesreferenz({ kurztitel: 'PolG', normgeber: 'de-bw' });
    const by = gesetzesreferenz({ kurztitel: 'PolG', normgeber: 'de-by' });
    const stgb = gesetzesreferenz({ kurztitel: 'StGB' });
    const ziel = (g: typeof bw, bezeichnung: string) =>
      zielnormTestdaten({ gesetz: g, bezeichnung, elementstand: { textlaenge: 999 } });
    const live = markierungsEintrag({
      typ: 'verweismarkierung',
      ausgangsstelle: normAusgangsstelle('§ 1'),
      verweisinhalt: {
        verweistext: '§§ 7, 8, 9 PolG (BW), § 1 PolG (BY), § 211 StGB',
        verweisziele: [
          ziel(bw, '§ 7'),
          ziel(bw, '§ 8'),
          ziel(bw, '§ 9'),
          ziel(by, '§ 1'),
          ziel(stgb, '§ 211'),
        ],
      },
    });
    const { zeilen, vollZeilen, vorschau } = fall(
      live,
      {
        zielKonflikte: [
          { gesetz: bw, typ: 'zielNormUnpassend' },
          { gesetz: bw, typ: 'zielNormFehlt' },
          { gesetz: by, typ: 'zielGesetzFehlt' },
          { gesetz: stgb, typ: 'zielGesetzFehlt' },
        ],
      },
      bgb,
      [bgb, polgBw],
    );
    expect(vorschau.verweistext).toBe('§§ 7, 8, 9 PolG (BW), § 1 PolG (BY), § 211 StGB');
    expect(kurz(zeilen)).toEqual([
      ['§ 1: Verweis auf § 7 PolG: Zielnorm verändert', '§ 7 PolG: Zielnorm verändert', 'pfeil'],
      [
        '§ 1: Verweis auf § 9 PolG: Zielnorm nicht eindeutig',
        '§ 9 PolG: Zielnorm nicht eindeutig',
        'pfeil',
      ],
      ['§ 1: Verweis auf § 8 PolG: Zielnorm fehlt', '§ 8 PolG: Zielnorm fehlt', 'kreuz'],
      [
        '§ 1: Verweis auf PolG: Gesetz nicht auf dem Gerät',
        'PolG: Gesetz nicht auf dem Gerät',
        'kreuz',
      ],
      [
        '§ 1: Verweis auf StGB: Gesetz nicht auf dem Gerät',
        'StGB: Gesetz nicht auf dem Gerät',
        'kreuz',
      ],
    ]);
    expect(zeilen.map((z) => z.zielgesetz?.normgeber)).toEqual([
      'de-bw',
      'de-bw',
      'de-bw',
      'de-by',
      'de-bund',
    ]);
    expect(zeilen).toEqual(vollZeilen);
  });

  it('mehrstufige Zielnormbezeichnungen', () => {
    const egbgb = gesetz('EGBGB', normen(norm('a1', 'Art. 1')));
    const ref = gesetzesreferenz({ kurztitel: 'EGBGB' });
    const ziel = (bezeichnung: string) =>
      zielnormTestdaten({ gesetz: ref, bezeichnung, elementstand: { textlaenge: 1 } });
    const live = markierungsEintrag({
      typ: 'verweismarkierung',
      ausgangsstelle: normAusgangsstelle('Art. 1'),
      verweisinhalt: {
        verweistext: 'Art. 229 §§ 4, 5',
        verweisziele: [ziel('Art. 229 § 4'), ziel('Art. 229 § 5')],
      },
    });
    const { zeilen, vollZeilen } = fall(
      live,
      { zielKonflikte: [{ gesetz: ref, typ: 'zielNormFehlt' }] },
      egbgb,
      [egbgb],
    );
    expect(kurz(zeilen)).toEqual([
      [
        'Art. 1: Verweis auf Art. 229 §§ 4, 5 EGBGB: Zielnormen fehlen',
        'Art. 229 §§ 4, 5 EGBGB: Zielnormen fehlen',
        'kreuz',
      ],
    ]);
    expect(zeilen).toEqual(vollZeilen);
  });

  it('Ersatzbezeichnung einer fehlenden mehrstufigen Ausgangsstelle', () => {
    const egbgb = gesetz('EGBGB');
    const live = markierungsEintrag({
      typ: 'kommentar',
      ausgangsstelle: normAusgangsstelle('Art. 229 § 3'),
      kommentarText: 'Übergangsrecht',
    });
    const { zeilen, vollZeilen } = fall(
      live,
      { eigenerKonflikt: 'pauschalerBezugFehlt', zielKonflikte: [] },
      egbgb,
      [egbgb],
    );
    expect(kurz(zeilen)).toEqual([
      ['Art. 229 § 3: Kommentar, Ausgangsstelle fehlt', 'Kommentar, Ausgangsstelle fehlt', 'kreuz'],
    ]);
    expect(zeilen).toEqual(vollZeilen);
  });

  it.each([
    ['Überschrift ohne Titel', [ueberschrift()], 'Erster Teil'],
    [
      'Überschrift mit langem Titel',
      [ueberschrift('Allgemeine Vorschriften über Schuldverhältnisse')],
      'Allgemeine Vorschriften über…',
    ],
    ['nicht aufgelöste Überschrift', [], 'Überschrift'],
    ['mehrdeutige Überschrift', [ueberschrift('A'), ueberschrift('B')], 'Überschrift'],
  ] as const)('%s', (_, elemente, name) => {
    const g = gesetz('BGB', [...elemente]);
    const live = markierungsEintrag({
      typ: 'kommentar',
      ausgangsstelle: ueberschriftAusgangsstelle('010'),
      kommentarText: 'Hinweis',
    });
    const { zeilen, vollZeilen } = fall(
      live,
      { eigenerKonflikt: 'pauschalerBezugFehlt', zielKonflikte: [] },
      g,
      [g],
    );
    const befund = elemente.length > 1 ? 'Ausgangsstelle nicht eindeutig' : 'Ausgangsstelle fehlt';
    expect(kurz(zeilen)).toEqual([
      [
        `${name}: Kommentar, ${befund}`,
        `Kommentar, ${befund}`,
        elemente.length > 1 ? 'fragezeichen' : 'kreuz',
      ],
    ]);
    expect(zeilen).toEqual(vollZeilen);
  });

  it('Erwägungsgrund mit Textbezug, Unicode und langem Bezugstext', () => {
    const g = gesetz('DSGVO', normen(norm('e25', 'E25', { art: 'erwaegungsgrund' })));
    const bezugstext = 'Grundsätze für „personenbezogene“ Daten – Übermittlung in Drittländer';
    const live = markierungsEintrag({
      typ: 'unterstreichung',
      ausgangsstelle: erwaegungsgrundAusgangsstelle('E25'),
      textstelle: {
        pfad: normtextPfad({ absatz: '(1)' }),
        zeichenbereichStart: 0,
        zeichenbereichEnde: bezugstext.length,
      },
      bezugstext,
    });
    const { zeilen, vollZeilen, vorschau } = fall(
      live,
      { eigenerKonflikt: 'bezugstextFehltOderUnpassend', zielKonflikte: [] },
      g,
      [g],
    );
    expect(vorschau).toMatchObject({ bezugstext, textpfad: normtextPfad({ absatz: '(1)' }) });
    expect(kurz(zeilen)).toEqual([
      [
        'E25: Unterstrichener Text „Grundsätze für…“ verändert',
        'Unterstrichener Text „Grundsätze für…“ verändert',
        'fragezeichen',
      ],
    ]);
    expect(zeilen[0]?.erlaeuterung).toContain(`„${bezugstext}“`);
    expect(zeilen).toEqual(vollZeilen);
  });

  it('mehrdeutige Norm als Ausgangsstelle', () => {
    const g = gesetz('BGB', normen(norm('p6a', '§ 6'), norm('p6b', '§ 6')));
    const live = markierungsEintrag({
      typ: 'hervorhebung',
      ausgangsstelle: normAusgangsstelle('§ 6'),
    });
    const { zeilen, vollZeilen, vorschau } = fall(
      live,
      { eigenerKonflikt: 'bezugstextFehltOderUnpassend', zielKonflikte: [] },
      g,
      [g],
    );
    expect(vorschau.ausgangsstelleMehrdeutig).toBe(true);
    expect(kurz(zeilen)).toEqual([
      [
        '§ 6: Hervorhebung, Ausgangsstelle nicht eindeutig',
        'Hervorhebung, Ausgangsstelle nicht eindeutig',
        'fragezeichen',
      ],
    ]);
    expect(zeilen).toEqual(vollZeilen);
  });

  it('nichtamtlicher Titel: nur der Tooltip vor Detailprüfung bleibt allgemein', () => {
    const g = gesetz('BGB', normen(norm('p5', '§ 5', { status: 'weggefallen' })));
    const live = markierungsEintrag({
      typ: 'kommentar',
      ausgangsstelle: normAusgangsstelle('§ 5'),
      textstelle: {
        pfad: bereichPfad('nichtamtlicherTitel'),
        zeichenbereichStart: 0,
        zeichenbereichEnde: 4,
      },
      bezugstext: 'Kauf',
    });
    const { zeilen, vollZeilen, vorschau, detail } = fall(
      live,
      { eigenerKonflikt: 'bezugstextFehltOderUnpassend', zielKonflikte: [] },
      g,
      [g],
    );
    expect(vorschau).not.toHaveProperty('nichtamtlicherTitelGrund');
    expect(detail).toEqual({ nichtamtlicherTitelGrund: 'normWeggefallen' });
    expect(kurz(zeilen)).toEqual(kurz(vollZeilen));
    expect(kurz(zeilen)).toEqual([
      [
        '§ 5: Kommentierter Text „Kauf“ verändert',
        'Kommentierter Text „Kauf“ verändert',
        'fragezeichen',
      ],
    ]);
    expect(zeilen[0]?.erlaeuterung).toBe(
      'Der nichtamtliche Titel, auf den sich der Kommentar bezieht, fehlt oder hat sich verändert. Die Markierung bezieht sich auf „Kauf“.',
    );
    expect(vollZeilen[0]?.erlaeuterung).toBe(
      'Der nichtamtliche Titel, auf den sich der Kommentar bezieht, wird nicht mehr angezeigt, weil die Norm weggefallen ist. Die Markierung bezieht sich auf „Kauf“.',
    );
  });
});
