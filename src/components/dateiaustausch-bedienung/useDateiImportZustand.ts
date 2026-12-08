// useDateiImportZustand.ts
// React-Anbindung an den fensterweiten Stand des Datei-Imports; Zustand und Ablauf bleiben in lib.
import { useSyncExternalStore } from 'react';
import {
  abonniereDateiImportZustand,
  leseDateiImportZustand,
  type DateiImportZustand,
} from '@/lib/import-export/import-export.index';

/** Rendert bei jeder Zustandsänderung des Datei-Imports neu. */
export function useDateiImportZustand(): DateiImportZustand {
  return useSyncExternalStore(abonniereDateiImportZustand, leseDateiImportZustand);
}
