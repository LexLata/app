// FavoritenHinzufuegenBeiBedarf.tsx
// Die gemeinsam genutzte Gesetzestextansicht lädt die Desktop-Oberfläche erst bei Bedarf.
import { lazy } from 'react';

export const FavoritenHinzufuegenOverlay = lazy(() =>
  import('./FavoritenHinzufuegenOverlay').then((modul) => ({
    default: modul.FavoritenHinzufuegenInhalt,
  })),
);
