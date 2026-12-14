// euDownload.ts
// Beschafft Formex-Archive und Herkunft ohne Zugriff auf den App-Speicher.
import { fetch } from '@tauri-apps/plugin-http';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { pruefeAktualisierungsabbruch } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import {
  ladeFormex,
  ladeKonsolidierungen,
  waehleKonsolidierung,
  type Konsolidierung,
} from './cellar';
import { extrahiereFormexZip } from './formexZip';
import { parseFormex } from './formexParser';
import { brauchtEuOriginal, extrahiereEuErwaegungsgruende } from './erwaegungsgruendeEU';
// Tauri steuert die Weiterleitung zusätzlich über seine native Abrufoption.
const abrufen: typeof globalThis.fetch = (url, init) => fetch(url, { ...init, maxRedirections: 0 });

export interface EuHerkunft {
  basisCelex: string;
  originalBasisCelex?: string | null;
  fassung: 'konsolidiert' | 'original';
  celex: string;
  datum?: string;
  ergaenzung: 'nicht-noetig' | 'ergaenzt' | 'nicht-verfuegbar' | 'fehlgeschlagen';
}
export interface EuQuelle {
  archive: { konsolidiert?: Uint8Array; original?: Uint8Array };
  herkunft: EuHerkunft;
}
export interface EuDownload extends EuQuelle {
  konsolidierung?: Konsolidierung;
  ergaenzungsfehler?: ImportFehler;
}
/** Die Gegenfassung wird ausschließlich nach 404/406 und höchstens einmal angefragt. */
async function ladeFassung(
  basisCelex: string,
  fassung: 'konsolidiert' | 'original',
  signal?: AbortSignal,
) {
  const heute = new Date().toISOString().slice(0, 10);
  let konsolidierung: Konsolidierung | undefined;
  const konsolidierungLaden = async () => {
    const zeilen = await ladeKonsolidierungen(basisCelex, abrufen, signal);
    if ('fehler' in zeilen) return zeilen;
    konsolidierung = waehleKonsolidierung(zeilen, heute);
    return undefined;
  };
  if (fassung === 'konsolidiert') {
    const fehler = await konsolidierungLaden();
    if (fehler) return fehler;
  }
  let verwendet = fassung === 'konsolidiert' ? konsolidierung : undefined;
  let download = await ladeFormex(verwendet?.celex ?? basisCelex, abrufen, signal);
  if ('fehlt' in download) {
    if (verwendet) {
      verwendet = undefined;
      download = await ladeFormex(basisCelex, abrufen, signal);
    } else if (fassung === 'original') {
      const fehler = await konsolidierungLaden();
      if (fehler) return fehler;
      if (konsolidierung) {
        verwendet = konsolidierung;
        download = await ladeFormex(konsolidierung.celex, abrufen, signal);
      }
    }
  }
  return { download, verwendet, konsolidierung };
}

/** Gezielter Archivabruf: `fehlt` bei 404/406 bzw. ohne gültige Konsolidierung,
 * `abrufbeginn` als Quellabrufzeit der tatsächlich beschafften Fassung. */
export type EuArchivabruf =
  { zip: Uint8Array; abrufbeginn: Date } | { fehlt: true } | { fehler: ImportFehler };

/** Gezielte Beschaffung für Erstimport und Aktualisierung ohne automatischen Gegenfassungsabruf.
 * Jede Quelle wird je Vorgang höchstens einmal angefragt; Ergebnisse, auch erfolglose,
 * werden wiederverwendet. */
