// oeffnen.ts
// Gemeinsame Gesetzes- und Normsuche mit Importvorschlägen und kuratiertem Normgebervorrang.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import {
  sortiereNachAnzeige,
  vergleicheNachAnzeige,
  type Anzeigezeitpunkte,
} from './oeffnenAnzeige';

import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { IMPORTINDEX_KATEGORIEN, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { Suchverzeichniseintrag } from './suchbestand/suchverzeichnis';
import {
  holeInstalliertVorbereitung,
  loeseInstallierteSuchnamenAuf,
  type VorbereitetesGesetz,
} from './suchbestand/oeffnenInstallierte';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { bildeNormtreffer, type SucheTrefferNorm } from './normsuche/oeffnenNormtreffer';
export { loeseNormzielAuf } from './normsuche/oeffnenNormtreffer';
import { filtereUndSortiereNachTitel, vergleicheSuchNormgeber } from './oeffnenTitel';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  holeImportindexVorbereitung,
  type ImportindexEintraege,
  loeseExakteImportindexSuchnamenAuf,
  loeseExakteEgSuchnamenAuf,
} from './suchbestand/oeffnenVorberechnung';
import { gesetzesrang } from './gesetzesrangliste';
import type { ImportindexSucheEintrag } from '@/lib/domain/importindex/importindexSucheEintrag';

import { type Suchname } from './suchbestand/oeffnenNamen';
import { parseSuchanfrage, egSuchanfragen, type Suchanfrage } from './oeffnenAnfrage';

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
      /** Tatsächlich zugeordneter Suchname für die Normauflösung nach dem Import. */
      egSuchname?: string;
    };

// Je Indexeintrag einmal ermittelt; der Sortiervergleich läuft sonst O(n log n) mal.
const importraenge = new WeakMap<ImportindexSucheEintrag, number>();
const importrang = (k: Indexkandidat) => {
  let rang = importraenge.get(k.eintrag);
  if (rang === undefined) {
    rang = gesetzesrang({
      kurztitel: k.eintrag.kurztitel,
      normgeber: importNormgeber(k),
    });
    importraenge.set(k.eintrag, rang);
  }
  return rang;
};

const importNormgeber = (k: Indexkandidat) => k.eintrag.normgeber ?? k.quelle;

// Alle Suchanfragen werden nach vollständiger Sortierung auf höchstens 30 Treffer begrenzt.
export const MAX_TREFFER = 30;

/** Jede Gesetzeseingabe braucht eine Importindexprüfung, auch bei einem importierten Namenstreffer.
 * Andere Normgeber können denselben Kurztitel anbieten; reine Normsuche braucht keinen Importindex. */
export function brauchtImportindexPruefung(suchtext: string): boolean {
  return brauchtIndexFuerAnfrage(parseSuchanfrage(suchtext));
}

