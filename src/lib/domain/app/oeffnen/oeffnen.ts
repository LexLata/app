// oeffnen.ts
// Gemeinsame Gesetzes- und Normsuche mit Importvorschlägen und kuratiertem Normgebervorrang.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import {
  sortiereNachAnzeige,
  vergleicheNachAnzeige,
  type Anzeigezeitpunkte,
} from './oeffnenAnzeige';

import {
  IMPORTINDEX_KATEGORIEN,
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
} from '@/lib/domain/gesetz/normgeber';
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type {
  Suchverzeichniseintrag,
  LesbarerSuchverzeichniseintrag,
} from './suchbestand/suchverzeichnis';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { bildeNormtreffer, type SucheTrefferNorm } from './normsuche/oeffnenNormtreffer';
export { loeseNormzielAuf } from './normsuche/oeffnenNormtreffer';
import { filtereUndSortiereNachTitel, vergleicheSuchNormgeber } from './oeffnenTitel';
import { findeGesetz, gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { bereiteImportindexVor } from './suchbestand/oeffnenVorberechnung';
import { gesetzesrang } from './gesetzesrangliste';
import type { ImportindexSucheEintrag } from '@/lib/domain/importindex/importindexSucheEintrag';

import { type Suchname } from './suchbestand/oeffnenNamen';
import { parseSuchanfrage, anfrageFuerKurztitel } from './oeffnenAnfrage';

// Typen

/** Quellengruppe für Suchangebote und Hinweistext; der tatsächliche Normgeber
 * kommt bei Europa-Angeboten aus dem Eintrag. `eu` umfasst CELEX und Bundles. */
export type ImportindexQuelle = ImportindexKategorie;

export const IMPORTINDEX_QUELLE_TEXT: Record<ImportindexQuelle, string> = {
  [NORMGEBER_DE_BUND]: 'gesetze-im-internet.de',
  [NORMGEBER_DE_BW]: 'landesrecht-bw.de',
  [NORMGEBER_EU]: 'eur-lex.europa.eu',
};

/** Ein einzelner Treffer des Öffnen-Overlays: entweder ein bereits installiertes
 *  Gesetz oder ein noch nicht installiertes Importangebot aus den Indizes. */
export type SucheTreffer =
  | {
      art: 'installiert';
      gesetzesreferenz: Gesetzesreferenz;
      langtitel: string;
      gefundenUeber?: string;
      /** Fehlt norm, wird das Gesetz ohne Norm geöffnet. */
      norm?: SucheTrefferNorm;
    }
  | {
      art: 'index';
      eintrag: ImportindexSucheEintrag;
      quelle: ImportindexQuelle;
      gefundenUeber?: string;
    };

/** `standard`: bisherige Suche (Suchlink-Navigation, sonstige Aufrufer).
 * `vorschlag`: Öffnen-Overlay und Öffnen-Screen; ordnet normale Importangebote innerhalb
 * derselben Relevanzstufe nach der Gesetzesrangliste und sucht reine Normeingaben
 * nach dem aktiven Gesetz auch in allen übrigen Gesetzen (zuletzt angezeigte zuerst). */
export type Suchmodus = 'standard' | 'vorschlag';

// Je Indexeintrag einmal ermittelt; der Sortiervergleich läuft sonst O(n log n) mal.
const importraenge = new WeakMap<ImportindexSucheEintrag, number>();
const importrang = (t: SucheTreffer) => {
  if (t.art !== 'index') return 0;
  let rang = importraenge.get(t.eintrag);
  if (rang === undefined) {
    rang = gesetzesrang({
      kurztitel: t.eintrag.kurztitel,
      normgeber: t.eintrag.normgeber ?? t.quelle,
    });
    importraenge.set(t.eintrag, rang);
  }
  return rang;
};

export type ImportindexEintraege = Record<ImportindexKategorie, ImportindexSucheEintrag[]>;

// Alle Suchanfragen werden nach vollständiger Sortierung auf höchstens 30 Treffer begrenzt.
export const MAX_TREFFER = 30;

/** Jede Gesetzeseingabe braucht eine Importindexprüfung, auch bei einem importierten Namenstreffer.
 * Andere Normgeber können denselben Kurztitel anbieten; reine Normsuche braucht keinen Importindex. */
export function brauchtImportindexPruefung(suchtext: string): boolean {
  const anfrage = parseSuchanfrage(suchtext);
  // Der Parser kennt noch keine Kurztitel: „2004/38/EG“ kann zunächst als
  // Normnummer erscheinen. Solche Zahlentitel brauchen den Index zur Auflösung.
  return (
    !!anfrage.gesetzQuery ||
    [anfrage.artikelNummer, anfrage.normNummer].some(
      (nummer) => nummer !== null && !/^\d+[a-z]?\.?$/i.test(nummer),
    )
  );
}

// Haupt-Trefferberechnung

/** Bisherige Suche (Suchlink-Navigation, sonstige Aufrufer). Leere Eingabe: installierte
 * Gesetze, zuletzt angezeigte zuerst. */
export function berechneTreffer(
  suchtext: string,
  eintraege: readonly Suchverzeichniseintrag[],
  aktivesGesetz: GesetzDarstellung | null,
  importindexEintraege: ImportindexEintraege | null,
  euDurchfuehrungsaktSuche = false,
  anzeigezeitpunkte?: Anzeigezeitpunkte,
  aktivesElementId?: string | null,
): SucheTreffer[] {
  if (!kurztitelVergleichsform(suchtext).trim())
    return lesbareNachAnzeige(eintraege, anzeigezeitpunkte)
      .slice(0, MAX_TREFFER)
      .map((gesetz) => ({ art: 'installiert', ...trefferKopfangaben(gesetz) }));
  return berechneSuchtreffer(
    suchtext,
    eintraege,
    aktivesGesetz,
    importindexEintraege,
    euDurchfuehrungsaktSuche,
    anzeigezeitpunkte,
    aktivesElementId,
    'standard',
  );
}

const lesbareNachAnzeige = (
  eintraege: readonly Suchverzeichniseintrag[],
  anzeigezeitpunkte?: Anzeigezeitpunkte,
) =>
  sortiereNachAnzeige(
    eintraege.filter((e): e is LesbarerSuchverzeichniseintrag => e.status === 'in-ordnung'),
    anzeigezeitpunkte,
  );

/** Modulintern: Suche für eine nicht leere Eingabe im gewählten Modus.
 * Das längste bekannte Kurztitelsuffix grenzt den Titel von der Normangabe ab.
 * Exakte Gesetzeseingaben stehen vor dem bisherigen Namen-Fallback. */
export function berechneSuchtreffer(
  suchtext: string,
  eintraege: readonly Suchverzeichniseintrag[],
  aktivesGesetz: GesetzDarstellung | null,
  importindexEintraege: ImportindexEintraege | null,
  euDurchfuehrungsaktSuche: boolean,
  anzeigezeitpunkte: Anzeigezeitpunkte | undefined,
  aktivesElementId: string | null | undefined,
  modus: Suchmodus,
): SucheTreffer[] {
  const gesetze = lesbareNachAnzeige(eintraege, anzeigezeitpunkte);
  const anzeige = vergleicheNachAnzeige(anzeigezeitpunkte);
  const aktiverEintrag = aktivesGesetz ? findeGesetz(gesetze, aktivesGesetz) : undefined;
  const q = kurztitelVergleichsform(suchtext).trim();
  const anfrage = parseSuchanfrage(suchtext);
  const vorbereitung = importindexEintraege
    ? IMPORTINDEX_KATEGORIEN.map((quelle) =>
        bereiteImportindexVor(importindexEintraege[quelle], quelle),
      )
    : [];
  const eu = vorbereitung.find((v) => v.kandidaten[0]?.quelle === NORMGEBER_EU);
  const sichtbar = (k: { durchfuehrungsakt: boolean; titel: { kurz: string } }) =>
    euDurchfuehrungsaktSuche || !k.durchfuehrungsakt || k.titel.kurz === q;
  const referenzen = new Set(gesetze.map(gesetzesreferenzSchluessel));
  let laenge = 0;
  let gesetzQuery = anfrage.gesetzQuery;
  const passend = (namen: Suchname[]) => {
    let bester: Suchname | undefined;
    for (const name of namen) {
      const n = name.name.trim().length;
      if (n > (bester?.name.trim().length ?? 0) && anfrageFuerKurztitel(anfrage, name.name))
        bester = name;
    }
    if (bester && bester.name.trim().length > laenge) {
      laenge = bester.name.trim().length;
      gesetzQuery = bester.name;
    }
    return bester;
  };
  const namen = new Map<SucheTreffer, Suchname>();
  const gesetzesnamen = new Map<LesbarerSuchverzeichniseintrag, Suchname>();
  const treffernamen = new Map<string, Suchname>();
  gesetze.forEach((g) => {
    const k =
      g.normgeber === NORMGEBER_EU
        ? eu?.nachReferenz.get(gesetzesreferenzSchluessel(g))
        : undefined;
    const name = passend(k && sichtbar(k) ? k.namen : [{ name: g.kurztitel }]);
    if (name) {
      gesetzesnamen.set(g, name);
      treffernamen.set(gesetzesreferenzSchluessel(g), name);
    }
  });
  const angebote: SucheTreffer[] = [];
  const titel = new Map<SucheTreffer, { kurz: string; lang: string }>();
  sammleIndexangebote(vorbereitung, sichtbar, passend, referenzen, angebote, namen, titel);
  const suchname = (t: SucheTreffer) =>
    t.art === 'installiert'
      ? treffernamen.get(gesetzesreferenzSchluessel(t.gesetzesreferenz))
      : namen.get(t);
  const exakt = (t: SucheTreffer) => suchname(t)?.name.trim().length === laenge;
  const normgeber = (t: SucheTreffer) =>
    t.art === 'installiert' ? t.gesetzesreferenz.normgeber : (t.eintrag.normgeber ?? t.quelle);
  const rang = (a: SucheTreffer, b: SucheTreffer) =>
    vergleicheSuchNormgeber(normgeber(a), normgeber(b), gesetzQuery);
  const exakteInstallierte = gesetze
    .filter((g) => gesetzesnamen.get(g)?.name.trim().length === laenge)
    .sort((a, b) => anzeige(a, b) || vergleicheSuchNormgeber(a.normgeber, b.normgeber, gesetzQuery))
    .flatMap((g) =>
      bildeNormtreffer(
        anfrage,
        g,
        true,
        gesetzesnamen.get(g)?.gefundenUeber,
        g === aktiverEintrag ? aktivesElementId : undefined,
        g === aktiverEintrag ? aktivesGesetz : null,
      ),
    );
  // Vor der Titelrelevanz gilt bei exakten Namen die feste Quellenreihenfolge.
  const quellen = [NORMGEBER_DE_BUND, NORMGEBER_EU, NORMGEBER_DE_BW];
  const exakteAngebote = angebote
    .filter(exakt)
    .sort((a, b) => {
      if (a.art !== 'index' || b.art !== 'index') return 0;
      return quellen.indexOf(a.quelle) - quellen.indexOf(b.quelle);
    })
    .sort(rang);
  const normaleInstallierte = berechneNormUndTitelTreffer(
    suchtext,
    gesetze,
    aktivesGesetz,
    aktiverEintrag,
    anzeige,
    aktivesElementId,
    modus,
  );
  const normaleAngebote = anfrage.gesetzQuery
    ? filtereUndSortiereNachTitel(
        angebote,
        kurztitelVergleichsform(anfrage.gesetzQuery),
        (t) => titel.get(t) ?? { kurz: '', lang: '' },
        (a, b) => vergleicheSuchNormgeber(normgeber(a), normgeber(b), anfrage.gesetzQuery),
        undefined,
        modus === 'vorschlag' ? (a, b) => importrang(a) - importrang(b) : undefined,
      )
    : [];
  const titelExakt = (t: SucheTreffer) =>
    kurztitelVergleichsform(
      t.art === 'installiert' ? t.gesetzesreferenz.kurztitel : t.eintrag.kurztitel,
    ).trim() === kurztitelVergleichsform(anfrage.gesetzQuery);
  const normal = [
    ...normaleInstallierte.filter(titelExakt),
    ...normaleAngebote.filter(titelExakt),
    ...normaleInstallierte.filter((t) => !titelExakt(t)),
    ...normaleAngebote.filter((t) => !titelExakt(t)),
  ];
  return [...exakteInstallierte, ...exakteAngebote, ...normal.filter((t) => !exakt(t))]
    .slice(0, MAX_TREFFER)
    .map((t) => {
      const name = suchname(t);
      return name?.gefundenUeber ? { ...t, gefundenUeber: name.gefundenUeber } : t;
    });
}

function sammleIndexangebote(
  vorbereitung: ReturnType<typeof bereiteImportindexVor>[],
  sichtbar: (k: ReturnType<typeof bereiteImportindexVor>['kandidaten'][number]) => boolean,
  passend: (namen: Suchname[]) => Suchname | undefined,
  referenzen: Set<string>,
  angebote: SucheTreffer[],
  namen: Map<SucheTreffer, Suchname>,
  titel: Map<SucheTreffer, { kurz: string; lang: string }>,
) {
  for (const v of vorbereitung)
    for (const k of v.kandidaten) {
      if (!sichtbar(k)) continue;
      const name = passend(k.namen);
      if (referenzen.has(k.referenz)) continue;
      const treffer: SucheTreffer = { art: 'index', eintrag: k.eintrag, quelle: k.quelle };
      angebote.push(treffer);
      titel.set(treffer, k.titel);
      if (name) namen.set(treffer, name);
    }
}

/** Exakte Kurztitel stehen vor Teiltreffern, importierte vor namensgleichen Angeboten.
 * Für beide Bestände gilt derselbe Normgebervorrang; weitere Angebote nur im Namen-Fallback.
 * Reine Normsuche bevorzugt im Standardmodus das aktive Gesetz, dann alle; im Vorschlagsmodus
 * folgen auf das aktive Gesetz stets die übrigen nach Anzeige. Titelrelevanz bleibt erhalten.
 * Wird nur für nicht leere Suchanfragen aufgerufen; die Begrenzung erfolgt im Aufrufer. */
function berechneNormUndTitelTreffer(
  suchtext: string,
  gesetze: LesbarerSuchverzeichniseintrag[],
  aktivesGesetz: GesetzDarstellung | null,
  aktiverEintrag: LesbarerSuchverzeichniseintrag | undefined,
  anzeige: (a: Gesetzesreferenz, b: Gesetzesreferenz) => number,
  aktivesElementId: string | null | undefined,
  modus: Suchmodus,
): SucheTreffer[] {
  const q = suchtext.trim();

  const anfrage = parseSuchanfrage(q);
  const gesetzQ = kurztitelVergleichsform(anfrage.gesetzQuery);
  // Reine Zahlen-/Erwägungsgrund-Eingabe ohne Gesetzeseingabe (z.B. „433",
  // „229 3" oder „e1"): primär nur im aktiven Gesetz, Fallback auf alle
  // Gesetze siehe unten.
  const nurZahlModus =
    !gesetzQ &&
    (anfrage.normNummer !== null ||
      anfrage.artikelNummer !== null ||
      anfrage.erwaegungsgrundNummer !== null);

  let kandidaten: LesbarerSuchverzeichniseintrag[];

  if (!gesetzQ) {
    // Keine Gesetzeseingabe → bei reiner Zahlen-Suche zunächst nur das aktive
    // Gesetz (Fallback auf alle Gesetze weiter unten). Ist kein Gesetz aktiv
    // (leerer Tab) oder ist gar keine Zahl angegeben, sofort alle Gesetze.
    kandidaten = nurZahlModus && aktiverEintrag ? [aktiverEintrag] : gesetze;
  } else {
    kandidaten = filtereUndSortiereNachTitel(
      gesetze,
      gesetzQ,
      (g) => ({
        kurz: kurztitelVergleichsform(g.kurztitel).trim(),
        lang: kurztitelVergleichsform(g.langtitel),
      }),
      (a, b) => vergleicheSuchNormgeber(a.normgeber, b.normgeber, gesetzQ),
      anzeige,
    );
  }

  const suche = (liste: LesbarerSuchverzeichniseintrag[], gemeint: boolean): SucheTreffer[] =>
    liste.flatMap((g) =>
      bildeNormtreffer(
        anfrage,
        g,
        gemeint || kurztitelVergleichsform(g.kurztitel).trim() === gesetzQ,
        undefined,
        g === aktiverEintrag ? aktivesElementId : undefined,
        g === aktiverEintrag ? aktivesGesetz : null,
      ),
    );
  if (nurZahlModus && modus === 'vorschlag')
    return sucheNormBisObergrenze(gesetze, aktiverEintrag, (g) => suche([g], g === aktiverEintrag));
  const treffer = suche(kandidaten, nurZahlModus && !!aktiverEintrag);
  // Nur ein tatsächlicher Treffer im aktiven Gesetz verhindert den Rückfall.
  return nurZahlModus && aktiverEintrag && treffer.length === 0 ? suche(gesetze, false) : treffer;
}

/** Aktives Gesetz mit gemeintem Kontext, danach die nach Anzeige sortierten übrigen Gesetze
 * mit strengem Treffer; keine weiteren Gesetze, sobald die Obergrenze erreicht ist. */
function sucheNormBisObergrenze(
  gesetze: LesbarerSuchverzeichniseintrag[],
  aktiverEintrag: LesbarerSuchverzeichniseintrag | undefined,
  suche: (g: LesbarerSuchverzeichniseintrag) => SucheTreffer[],
): SucheTreffer[] {
  const reihenfolge = aktiverEintrag
    ? [aktiverEintrag, ...gesetze.filter((g) => g !== aktiverEintrag)]
    : gesetze;
  const gesammelt: SucheTreffer[] = [];
  for (const g of reihenfolge) {
    gesammelt.push(...suche(g));
    if (gesammelt.length >= MAX_TREFFER) break;
  }
  return gesammelt;
}

function trefferKopfangaben(gesetz: { kurztitel: string; normgeber: string; langtitel: string }) {
  return {
    gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
    langtitel: gesetz.langtitel,
  };
}
