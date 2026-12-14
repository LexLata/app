// euBeschaffung.ts
// Beschafft die Quellgruppe eines EU-Gesetzes (Herkunft, Basis- und Originalarchiv) ohne GesetzesXML
// zu lesen, zu erzeugen oder zu löschen. Die Herkunft wird vor dem Ersetzen der Archive entfernt
// und erst nach allen notwendigen Archiven geschrieben; so bestätigt sie nur einen vollständigen Stand.
import { STANDARD_EU_FASSUNG } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import {
  extrahiereEuErwaegungsgruende,
  type EuDownload,
  type EuHerkunft,
} from '@/lib/import/intern/eu/eu.index';
import { liesEuHerkunft, originalZuordnung } from './euHerkunft';

export interface EuBeschaffungsErgebnis {
  fehler?: string;
  fehlerart?: 'nicht-verfuegbar' | 'download' | 'format';
  /** Basis gespeichert, Original für die Erwägungsgründe fehlt (fachlicher Teilerfolg). */
  teilerfolg?: string;
  hinweis?: string;
  rueckfall?: boolean;
}
export interface EuBeschaffungsUmgebung {
  laden(
    eintrag: ImportindexSucheEintrag,
    fassung: typeof STANDARD_EU_FASSUNG,
  ): Promise<EuDownload | { fehler: ImportFehler }>;
  leseHerkunft(kurztitel: string): Promise<string | null>;
  leseOriginal(kurztitel: string): Promise<Uint8Array | null>;
  loescheHerkunft(kurztitel: string): Promise<void>;
  schreibeArchiv(
    art: 'konsolidiert' | 'original',
    kurztitel: string,
    inhalt: Uint8Array,
  ): Promise<void>;
  schreibeHerkunft(kurztitel: string, herkunft: EuHerkunft): Promise<void>;
  pause(ms: number): Promise<void>;
  zufall(): number;
}
function fehlerart(fehler: ImportFehler): EuBeschaffungsErgebnis['fehlerart'] {
  if (fehler.grund === 'nichtVerfuegbar') return 'nicht-verfuegbar';
  return ['format', 'entpacken'].includes(fehler.grund) ? 'format' : 'download';
}
/** Zuordnung des vorhandenen Originalarchivs; nur eine gültige Herkunftsangabe bestätigt sie. */
async function leseOriginalZuordnung(
  kurztitel: string,
  umgebung: EuBeschaffungsUmgebung,
): Promise<string | null> {
  const herkunft = liesEuHerkunft(await umgebung.leseHerkunft(kurztitel));
  return herkunft && originalZuordnung(herkunft);
}
async function ergaenzeAusBestand(
  quelle: EuDownload,
  eintrag: ImportindexSucheEintrag,
  umgebung: EuBeschaffungsUmgebung,
  originalBasisCelex: string | null,
): Promise<boolean> {
  if (
    !['fehlgeschlagen', 'nicht-verfuegbar'].includes(quelle.herkunft.ergaenzung) ||
    originalBasisCelex !== eintrag.abrufkennung
  )
    return false;
  const original = await umgebung.leseOriginal(eintrag.kurztitel);
  if (!original) return false;
  const ergaenzung = extrahiereEuErwaegungsgruende(original);
  if ('fehler' in ergaenzung || !ergaenzung.normen.length) return false;
  quelle.archive.original = original;
  quelle.herkunft.ergaenzung = 'ergaenzt';
  return true;
}
/**
 * Lädt die Quellgruppe und speichert sie: Herkunft entfernen, Archive schreiben, zuletzt Herkunft.
 * Abruffehler sind Gesetzfehler ohne Änderung des Bestands; Lese- und Speicherfehler werfen.
 */
export async function beschaffeEuQuelldatei(
  eintrag: ImportindexSucheEintrag,
  umgebung: EuBeschaffungsUmgebung,
): Promise<EuBeschaffungsErgebnis> {
  try {
    let quelle: Awaited<ReturnType<EuBeschaffungsUmgebung['laden']>>;
    try {
      quelle = await umgebung.laden(eintrag, STANDARD_EU_FASSUNG);
    } catch (fehler) {
      return { fehler: String(fehler), fehlerart: 'download' };
    }
    if ('fehler' in quelle)
      return { fehler: quelle.fehler.meldung, fehlerart: fehlerart(quelle.fehler) };
    const originalBasisCelex = await leseOriginalZuordnung(eintrag.kurztitel, umgebung);
    const wiederverwendet = await ergaenzeAusBestand(quelle, eintrag, umgebung, originalBasisCelex);
    quelle.herkunft.originalBasisCelex = quelle.archive.original
      ? eintrag.abrufkennung
      : originalBasisCelex;
    await umgebung.loescheHerkunft(eintrag.kurztitel);
    for (const art of ['konsolidiert', 'original'] as const) {
      const archiv = quelle.archive[art];
      if (archiv) await umgebung.schreibeArchiv(art, eintrag.kurztitel, archiv);
    }
    await umgebung.schreibeHerkunft(eintrag.kurztitel, quelle.herkunft);
    return {
      rueckfall: quelle.herkunft.fassung === 'original',
      ...(wiederverwendet
        ? {
            hinweis: `Vorhandenes Original wiederverwendet; neuer Originalabruf: ${quelle.ergaenzungsfehler?.meldung ?? 'nicht verfügbar'}.`,
          }
        : {}),
      ...(quelle.herkunft.ergaenzung === 'fehlgeschlagen'
        ? {
            teilerfolg: `Nur das Basisarchiv liegt vor; Original für die Erwägungsgründe fehlt: ${quelle.ergaenzungsfehler?.meldung ?? 'Abruf fehlgeschlagen'}.`,
          }
        : {}),
    };
  } finally {
    await umgebung.pause(500 + umgebung.zufall() * 1000);
  }
}
