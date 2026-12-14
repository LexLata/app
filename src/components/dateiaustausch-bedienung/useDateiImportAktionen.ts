// useDateiImportAktionen.ts
// Verbindet den fensterweiten Datei-Import mit Bedienung und Abschlussanzeige.
import { useCallback, useEffect, useRef } from 'react';
import type { AktivesOverlay } from '@/lib/domain/app/appTypes';
import { bannerSchliessen, zeigeBanner } from '@/lib/banner/banner.index';
import {
  abonniereDateiImportZustand,
  dateiImportErfolgstext,
  istReinerImportErfolg,
  leseDateiImportZustand,
  starteDateiImport,
  verwerfeDateiImportErgebnis,
  waehleImportDateien,
} from '@/lib/import-export/import-export.index';

/** Verbindet Menü und abgelegte Dateien mit dem Datei-Import und meldet dessen Abschluss im Fenster. */
export function useDateiImportAktionen(
  leseAktivesOverlay: () => AktivesOverlay | null,
  setAktivesOverlay: (ziel: AktivesOverlay | null) => void,
) {
  const oeffneDateiImportOverlay = useCallback(() => {
    setAktivesOverlay('dateiImport');
  }, [setAktivesOverlay]);

  const zeigeDateiImportOverlay = useDateiImportAbschluss(
    leseAktivesOverlay,
    oeffneDateiImportOverlay,
  );

  // Startaktion für das Ablegen von Dateien auf die Gesetzesübersicht und die Anfrage
  // über Menü/Kurzbefehl. Startet den Import, sofern keiner läuft, und zeigt in
  // jedem Fall das Overlay (ersetzt dabei etwa die Gesetzesübersicht).
  function handleDateiImportStart(pfade: string[]) {
    starteDateiImport(pfade);
    zeigeDateiImportOverlay();
  }

  // Schließen beendet einen laufenden Import nicht; ein fertiges Ergebnis
  // wird verworfen.
  function handleDateiImportSchliessen() {
    setAktivesOverlay(null);
    verwerfeDateiImportErgebnis();
  }

  // Menü bzw. Kurzbefehl „Dateien importieren“: Läuft im Fenster schon ein
  // Import, wird nur dessen Overlay wieder gezeigt. Sonst Dateiauswahl; bei
  // Abbruch geschieht nichts, andernfalls startet der Import und das Overlay
  // öffnet sofort mit dem Fortschritt.
  async function handleDateiImportAnfrage() {
    if (leseDateiImportZustand().art === 'laeuft') {
      zeigeDateiImportOverlay();
      return;
    }
    const pfade = await waehleImportDateien();
    if (!pfade) return;
    handleDateiImportStart(pfade);
  }

  return { handleDateiImportStart, handleDateiImportSchliessen, handleDateiImportAnfrage };
}

/** Meldet abgeschlossene Datei-Importe mit demselben Banner und Bericht auf
 * beiden Plattformen. Der synchrone Lesezugriff unterscheidet den Importbericht,
 * eine andere offene Ebene und die unüberdeckte Hauptansicht (null). */
export function useDateiImportAbschluss(
  leseOverlay: () => string | null,
  oeffneDateiImportOverlay: () => void,
  darfBerichtOeffnen?: () => boolean,
) {
  const berichtsBanner = useRef<string | null>(null);
  const entferneBerichtsBanner = useCallback(() => {
    if (berichtsBanner.current === null) return;
    bannerSchliessen(berichtsBanner.current);
    berichtsBanner.current = null;
  }, []);
  const zeigeDateiImportOverlay = useCallback(() => {
    if (darfBerichtOeffnen?.() === false) return;
    entferneBerichtsBanner();
    oeffneDateiImportOverlay();
  }, [darfBerichtOeffnen, entferneBerichtsBanner, oeffneDateiImportOverlay]);

  // Ende eines Datei-Imports (Übergang laeuft → fertig): Ist das Overlay offen,
  // zeigt es selbst Abschlusszeile bzw. Bericht. Sonst bei reinem Erfolg nur ein
  // Banner (Ergebnis verworfen); andernfalls öffnet sich der Bericht, sofern kein
  // anderes Overlay offen ist – ein offenes wird nicht verdrängt, stattdessen
  // bietet ein Banner „Bericht anzeigen“ an.
  useEffect(() => {
    let vorher = leseDateiImportZustand().art;
    return abonniereDateiImportZustand(() => {
      const jetzt = leseDateiImportZustand();
      const warLaufend = vorher === 'laeuft';
      vorher = jetzt.art;
      if (jetzt.art !== 'fertig') entferneBerichtsBanner();
      if (!warLaufend || jetzt.art !== 'fertig') return;
      const offen = leseOverlay();
      if (offen === 'dateiImport') return;
      if (istReinerImportErfolg(jetzt.ergebnis)) {
        zeigeBanner({
          art: 'erfolg',
          text: dateiImportErfolgstext(jetzt.ergebnis.berichtEintraege.length),
        });
        verwerfeDateiImportErgebnis();
        return;
      }
      if (offen === null) {
        zeigeDateiImportOverlay();
        return;
      }
      const fehlerAnzahl = jetzt.ergebnis.fehler.length;
      berichtsBanner.current = zeigeBanner({
        art: 'vorgangsergebnis',
        text:
          fehlerAnzahl === 0
            ? 'Datei-Import abgeschlossen – Bericht ansehen'
            : `Datei-Import mit ${fehlerAnzahl} Fehler abgeschlossen – Bericht ansehen`,
        aktion: {
          label: 'Bericht anzeigen',
          onClick: () => {
            if (leseDateiImportZustand() === jetzt) zeigeDateiImportOverlay();
          },
        },
      });
    });
  }, [entferneBerichtsBanner, leseOverlay, zeigeDateiImportOverlay]);
  return zeigeDateiImportOverlay;
}
