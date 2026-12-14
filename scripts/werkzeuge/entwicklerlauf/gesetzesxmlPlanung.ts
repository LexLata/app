// gesetzesxmlPlanung.ts
// Planungsregeln der Aktion `gesetzesxml`: Vorrang vorhandener GesetzesXML, geeignete lokale
// Quelldateien (EU: vollständig geprüfte Quellgruppe) und Dateizuordnung. Ändert nichts.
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

const EINGABEN = (normgeber: ImportindexKategorie): Dateiart[] =>
  normgeber === 'eu' ? EU_QUELLGRUPPE : ['quelle'];

/**
 * Plant ohne Änderungen. Mit `neu` wird vorhandenes GesetzesXML der Auswahl (auch bei fehlender
 * Eingabe) zur Archivierung vorgesehen und das Gesetz wie ein fehlendes geplant. Eine breite
 * Auswahl umfasst die Gesetze mit lokalen Quelldateien; fehlende oder ungeeignete Eingaben
 * (EU: unvollständige oder ungeeignete Quellgruppe) sind Eingabefehler.
 */
export function planeGesetzesxml(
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
      arten: (n) => [...EINGABEN(n), 'gesetzesxml'],
      breit: EINGABEN,
      planeGesetz(normgeber, eintrag, dateien, archiv) {
        const xml = dateien('gesetzesxml');
        if (xml && archiv) archiv.push(...xml.dateien);
        else if (xml && xml.dateien.length > 1)
          return `mehrdeutiges GesetzesXML: ${xml.dateien.join(', ')}`;
        else if (xml) return 'vorhanden';
        if (arbeitsdateistamm(eintrag.kurztitel) === undefined)
          return 'Kurztitel nicht als Dateiname darstellbar';
        const mehrdeutig = mehrdeutigeDatei(dateien, EINGABEN(normgeber));
        if (mehrdeutig) return mehrdeutig;
        const zuordnung: Geplant['dateien'] = { gesetzesxml: eintrag.kurztitel };
        for (const art of EINGABEN(normgeber)) {
          const gesetz = dateien(art);
          if (gesetz) zuordnung[art] = gesetz.referenz.kurztitel;
        }
        const grund =
          normgeber === 'eu'
            ? pruefeLokaleEuQuellgruppe(dateien, eintrag.abrufkennung)
            : zuordnung.quelle
              ? undefined
              : 'Quelldatei fehlt';
        return grund ?? { ...eintrag, dateien: zuordnung };
      },
    },
    anzahl,
    neu,
  );
}
