// Lädt Markierungskonflikte für die Anzeige; die reine Aufbereitung liegt in markierungskonflikteAufbereitung.ts.

import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { ladePruefstand } from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.dateiZugriff';
import { istVollpruefungErforderlich } from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefdurchlauf';
import { reiheInPruefungsKetteEin } from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefkette';
import { pruefeErforderlicheVollpruefung } from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefsteuerung';
import type {
  GespeicherteGesetzKonflikte,
  MarkierungskonfliktPruefstatus,
} from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import {
  baueGespeichertenAnzeigeBlock,
  type AnzeigeKonfliktEintrag,
} from './markierungskonflikteAufbereitung';

export type { AnzeigeKonfliktEintrag } from './markierungskonflikteAufbereitung';

export interface AnzeigeGesetzKonflikte {
  gesetz: Gesetzesreferenz;
  /** true = gesetzFehlt (ganzes Gesetz fehlt) – eintraege dann leer. */
  fehlendesGesetz?: true;
  /** true = nichtamtlicheTitelXmlFehlt (siehe markierungskonfliktPruefung.ts) – NICHT
   *  exklusiv, eintraege kann trotzdem befüllt sein. Wird im Fenster als
   *  eigene, aufklappbare Zeile "Fehlende nichtamtliche Titel" dargestellt,
   *  wie ein normaler Konflikt (siehe Absprache), NICHT wie fehlendesGesetz
   *  als separate Überschrift. */
  nichtamtlicheTitelXmlFehlt?: true;
  eintraege: AnzeigeKonfliktEintrag[];
}

/** Status und Befunde stammen aus demselben geschützten Anzeigeauftrag. */
export interface MarkierungskonfliktAnzeigeErgebnis {
  pruefstatus: MarkierungskonfliktPruefstatus;
  gesetze: AnzeigeGesetzKonflikte[];
}

/**
 * Lädt markierungskonflikte.xml für die Anzeige im Markierungskonflikte-Fenster
 * und bildet den geschützten gespeicherten Prüfstand in die vollständige
 * Vorschau ab. Liest keine Gesetzes- oder Markierungsquellen und verifiziert
 * nicht; nur erforderliche Vollprüfungen werden vorher ausgeführt. Bei
 * ungelöstem Quellfehler wird der frisch geschützt gelesene gespeicherte
 * Fehlerstand angezeigt. Ein Ladeerfolg bestätigt keine erfolgreiche Prüfung.
 */
export async function ladeMarkierungskonflikteFuerAnzeige(
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungskonfliktAnzeigeErgebnis> {
  async function ladeStand(): Promise<MarkierungskonfliktAnzeigeErgebnis | undefined> {
    return reiheInPruefungsKetteEin(
      async (token, empfangen) => {
        const stand = await ladePruefstand(token, empfangen);
        // Fehlende, alte und unterbrochene Stände sowie nativer Vollbedarf
        // benötigen einen Neuaufbau. Regulär offene und fehlgeschlagene
        // Prüfungen werden sichtbar erhalten.
        if (await istVollpruefungErforderlich(token, stand)) return undefined;
        if (stand.pruefstatus === null) return undefined;
        // Regulär nur gespeicherte Vorschau: keine Quellen, keine Verifikation.
        const gesetze = baueAnzeigeBloecke(stand.gesetzKonflikte.values());
        return { pruefstatus: stand.pruefstatus, gesetze };
      },
      true,
      'bei-vollbedarf',
      'automatisch',
      true,
      meldungEmpfangen,
    );
  }
  try {
    const stand = await ladeStand();
    if (stand) return stand;
    // Außerhalb des Anzeigeauftrags einreihen, sonst wartet die Kette auf sich selbst.
    await pruefeErforderlicheVollpruefung(meldungEmpfangen);
    const neu = await ladeStand();
    if (!neu) throw new Error('Der Prüfstand konnte nicht vollständig aufgebaut werden.');
    return neu;
  } catch (fehler) {
    // Fehlerabschluss und Heilung können die Sperre freigeben und den Bestand
    // ändern. Ausschließlich den jetzt dauerhaft gespeicherten Fehlerstand
    // erneut geschützt lesen, niemals einen teilweise aufgebauten Stand verwenden.
    const gespeichert = await reiheInPruefungsKetteEin(
      async (token) => {
        const stand = await ladePruefstand(token, meldungEmpfangen);
        if (stand.pruefstatus !== 'fehlgeschlagen') throw fehler;
        return {
          pruefstatus: stand.pruefstatus,
          gesetze: baueAnzeigeBloecke(stand.gesetzKonflikte.values()),
        };
      },
      true,
      false,
      'automatisch',
      false,
      meldungEmpfangen,
    );
    if (!gespeichert) throw fehler;
    return gespeichert;
  }
}

/** Gespeicherte Blöcke ohne anzuzeigenden Inhalt entfallen. */
function baueAnzeigeBloecke(
  gespeichert: Iterable<GespeicherteGesetzKonflikte>,
): AnzeigeGesetzKonflikte[] {
  return [...gespeichert]
    .filter((g) => g.fehlendesGesetz || g.nichtamtlicheTitelXmlFehlt || g.eintraege.length > 0)
    .map(baueGespeichertenAnzeigeBlock);
}
