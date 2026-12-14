// Prüft die Ausgangsstelle eines bestehenden Kommentars oder Verweises während der Bearbeitung.
import { useEffect, useRef, useState } from 'react';
import {
  erzeugeAktionsMeldungsSammlung,
  type AktionsMeldung,
} from '@/lib/domain/app/aktionsMeldung';
import { sicherungsHinweis } from '@/lib/domain/app/meldungsgruppen';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { istMarkierungsAusgangsstelleZuordenbar } from '@/lib/markierungen/eintrag/eintrag.index';
import type {
  KommentarAnfrage,
  VerweismarkierungAnfrage,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import { sammleMarkierungsFensterFolgebefunde } from './markierungsFolgelauf';

/** Flüchtiges Prüfergebnis für die Bezugsteuerung. Die Speicherung prüft erneut;
 * dieser Zustand ersetzt weder den Gesetzesbestand noch gespeicherte Ausgangsdaten. */
export function useMarkierungsAusgangsstellePruefung(
  kontext: (VerweismarkierungAnfrage | KommentarAnfrage) | null,
  ladeGesetz: GesetzLader | undefined,
  mitKonfliktfenster: boolean,
  hinweiseUebergeben?: (meldungen: AktionsMeldung[]) => Promise<void>,
) {
  // Jeder Prüflauf sammelt seine eigenen Meldungen. Nur angenommene Hinweise
  // dürfen das schließende Fenster überleben; Folgen werden vorher begrenzt ausgewertet.
  const laufendePruefungen = useRef(new Set<Promise<void>>());
  const [pruefung, setPruefung] = useState<{
    kontext: typeof kontext;
    laeuft: boolean;
    zuordenbar: boolean;
    fehler: string | null;
    aktionsFehler: string | null;
  } | null>(null);
  useEffect(() => {
    if (!kontext?.bearbeiten || !ladeGesetz) return;
    const pruefKontext = kontext;
    const ladeAusgangsgesetz = ladeGesetz;
    let aktiv = true;
    let generation = 0;
    async function pruefe() {
      const lauf = ++generation;
      const sammlung = erzeugeAktionsMeldungsSammlung();
      let zuordenbar = false;
      let fehler: string | null = null;
      setPruefung({ kontext, laeuft: true, zuordenbar: false, fehler: null, aktionsFehler: null });
      try {
        zuordenbar = await istMarkierungsAusgangsstelleZuordenbar(
          pruefKontext,
          ladeAusgangsgesetz,
          sammlung.meldungEmpfangen,
        );
      } catch {
        fehler =
          'Die Datei mit der Ausgangsstelle konnte nicht zuverlässig gelesen werden. Bitte beheben Sie den Ladefehler und versuchen Sie es erneut.';
      }
      // Erst nach dem direkten Arbeitsaufruf warten, auch bei dessen Fehler.
      // Die Quellheilung kann Folgeaufträge aus derselben Prüfqueue starten.
      const meldungen = await sammleMarkierungsFensterFolgebefunde(
        sammlung,
        false,
        mitKonfliktfenster,
      );
      if (aktiv && lauf === generation)
        setPruefung({ kontext, laeuft: false, zuordenbar, fehler, aktionsFehler: null });
      await verarbeiteMeldungen(meldungen, lauf);
    }
    async function verarbeiteMeldungen(meldungen: AktionsMeldung[], lauf: number) {
      if (!hinweiseUebergeben) return;
      const lokaleMeldungen = meldungen.filter(
        (meldung) => meldung.art === 'fehler' || meldung.aenderungsstand === 'keine',
      );
      if (aktiv && lauf === generation && lokaleMeldungen.length)
        setPruefung((stand) =>
          stand?.kontext === kontext
            ? {
                ...stand,
                aktionsFehler: [
                  ...lokaleMeldungen.map((meldung) => meldung.text),
                  sicherungsHinweis(lokaleMeldungen),
                ]
                  .filter(Boolean)
                  .join('\n'),
              }
            : stand,
        );
      const hinweise = meldungen.filter(
        (meldung) => meldung.art === 'hinweis' && meldung.aenderungsstand !== 'keine',
      );
      if (!hinweise.length) return;
      try {
        // Auch eine überholte Runde kann bereits Dateien gesichert haben.
        // Ihr tatsächlicher Änderungsbefund darf deshalb nicht entfallen.
        await hinweiseUebergeben(hinweise);
      } catch (fehler) {
        console.error(
          'Hinweise der Ausgangsstellenprüfung konnten nicht übergeben werden:',
          fehler,
        );
      }
    }
    const geaendert = () => {
      const lauf = pruefe();
      laufendePruefungen.current.add(lauf);
      void lauf.finally(() => laufendePruefungen.current.delete(lauf));
    };
    const anmeldungen = [
      hoereGlobal('gesetze-geaendert', (event) => {
        if (event.payload.length) geaendert();
      }),
      hoereGlobal('gesetze-geloescht', geaendert),
    ];
    for (const anmeldung of anmeldungen)
      void anmeldung.bereit.catch((fehler) =>
        console.error('Ausgangsstellenprüfung konnte Änderungen nicht abonnieren:', fehler),
      );
    // Erfasst auch Änderungen durch externe Bearbeiter beim erneuten Fokussieren.
    window.addEventListener('focus', geaendert);
    geaendert();
    return () => {
      aktiv = false;
      anmeldungen.forEach((anmeldung) => anmeldung.abmelden());
      window.removeEventListener('focus', geaendert);
    };
  }, [kontext, ladeGesetz, mitKonfliktfenster, hinweiseUebergeben]);
  const aktuell = pruefung?.kontext === kontext ? pruefung : null;
  const pruefungLaeuft = !!kontext?.bearbeiten && (!aktuell || aktuell.laeuft);
  return {
    bezugErhalten:
      !!kontext?.bearbeiten &&
      !!aktuell &&
      !aktuell.laeuft &&
      !aktuell.zuordenbar &&
      !aktuell.fehler,
    bezugPruefungLaeuft: pruefungLaeuft,
    bezugPrueffehler: aktuell?.fehler ?? null,
    // Optionale Titel-/Fremdquellenfehler sind lokale Aktionsfehler; sie
    // ändern weder die Zuordenbarkeit noch den gespeicherten Textbezug.
    aktionsFehler: aktuell?.aktionsFehler ?? null,
    warteAufAbschluss: async () => {
      while (laufendePruefungen.current.size) await Promise.all([...laufendePruefungen.current]);
    },
  };
}