export function brauchtIndexFuerAnfrage(anfrage: Suchanfrage): boolean {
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

/** Gemeinsame Trefferberechnung. Leere Eingabe liefert installierte Gesetze nach Anzeige. */
export function berechneTreffer(
  suchtext: string,
  eintraege: readonly Suchverzeichniseintrag[],
  aktivesGesetz: GesetzDarstellung | null,
  importindexEintraege: ImportindexEintraege | null,
  euDurchfuehrungsaktSuche = false,
  anzeigezeitpunkte?: Anzeigezeitpunkte,
  aktivesElementId?: string | null,
): SucheTreffer[] {
  if (!suchtext.trim())
    return sortiereNachAnzeige(holeInstalliertVorbereitung(eintraege).gesetze, anzeigezeitpunkte)
      .slice(0, MAX_TREFFER)
      .map((gesetz) => ({ art: 'installiert', ...trefferKopfangaben(gesetz.eintrag) }));
  return berechneSuchtreffer(
    parseSuchanfrage(suchtext),
    eintraege,
    aktivesGesetz,
    importindexEintraege,
    euDurchfuehrungsaktSuche,
    anzeigezeitpunkte,
    aktivesElementId,
  );
}

/** Suche für eine nicht leere Eingabe.
 * Das längste bekannte Kurztitelsuffix grenzt den Titel von der Normangabe ab.
 * Exakte Gesetzeseingaben stehen vor dem bisherigen Namen-Fallback. */
export function berechneSuchtreffer(
  anfrage: Suchanfrage,
  eintraege: readonly Suchverzeichniseintrag[],
  aktivesGesetz: GesetzDarstellung | null,
  importindexEintraege: ImportindexEintraege | null,
  euDurchfuehrungsaktSuche: boolean,
  anzeigezeitpunkte: Anzeigezeitpunkte | undefined,
  aktivesElementId: string | null | undefined,
): SucheTreffer[] {
  const installiert = holeInstalliertVorbereitung(eintraege);
  const { gesetze, nachReferenz } = installiert;
  const anzeige = vergleicheNachAnzeige(anzeigezeitpunkte);
  const aktiverEintrag = aktivesGesetz
    ? nachReferenz.get(gesetzesreferenzSchluessel(aktivesGesetz))?.[0]
    : undefined;
  const text = anfrage.suchtext ?? '';
  const q = kurztitelVergleichsform(text);
  const gesetzQ = kurztitelVergleichsform(anfrage.gesetzQuery);
  const vorbereitung = importindexEintraege
    ? holeImportindexVorbereitung(importindexEintraege)
    : [];
  const eu = vorbereitung.find((v) => v.kandidaten[0]?.quelle === NORMGEBER_EU);
  const sichtbar = (k: { durchfuehrungsakt: boolean; titel: { kurz: string } }) =>
    euDurchfuehrungsaktSuche || !k.durchfuehrungsakt || k.titel.kurz === q;
  const egAnfragen = egSuchanfragen(text);
  const originalnamen = loeseExakteImportindexSuchnamenAuf(text, vorbereitung, sichtbar);
  const egnamen = loeseExakteEgSuchnamenAuf(egAnfragen.keys(), vorbereitung, sichtbar);
  const original = neueNamensklasse(anfrage.gesetzQuery);
  const eg = neueNamensklasse(anfrage.gesetzQuery);
  const installierteNamen = loeseInstallierteSuchnamenAuf(text, installiert, egAnfragen.keys(), {
    nachReferenz: eu?.nachReferenz,
    originalnamen,
    egnamen,
    sichtbar,
  });
  original.beruecksichtigeGesetze(installierteNamen.original, anzeige);
  eg.beruecksichtigeGesetze(installierteNamen.eg, anzeige);
  original.beruecksichtigeAngebote(originalnamen, nachReferenz);
  eg.beruecksichtigeAngebote(egnamen, nachReferenz);
  const quellen = [NORMGEBER_DE_BUND, NORMGEBER_EU, NORMGEBER_DE_BW];

  function exakteTreffer(klasse: ReturnType<typeof neueNamensklasse>, istEgVariante = false) {
    const query = klasse.gesetzQuery();
    const installierte = [...klasse.gesetze.keys()]
      .filter((g) => klasse.istLaengsterName(klasse.gesetze.get(g)))
      .filter((g) => !istEgVariante || !original.istLaengsterName(original.gesetze.get(g)))
      .sort(
        (a, b) =>
          anzeige(a, b) || vergleicheSuchNormgeber(a.eintrag.normgeber, b.eintrag.normgeber, query),
      )
      .flatMap((g) => {
        const name = klasse.gesetze.get(g);
        return bildeNormtreffer(
          istEgVariante ? { ...anfrage, egSuchname: name?.name } : anfrage,
          g.eintrag,
          true,
          name?.gefundenUeber,
          g === aktiverEintrag ? aktivesElementId : undefined,
          g === aktiverEintrag ? aktivesGesetz : null,
        );
      });
    const angebote = [...klasse.angebote.keys()]
      .filter(klasse.istExaktesAngebot)
      .filter((k) => !istEgVariante || !original.istExaktesAngebot(k))
      .sort(
        (a, b) =>
          vergleicheSuchNormgeber(importNormgeber(a), importNormgeber(b), query) ||
          quellen.indexOf(a.quelle) - quellen.indexOf(b.quelle),
      );
    return { installierte, angebote };
  }
  const normaleInstallierte = berechneNormUndTitelTreffer(
    anfrage,
    gesetzQ,
    gesetze,
    aktivesGesetz,
    aktiverEintrag,
    anzeige,
    anzeigezeitpunkte,
    aktivesElementId,
  );
  const normaleAngebote = gesetzQ
    ? filtereUndSortiereNachTitel(
        vorbereitung.map((v) => v.kandidaten),
        gesetzQ,
        (k) => k.titel,
        (a, b) => vergleicheSuchNormgeber(importNormgeber(a), importNormgeber(b), gesetzQ),
        undefined,
        importrang,
        (k) =>
          sichtbar(k) &&
          !nachReferenz.has(k.referenz) &&
          !original.istExaktesAngebot(k) &&
          !eg.istExaktesAngebot(k),
      )
    : [];
  const istExakterHauptkurztitel = (t: SucheTreffer) =>
    t.art === 'installiert' &&
    nachReferenz.get(gesetzesreferenzSchluessel(t.gesetzesreferenz))?.[0]?.titel.kurz === gesetzQ;
  const installierte = normaleInstallierte.filter(
    (t) => !original.istExakterInstallierter(t) && !eg.istExakterInstallierter(t),
  );
  const treffer: SucheTreffer[] = [];
  function ergaenzeInstallierte(liste: SucheTreffer[]) {
    for (const t of liste) {
      if (treffer.length === MAX_TREFFER) break;
      const name = original.nameFuerInstallierten(t);
      treffer.push(
        !t.gefundenUeber && name?.gefundenUeber ? { ...t, gefundenUeber: name.gefundenUeber } : t,
      );
    }
  }
  function ergaenzeAngebote(liste: Indexkandidat[], istEgVariante = false) {
    for (const k of liste) {
      if (treffer.length === MAX_TREFFER) break;
      const name = istEgVariante ? eg.angebote.get(k) : original.angebote.get(k);
      treffer.push({
        art: 'index',
        eintrag: k.eintrag,
        quelle: k.quelle,
        ...(istEgVariante && name ? { egSuchname: name.name } : {}),
        ...(name?.gefundenUeber ? { gefundenUeber: name.gefundenUeber } : {}),
      });
    }
  }
  const exaktOriginal = exakteTreffer(original);
  const exaktEg = exakteTreffer(eg, true);
  ergaenzeInstallierte(exaktOriginal.installierte);
  ergaenzeAngebote(exaktOriginal.angebote);
  ergaenzeInstallierte(exaktEg.installierte);
  ergaenzeAngebote(exaktEg.angebote, true);
  ergaenzeInstallierte(installierte.filter(istExakterHauptkurztitel));
  ergaenzeAngebote(normaleAngebote.filter((k) => k.titel.kurz === gesetzQ));
  ergaenzeInstallierte(installierte.filter((t) => !istExakterHauptkurztitel(t)));
  ergaenzeAngebote(normaleAngebote.filter((k) => k.titel.kurz !== gesetzQ));
  return treffer;
}

type Indexkandidat = ReturnType<typeof holeImportindexVorbereitung>[number]['kandidaten'][number];

function neueNamensklasse(gesetzQuery: string) {
  let laenge = 0;
  const gesetze = new Map<VorbereitetesGesetz, Suchname>();
  const referenzen = new Map<string, Suchname>();
  const angebote = new Map<Indexkandidat, Suchname>();
  function beruecksichtigeName(name: Suchname) {
    const namenslaenge = name.name.trim().length;
    if (namenslaenge > laenge) {
      laenge = namenslaenge;
      gesetzQuery = name.name;
    }
  }
  const nameFuerInstallierten = (t: SucheTreffer) =>
    t.art === 'installiert'
      ? referenzen.get(gesetzesreferenzSchluessel(t.gesetzesreferenz))
      : undefined;
  const istLaengsterName = (name: Suchname | undefined) => name?.name.trim().length === laenge;
  return {
    gesetze,
    angebote,
    gesetzQuery: () => gesetzQuery,
    nameFuerInstallierten,
    istLaengsterName,
    istExakterInstallierter: (t: SucheTreffer) =>
      laenge > 0 && istLaengsterName(nameFuerInstallierten(t)),
    istExaktesAngebot: (k: Indexkandidat) => laenge > 0 && istLaengsterName(angebote.get(k)),
    beruecksichtigeGesetze(
      namen: ReadonlyMap<VorbereitetesGesetz, Suchname>,
      anzeige: (a: VorbereitetesGesetz, b: VorbereitetesGesetz) => number,
    ) {
      // Bei gleich langen Namen gilt weiterhin die Reihenfolge nach letzter Anzeige.
      const nachAnzeige = [...namen].sort(
        ([a], [b]) => anzeige(a, b) || a.reihenfolge - b.reihenfolge,
      );
      for (const [gesetz, name] of nachAnzeige) {
        beruecksichtigeName(name);
        gesetze.set(gesetz, name);
        referenzen.set(gesetz.referenz, name);
      }
    },
    beruecksichtigeAngebote(
      namen: ReadonlyMap<Indexkandidat, Suchname>,
      installiert: ReadonlyMap<string, readonly VorbereitetesGesetz[]>,
    ) {
      // Der direkte Namensnachschlag folgt Suffixen, nicht der ursprünglichen Indexreihenfolge.
      const nachIndexreihenfolge = [...namen].sort(
        ([a], [b]) =>
          IMPORTINDEX_KATEGORIEN.indexOf(a.quelle) - IMPORTINDEX_KATEGORIEN.indexOf(b.quelle) ||
          a.reihenfolge - b.reihenfolge,
      );
      for (const [kandidat, name] of nachIndexreihenfolge) {
        beruecksichtigeName(name);
        if (!installiert.has(kandidat.referenz)) angebote.set(kandidat, name);
      }
    },
  };
}

/** Ordnet passende installierte Gesetze nach Titelrelevanz oder bei reiner Normeingabe
 * nach aktivem Gesetz und letzter Anzeige. */
function berechneNormUndTitelTreffer(
  anfrage: Suchanfrage,
  gesetzQ: string,
  gesetze: readonly VorbereitetesGesetz[],
  aktivesGesetz: GesetzDarstellung | null,
  aktiverEintrag: VorbereitetesGesetz | undefined,
  anzeige: (a: VorbereitetesGesetz, b: VorbereitetesGesetz) => number,
  anzeigezeitpunkte: Anzeigezeitpunkte | undefined,
  aktivesElementId: string | null | undefined,
): SucheTreffer[] {
  const suche = (g: VorbereitetesGesetz, gemeint: boolean) =>
    bildeNormtreffer(
      anfrage,
      g.eintrag,
      gemeint || g.titel.kurz === gesetzQ,
      undefined,
      g === aktiverEintrag ? aktivesElementId : undefined,
      g === aktiverEintrag ? aktivesGesetz : null,
    );
  if (!gesetzQ) {
    const sortiert = sortiereNachAnzeige(gesetze, anzeigezeitpunkte);
    const reineNormeingabe =
      anfrage.normNummer !== null ||
      anfrage.artikelNummer !== null ||
      anfrage.erwaegungsgrundNummer !== null;
    return reineNormeingabe
      ? sucheNormBisObergrenze(sortiert, aktiverEintrag, (g) => suche(g, g === aktiverEintrag))
      : sortiert.flatMap((g) => suche(g, false));
  }
  return filtereUndSortiereNachTitel(
    [gesetze],
    gesetzQ,
    (g) => g.titel,
    (a, b) => vergleicheSuchNormgeber(a.eintrag.normgeber, b.eintrag.normgeber, gesetzQ),
    anzeige,
  ).flatMap((g) => suche(g, false));
}

/** Aktives Gesetz mit gemeintem Kontext, danach die nach Anzeige sortierten übrigen Gesetze
 * mit strengem Treffer; keine weiteren Gesetze, sobald die Obergrenze erreicht ist. */
function sucheNormBisObergrenze(
  gesetze: readonly VorbereitetesGesetz[],
  aktiverEintrag: VorbereitetesGesetz | undefined,
  suche: (g: VorbereitetesGesetz) => SucheTreffer[],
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
