// DateiImportOverlay.tsx
// Bindet Fortschritt und Ergebnis des fensterweiten Datei-Imports an die Oberfläche.
import type { ComponentProps } from 'react';
import { DateiImportOverlayInhalt } from './DateiImportOverlayInhalt';
import { useDateiImportZustand } from './useDateiImportZustand';

/** Zeigt Fortschritt, Importkonflikte oder Importbericht zum laufenden oder abgeschlossenen Datei-Import. */
export function DateiImportOverlay({
  onSchliessen,
  onNeuLaden,
  mobilerRahmen,
  meldeSchliesssperre,
}: Omit<ComponentProps<typeof DateiImportOverlayInhalt>, 'zustand'>) {
  const zustand = useDateiImportZustand();
  if (zustand.art === 'kein') return null;
  return (
    <DateiImportOverlayInhalt
      zustand={zustand}
      onSchliessen={onSchliessen}
      onNeuLaden={onNeuLaden}
      mobilerRahmen={mobilerRahmen}
      meldeSchliesssperre={meldeSchliesssperre}
    />
  );
}
