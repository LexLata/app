// Statische Suchdaten zu einer Momentaufnahme des Suchverzeichnisses.
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { anfrageFuerKurztitelAbPosition } from '@/lib/domain/app/oeffnen/oeffnenAnfrage';
import { suchnamensuffixe, type ImportindexKandidat } from './oeffnenVorberechnung';
import { gesetzesrangNachSchluessel } from '@/lib/domain/app/oeffnen/gesetzesrangliste';
import type { Suchname } from './oeffnenNamen';
import type { LesbarerSuchverzeichniseintrag, Suchverzeichniseintrag } from './suchverzeichnis';

export interface VorbereitetesGesetz {
  eintrag: LesbarerSuchverzeichniseintrag;
  referenz: string;
  titel: { kurz: string; lang: string };
  normgeber: string;
  rang: number;
}

interface Vorbereitung {
  readonly gesetze: readonly VorbereitetesGesetz[];
  readonly nachReferenz: ReadonlyMap<string, readonly VorbereitetesGesetz[]>;
  readonly nachSuchname: ReadonlyMap<string, readonly VorbereitetesGesetz[]>;
}

const vorbereitungen = new WeakMap<readonly Suchverzeichniseintrag[], Vorbereitung>();

/** Vorwärmung der Öffnen-Suchdaten installierter Gesetze für eine Momentaufnahme. */
export function bereiteInstallierteOeffnenSuchdatenVor(
  eintraege: readonly Suchverzeichniseintrag[],
): void {
  holeInstalliertVorbereitung(eintraege);
}

export function holeInstalliertVorbereitung(
  eintraege: readonly Suchverzeichniseintrag[],
): Vorbereitung {
  const vorhanden = vorbereitungen.get(eintraege);
  if (vorhanden) return vorhanden;
  const gesetze: VorbereitetesGesetz[] = [];
  const nachReferenz = new Map<string, VorbereitetesGesetz[]>();
  const nachSuchname = new Map<string, VorbereitetesGesetz[]>();
  const zuordnen = (
    tabelle: Map<string, VorbereitetesGesetz[]>,
    schluessel: string,
    gesetz: VorbereitetesGesetz,
  ) => {
    const liste = tabelle.get(schluessel);
    if (liste) liste.push(gesetz);
    else tabelle.set(schluessel, [gesetz]);
  };
  for (const eintrag of eintraege) {
    if (eintrag.status !== 'in-ordnung') continue;
    const referenz = gesetzesreferenzSchluessel(eintrag);
    const gesetz = {
      eintrag,
      referenz,
      normgeber: eintrag.normgeber,
      rang: gesetzesrangNachSchluessel(referenz),
      titel: {
        kurz: kurztitelVergleichsform(eintrag.kurztitel.trim()),
        lang: kurztitelVergleichsform(eintrag.langtitel),
      },
    };
    gesetze.push(gesetz);
    zuordnen(nachReferenz, gesetz.referenz, gesetz);
    if (gesetz.titel.kurz) zuordnen(nachSuchname, gesetz.titel.kurz, gesetz);
  }
  const vorbereitung = { gesetze, nachReferenz, nachSuchname };
  vorbereitungen.set(eintraege, vorbereitung);
  return vorbereitung;
}

interface Importnamen {
  nachReferenz: ReadonlyMap<string, ImportindexKandidat> | undefined;
  originalnamen: ReadonlyMap<ImportindexKandidat, Suchname>;
  egnamen: ReadonlyMap<ImportindexKandidat, Suchname>;
  sichtbar: (kandidat: ImportindexKandidat) => boolean;
}

/** Schlägt nur mögliche Namenssuffixe nach. EU-Aliase hängen vom aktuell verwendeten Index ab. */
export function loeseInstallierteSuchnamenAuf(
  text: string,
  installiert: Vorbereitung,
  egSchluessel: Iterable<string>,
  index: Importnamen,
) {
  const { nachSuchname, nachReferenz } = installiert;
  const zugeordneterEuKandidat = (g: VorbereitetesGesetz) =>
    g.eintrag.normgeber === NORMGEBER_EU ? index.nachReferenz?.get(g.referenz) : undefined;
  const original = new Map<VorbereitetesGesetz, Suchname>();
  for (const [suffix, beginn] of suchnamensuffixe(text)) {
    for (const g of nachSuchname.get(suffix) ?? []) {
      const k = zugeordneterEuKandidat(g);
      // Ein sichtbarer EU-Eintrag bestimmt auch den exakten Hauptkurztitel.
      if (k && index.sichtbar(k)) continue;
      const name = g.eintrag.kurztitel;
      if (anfrageFuerKurztitelAbPosition(text, name.trim(), beginn)) original.set(g, { name });
    }
  }
  const eg = loeseInstallierteEgKurztitelAuf(egSchluessel, nachSuchname, zugeordneterEuKandidat);
  ergaenzeEuNamen(index.originalnamen, index.nachReferenz, nachReferenz, original);
  ergaenzeEuNamen(index.egnamen, index.nachReferenz, nachReferenz, eg);
  return { original, eg };
}

function loeseInstallierteEgKurztitelAuf(
  egSchluessel: Iterable<string>,
  nachSuchname: Vorbereitung['nachSuchname'],
  zugeordneterEuKandidat: (g: VorbereitetesGesetz) => ImportindexKandidat | undefined,
) {
  const eg = new Map<VorbereitetesGesetz, Suchname>();
  for (const suffix of egSchluessel) {
    for (const g of nachSuchname.get(suffix) ?? []) {
      if (!zugeordneterEuKandidat(g)) eg.set(g, { name: g.eintrag.kurztitel });
    }
  }
  return eg;
}

function ergaenzeEuNamen(
  indexnamen: ReadonlyMap<ImportindexKandidat, Suchname>,
  euNachReferenz: Importnamen['nachReferenz'],
  installiertNachReferenz: Vorbereitung['nachReferenz'],
  gesetzeMitNamen: Map<VorbereitetesGesetz, Suchname>,
) {
  for (const [k, name] of indexnamen) {
    if (euNachReferenz?.get(k.originalReferenz) !== k) continue;
    for (const g of installiertNachReferenz.get(k.originalReferenz) ?? []) {
      if (g.eintrag.normgeber === NORMGEBER_EU) gesetzeMitNamen.set(g, name);
    }
  }
}
