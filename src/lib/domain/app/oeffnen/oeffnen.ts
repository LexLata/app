// oeffnen.ts
// Gemeinsame Gesetzes- und Normsuche mit Importvorschlägen und kuratiertem Normgebervorrang.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import type { Anzeigezeitpunkte } from './oeffnenAnzeige';
import {
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import type { Suchverzeichniseintrag } from './suchbestand/suchverzeichnis';
import {
  holeInstalliertVorbereitung,
  loeseInstallierteSuchnamenAuf,
  type VorbereitetesGesetz,
} from './suchbestand/oeffnenInstallierte';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { bildeNormtreffer, type SucheTrefferNorm } from './normsuche/oeffnenNormtreffer';
export { loeseNormzielAuf } from './normsuche/oeffnenNormtreffer';
import { exakteTitelstufe, priorisiereGesetze, titelstufe } from './oeffnenTitel';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  holeImportindexVorbereitung,
  type ImportindexEintraege,
  type ImportindexKandidat,
  loeseExakteImportindexSuchnamenAuf,
  loeseExakteEgSuchnamenAuf,
} from './suchbestand/oeffnenVorberechnung';
import type { ImportindexSucheEintrag } from '@/lib/domain/importindex/importindexSucheEintrag';

import { type Suchname } from './suchbestand/oeffnenNamen';
import {
  parseSuchanfrage,
  egSuchanfragen,
  egNamensvariante,
  type Suchanfrage,
} from './oeffnenAnfrage';

// Typen

/** Quellengruppe für Suchangebote und Hinweistext; der tatsächliche Normgeber
 * kommt bei Europa-Angeboten aus dem Eintrag. `eu` umfasst CELEX und Bundles. */
export type ImportindexQuelle = ImportindexKategorie;

export const IMPORTINDEX_QUELLE_TEXT: Record<ImportindexQuelle, string> = {
  [NORMGEBER_DE_BUND]: 'gesetze-im-internet.de',
  [NORMGEBER_DE_BW]: 'landesrecht-bw.de',
  [NORMGEBER_EU]: 'eur-lex.europa.eu',
};

/** Ein einzelner Treffer des Suchoverlays: entweder ein bereits installiertes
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

/** Gemeinsame Trefferberechnung einschließlich leerer Eingabe. */
export function berechneTreffer(
  suchtext: string,
  eintraege: readonly Suchverzeichniseintrag[],
  aktivesGesetz: GesetzDarstellung | null,
  importindexEintraege: ImportindexEintraege | null,
  euDurchfuehrungsaktSuche = false,
  anzeigezeitpunkte?: Anzeigezeitpunkte,
  aktivesElementId?: string | null,
): SucheTreffer[] {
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

export function leereInstallierteTreffer(
  gesetze: readonly VorbereitetesGesetz[],
  anzeigezeitpunkte: Anzeigezeitpunkte | undefined,
  ohneReferenzdubletten = false,
): SucheTreffer[] {
  const reihenfolge = priorisiereGesetze([...gesetze], anzeigezeitpunkte);
  const treffer: SucheTreffer[] = [];
  const gesehen = new Set<string>();
  for (const { eintrag, referenz } of reihenfolge) {
    if (ohneReferenzdubletten && gesehen.has(referenz)) continue;
    if (ohneReferenzdubletten) gesehen.add(referenz);
    treffer.push({
      art: 'installiert',
      gesetzesreferenz: { kurztitel: eintrag.kurztitel, normgeber: eintrag.normgeber },
      langtitel: eintrag.langtitel,
    });
    if (treffer.length === MAX_TREFFER) break;
  }
  return treffer;
}

/** Das längste bekannte Titelsuffix grenzt Titel und Normangabe ab.
 * Die Treffergrenze gilt für die Zeilen der gemeinsam priorisierten Kandidaten. */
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
  const text = anfrage.suchtext ?? '';
  if (!text || text === '§') return leereInstallierteTreffer(gesetze, anzeigezeitpunkte);

  const aktiverEintrag = aktivesGesetz
    ? nachReferenz.get(gesetzesreferenzSchluessel(aktivesGesetz))?.[0]
    : undefined;
  const q = kurztitelVergleichsform(text);
  const gesetzQ = kurztitelVergleichsform(anfrage.gesetzQuery);
  const vorbereitung = importindexEintraege
    ? holeImportindexVorbereitung(importindexEintraege)
    : [];
  const sichtbar = (k: ImportindexKandidat) =>
    euDurchfuehrungsaktSuche || !k.durchfuehrungsakt || k.titel.kurz === q;
  const namen = ermittleSuchnamen(text, installiert, vorbereitung, sichtbar);
  const { laengsterOriginalname, laengsterEgName } = namen;

  function installierterTreffer(
    gesetz: VorbereitetesGesetz,
    gemeint: boolean,
    originalname?: Suchname,
    egName?: Suchname,
  ) {
    const aktiv = gesetz === aktiverEintrag;
    return bildeNormtreffer(
      egName ? { ...anfrage, egSuchname: egName.name } : anfrage,
      gesetz.eintrag,
      gemeint,
      (originalname ?? egName)?.gefundenUeber,
      aktiv ? aktivesElementId : undefined,
      aktiv ? aktivesGesetz : null,
    );
  }

  if (!gesetzQ && !laengsterOriginalname && !laengsterEgName) {
    const reihenfolge = priorisiereGesetze([...gesetze], anzeigezeitpunkte, '', aktiverEintrag);
    return sucheNormBisObergrenze(reihenfolge, (g) =>
      installierterTreffer(g, g === aktiverEintrag),
    );
  }

  const egVariante = egNamensvariante(gesetzQ);
  // Ein kürzerer Suffixname bleibt nur über die gewöhnliche Titelsuche zulässig.
  const erlaubtExaktenKurztitel = gesetzQ.length >= laengsterOriginalname;
  const grundstufe = (k: VorbereitetesGesetz | ImportindexKandidat) =>
    titelstufe(k.titel, gesetzQ, egVariante, erlaubtExaktenKurztitel);
  const kandidaten: Kandidat[] = installierteTitelkandidaten(gesetze, namen, grundstufe);
  ergaenzeImportangebote(
    kandidaten,
    vorbereitung,
    namen,
    grundstufe,
    nachReferenz,
    sichtbar,
    !!gesetzQ,
  );

  // Ein über seinen Namen erkanntes Gesetz erhält bei der Sortierung keinen Aktivvorrang.
  const aktiv = gesetzQ
    ? undefined
    : kandidaten.find(
        (k) => 'gesetz' in k && k.gesetz === aktiverEintrag && !k.originalname && !k.egName,
      );
  const reihenfolge = priorisiereGesetze(kandidaten, anzeigezeitpunkte, gesetzQ, aktiv);
  return sucheNormBisObergrenze(reihenfolge, (k) =>
    'quelle' in k
      ? [importtreffer(k)]
      : installierteTrefferDesTitelkandidaten(k, gesetzQ, k === aktiv, installierterTreffer),
  );
}

