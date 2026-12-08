// Gemeinsamer Zustand für Auswahl, Exportfortschritt und Fehlermeldung im Overlay.
import { useRef, useState } from 'react';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Plattformart } from '@/lib/plattform/plattformart';
import {
  istExportkategorieVerfuegbar,
  type exportiere,
  type ExportKategorie,
} from '@/lib/import-export/import-export.index';
import { exportkategorien, wechsleExportauswahl } from './exportauswahl';

export function useExportauswahl(
  aktuellesGesetz: Gesetzesreferenz | null,
  exportAusfuehren: (kategorien: Set<ExportKategorie>) => ReturnType<typeof exportiere>,
  onExportiert: () => void,
  plattform: Plattformart = 'desktop',
) {
  const [auswahl, setAuswahl] = useState<Set<ExportKategorie>>(
    () => new Set([aktuellesGesetz ? 'aktuellesGesetz' : 'alleGesetze']),
  );
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const exportLaeuft = useRef(false);

  function wechsleKategorie(kategorie: ExportKategorie) {
    if (exportLaeuft.current) return;
    setFehler(null);
    setAuswahl((vorher) => wechsleExportauswahl(vorher, kategorie));
  }

  async function starteExport(kategorien = auswahl) {
    if (exportLaeuft.current || kategorien.size === 0) return;
    exportLaeuft.current = true;
    setLaeuft(true);
    setAuswahl(kategorien);
    setFehler(null);
    try {
      const ergebnis = await exportAusfuehren(kategorien);
      if (ergebnis === 'keineDaten') {
        setFehler('Für die gewählten Kategorien liegen keine Daten vor.');
      } else if (ergebnis !== 'abgebrochen') {
        onExportiert();
      }
    } catch (e) {
      console.error('Export fehlgeschlagen:', e);
      setFehler('Die Datei konnte nicht exportiert werden.');
    } finally {
      exportLaeuft.current = false;
      setLaeuft(false);
    }
  }

  return {
    eintraege: exportkategorien(aktuellesGesetz).filter(({ kategorie }) =>
      istExportkategorieVerfuegbar(kategorie, plattform),
    ),
    auswahl,
    laeuft,
    fehler,
    wechsleKategorie,
    starteExport,
  };
}
