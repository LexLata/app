// Erstellt Einstellungen-XML und projiziert geprüfte Einstellungen auf den Zielbestand.
import type { Plattformart } from '@/lib/plattform/plattformart';
import { escapeXML, isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import { aktuellePlattformart } from '@/lib/plattform/plattformart';
import { einstellungenImUmfang } from './einstellungenZuordnung';
import { istEinstellungswertGueltig } from './einstellungswerte';
import { liesEinstellungenXML } from './einstellungenXMLLesen';

function leseGespeichertenWert(schluessel: string): string | null {
  try {
    return localStorage.getItem(schluessel);
  } catch {
    return null;
  }
}

export function keineEinstellungExplizitGesetzt(plattform = aktuellePlattformart()): boolean {
  return einstellungenImUmfang(plattform, plattform).every(
    ([, [schluessel]]) => localStorage.getItem(schluessel) === null,
  );
}

function liesExportierbareZeilen(
  plattform: Plattformart,
  lesen: (schluessel: string) => string | null,
): string[] {
  const zeilen: string[] = [];
  for (const [tag, [schluessel]] of einstellungenImUmfang(plattform, plattform)) {
    const wert = lesen(schluessel);
    if (wert === null || !istEinstellungswertGueltig(tag, wert, plattform)) continue;
    zeilen.push(`    <${tag}>${escapeXML(wert)}</${tag}>`);
  }
  return zeilen;
}

function formatiereEinstellungenXML(plattform: Plattformart, zeilen: string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<einstellungen version="1" plattform="${plattform}">`,
    `    <verarbeitungszeit>${isoZeitstempel(new Date())}</verarbeitungszeit>`,
    ...zeilen,
    '</einstellungen>',
  ].join('\n');
}

/** Baut die Export-XML aus dem aktuellen Speicherbestand.
 * Fehlende, nicht lesbare und ungültige Werte bleiben aus. */
export function baueEinstellungenXML(plattform = aktuellePlattformart()): string {
  return formatiereEinstellungenXML(
    plattform,
    liesExportierbareZeilen(plattform, leseGespeichertenWert),
  );
}

/** Ein Backup erfordert lesbaren Speicher und mindestens einen gültigen Wert. */
export function baueEinstellungenBackupXML(plattform = aktuellePlattformart()): string | null {
  const zeilen = liesExportierbareZeilen(plattform, (schluessel) =>
    localStorage.getItem(schluessel),
  );
  return zeilen.length ? formatiereEinstellungenXML(plattform, zeilen) : null;
}

/** Die eingehende Datei entspricht dem Einstellungen-Format nicht. */
export class UngueltigeEinstellungenXML extends Error {
  constructor() {
    super(
      'Datei ungültig: Die Einstellungen-XML muss Version 1 und eine gültige Plattformart (desktop oder mobile) angeben und dem Einstellungen-Format entsprechen.',
    );
  }
}

function liesGueltigenBestand(xml: string) {
  const bestand = liesEinstellungenXML(xml);
  if (!bestand) throw new UngueltigeEinstellungenXML();
  return bestand;
}

export function vergleicheEinstellungsbestand(
  xml: string,
  ziel = aktuellePlattformart(),
): 'leer' | 'gleich' | 'abweichend' | 'nicht-uebertragbar' {
  const { fremdePlattform, werte } = projiziereEinstellungenXML(xml, ziel);
  if (fremdePlattform && werte.every(({ wert }) => wert === null)) return 'nicht-uebertragbar';
  const paare = werte.map(({ schluessel, wert }) => ({
    vorhanden: leseGespeichertenWert(schluessel),
    eingang: wert,
  }));
  if (paare.every(({ vorhanden }) => vorhanden === null)) return 'leer';
  return paare.every(({ vorhanden, eingang }) => vorhanden === eingang) ? 'gleich' : 'abweichend';
}

export function projiziereEinstellungenXML(xml: string, ziel = aktuellePlattformart()) {
  const { plattform, werte } = liesGueltigenBestand(xml);
  return {
    fremdePlattform: plattform !== ziel,
    werte: einstellungenImUmfang(plattform, ziel).map(([tag, [schluessel]]) => ({
      schluessel,
      wert: werte.get(tag) ?? null,
    })),
  };
}

/** Meldet je Schlüssel einmal den Endstand, nachdem alle Schreibvorgänge abgeschlossen sind.
 *  Das native storage-Ereignis erreicht nur andere Fenster; hier erhält es auch das schreibende. */
export function sendeStorageEvents(endstand: ReadonlyMap<string, string | null>): void {
  for (const [schluessel, wert] of endstand) sendeStorageEvent(schluessel, wert);
}

function sendeStorageEvent(schluessel: string, neuerWert: string | null): void {
  try {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: schluessel,
        newValue: neuerWert,
        storageArea: localStorage,
      }),
    );
  } catch {
    // StorageEvent-Konstruktor nicht verfügbar (sollte in jeder unterstützten
    // WebView-Engine funktionieren) – betrifft dann nur die Live-Aktualisierung
    // in DIESEM Fenster, localStorage selbst ist trotzdem aktuell.
  }
}

/**
 * Ersetzt im Übernahmeumfang alle Werte. Fehlende Werte werden entfernt.
 * Der Übernahmeumfang stammt aus der geprüften XML.
 */
export function uebernehmeEinstellungenXML(
  werte: ReturnType<typeof projiziereEinstellungenXML>['werte'],
): {
  aenderungsstand: 'keine' | 'teilweise' | 'vollstaendig';
  fehler: string[];
} {
  const fehler: string[] = [];
  let geaendert = false;
  const endstand = new Map<string, string | null>();
  const uebernehmen = (schluessel: string, wert: string | null) => {
    let vorher: string | null | undefined;
    try {
      vorher = localStorage.getItem(schluessel);
    } catch {
      /* Lesen bestätigt keine Änderung. */
    }
    try {
      if (wert === null) localStorage.removeItem(schluessel);
      else localStorage.setItem(schluessel, wert);
      geaendert ||= wert !== null || (vorher !== undefined && vorher !== null);
      endstand.set(schluessel, wert);
    } catch {
      fehler.push(
        `Die Einstellung „${schluessel.replace('lexlata.', '')}“ konnte nicht ${wert === null ? 'entfernt' : 'gesetzt'} werden.`,
      );
    }
  };
  for (const { schluessel } of werte) uebernehmen(schluessel, null);
  for (const { schluessel, wert } of werte) if (wert !== null) uebernehmen(schluessel, wert);
  // Beobachter sehen nur den Endstand, nicht das vorherige Leeren.
  sendeStorageEvents(endstand);
  return {
    aenderungsstand: fehler.length ? (geaendert ? 'teilweise' : 'keine') : 'vollstaendig',
    fehler,
  };
}
