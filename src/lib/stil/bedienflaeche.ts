// bedienflaeche.ts
//
// Gemeinsame Mindestgröße regulärer mobiler Touch-Ziele (CSS-px): 44 bei
// UI-Größe Klein und Normal, 51 bei Groß. Einmal aus dem Rohwert skaliert und
// gerundet, nach unten auf 44 begrenzt, damit Klein keine zu kleinen Ziele
// erzeugt. Gilt für die tatsächlich bedienbare Fläche (Button, Checkbox-Zeile,
// Eingabefeld, Listenzeile), nicht für das sichtbare Icon/Kästchen. Desktop
// verwendet keine pauschale Mindestfläche; die Aufrufer wenden sie nur bei
// Plattformart 'mobile' an. Mehrzeilige Inhalte wachsen darüber hinaus
// (Mindest-, keine feste Höhe).
const MINDEST_BEDIENFLAECHE_ROH = 44;

export function mindestBedienflaeche(faktor: number): number {
  return Math.max(MINDEST_BEDIENFLAECHE_ROH, Math.round(MINDEST_BEDIENFLAECHE_ROH * faktor));
}
