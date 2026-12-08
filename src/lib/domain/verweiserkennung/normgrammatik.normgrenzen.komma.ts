// Kommagrenzen: Fortsetzung, sichere Folgenorm oder Mehrdeutigkeitskandidat.
// Zusatzart, Verfeinerungskette und Pluralsymbol bestimmen die Einordnung;
// die Existenzprüfung eines Zusatzes übernimmt anschließend der Aufrufer.
// behandleKomma wird über normgrammatik.normgrenzen.ts weiterexportiert.

import type { Token, InterneZusatzArt, ZusatzArt } from './normgrammatik.tokenizer';
import type { MehrdeutigeNormgrenze, Normabschnitt } from './verweiserkennung.types';
import {
  hatWeiterenKandidatenImCluster,
  nachTrennern,
  VERFEINERUNGS_EBENE,
  sammleVerfeinerungskette,
  istOrdnungszahlVorAltVarGr,
} from './normgrammatik.syntax';
import type { NormKontext, NormState } from './normgrammatik.normzustand';
import { neueNorm, neueVerankerteNorm } from './normgrammatik.normzustand';

/**
 * Kontext-Snapshot für einen MehrdeutigeNormgrenze der Art `art` (siehe
 * MehrdeutigeNormgrenze.absatzKontext/satzKontext/nummerKontext/unterabsatzKontext
 * in verweistextParser.types.ts): übernimmt nur übergeordnete Kontextwerte,
 * da die aktuelle Ebene selbst geprüft wird.
 */
function kontextFuer(
  state: Pick<
    NormState,
    'aktiverAbsatzWert' | 'aktiverUnterabsatzWert' | 'aktiverSatzWert' | 'aktiverNummerWert'
  >,
  art: InterneZusatzArt,
): Pick<
  MehrdeutigeNormgrenze,
  'absatzKontext' | 'unterabsatzKontext' | 'satzKontext' | 'nummerKontext'
> {
  return {
    absatzKontext: art === 'absatz' ? undefined : state.aktiverAbsatzWert,
    unterabsatzKontext:
      art === 'satz' || art === 'nummer' || art === 'litera'
        ? state.aktiverUnterabsatzWert
        : undefined,
    satzKontext: art === 'nummer' || art === 'litera' ? state.aktiverSatzWert : undefined,
    nummerKontext: art === 'litera' ? state.aktiverNummerWert : undefined,
  };
}

// Verweistext verwendet bei nicht strukturell prüfbaren Zusätzen seine
// bisherigen Schwellen. Im Fließtext ist nur eine neue Angabe derselben
// Zusatzart ein eindeutiger Wechsel (z.B. „§ 5 Alt. 1, 6 Alt. 2“).
function schwelleFuerZusatzart(art: InterneZusatzArt): number | undefined {
  if (art === 'variante' || art === 'gruppe') return 10;
  if (art === 'alternative' || art === 'halbsatz') return 3;
  return undefined;
}

function behandleNichtPruefbareKommaGrenze(
  ctx: NormKontext,
  kandidat: Token,
  kandidatIndex: number,
  art: InterneZusatzArt,
  schwelle: number,
): number {
  const naechsterIndex = kandidatIndex + 1;
  const istNeueNorm =
    ctx.profil === 'normtext'
      ? ctx.tokens[naechsterIndex]?.norm === art
      : !(Number(kandidat.wert) < schwelle);
  const anker = ctx.state.offenerIndex;
  if (!istNeueNorm && anker !== null) {
    ctx.nichtPruefbareNormgrenzen?.push({
      anker,
      bereich: { start: kandidat.start, ende: kandidat.ende },
    });
  }
  return istNeueNorm
    ? legeAlsNeueNormAn(ctx, kandidat, kandidat.wert, kandidat.wert, naechsterIndex)
    : naechsterIndex;
}

