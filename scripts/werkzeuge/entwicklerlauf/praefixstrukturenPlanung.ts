// praefixstrukturenPlanung.ts
// Planungsregeln der Aktion `praefixstrukturen` (nur Bund/BW): Vorrang vorhandener Befunde jeder
// Statusart, vorhandenes GesetzesXML als einzige Eingabe, Listenarchivierung bei `neu`. Ändert nichts.
import { lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import {
  liesPraefixstrukturXml,
  schreibePraefixstrukturXml,
} from '@/lib/import/intern/praefixstruktur/praefixstrukturXml';
import { pruefeEchtenPfad } from './gesetzeArbeitsbestand';
import { PRAEFIXLISTENORDNER, type Praefixnormgeber } from './gesetzeArchiv';
import { GesetzeAufrufFehler } from './gesetzeArgumente';
import type { AufgeloesteAuswahl } from './gesetzeAuswahl';
import { anzeige, planeDateiauftraege, type GesetzePlan } from './gesetzePlanung';
import type { GrundbestandQuellen } from './grundbestand';

const PRAEFIXNORMGEBER: readonly string[] = ['de-bund', 'de-bw'] satisfies Praefixnormgeber[];

/** Kurztitel aller Listeneinträge (siehe `praefixlistenKurztitel`). */
export type PraefixlistenLeser = (xml: string, normgeber: Praefixnormgeber) => string[];

/** Kurztitel aller Einträge (jede Statusart) in Listenschreibweise; Formatfehler werfen. */
export function praefixlistenKurztitel(xml: string, normgeber: Praefixnormgeber): string[] {
  return liesPraefixstrukturXml(xml, normgeber).eintraege.map((e) => e.kurztitel);
}

/**
 * Entfernt die Einträge der genannten Kurztitel (Vergleichsform) und serialisiert den Rest.
 * Idempotent: Ohne passende Einträge entsteht derselbe Text. Formatfehler werfen.
 */
export function entfernePraefixlistenEintraege(
  xml: string,
  normgeber: Praefixnormgeber,
  kurztitel: readonly string[],
): string {
  const entfernen = new Set(kurztitel.map(kurztitelVergleichsform));
  const { eintraege } = liesPraefixstrukturXml(xml, normgeber);
  const rest = eintraege.filter((e) => !entfernen.has(kurztitelVergleichsform(e.kurztitel)));
  if (rest.length === eintraege.length) return xml;
  return schreibePraefixstrukturXml(normgeber, rest, new Date(), xml);
}

export const praefixliste = (repository: string, normgeber: string) =>
  resolve(repository, PRAEFIXLISTENORDNER, `${normgeber}.xml`);

/**
 * Plant ohne Änderungen. Ein vorhandener Befund (Struktur oder `leer`) hat ohne `neu`
 * Vorrang, auch bei fehlendem GesetzesXML. Mit `neu` werden vorhandene Befunde der Auswahl zum
 * Entfernen nach Sicherung der ganzen Liste vorgesehen und das Gesetz neu ausgewertet. Eine breite
 * Auswahl umfasst die Gesetze mit lokalem GesetzesXML. EU-Gesetze einer gemischten Auswahl sind
 * außerhalb des Umfangs; eine reine EU-Auswahl wirft `GesetzeAufrufFehler`. Unlesbare Listen werfen.
 */
export function planePraefixstrukturen(
  repository: string,
  auswahl: AufgeloesteAuswahl,
  quellen: GrundbestandQuellen,
  lies: PraefixlistenLeser,
  anzahl?: number,
  neu = false,
): GesetzePlan {
  const ausserhalb: string[] = [];
  const umfang = beschraenkeAufPraefixnormgeber(auswahl, ausserhalb);
  const befunde = new Map<string, Set<string>>();
  const entfernen = new Map<string, string[]>();
  const plan = planeDateiauftraege(
    repository,
    umfang,
    quellen,
    {
      arten: () => ['gesetzesxml'],
      breit: () => ['gesetzesxml'],
      planeGesetz(normgeber, eintrag, dateien, archiv) {
        let liste = befunde.get(normgeber);
        if (!liste) {
          liste = liesBefunde(repository, normgeber as Praefixnormgeber, lies);
          befunde.set(normgeber, liste);
        }
        if (liste.has(kurztitelVergleichsform(eintrag.kurztitel))) {
          if (archiv === false) return 'vorhanden';
          entfernen.set(normgeber, [...(entfernen.get(normgeber) ?? []), eintrag.kurztitel]);
        }
        const xml = dateien('gesetzesxml');
        if (!xml) return 'GesetzesXML fehlt';
        if (xml.dateien.length > 1) return `mehrdeutiges GesetzesXML: ${xml.dateien.join(', ')}`;
        return { ...eintrag, dateien: { gesetzesxml: xml.referenz.kurztitel } };
      },
    },
    anzahl,
    neu,
  );
  plan.ausserhalb = ausserhalb;
  plan.listen = [...entfernen].map(([normgeber, kurztitel]) => ({
    datei: praefixliste(repository, normgeber),
    entfernen: kurztitel,
  }));
  return plan;
}

function beschraenkeAufPraefixnormgeber(
  auswahl: AufgeloesteAuswahl,
  ausserhalb: string[],
): AufgeloesteAuswahl {
  const nurEu = new GesetzeAufrufFehler('Präfixstrukturen gibt es nur für de-bund und de-bw.');
  if (auswahl.art === 'breit') {
    const normgeber = auswahl.normgeber.filter((n) => PRAEFIXNORMGEBER.includes(n));
    if (!normgeber.length) throw nurEu;
    return { art: 'breit', normgeber };
  }
  const referenzen = auswahl.referenzen.filter((r) => {
    const imUmfang = PRAEFIXNORMGEBER.includes(r.normgeber);
    if (!imUmfang) ausserhalb.push(anzeige(r.normgeber, r.kurztitel));
    return imUmfang;
  });
  if (!referenzen.length) throw nurEu;
  return { art: 'explizit', referenzen };
}

/** Vergleichsformen aller Befunde der Liste; eine fehlende Liste hat keine Befunde. */
function liesBefunde(
  repository: string,
  normgeber: Praefixnormgeber,
  lies: PraefixlistenLeser,
): Set<string> {
  const datei = praefixliste(repository, normgeber);
  pruefeEchtenPfad(resolve(datei, '..'));
  const art = lstatSync(datei, { throwIfNoEntry: false });
  if (!art) return new Set();
  if (!art.isFile()) throw new Error(`Präfixliste ist keine reguläre Datei: ${datei}`);
  try {
    return new Set(lies(readFileSync(datei, 'utf8'), normgeber).map(kurztitelVergleichsform));
  } catch (fehler) {
    throw new Error(
      `Präfixliste nicht lesbar: ${datei}: ${fehler instanceof Error ? fehler.message : String(fehler)}`,
      { cause: fehler },
    );
  }
}