type InstallierteVorbereitung = ReturnType<typeof holeInstalliertVorbereitung>;
type ImportindexVorbereitung = ReturnType<typeof holeImportindexVorbereitung>;
type Grundstufe = (k: VorbereitetesGesetz | ImportindexKandidat) => number | null;
type Namenszuordnung = { originalname?: Suchname; egName?: Suchname; stufe: number };
type InstallierterKandidat = Namenszuordnung &
  VorbereitetesGesetz & { gesetz: VorbereitetesGesetz; kuerzererName?: Suchname };
type Angebotskandidat = Namenszuordnung & ImportindexKandidat;
type Kandidat = InstallierterKandidat | Angebotskandidat;

function ermittleSuchnamen(
  text: string,
  installiert: InstallierteVorbereitung,
  vorbereitung: ImportindexVorbereitung,
  sichtbar: (k: ImportindexKandidat) => boolean,
) {
  const eu = vorbereitung.find((v) => v.kandidaten[0]?.quelle === NORMGEBER_EU);
  const egAnfragen = egSuchanfragen(text);
  const originalnamen = loeseExakteImportindexSuchnamenAuf(text, vorbereitung, sichtbar);
  const egnamen = loeseExakteEgSuchnamenAuf(egAnfragen.keys(), vorbereitung, sichtbar);
  const installierteNamen = loeseInstallierteSuchnamenAuf(text, installiert, egAnfragen.keys(), {
    nachReferenz: eu?.nachReferenz,
    originalnamen,
    egnamen,
    sichtbar,
  });
  return {
    originalnamen,
    egnamen,
    installierteNamen,
    laengsterOriginalname: laengsterName(installierteNamen.original, originalnamen),
    laengsterEgName: laengsterName(installierteNamen.eg, egnamen),
  };
}

function installierteTitelkandidaten(
  gesetze: readonly VorbereitetesGesetz[],
  namen: ReturnType<typeof ermittleSuchnamen>,
  grundstufe: Grundstufe,
): InstallierterKandidat[] {
  const kandidaten: InstallierterKandidat[] = [];
  for (const gesetz of gesetze) {
    const name = namen.installierteNamen.original.get(gesetz);
    const originalname = nameMitLaenge(name, namen.laengsterOriginalname);
    const egName = originalname
      ? undefined
      : nameMitLaenge(namen.installierteNamen.eg.get(gesetz), namen.laengsterEgName);
    const stufe = exakteTitelstufe(gesetz.titel.kurz, grundstufe(gesetz), originalname, egName);
    if (stufe !== null)
      kandidaten.push({ ...gesetz, stufe, gesetz, kuerzererName: name, originalname, egName });
  }
  return kandidaten;
}