export function behandleKomma(ctx: NormKontext, ti: number): number {
  const { tokens, ambiguitaeten } = ctx;
  const kandidatIndex = nachTrennern(tokens, ti + 1);
  const { state, abschnitte } = ctx;
  const offenerIndex = state.offenerIndex;
  if (offenerIndex !== null && abschnitte[offenerIndex]!.ohneZiel) return kandidatIndex;
  const naechste = tokens[kandidatIndex];
  // Ohne Anker übernimmt der Dispatcher den Kandidaten; römische Absätze
  // bleiben dann Zusatzangaben ohne Ziel statt mehrdeutiger Normen.
  if (!naechste || offenerIndex === null) return kandidatIndex;
  // Nur der Tokenizer setzt roemischWert, stets mit art='zusatz' und
  // norm='absatz'. Canon-Klassifizierung entfernt ihn beim Symbolwechsel;
  // andere Umklassifizierungen betreffen keine römischen Token. Zusätzliche
  // art-/norm-Prüfungen sind deshalb redundant; Zusatzwörter wie "Abs."
  // haben zwar norm='absatz', aber keinen roemischWert.
  const istRoemisch = naechste.roemischWert !== undefined;
  // Litera-Fortsetzungen werden unmittelbar konsumiert. Andere Buchstaben
  // übernimmt der Dispatcher ohne Zustandsänderung (behandleBuchstabe).
  // So bleibt auch der bisherige Folgeindex dieses Handlers erhalten.
  if (naechste.art === 'buchstabe') {
    return state.zusatzArt === 'litera' ? kandidatIndex + 1 : kandidatIndex;
  }
  if (naechste.art !== 'zahl' && !istRoemisch) return kandidatIndex;

  // "n. Alt"/"n. Var"/"n. Gr"/"n. Hs" auch NACH einem Komma (z.B. "434 I 1, 9.
  // Var"): die Ordnungszahl gehört zur nachfolgenden Alt/Var/Gr-Zusatzangabe
  // und darf nicht als eigenständiger Existenz-Kandidat gegen die vorherige
  // Zusatzart (hier "Satz") geprüft werden – sonst hängt das Ergebnis
  // zufällig davon ab, ob z.B. zufällig ein gleichnamiger Satz existiert
  // (siehe istOrdnungszahlVorAltVarGr oben, "812 1. Alt").
  //
  // warOrdnungszahl wird ausschließlich auf Zahl-Token gesetzt und von
  // der Canon-Klassifizierung nicht übertragen. Der Helfer prüft dieses
  // Flag selbst; eine zusätzliche art-Prüfung ist daher redundant.
  if (istOrdnungszahlVorAltVarGr(naechste.warOrdnungszahl, tokens[kandidatIndex + 1])) {
    return kandidatIndex + 1;
  }

  // Anzeige bleibt die Original-Schreibweise ("III") für Fehlermeldungen
  // (siehe Normabschnitt.anzeigeText); für Existenzprüfung/Normauflösung wird
  // dagegen der Dezimalwert gebraucht (pruefeZusatzangabe, verweisZuXmlId
  // vergleichen gegen Ziffernfolgen).
  const anzeigeWert = naechste.wert;
  const dezimalWert = istRoemisch ? String(naechste.roemischWert) : naechste.wert;
  // Römische Zahlen sind nach der Tokenklassifizierung immer ein Absatz –
  // das überschreibt eine ggf. andere zuvor aktive Zusatzart.
  const effektiveZusatzArt: InterneZusatzArt | undefined = istRoemisch ? 'absatz' : state.zusatzArt;

  const zielIndex = offenerIndex;

  if (effektiveZusatzArt === undefined) {
    // dezimalWert === anzeigeWert hier immer identisch (istRoemisch wäre
    // sonst effektiveZusatzArt='absatz', s.o.) – legeAlsNeueNormAn statt
    // erneutem neueNorm()-Aufruf samt Feldzuweisung.
    return legeAlsNeueNormAn(ctx, naechste, anzeigeWert, anzeigeWert, kandidatIndex + 1);
  }

  const schwelle = schwelleFuerZusatzart(effektiveZusatzArt);
  if (schwelle !== undefined) {
    return behandleNichtPruefbareKommaGrenze(
      ctx,
      naechste,
      kandidatIndex,
      effektiveZusatzArt,
      schwelle,
    );
  }

  // Alle nicht prüfbaren Zusatzarten sind oben abschließend behandelt;
  // es bleiben Absatz, Unterabsatz, Satz, Nummer und Litera.
  return behandlePruefbareKommaGrenze(ctx, tokens, kandidatIndex + 1, ambiguitaeten, {
    naechste,
    zielIndex,
    effektiveZusatzArt,
    dezimalWert,
    anzeigeWert,
  });
}

interface PruefbareKommaDaten {
  naechste: Token;
  zielIndex: number;
  effektiveZusatzArt: InterneZusatzArt;
  dezimalWert: string;
  anzeigeWert: string;
}

