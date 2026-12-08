// Sucht Normketten im Fließtext und wählt aus den syntaktischen Kandidaten.
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { NormPraefixFamilie } from '@/lib/domain/gesetz/normPraefixe';
import type { Gesetzesbezeichnungen } from './gesetzesbezeichnungen';
import { wendeCanonKontextAn } from './normgrammatik.canon';
import { behandleSymbol, behandleWort, verarbeiteToken } from './normgrammatik.normgrenzen';
import { erzeugeNormState, type NormKontext } from './normgrammatik.normzustand';
import { istOrdnungszahlVorAltVarGr } from './normgrammatik.syntax';
import { tokenisiere, type Token } from './normgrammatik.tokenizer';
import {
  loeseNormEindeutigAuf,
  pruefeZusatzangabeSoweitAufloesbar,
} from '@/lib/domain/norm/norm.index';
import type {
  ErkannteNormangabe,
  MehrdeutigeNormgrenze,
  Normabschnitt,
  Zeichenbereich,
} from './verweiserkennung.types';

/** Sucht Normketten im Fließtext. Ein ausdrückliches Normpräfix eröffnet jede Kette. */
export function analysiereNormtext(
  text: string,
  ausgangsgesetz: Gesetzesreferenz,
  bezeichnungen: Gesetzesbezeichnungen,
  profil?: NormPraefixFamilie,
  ausgangsstruktur?: GesetzDarstellung,
): ErkannteNormangabe[] {
  const tokens = tokenisiere(text, bezeichnungen, ausgangsgesetz.normgeber, 'normtext').filter(
    (token, i, alle) =>
      !(
        token.art === 'grenze' &&
        token.wert === '.' &&
        istOrdnungszahlVorAltVarGr(alle[i - 1]?.warOrdnungszahl, alle[i + 1])
      ),
  );
  if (profil === 'canon') {
    // Ein ausdrücklich benanntes Fremdgesetz macht ein § auch im
    // Canon-Kontext eigenständig. Der erste Durchlauf lässt § dafür offen.
    const fremdeParagraphen = new Set<number>();
    wendeCanonKontextAn(tokens, () => true, text, { paragraphIstEigenstaendig: () => true });
    for (const { ctx, symbol } of leseNormtextKetten(text, tokens)) {
      if (symbol.norm?.startsWith('§') && istFremdgesetz(ctx, ausgangsgesetz)) {
        fremdeParagraphen.add(symbol.start);
      }
    }
    wendeCanonKontextAn(tokens, () => true, text, {
      paragraphIstEigenstaendig: (position, vorheriges) =>
        fremdeParagraphen.has(position) || stehtNachKettentrenner(vorheriges),
      mehrereAbsatzzeichen: true,
    });
  }

  const struktur =
    ausgangsstruktur && istGleichesGesetz(ausgangsstruktur, ausgangsgesetz)
      ? ausgangsstruktur
      : undefined;
  const normangaben: ErkannteNormangabe[] = [];
  for (const { ctx, ende, symbol } of leseNormtextKetten(text, tokens)) {
    if (
      profil === 'canon' &&
      symbol.norm?.startsWith('§') &&
      !istFremdgesetz(ctx, ausgangsgesetz)
    ) {
      continue;
    }
    normangaben.push(
      ...normangabenDerKette(ctx, ende, istFremdgesetz(ctx, ausgangsgesetz) ? undefined : struktur),
    );
  }
  return normangaben;
}

/** Ein ausgeschriebener Konnektor oder Strich trennt ein neues § von einem Canon.
 * Ein Komma kann dagegen auch eine weitere Canon-Zusatzangabe einleiten. */
function stehtNachKettentrenner(token: Token | undefined): boolean {
  return token?.art === 'schraegstrich' || (token?.art === 'komma' && token.wert !== ',');
}

function istFremdgesetz(ctx: NormKontext, ausgangsgesetz: Gesetzesreferenz): boolean {
  const referenz = ctx.abschnitte[0]?.gesetzesauswahl?.referenz;
  return !!referenz && !istGleichesGesetz(referenz, ausgangsgesetz);
}

function* leseNormtextKetten(text: string, tokens: Token[]) {
  let ti = 0;
  for (let symbol = tokens[ti]; symbol; symbol = tokens[ti]) {
    if (symbol.art !== 'symbol') {
      ti++;
      continue;
    }
    const ctx: NormKontext = {
      text,
      tokens,
      abschnitte: [],
      ambiguitaeten: [],
      state: erzeugeNormState(),
      profil: 'normtext',
      nichtPruefbareNormgrenzen: [],
    };
    ti = behandleSymbol(ctx, ti);
    if (!ctx.abschnitte[0]?.normzahlRoh) continue;
    const kette = leseNormtextKette(ctx, ti);
    ti = kette.naechsterIndex;
    yield { ctx, ende: kette.ende, symbol };
  }
}

function leseNormtextKette(ctx: NormKontext, ti: number) {
  let ende = ctx.tokens[ti - 1]?.ende ?? 0;
  for (let tok = ctx.tokens[ti]; tok; tok = ctx.tokens[ti]) {
    if (tok.bekannterKurztitel) {
      if (!ctx.text.slice(ende, tok.start).trim()) ti = behandleWort(ctx, ti);
      break;
    }
    if (!istNormtextFortsetzung(ctx, ti, tok)) break;
    ti = verarbeiteToken(ctx, ti);
    const verbraucht = ctx.tokens[ti - 1];
    if (verbraucht && verbraucht.art !== 'komma' && verbraucht.art !== 'schraegstrich')
      ende = verbraucht.ende;
  }
  return { ende, naechsterIndex: ti };
}

