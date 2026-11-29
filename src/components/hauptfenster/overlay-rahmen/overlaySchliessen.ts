// Die Kopfzeile übernimmt Schließaktion und Freigabe des umgebenden Rahmens.
import { createContext } from 'react';

export const OverlaySchliessen = createContext<{
  onSchliessen: () => void;
  kannSchliessen: boolean;
} | null>(null);
