// Einstellungen bleiben im localStorage die Laufzeitquelle. Import und Zurücksetzen
// ändern den Bestand; das Backup im Datenordner schützt zusätzlich vor Datenverlust.
// Nur beim leeren Startbestand wird das geprüfte Backup vor dem ersten Render
// wiederhergestellt. XML-Aufbau und Übernahme liegen intern in einstellungenXML.ts.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { LETZTER_EXPORT_ORDNER_KEY } from './speicherschluessel';
import {
  keineEinstellungExplizitGesetzt,
  projiziereEinstellungenXML,
  sendeStorageEvents,
  uebernehmeEinstellungenXML,
} from './einstellungenXML';
import { aktuellePlattformart } from '@/lib/plattform/plattformart';
import { einstellungenImUmfang } from './einstellungenZuordnung';
import { loescheEinstellungenBackup, meldeEinstellungenGeaendert } from './einstellungenBackup';
import {
  speichereEinstellungenOhneMeldung,
  type Einstellungsuebernahme,
  type Einstellungswerte,
} from './einstellungszugriffe';

export async function wendeEinstellungenXMLAn(
  xml: string,
  empfangen?: AktionsMeldungEmpfaenger,
): Promise<ReturnType<typeof uebernehmeEinstellungenXML> & { abgelehnt?: true }> {
  const { fremdePlattform, werte } = projiziereEinstellungenXML(xml);
  const eingangLeer = werte.every(({ wert }) => wert === null);
  function abgelehnt(anlass: 'import' | 'sicherung', text: string) {
    empfangen?.({ typ: 'fehler', art: 'fehler', anlass, aenderungsstand: 'keine', text });
    return { aenderungsstand: 'keine' as const, fehler: [], abgelehnt: true as const };
  }
  if (fremdePlattform && eingangLeer)
    return abgelehnt(
      'import',
      'Die Datei enthält keine Einstellungen, die auf diesem Gerät übernommen werden können.',
    );

  let ergebnis: ReturnType<typeof uebernehmeEinstellungenXML>;
  if (eingangLeer) {
    try {
      ergebnis = keineEinstellungExplizitGesetzt()
        ? uebernehmeEinstellungenXML(werte)
        : await loescheEinstellungenBackup(
            () => uebernehmeEinstellungenXML(werte),
            () => !keineEinstellungExplizitGesetzt(),
          );
    } catch {
      return abgelehnt(
        'sicherung',
        'Das Einstellungen-Backup konnte nicht gelöscht werden. Die Einstellungen wurden nicht übernommen.',
      );
    }
  } else {
    ergebnis = uebernehmeEinstellungenXML(werte);
  }
  if (!eingangLeer || ergebnis.fehler.length > 0) meldeEinstellungenGeaendert(undefined, empfangen);
  for (const text of ergebnis.fehler)
    empfangen?.({
      typ: 'fehler',
      art: 'fehler',
      anlass: 'import',
      aenderungsstand: ergebnis.aenderungsstand,
      text,
    });
  return ergebnis;
}

/** Löscht das Backup und die eigenen Einstellungen unter derselben Dateisperre.
 *  `folgeaenderungen` werden direkt danach unter derselben Sperre gespeichert;
 *  Beobachter erfahren nur den Endstand aus Zurücksetzen und Folgeänderungen. */
export async function setzeEinstellungenZurueck(
  folgeaenderungen: Partial<Einstellungswerte> = {},
): Promise<
  | { erfolgreich: true; folge: Einstellungsuebernahme }
  | { erfolgreich: false; grund: 'backup' | 'speicher' }
> {
  const plattform = aktuellePlattformart();
  const schluesselZumLoeschen = [
    ...einstellungenImUmfang(plattform, plattform).map(([, [schluessel]]) => schluessel),
    LETZTER_EXPORT_ORDNER_KEY,
  ];
  let speicherfehler = false;
  let folge: Einstellungsuebernahme = { uebernommen: [], fehlgeschlagen: [] };
  let folgeGespeichert: { schluessel: string; roh: string }[] = [];
  try {
    await loescheEinstellungenBackup(() => {
      const endstand = new Map<string, string | null>();
      for (const schluessel of schluesselZumLoeschen) {
        try {
          localStorage.removeItem(schluessel);
        } catch {
          speicherfehler = true;
          continue;
        }
        endstand.set(schluessel, null);
      }
      // Ohne vollständiges Zurücksetzen keine Folgeänderungen auf unklarer Grundlage.
      if (!speicherfehler) {
        ({ ergebnis: folge, gespeichert: folgeGespeichert } =
          speichereEinstellungenOhneMeldung(folgeaenderungen));
        for (const { schluessel, roh } of folgeGespeichert) endstand.set(schluessel, roh);
      }
      sendeStorageEvents(endstand);
    });
  } catch {
    return { erfolgreich: false, grund: 'backup' };
  }
  if (speicherfehler) return { erfolgreich: false, grund: 'speicher' };
  for (const { schluessel } of folgeGespeichert) meldeEinstellungenGeaendert(schluessel);
  return { erfolgreich: true, folge };
}