export function erzeugeEuBeschaffung(basisCelex: string, signal?: AbortSignal) {
  let original: Promise<EuArchivabruf> | undefined;
  let konsolidiert:
    | Promise<
        | { fehler: ImportFehler }
        | { fehlt: true; konsolidierung?: Konsolidierung }
        | EuKonsolidierungsabruf
      >
    | undefined;
  const archiv = async (celex: string, abrufbeginn: Date): Promise<EuArchivabruf> => {
    const download = await ladeFormex(celex, abrufen, signal);
    pruefeAktualisierungsabbruch(signal);
    return 'zip' in download ? { zip: download.zip, abrufbeginn } : download;
  };
  return {
    original: () => (original ??= archiv(basisCelex, new Date())),
    /** Archiv der neuesten gültigen Konsolidierung. */
    konsolidiert: () =>
      (konsolidiert ??= (async () => {
        const abrufbeginn = new Date();
        const zeilen = await ladeKonsolidierungen(basisCelex, abrufen, signal);
        pruefeAktualisierungsabbruch(signal);
        if ('fehler' in zeilen) return zeilen;
        const konsolidierung = waehleKonsolidierung(zeilen, new Date().toISOString().slice(0, 10));
        if (!konsolidierung) return { fehlt: true } as const;
        const abruf = await archiv(konsolidierung.celex, abrufbeginn);
        if ('zip' in abruf) return { ...abruf, konsolidierung };
        // Bei fehlendem Archiv bleibt die gefundene Konsolidierung für Meldungen bekannt.
        return 'fehlt' in abruf ? { fehlt: true as const, konsolidierung } : abruf;
      })()),
  };
}
type EuKonsolidierungsabruf = {
  zip: Uint8Array;
  abrufbeginn: Date;
  konsolidierung: Konsolidierung;
};

/** Liefert die unveränderten Archive; ergänzende Fehler bleiben von Basisfehlern unterscheidbar. */
export async function ladeEuQuelle(
  eintrag: ImportindexSucheEintrag,
  fassung: EuFassung,
  entpacken?: () => void,
  signal?: AbortSignal,
): Promise<EuDownload | { fehler: ImportFehler }> {
  const ergebnis = await ladeFassung(
    eintrag.abrufkennung,
    fassung === 'original' ? 'original' : 'konsolidiert',
    signal,
  );
  if ('fehler' in ergebnis) return ergebnis;
  const { download, verwendet, konsolidierung } = ergebnis;
  if ('fehler' in download) return download;
  if ('fehlt' in download)
    return { fehler: { grund: 'nichtVerfuegbar', meldung: 'Fassung nicht verfügbar.' } };
  pruefeAktualisierungsabbruch(signal);
  entpacken?.();
  const archiv = extrahiereFormexZip(download.zip);
  if ('fehler' in archiv)
    return { fehler: { grund: archiv.grund ?? 'entpacken', meldung: archiv.fehler } };
  const normen = parseFormex(archiv.hauptdatei);
  if ('fehler' in normen) return { fehler: { grund: 'format', meldung: normen.fehler } };
  const quelle: EuDownload = {
    archive: verwendet ? { konsolidiert: download.zip } : { original: download.zip },
    herkunft: {
      basisCelex: eintrag.abrufkennung,
      fassung: verwendet ? 'konsolidiert' : 'original',
      celex: verwendet?.celex ?? eintrag.abrufkennung,
      datum: verwendet?.datum,
      ergaenzung: 'nicht-noetig',
    },
    konsolidierung,
  };
  if (!brauchtEuOriginal(fassung, verwendet !== undefined, normen)) return quelle;
  return ergaenzeEuQuelle(quelle, eintrag.abrufkennung, signal);
}

/** Ergänzungsfehler erhalten die brauchbare Basisquelle. */
async function ergaenzeEuQuelle(
  quelle: EuDownload,
  basisCelex: string,
  signal?: AbortSignal,
): Promise<EuDownload> {
  const original = await ladeFormex(basisCelex, abrufen, signal);
  if ('fehlt' in original) {
    quelle.herkunft.ergaenzung = 'nicht-verfuegbar';
    quelle.ergaenzungsfehler = { grund: 'download', meldung: 'Kein Formex-Original verfügbar.' };
    return quelle;
  }
  const ergaenzung = 'fehler' in original ? original : extrahiereEuErwaegungsgruende(original.zip);
  if ('fehler' in ergaenzung) {
    quelle.herkunft.ergaenzung = 'fehlgeschlagen';
    quelle.ergaenzungsfehler = ergaenzung.fehler;
  } else {
    if ('zip' in original) quelle.archive.original = original.zip;
    // Leere Normen: Das Original enthält nachweislich keine Erwägungsgründe.
    quelle.herkunft.ergaenzung = ergaenzung.normen.length ? 'ergaenzt' : 'nicht-verfuegbar';
  }
  return quelle;
}
