// gesetzeLaufsumme.ts
// Gemeinsame Gesamtsumme der Aktionen von `npm run gesetze` einschließlich der Planungsbefunde.
export interface Laufsumme {
  ausgewaehlt: number;
  vorhanden: number;
  zurueckgestellt: number;
  gespeichert: number;
  teilerfolge: number;
  /** Fehlende oder ungeeignete Eingaben; keine Arbeitsaufträge. */
  fehlend: number;
  /** Fehlgeschlagene oder unbestätigte Arbeitsaufträge. */
  fehlgeschlagen: number;
}

export function formatiereLaufsumme(summe: Laufsumme): string {
  return [
    `Ausgewählt: ${summe.ausgewaehlt}`,
    `Vorhanden: ${summe.vorhanden}`,
    `Zurückgestellt: ${summe.zurueckgestellt}`,
    `Gespeichert: ${summe.gespeichert}`,
    `Teilerfolge: ${summe.teilerfolge}`,
    `Fehlende oder ungeeignete Eingaben: ${summe.fehlend}`,
    `Fehlgeschlagen: ${summe.fehlgeschlagen}`,
  ].join(' / ');
}
