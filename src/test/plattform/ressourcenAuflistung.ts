// Android-Verhalten gebündelter Ressourcen für Datei-Attrappen: APK-Assets sind
// einzeln lesbar, aber nicht als Ordner auflistbar.

/** Wirft wie das fs-Plugin auf Android bei der Auflistung eines Ressourcenordners. */
export function verweigereRessourcenAuflistung(relativerPfad: string): void {
  if (relativerPfad.startsWith('resources/')) throw new Error(`forbidden path: ${relativerPfad}`);
}
