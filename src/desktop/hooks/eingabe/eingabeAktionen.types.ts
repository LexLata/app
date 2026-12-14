// eingabeAktionen.types.ts
// Beschreibt die Aktionen, die Menü und Tastenkürzel gemeinsam auslösen.

import type { Dispatch, SetStateAction } from 'react';
import type { AktivesOverlay } from '@/lib/domain/app/appTypes';
import type { Suchziel } from '@/hooks/suchsteuerung/suchsteuerung.index';

/** Aktionen, die natives Menü und Tastenkürzel gemeinsam auslösen. */
export interface MenueUndTastenAktionen {
  setAktivesOverlay: Dispatch<SetStateAction<AktivesOverlay | null>>;
  belegeSucheVor: (text: string) => void;
  /** Ruft die Suche mit einem Suchziel auf; `umschalten`: das wirksame Ziel schließt sie. */
  sucheAufrufen: (ziel: Suchziel, umschalten?: boolean) => void;
  handleExportOeffnen: () => void;
  tabOderFensterSchliessen: () => void;
  fensterSchliessen: () => void;
  handleFavoritSpeichern: () => void;
  handleLesezeichenSpeichern: () => void;
  handleAlleLesezeichenEntfernen: () => void;
  handleUnterstreichen: () => void;
  handleHervorheben: () => void;
  handleVerweismarkierungAnfrage: () => void;
  handleKommentarAnfrage: () => void;
  handleMarkierungRueckgaengig: () => void;
  handleMarkierungWiederholen: () => void;
  erstelleLeerenTab: () => void;
  tabWiederherstellen: () => void;
  handleDateiImportAnfrage: () => void;
  gesetzesschriftVergroessern: () => void;
  gesetzesschriftVerkleinern: () => void;
  gesetzesschriftZuruecksetzen: () => void;
}
