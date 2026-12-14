// gesetzeAntwort.ts
// Liest und prüft die Abschlussantwort eines Dateiauftrags (Format `LaufAntwort` im Auftragsvertrag).
import type { LaufAntwort } from '@/lib/plattform/entwicklerlaufAuftrag';

/** Erwarteter App-Exitcode: 0 nur bei regulärem Abschluss ohne Fehler und Teilerfolg. */
export function erwarteterExitcode(antwort: LaufAntwort): 0 | 1 {
  const { teilerfolge, fehlgeschlagen } = antwort.bericht;
  return antwort.abgeschlossen && !teilerfolge.length && !fehlgeschlagen.length ? 0 : 1;
}

/**
 * Prüft Zugehörigkeit zu Kennung und Normgeber, nur Gesetze des Auftrags, je Gesetz höchstens ein
 * Ergebnis und bei regulärem Abschluss Vollständigkeit. Wirft bei Verstoß.
 */
export function liesLaufAntwort(
  text: string,
  erwartet: { kennung: string; normgeber: string; kurztitel: readonly string[] },
): LaufAntwort {
  const fehler = (grund: string) => new Error(`Ungültige Abschlussantwort: ${grund}`);
  let wert: unknown;
  try {
    wert = JSON.parse(text);
  } catch {
    throw fehler('kein JSON');
  }
  if (!istAntwort(wert)) throw fehler('unbekannte Form');
  if (wert.kennung !== erwartet.kennung || wert.normgeber !== erwartet.normgeber)
    throw fehler('gehört nicht zu diesem Auftrag');
  const offen = new Set(erwartet.kurztitel);
  const { gespeicherteGesetze, teilerfolge, fehlgeschlagen } = wert.bericht;
  for (const kurztitel of [
    ...gespeicherteGesetze,
    ...[...teilerfolge, ...fehlgeschlagen].map((e) => e.kurztitel),
  ]) {
    if (!offen.delete(kurztitel))
      throw fehler(`fremdes oder mehrfach gemeldetes Gesetz: ${kurztitel}`);
  }
  if (wert.abgeschlossen && offen.size) throw fehler(`Ergebnis fehlt für ${[...offen].join(', ')}`);
  return wert;
}

const istObjekt = (wert: unknown): wert is Record<string, unknown> =>
  typeof wert === 'object' && wert !== null;
const istEintragsliste = (liste: unknown) =>
  Array.isArray(liste) &&
  liste.every(
    (e: unknown) =>
      istObjekt(e) && typeof e.kurztitel === 'string' && typeof e.meldung === 'string',
  );

function istAntwort(wert: unknown): wert is LaufAntwort {
  if (!istObjekt(wert) || !istObjekt(wert.bericht)) return false;
  const { bericht } = wert;
  return (
    typeof wert.kennung === 'string' &&
    typeof wert.normgeber === 'string' &&
    typeof wert.abgeschlossen === 'boolean' &&
    Array.isArray(bericht.gespeicherteGesetze) &&
    bericht.gespeicherteGesetze.every((k: unknown) => typeof k === 'string') &&
    istEintragsliste(bericht.teilerfolge) &&
    istEintragsliste(bericht.fehlgeschlagen)
  );
}