/**
 * Legt einen Kandidaten als eigenständige, NICHT mehrdeutige neue Norm an
 * (weder §§/Artt.-Restzwang noch strukturell unmögliche Verfeinerungskette
 * treffen zu). Gemeinsamer Endpunkt für den Plural- und den Singular-Zweig
 * in behandlePruefbareKommaGrenze sowie für den undefined-Zweig und
 * pruefeSchwellenwertFortsetzung in behandleKomma.
 */
function legeAlsNeueNormAn(
  ctx: NormKontext,
  naechste: Token,
  dezimalWert: string,
  anzeigeWert: string,
  naechsterIndex: number,
): number {
  const normKandidaten = folgenormKandidaten(ctx, dezimalWert);
  const index = neueNorm(ctx, naechste.start, ctx.state.pluralModus, ctx.state.aktiverPraefix);
  const abschnitt = ctx.abschnitte[index]!;
  setzeFolgenormzahl(ctx, abschnitt, naechste, dezimalWert, anzeigeWert);
  if (normKandidaten) abschnitt.normKandidaten = normKandidaten;
  return naechsterIndex;
}

function setzeFolgenormzahl(
  ctx: NormKontext,
  abschnitt: Normabschnitt,
  zahl: Token,
  dezimalWert: string,
  anzeigeWert: string,
): void {
  abschnitt.normzahlRoh = dezimalWert;
  abschnitt.anzeigeText = anzeigeWert;
  abschnitt.normzahlbereiche = [{ start: zahl.start, ende: zahl.ende }];
  const artikelzahl = ctx.state.artikelzahl;
  if (artikelzahl !== undefined) {
    abschnitt.normzahlRoh = `${artikelzahl} ${dezimalWert}`;
    abschnitt.praefix = ['Art.', '§'];
    abschnitt.anzeigeText = `Art. ${artikelzahl} § ${anzeigeWert}`;
  }
}

/** Die erste Deutung trägt den Gliederungsartikel auch durch längere
 * Zahlenketten. Bei einer ausdrücklichen §§-Kette stehen die Folgenummern
 * unter dem Artikel fest. Ein Kurztitel schließt den Kontext. */
function folgenormKandidaten(ctx: NormKontext, zahl: string): Normabschnitt['normKandidaten'] {
  if (ctx.state.artikelzahl !== undefined && ctx.state.pluralModus) return undefined;
  const anker =
    ctx.state.offenerIndex === null ? undefined : ctx.abschnitte[ctx.state.offenerIndex];
  if (!anker || anker.gesetzRoh !== undefined) return undefined;
  const teile = (anker.normKandidaten?.[0]?.normzahlRoh ?? anker.normzahlRoh).split(' ');
  if (teile.length !== 2) return undefined;
  return [
    { normzahlRoh: `${teile[0]} ${zahl}`, praefix: ['Art.', '§'] },
    { normzahlRoh: zahl, praefix: ['Art.'] },
  ];
}

interface MehrdeutigerKandidatDaten {
  naechste: Token;
  zielIndex: number;
  effektiveZusatzArt: InterneZusatzArt;
  dezimalWert: string;
  anzeigeWert: string;
  verfeinerungskette: Array<{ art: ZusatzArt; wert: string }>;
}

/**
 * Legt einen Kandidaten als verankerten, MEHRDEUTIGEN Kandidaten an – echte
 * Existenzprüfung durch den Aufrufer nötig (siehe MehrdeutigeNormgrenze-Kommentar in
 * verweistextParser.ts). Gemeinsamer Endpunkt für den Plural- und den
 * Singular-Zweig in behandlePruefbareKommaGrenze.
 */
function legeAlsMehrdeutigenKandidatenAn(
  ctx: NormKontext,
  naechsterIndex: number,
  ambiguitaeten: MehrdeutigeNormgrenze[],
  daten: MehrdeutigerKandidatDaten,
): number {
  const { naechste, zielIndex, effektiveZusatzArt, dezimalWert, anzeigeWert, verfeinerungskette } =
    daten;
  const index = neueVerankerteNorm(ctx, naechste.start);
  const abschnitt = ctx.abschnitte[index]!;
  setzeFolgenormzahl(ctx, abschnitt, naechste, dezimalWert, anzeigeWert);
  const normKandidaten = folgenormKandidaten(ctx, dezimalWert);
  if (normKandidaten) abschnitt.normKandidaten = normKandidaten;
  ambiguitaeten.push({
    index,
    vorherigerIndex: zielIndex,
    art: effektiveZusatzArt as ZusatzArt,
    wert: dezimalWert,
    ...kontextFuer(ctx.state, effektiveZusatzArt),
    verfeinerung: verfeinerungskette.length > 0 ? verfeinerungskette : undefined,
  });
  return naechsterIndex;
}

