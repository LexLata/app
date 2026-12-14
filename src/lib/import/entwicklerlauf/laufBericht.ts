// laufBericht.ts
// Gemeinsame Zusammenfassung und getrennte Gesetzfehlerabschnitte aller Entwicklerläufe sowie
// die Abschlussantwort von Dateiaufträgen (Format: `LaufAntwort` im Auftragsvertrag).
import type { LaufAntwort } from '@/lib/plattform/entwicklerlaufAuftrag';
export interface LaufBericht {
  gespeichert: number;
  /** Einzeln bestätigt gespeicherte Gesetze (Kurztitel), soweit der Lauf sie führt. */
  gespeicherteGesetze?: string[];
  teilerfolge: { kurztitel: string; meldung: string }[];
  fehlgeschlagen: { kurztitel: string; meldung: string }[];
  zusatzzeilen?: string[];
}

export function formatiereLaufZusammenfassung(bericht: LaufBericht): string {
  return `Erfolgreich gespeichert: ${bericht.gespeichert} / Teilerfolge: ${bericht.teilerfolge.length} / Fehlgeschlagen: ${bericht.fehlgeschlagen.length}`;
}

export function formatiereLaufBericht(bericht: LaufBericht): string {
  const abschnitt = (titel: string, eintraege: LaufBericht['fehlgeschlagen']) =>
    `${titel}\n${eintraege.length ? eintraege.map((e) => `${e.kurztitel}: ${e.meldung}`).join('\n') : 'Keine.'}`;
  return (
    [
      [formatiereLaufZusammenfassung(bericht), ...(bericht.zusatzzeilen ?? [])].join('\n'),
      abschnitt('Teilerfolge', bericht.teilerfolge),
      abschnitt('Fehlgeschlagen', bericht.fehlgeschlagen),
    ].join('\n\n') + '\n'
  );
}

/** Serialisiert die Abschlussantwort eines Dateiauftrags für den nativen Transport. */
export function erzeugeLaufAntwort(
  auftrag: { kennung: string; normgeber: string },
  bericht: LaufBericht,
  abgeschlossen: boolean,
): string {
  const antwort: LaufAntwort = {
    kennung: auftrag.kennung,
    normgeber: auftrag.normgeber,
    abgeschlossen,
    bericht: {
      gespeicherteGesetze: bericht.gespeicherteGesetze ?? [],
      teilerfolge: bericht.teilerfolge,
      fehlgeschlagen: bericht.fehlgeschlagen,
    },
  };
  return JSON.stringify(antwort);
}
