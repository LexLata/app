// P3-A2: Die Übersicht aus dem gespeicherten Prüfstand entspricht der aus
// Live-Quellen berechneten Vorschau (Phase-1-Referenz, siehe
// konfliktVorschau.charakterisierung.test.ts). Detailangaben – insbesondere
// der Grund zum nichtamtlichen Titel – fehlen vor der Detailprüfung.
import { describe, expect, it } from 'vitest';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, NormDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import {
  identitaetsSchluessel,
  pruefeMarkierungenEinesGesetzes,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import {
  baueMarkierungskonflikteXML,
  erstelleGespeicherteGesetzKonflikte,
  liesMarkierungskonflikteXML,
} from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import { gesetzDarstellung, normDarstellung } from '@/test/gesetz/gesetzFabriken';
import { bereichPfad, normtextPfad } from '@/test/gesetz/textpfadFabrik';
import {
  erwaegungsgrundAusgangsstelle,
  normAusgangsstelle,
  ueberschriftAusgangsstelle,
} from '@/test/markierungen/ausgangsstelleFabrik';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { zielnormTestdaten } from '@/test/markierungen/verweiszielFabrik';
import {
  baueGespeichertenAnzeigeBlock,
  baueKonfliktVorschau,
} from './markierungskonflikteAufbereitung';

const BGB = { kurztitel: 'BGB', normgeber: 'de-bund' };
const POLG_BW = { kurztitel: 'PolG', normgeber: 'de-bw' };
const POLG_BY = { kurztitel: 'PolG', normgeber: 'de-by' };

let id = 0;
const norm = (xmlId: string, bezeichnung: string, werte: Partial<NormDarstellung> = {}) =>
  normDarstellung({ id: `n${++id}`, xmlId, bezeichnung, absaetze: [], ...werte });
const gesetz = (
  referenz: { kurztitel: string; normgeber: string },
  elemente: GesetzDarstellung['elemente'],
): GesetzDarstellung => gesetzDarstellung({ ...referenz, langtitel: referenz.kurztitel, elemente });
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

function vorhanden<T>(wert: T | undefined): T {
  if (wert === undefined) throw new Error('Wert fehlt');
  return wert;
}

/** Prüft, speichert und liest den Prüfstand und vergleicht beide Vorschauen. */
function vergleiche(
  live: MarkierungsEintrag[],
  ausgang: GesetzDarstellung,
  alle: GesetzDarstellung[],
): void {
  const geprueft = pruefeMarkierungenEinesGesetzes(
    BGB,
    ausgang,
    live,
    alle,
    new Set([gesetzesreferenzSchluessel(BGB)]),
  );
  expect(geprueft.eintraege.length).toBeGreaterThan(0);
  const xml = baueMarkierungskonflikteXML({
    gesetzKonflikte: new Map([
      [gesetzesreferenzSchluessel(BGB), erstelleGespeicherteGesetzKonflikte(geprueft)],
    ]),
    pruefstatus: 'aktuell',
  });
  const gelesen = vorhanden(
    liesMarkierungskonflikteXML(xml).gesetzKonflikte.get(gesetzesreferenzSchluessel(BGB)),
  );
  const block = baueGespeichertenAnzeigeBlock(gelesen);
  const nachSchluessel = new Map(live.map((e) => [identitaetsSchluessel(e), e]));
  expect(block.eintraege).toHaveLength(gelesen.eintraege.length);
  gelesen.eintraege.forEach((e, i) => {
    const ausLive = baueKonfliktVorschau(
      e,
      vorhanden(nachSchluessel.get(e.schluessel)),
      ausgang,
      alle,
    );
    // Vertrag: `ziel-gesetz-fehlt` bleibt leer; die Zeilen verwenden dort keine
    // Zielnormbezeichnungen (Phase-1-Referenz unverändert).
    const referenz = {
      ...ausLive,
      zielKonflikte: ausLive.zielKonflikte.map((z) =>
        z.typ === 'zielGesetzFehlt' ? { ...z, bezeichnungenAnzeige: [] } : z,
      ),
    };
    expect(block.eintraege[i]).toEqual(referenz);
    expect(block.eintraege[i]?.nichtamtlicherTitelGrund).toBeUndefined();
  });
}

describe('gespeicherte Vorschau entspricht der Live-Vorschau', () => {
  it('Verweis mit veränderten, mehrdeutigen, fehlenden Zielnormen und fehlendem Zielgesetz gleichen Kurztitels', () => {
    const bgb = gesetz(BGB, normen(norm('p1', '§ 1')));
    const polg = gesetz(POLG_BW, normen(norm('p7', '§ 7'), norm('p9a', '§ 9'), norm('p9b', '§ 9')));
    const ziel = (g: typeof POLG_BW, bezeichnung: string) =>
      zielnormTestdaten({ gesetz: g, bezeichnung, elementstand: { textlaenge: 999 } });
    const live = markierungsEintrag({
      typ: 'verweismarkierung',
      ausgangsstelle: normAusgangsstelle('§ 1'),
      bezug: { typ: 'pauschal', elementstand: { textlaenge: 7 } },
      verweisinhalt: {
        verweistext: '§§ 7, 8, 9 PolG (BW), § 1 PolG (BY)',
        verweisziele: [
          ziel(POLG_BW, '§ 7'),
          ziel(POLG_BW, '§ 8'),
          ziel(POLG_BW, '§ 9'),
          ziel(POLG_BY, '§ 1'),
        ],
      },
    });
    vergleiche([live], bgb, [bgb, polg]);
  });

  it('Erwägungsgrund mit Textbezug und mehrdeutige Norm als Ausgangsstelle', () => {
    const bezugstext = 'Grundsätze für „personenbezogene“ Daten';
    const g = gesetz(
      BGB,
      normen(
        norm('e25', 'E25', { art: 'erwaegungsgrund' }),
        norm('p6a', '§ 6'),
        norm('p6b', '§ 6'),
      ),
    );
    const erwaegungsgrund = markierungsEintrag({
      typ: 'unterstreichung',
      ausgangsstelle: erwaegungsgrundAusgangsstelle('E25'),
      textstelle: {
        pfad: normtextPfad({ absatz: '(1)' }),
        zeichenbereichStart: 0,
        zeichenbereichEnde: bezugstext.length,
      },
      bezugstext,
    });
    const mehrdeutig = markierungsEintrag({
      typ: 'hervorhebung',
      ausgangsstelle: normAusgangsstelle('§ 6'),
    });
    vergleiche([erwaegungsgrund, mehrdeutig], g, [g]);
  });

  it.each([
    ['Überschrift ohne Titel', [ueberschrift()]],
    ['Überschrift mit Titel', [ueberschrift('Allgemeine Vorschriften')]],
    ['nicht aufgelöste Überschrift', []],
    ['mehrdeutige Überschrift', [ueberschrift('A'), ueberschrift('B')]],
  ] as const)('%s', (_, elemente) => {
    const g = gesetz(BGB, [...elemente]);
    const live = markierungsEintrag({
      typ: 'kommentar',
      ausgangsstelle: ueberschriftAusgangsstelle('010'),
      kommentarText: 'Hinweis',
    });
    vergleiche([live], g, [g]);
  });

  it('nichtamtlicher Titel einer weggefallenen Norm ohne Detailgrund', () => {
    const g = gesetz(BGB, normen(norm('p5', '§ 5', { status: 'weggefallen' })));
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
    vergleiche([live], g, [g]);
  });
});
