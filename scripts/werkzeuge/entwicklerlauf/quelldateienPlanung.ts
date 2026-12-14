// quelldateienPlanung.ts
// Planungsregeln der Aktion `quelldateien`: Vorrang vorhandener Quellen (EU: gültige Quellgruppe),
// Archivierung bei `neu` und Dateizuordnung für die reine Beschaffung. Ändert nichts.
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { AufgeloesteAuswahl } from './gesetzeAuswahl';
import { arbeitsdateistamm, type Dateiart } from './gesetzeArbeitsbestand';
import {
  EU_QUELLGRUPPE,
  mehrdeutigeDatei,
  planeDateiauftraege,
  pruefeLokaleEuQuellgruppe,
  type Geplant,
  type GesetzePlan,
} from './gesetzePlanung';
import type { GrundbestandQuellen } from './grundbestand';

const QUELLARTEN = (normgeber: ImportindexKategorie): Dateiart[] =>
  normgeber === 'eu' ? EU_QUELLGRUPPE : ['quelle'];

/**
 * Plant ohne Änderungen. Eine breite Auswahl umfasst den gesamten Bestand des Normgebers. Ohne
 * `neu` hat eine vorhandene Quelle (EU: eine gültige, vollständige Quellgruppe) Vorrang; eine
 * unvollständige oder ungeeignete EU-Gruppe wird neu beschafft und dabei unter den vorhandenen
 * Dateinamen ersetzt. Mit `neu` werden alle vorhandenen Quell- bzw. Gruppendateien zur
 * Archivierung vorgesehen und das Gesetz unter seinem Kurztitel neu beschafft.
 */
export function planeQuelldateien(
  repository: string,
  auswahl: AufgeloesteAuswahl,
  quellen: GrundbestandQuellen,
  anzahl?: number,
  neu = false,
): GesetzePlan {
  return planeDateiauftraege(
    repository,
    auswahl,
    quellen,
    {
      arten: QUELLARTEN,
      breit: () => 'alle',
      planeGesetz(normgeber, eintrag, dateien, archiv) {
        const arten = QUELLARTEN(normgeber);
        // Längste Endung der Dateiarten (EU: `json` vor `zip`).
        const endung = normgeber === 'de-bw' ? 'html' : normgeber === 'eu' ? 'json' : 'xml';
        if (arbeitsdateistamm(eintrag.kurztitel, endung) === undefined)
          return 'Kurztitel nicht als Dateiname darstellbar';
        const zuordnung: Geplant['dateien'] = {};
        if (archiv) {
          for (const art of arten) {
            archiv.push(...(dateien(art)?.dateien ?? []));
            zuordnung[art] = eintrag.kurztitel;
          }
          return { ...eintrag, dateien: zuordnung };
        }
        const mehrdeutig = mehrdeutigeDatei(dateien, arten);
        if (mehrdeutig) return mehrdeutig;
        const vorhanden =
          normgeber === 'eu'
            ? pruefeLokaleEuQuellgruppe(dateien, eintrag.abrufkennung) === undefined
            : dateien('quelle') !== undefined;
        if (vorhanden) return 'vorhanden';
        for (const art of arten)
          zuordnung[art] = dateien(art)?.referenz.kurztitel ?? eintrag.kurztitel;
        return { ...eintrag, dateien: zuordnung };
      },
    },
    anzahl,
    neu,
  );
}