/**
 * Zweiter Teil von behandleKomma: NUR der Fall "prüfbare Zusatzinfo"
 * (absatz/unterabsatz/satz/nummer/litera, siehe Ablaufkommentar in
 * verweistextParser.ts). Prüft Verfeinerungsketten und den Pluralzwang, bevor
 * ein sicherer oder mehrdeutiger Normkandidat angelegt wird.
 */
function behandlePruefbareKommaGrenze(
  ctx: NormKontext,
  tokens: Token[],
  naechsterIndex: number,
  ambiguitaeten: MehrdeutigeNormgrenze[],
  { naechste, zielIndex, effektiveZusatzArt, dezimalWert, anzeigeWert }: PruefbareKommaDaten,
): number {
  const { state } = ctx;

  // Präzisiert eine direkt folgende Abs/S/Nr/lit-Angabe den Kandidaten selbst
  // (z.B. "434 Abs 1, 2 Abs 3" → "Abs 3" präzisiert die "2")? Ist die erste
  // Ebene dieser Kette NICHT echt tiefer als effektiveZusatzArt (z.B. Absatz
  // gefolgt von Absatz), ist das strukturell unmöglich (Absätze haben keine
  // Absätze) – der Kandidat kann dann gar keine Fortsetzung sein und wird
  // ohne Prüfung direkt zur neuen Norm (siehe MehrdeutigeNormgrenze.verfeinerung).
  const verfeinerungskette = sammleVerfeinerungskette(
    tokens,
    naechsterIndex,
    ctx.profil === 'normtext',
  );
  // verfeinerungskette[0] beweisbar sicher durch die length > 0-Prüfung
  // direkt davor (TS verknüpft das nur nicht automatisch).
  const verfeinerungUngueltig =
    verfeinerungskette.length > 0 &&
    VERFEINERUNGS_EBENE[verfeinerungskette[0]!.art] <=
      VERFEINERUNGS_EBENE[effektiveZusatzArt as ZusatzArt];

  const kandidatDaten: MehrdeutigerKandidatDaten = {
    naechste,
    zielIndex,
    effektiveZusatzArt,
    dezimalWert,
    anzeigeWert,
    verfeinerungskette,
  };

  if (state.pluralModus) {
    // §§ / Artt. verlangen mindestens zwei Normen: nur das LETZTE
    // verbleibende Komma-Element im Cluster ist dadurch zwingend und somit
    // ohne Prüfung sicher (siehe Ablaufkommentar in verweistextParser.ts).
    // Gibt es danach noch (mind.) einen weiteren Kandidaten, ist der
    // aktuelle nicht mehr erzwungen und wird – wie bei Art. Singular – als
    // MehrdeutigeNormgrenze gegen die Anker-Norm geprüft. Schlägt die Prüfung fehl,
    // bleibt er (kein Zurückfalten) als eigenständige Norm stehen; die
    // normale Normauflösung meldet dann ggf. "existiert nicht" – keine
    // gesonderte Fehlerbehandlung hier nötig.
    const istMehrdeutig =
      !verfeinerungUngueltig && hatWeiterenKandidatenImCluster(tokens, naechsterIndex);
    if (istMehrdeutig) {
      return legeAlsMehrdeutigenKandidatenAn(ctx, naechsterIndex, ambiguitaeten, kandidatDaten);
    }
    return legeAlsNeueNormAn(ctx, naechste, dezimalWert, anzeigeWert, naechsterIndex);
  }

  // Ab hier: § Singular, Art. Singular und "kein Symbol" verhalten sich
  // identisch – mehrdeutig, echte Existenzprüfung durch den Aufrufer nötig
  // (siehe MehrdeutigeNormgrenze-Kommentar in verweistextParser.ts). pluralModus ist an
  // dieser Stelle bereits false (siehe if (state.pluralModus) oben), es
  // bleibt also nur noch dieser eine Fall übrig.
  if (verfeinerungUngueltig) {
    return legeAlsNeueNormAn(ctx, naechste, dezimalWert, anzeigeWert, naechsterIndex);
  }
  return legeAlsMehrdeutigenKandidatenAn(ctx, naechsterIndex, ambiguitaeten, kandidatDaten);
}