function istNormtextFortsetzung(ctx: NormKontext, ti: number, tok: Token): boolean {
  const { tokens, state } = ctx;
  const vorher = tokens[ti - 1];
  const nachher = tokens[ti + 1];
  if (tok.art === 'komma' || tok.art === 'schraegstrich') return true;
  if (tok.art === 'zusatz') {
    return (
      tok.roemischWert !== undefined ||
      (tok.norm === 'absatz' && nachher?.roemischWert !== undefined) ||
      (tok.norm === 'litera' ? nachher?.art === 'buchstabe' : nachher?.art === 'zahl') ||
      istOrdnungszahlVorAltVarGr(vorher?.warOrdnungszahl, tok)
    );
  }
  if (tok.art === 'buchstabe') return state.zusatzArt === 'litera' || istFolgeangabe(tok, vorher);
  if (tok.art === 'zahl') {
    return vorher?.art === 'zusatz' || istOrdnungszahlVorAltVarGr(tok.warOrdnungszahl, nachher);
  }
  return false;
}

/** „f.“ oder „ff.“ unmittelbar nach einer Zahl ist eine Folgeangabe: Sie wird
 * nicht getaggt und nicht auf Folgenormen erweitert, setzt die Kette aber fort. */
function istFolgeangabe(tok: Token, vorher: Token | undefined): boolean {
  return vorher?.art === 'zahl' && /^ff?\.?$/.test(tok.wert);
}

function normbezeichnung(abschnitt: Normabschnitt): string {
  const norm = abschnitt.normKandidaten?.[0] ?? abschnitt;
  const zahlen = norm.normzahlRoh.split(' ');
  return norm.praefix?.map((praefix, i) => `${praefix} ${zahlen[i]}`).join(' ') ?? norm.normzahlRoh;
}

/** Nur ein eindeutig fehlender Zusatz zusammen mit einer nachgewiesenen
 * eigenständigen Norm entscheidet für das zusätzliche Normziel. */
function entscheideNormgrenze(
  abschnitte: Normabschnitt[],
  grenze: MehrdeutigeNormgrenze,
  struktur: GesetzDarstellung | undefined,
): 'zusatz' | 'norm' | undefined {
  const anker = abschnitte[grenze.vorherigerIndex];
  const kandidat = abschnitte[grenze.index];
  if (!struktur || !anker || !kandidat) return undefined;
  const norm = loeseNormEindeutigAuf(struktur, normbezeichnung(anker)).norm;
  if (!norm) return undefined;
  const zusatz = pruefeZusatzangabeSoweitAufloesbar(
    norm,
    grenze.art,
    grenze.wert,
    {
      absatz: grenze.absatzKontext,
      unterabsatz: grenze.unterabsatzKontext,
      satz: grenze.satzKontext,
      nummer: grenze.nummerKontext,
    },
    grenze.verfeinerung ?? [],
  );
  if (zusatz === true) return 'zusatz';
  if (zusatz === false && loeseNormEindeutigAuf(struktur, normbezeichnung(kandidat)).norm) {
    return 'norm';
  }
  return undefined;
}

function entscheideNormgrenzen(ctx: NormKontext, struktur: GesetzDarstellung | undefined) {
  const zusatzfortsetzungen = new Set<number>();
  const nichtAufloesbare = new Map<number, Zeichenbereich[]>();
  const erfasseOffeneGrenze = (anker: number, bereiche: Zeichenbereich[]) => {
    nichtAufloesbare.set(anker, [...(nichtAufloesbare.get(anker) ?? []), ...bereiche]);
  };
  for (const { anker, bereich } of ctx.nichtPruefbareNormgrenzen ?? []) {
    erfasseOffeneGrenze(anker, [bereich]);
  }
  for (const grenze of ctx.ambiguitaeten) {
    const entscheidung = entscheideNormgrenze(ctx.abschnitte, grenze, struktur);
    if (entscheidung === 'norm') continue;
    zusatzfortsetzungen.add(grenze.index);
    const bereiche = ctx.abschnitte[grenze.index]?.normzahlbereiche;
    if (entscheidung === undefined && bereiche) {
      erfasseOffeneGrenze(grenze.vorherigerIndex, bereiche);
    }
  }
  return { zusatzfortsetzungen, nichtAufloesbare };
}

function normangabenDerKette(
  ctx: NormKontext,
  ende: number,
  struktur: GesetzDarstellung | undefined,
): ErkannteNormangabe[] {
  const { zusatzfortsetzungen, nichtAufloesbare } = entscheideNormgrenzen(ctx, struktur);
  const normangaben: ErkannteNormangabe[] = [];
  for (const [index, abschnitt] of ctx.abschnitte.entries()) {
    const { normzahlbereiche, gesetzesauswahl } = abschnitt;
    if (!normzahlbereiche?.length || zusatzfortsetzungen.has(index)) continue;
    const vorherigeNormangabe = normangaben.at(-1);
    if (vorherigeNormangabe) vorherigeNormangabe.textbereich.ende = abschnitt.textStart;
    const offeneGrenzen = nichtAufloesbare.get(index)?.sort((a, b) => a.start - b.start);
    normangaben.push({
      normbezeichnung: normbezeichnung(abschnitt),
      normzahlbereiche,
      textbereich: { start: abschnitt.textStart, ende },
      normangabeEnde: ende,
      ...(gesetzesauswahl ? { gesetzesauswahl } : {}),
      ...(offeneGrenzen ? { nichtAufloesbareNormgrenzen: offeneGrenzen } : {}),
    });
  }
  return normangaben;
}
