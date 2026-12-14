// Fensterlokale Benachrichtigung über Gesetze, die ein Datei-Import tatsächlich
// übernommen hat: neu installiert oder nach Konfliktentscheidung ersetzt.
// Kein gespeicherter Stand; Grundlage der gezielten Prüfung nach Datei-Import.
import type { GesetzInfos } from '@/lib/domain/gesetz/gesetzInfos';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

/** Referenz und tatsächliche Zeitstempelelemente des übernommenen Inhalts. */
export type Dateiuebernahme = Gesetzesreferenz &
  Pick<GesetzInfos, 'quellabrufzeit' | 'quellabrufzeitVorhanden' | 'letzteNeuerungVorhanden'>;

const empfaenger = new Set<(gesetze: Dateiuebernahme[]) => void>();

export function meldeDateiuebernahmen(gesetze: readonly Dateiuebernahme[]): void {
  if (!gesetze.length) return;
  const meldung = gesetze.map(
    ({
      normgeber,
      kurztitel,
      quellabrufzeit,
      quellabrufzeitVorhanden,
      letzteNeuerungVorhanden,
    }) => ({
      normgeber,
      kurztitel,
      ...(quellabrufzeit && { quellabrufzeit }),
      ...(quellabrufzeitVorhanden && { quellabrufzeitVorhanden }),
      ...(letzteNeuerungVorhanden && { letzteNeuerungVorhanden }),
    }),
  );
  for (const fn of empfaenger) {
    try {
      fn(meldung);
    } catch (fehler) {
      console.error('Gezielte Prüfung nach Datei-Import nicht angestoßen:', fehler);
    }
  }
}

export function abonniereDateiuebernahmen(fn: (gesetze: Dateiuebernahme[]) => void): () => void {
  empfaenger.add(fn);
  return () => empfaenger.delete(fn);
}
