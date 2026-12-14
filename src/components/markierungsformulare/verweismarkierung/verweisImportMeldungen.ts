// verweisImportMeldungen.ts
// Ergebnisaufbereitung nach dem Folgelaufwarten: lokale Befunde, gesetzesbezogene
// Importhinweise und verbleibende Meldungen des anschließenden Verweisabschlusses.
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import { sicherungsHinweis } from '@/lib/domain/app/meldungsgruppen';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type {
  ImportVersuchErgebnis,
  VerweistextFehler,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';

type LokalerVerweisbefund = VerweistextFehler & { importmeldung?: true };

export type VerweisHinweiseAnzeigen = (
  meldungen: AktionsMeldung[],
  ersterSatz: string,
  abgeschlossen: boolean,
) => Promise<void>;

export function importButtonText(fehler: VerweistextFehler[]): string | null {
  // Anzahl UNTERSCHIEDLICHER betroffener Gesetze (nicht die Anzahl der
  // Fehlereinträge) – zwei Normen aus demselben fehlenden Gesetz sollen
  // trotzdem nur "Gesetz importieren" (Singular) ergeben.
  const gesetzAnzahl = new Set(
    fehler.flatMap((f) =>
      f.art === 'gesetz' && f.gesetz ? [gesetzesreferenzSchluessel(f.gesetz)] : [],
    ),
  ).size;
  const normAnzahl = new Set(
    fehler
      .filter((f) => f.art === 'norm')
      .map((f) => (f.gesetz ? gesetzesreferenzSchluessel(f.gesetz) : undefined)),
  ).size;
  const hatGesetz = gesetzAnzahl > 0;
  const hatNorm = normAnzahl > 0;
  if (hatGesetz && hatNorm) return 'Gesetze importieren und aktualisieren';
  if (hatGesetz) return gesetzAnzahl === 1 ? 'Gesetz importieren' : 'Gesetze importieren';
  if (hatNorm) return normAnzahl === 1 ? 'Gesetz aktualisieren' : 'Gesetze aktualisieren';
  return null;
}

function meldungsSchluessel(meldung: AktionsMeldung) {
  return JSON.stringify([
    meldung.text,
    meldung.typ,
    meldung.art,
    meldung.anlass,
    meldung.aenderungsstand,
  ]);
}

function teileMeldungenAuf(
  meldungen: readonly AktionsMeldung[],
  abgeschlossen: boolean,
  fehlgeschlagen = false,
) {
  return {
    lokal: meldungen.filter(
      (meldung) =>
        (!abgeschlossen || fehlgeschlagen) &&
        (meldung.art === 'fehler' || meldung.aenderungsstand === 'keine'),
    ),
    hinweise: meldungen.filter(
      (meldung) =>
        abgeschlossen || (meldung.art === 'hinweis' && meldung.aenderungsstand !== 'keine'),
    ),
  };
}

/** Ohne Verweisabschluss bleiben Fehler und unveränderte Befunde lokal;
 * tatsächlich ausgeführte Quelländerungen erreichen trotzdem ein Hauptfenster. */
export function bereiteSpeicherMeldungenAuf(
  meldungen: readonly AktionsMeldung[],
  abgeschlossen: boolean,
  verweistextFehler: readonly VerweistextFehler[] = [],
  importmeldungen: readonly AktionsMeldung[] = [],
) {
  const aufbereitung = teileMeldungenAuf(meldungen, abgeschlossen);
  const hinweis = sicherungsHinweis(aufbereitung.lokal);
  const lokal: VerweistextFehler[] = abgeschlossen
    ? []
    : [
        ...verweistextFehler,
        ...aufbereitung.lokal.map((meldung): LokalerVerweisbefund => ({
          art: 'sonst',
          text: meldung.text,
          ...(importmeldungen.includes(meldung) ? { importmeldung: true } : {}),
        })),
        ...(hinweis
          ? [
              {
                art: 'sonst' as const,
                text: hinweis,
                ...(aufbereitung.lokal.every((meldung) => importmeldungen.includes(meldung))
                  ? { importmeldung: true }
                  : {}),
              },
            ]
          : []),
      ];
  return { lokal, hinweise: aufbereitung.hinweise };
}

/** Erst nach dem begrenzten Folgelaufwarten aufrufen: die Originalbündel werden
 * bis dahin noch ergänzt. Übergibt die Importhinweise vor der Rückgabe und
 * bereitet die verbleibenden Speicherbefunde auf; kein eigener Erfolgszustand. */
export async function verarbeiteImportMeldungen(
  ergebnis: ImportVersuchErgebnis,
  bisherigeFehler: readonly VerweistextFehler[],
  hinweiseAnzeigen: VerweisHinweiseAnzeigen,
  fristMeldung?: AktionsMeldung,
) {
  const lokaleMeldungen: AktionsMeldung[] = [];
  // Originalidentität gilt auch bei Änderungsbefunden; der Inhaltsschlüssel
  // erfasst wiederholt geladene unveränderte Diagnosen desselben Versuchs.
  const verarbeiteteHinweise = new Set<string | AktionsMeldung>();
  const verarbeiteBuendel = async (
    meldungen: readonly AktionsMeldung[],
    ersterSatz: string,
    abgeschlossen: boolean,
    fehlgeschlagen: boolean,
    gesetz = '',
  ) => {
    const aufbereitung = teileMeldungenAuf(meldungen, abgeschlossen, fehlgeschlagen);
    lokaleMeldungen.push(...aufbereitung.lokal);
    const hinweise = aufbereitung.hinweise.filter((meldung) => {
      // Unveränderte Referenzdiagnosen einmal pro Versuch; Änderungsbefunde
      // gehören zum jeweiligen Gesetz, selbst bei identischem Wortlaut.
      const schluessel = `${meldung.aenderungsstand === 'keine' ? '' : gesetz}:${meldungsSchluessel(meldung)}`;
      verarbeiteteHinweise.add(meldung);
      if (verarbeiteteHinweise.has(schluessel)) return false;
      verarbeiteteHinweise.add(schluessel);
      return true;
    });
    await hinweiseAnzeigen(hinweise, ersterSatz, abgeschlossen);
  };
  await verarbeiteBuendel(
    [...ergebnis.bestandsMeldungen, ...(fristMeldung ? [fristMeldung] : [])],
    'Eine Quelldatei wurde geändert.',
    false,
    true,
  );
  await Promise.all(
    ergebnis.abschluesse.map(async (abschluss) => {
      const titel = abschluss.gesetz.kurztitel;
      // Verfügbarkeit für die Verweistextprüfung ist kein Speichernachweis. Auch bei
      // frischem Ladefehler bleibt der tatsächliche Importabschluss maßgeblich.
      const importGespeichert =
        abschluss.art === 'import' && !!abschluss.ergebnis.importergebnis?.erfolgreiche.length;
      const aktualisierungGespeichert =
        abschluss.art === 'aktualisierung' && abschluss.ergebnis.art === 'erfolg';
      const ersterSatz = importGespeichert
        ? `${titel} wurde importiert.`
        : aktualisierungGespeichert
          ? abschluss.ergebnis.art === 'erfolg' &&
            'kategorie' in abschluss.ergebnis &&
            abschluss.ergebnis.kategorie === 'unveraendert'
            ? `${titel} ist inhaltlich unverändert; der Prüfzeitpunkt wurde aktualisiert.`
            : `${titel} wurde aktualisiert.`
          : abschluss.art === 'aktualisierung' && abschluss.ergebnis.art === 'keineUebernahme'
            ? `Für ${titel} ist keine geeignete Aktualisierung verfügbar.`
            : `Eine Quelldatei für ${titel} wurde geändert.`;
      await verarbeiteBuendel(
        abschluss.meldungen,
        ersterSatz,
        importGespeichert || aktualisierungGespeichert,
        abschluss.art === 'nichtAbgeschlossen' || abschluss.ergebnis.art === 'fehler',
        gesetzesreferenzSchluessel(abschluss.gesetz),
      );
    }),
  );
  const verweistextFehler: LokalerVerweisbefund[] = ergebnis.neuFehlgeschlagen
    .filter(
      (fehlgeschlagen) =>
        !bisherigeFehler.some(
          (befund) =>
            befund.art === 'gesetz' &&
            befund.gesetz &&
            gesetzesreferenzSchluessel(befund.gesetz) ===
              gesetzesreferenzSchluessel(fehlgeschlagen.gesetz),
        ),
    )
    .map((fehlgeschlagen) => ({
      art: 'sonst',
      importmeldung: true,
      text:
        fehlgeschlagen.fehler ??
        `${fehlgeschlagen.gesetz.kurztitel} konnte nicht importiert werden.`,
    }));
  return {
    verbleibendeMeldungen: lokaleMeldungen,
    fuerSpeicherabschluss(
      meldungen: readonly AktionsMeldung[],
      abgeschlossen: boolean,
      fehler: VerweistextFehler[],
    ) {
      const verbleibend = meldungen.filter(
        (meldung) =>
          !abgeschlossen ||
          (!verarbeiteteHinweise.has(meldung) &&
            (meldung.aenderungsstand !== 'keine' ||
              !verarbeiteteHinweise.has(`:${meldungsSchluessel(meldung)}`))),
      );
      return bereiteSpeicherMeldungenAuf(
        verbleibend,
        abgeschlossen,
        [...fehler, ...verweistextFehler],
        lokaleMeldungen,
      );
    },
  };
}