function ergaenzeImportangebote(
  kandidaten: Kandidat[],
  vorbereitung: ImportindexVorbereitung,
  namen: ReturnType<typeof ermittleSuchnamen>,
  grundstufe: Grundstufe,
  nachReferenz: InstallierteVorbereitung['nachReferenz'],
  sichtbar: (k: ImportindexKandidat) => boolean,
  hatGesetzQuery: boolean,
): void {
  const exakteAngebote = new Set<ImportindexKandidat>();
  const { originalnamen, egnamen, laengsterOriginalname, laengsterEgName } = namen;
  for (const angebot of new Set([...originalnamen.keys(), ...egnamen.keys()])) {
    const originalname = nameMitLaenge(originalnamen.get(angebot), laengsterOriginalname);
    const egName = originalname ? undefined : nameMitLaenge(egnamen.get(angebot), laengsterEgName);
    if (!originalname && !egName) continue;
    if (nachReferenz.has(angebot.referenz)) continue;
    const stufe = exakteTitelstufe(angebot.titel.kurz, grundstufe(angebot), originalname, egName);
    if (stufe === null) continue;
    kandidaten.push({ ...angebot, stufe, originalname, egName });
    exakteAngebote.add(angebot);
  }

  // Zahlentitel sind über die Namensauflösung zugeordnet. Ohne Gesetzeseingabe
  // braucht es daher keinen Durchlauf durch die übrigen Importangebote.
  if (!hatGesetzQuery) return;
  const hatExakteAngebote = exakteAngebote.size > 0;
  for (const quelle of vorbereitung) ergaenzeTeiltreffer(quelle.kandidaten);

  function ergaenzeTeiltreffer(angebote: readonly ImportindexKandidat[]) {
    for (const angebot of angebote) {
      if (hatExakteAngebote && exakteAngebote.has(angebot)) continue;
      const stufe = grundstufe(angebot);
      if (stufe === null || !sichtbar(angebot) || nachReferenz.has(angebot.referenz)) continue;
      kandidaten.push({ ...angebot, stufe, originalname: originalnamen.get(angebot) });
    }
  }
}

function nameMitLaenge(name: Suchname | undefined, laenge: number) {
  return name?.name.trim().length === laenge ? name : undefined;
}

function importtreffer(k: Angebotskandidat): SucheTreffer {
  return {
    art: 'index',
    eintrag: k.eintrag,
    quelle: k.quelle,
    ...(k.egName ? { egSuchname: k.egName.name } : {}),
    ...suchnameHinweis(k.originalname ?? k.egName),
  };
}

function installierteTrefferDesTitelkandidaten(
  k: InstallierterKandidat,
  gesetzQ: string,
  aktiv: boolean,
  suche: (
    g: VorbereitetesGesetz,
    gemeint: boolean,
    originalname?: Suchname,
    egName?: Suchname,
  ) => SucheTreffer[],
): SucheTreffer[] {
  const gemeint = !!(k.originalname || k.egName) || k.titel.kurz === gesetzQ || aktiv;
  const treffer = suche(k.gesetz, gemeint, k.originalname, k.egName);
  // Kürzere Originalnamen dienen hier weiterhin nur als Anzeigehinweis.
  const hinweis = k.kuerzererName?.gefundenUeber;
  return hinweis
    ? treffer.map((t) => (t.gefundenUeber ? t : { ...t, gefundenUeber: hinweis }))
    : treffer;
}

function laengsterName(...namensklassen: ReadonlyMap<unknown, Suchname>[]) {
  let laenge = 0;
  for (const klasse of namensklassen)
    for (const name of klasse.values()) laenge = Math.max(laenge, name.name.trim().length);
  return laenge;
}

function suchnameHinweis(name?: Suchname) {
  return name?.gefundenUeber ? { gefundenUeber: name.gefundenUeber } : {};
}

function sucheNormBisObergrenze<T>(
  kandidaten: readonly T[],
  suche: (kandidat: T) => SucheTreffer[],
): SucheTreffer[] {
  const treffer: SucheTreffer[] = [];
  for (const kandidat of kandidaten) {
    treffer.push(...suche(kandidat));
    if (treffer.length >= MAX_TREFFER) {
      treffer.length = MAX_TREFFER;
      break;
    }
  }
  return treffer;
}
