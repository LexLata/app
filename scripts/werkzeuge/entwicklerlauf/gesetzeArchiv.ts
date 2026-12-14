// gesetzeArchiv.ts
// Archivierung bei `--neu`: vorhandene Ergebnisdateien vor der Verarbeitung in einen datierten
// Laufordner `arbeitsdaten/archiv/<laufkennung>/` verschieben (gespiegelt ab `arbeitsdaten/`).
// Präfixlisten (`docs/daten/praefixstrukturen/`) werden dagegen ganz gesichert (gespiegelt ab
// diesem Ordner); danach werden nur die ausgewählten Einträge aus der aktuellen Liste entfernt.
// Ein kleiner ausstehender Archivierungsauftrag macht eine unterbrochene Archivierung fortsetzbar;
// solange er besteht, sind andere verändernde Aufrufe gesperrt. Kein Wiederherstellen, kein Löschen.
import { randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pruefeEchtenPfad } from './gesetzeArbeitsbestand';
import type { GesetzeAktion, GesetzeAuswahl } from './gesetzeArgumente';

/** Muss mit dem geschützten Bestand in `gesetzeArbeitsbestand.ts` übereinstimmen. */
export const ARCHIVORDNER = 'arbeitsdaten/archiv';
const AUSSTEHEND = 'ausstehend.json';
/** Ordner der Präfixlisten; muss mit dem geschützten Bestand übereinstimmen. */
export const PRAEFIXLISTENORDNER = 'docs/daten/praefixstrukturen';
export type Praefixnormgeber = 'de-bund' | 'de-bw';
const PRAEFIXLISTE = /^docs\/daten\/praefixstrukturen\/(de-bund|de-bw)\.xml$/;

/** Entfernt Einträge mit dem Serializer der Liste (`entfernePraefixlistenEintraege`); idempotent. */
export type PraefixlistenEntfernung = (
  xml: string,
  normgeber: Praefixnormgeber,
  kurztitel: readonly string[],
) => string;

/** Pfade relativ zum Repository mit `/` als Trenner. */
export interface Archivschritt {
  quelle: string;
  ziel: string;
}
/** Ganze Präfixliste sichern (`quelle` → `ziel`), dann `entfernen` aus der aktuellen Liste. */
export interface Listenschritt extends Archivschritt {
  entfernen: string[];
}
/** Inhalt von `arbeitsdaten/archiv/ausstehend.json`. */
export interface Archivierungsauftrag {
  aktion: GesetzeAktion;
  /** Kanonische Aufrufauswahl zur Wiedererkennung (siehe `aufrufauswahl`). */
  auswahl: string;
  /** Laufordner relativ zum Repository. */
  archiv: string;
  schritte: Archivschritt[];
  /** Nur Aktion `praefixstrukturen`. */
  listen?: Listenschritt[];
}

/** Auswahl in Aufrufschreibweise; gleiche Aufrufe ergeben denselben Text. */
export function aufrufauswahl(auswahl: GesetzeAuswahl): string {
  switch (auswahl.art) {
    case 'alle':
    case 'grundbestand':
      return auswahl.art;
    case 'normgeber':
      return auswahl.normgeber;
    case 'liste':
      return `--liste ${JSON.stringify(auswahl.pfad)}`;
    case 'gesetze':
      return auswahl.referenzen
        .map((r) => JSON.stringify(`${r.normgeber}:${r.kurztitel.normalize('NFC')}`))
        .join(' ');
  }
}

const posix = (pfad: string) => pfad.split(sep).join('/');
const liegtUnter = (pfad: string, ordner: string) =>
  !isAbsolute(pfad) && pfad.startsWith(`${ordner}/`) && !pfad.split('/').includes('..');
const vergleichsform = (pfad: string) => pfad.normalize('NFC').toLowerCase();
const listenziel = (archiv: string, quelle: string) => `${archiv}/${quelle}`;

/** Liest den ausstehenden Auftrag; ungültiger Inhalt wirft mit Pfad statt zu raten. */
export function liesAusstehendeArchivierung(repository: string): Archivierungsauftrag | undefined {
  const ordner = resolve(repository, ARCHIVORDNER);
  if (!pruefeEchtenPfad(ordner)) return undefined;
  const datei = join(ordner, AUSSTEHEND);
  const art = lstatSync(datei, { throwIfNoEntry: false });
  if (!art) return undefined;
  const ungueltig = () =>
    new Error(`Ausstehender Archivierungsauftrag ungültig; bitte prüfen: ${datei}`);
  if (!art.isFile()) throw ungueltig();
  let auftrag: Archivierungsauftrag;
  try {
    auftrag = JSON.parse(readFileSync(datei, 'utf8')) as Archivierungsauftrag;
  } catch {
    throw ungueltig();
  }
  const gueltig =
    typeof auftrag?.aktion === 'string' &&
    typeof auftrag.auswahl === 'string' &&
    typeof auftrag.archiv === 'string' &&
    liegtUnter(auftrag.archiv, ARCHIVORDNER) &&
    Array.isArray(auftrag.schritte) &&
    auftrag.schritte.every(
      (s) =>
        typeof s?.quelle === 'string' &&
        typeof s.ziel === 'string' &&
        liegtUnter(s.quelle, 'arbeitsdaten') &&
        !liegtUnter(s.quelle, ARCHIVORDNER) &&
        liegtUnter(s.ziel, auftrag.archiv),
    ) &&
    (auftrag.listen === undefined ||
      (Array.isArray(auftrag.listen) &&
        auftrag.listen.every(
          (l) =>
            typeof l?.quelle === 'string' &&
            PRAEFIXLISTE.test(l.quelle) &&
            l.ziel === listenziel(auftrag.archiv, l.quelle) &&
            Array.isArray(l.entfernen) &&
            l.entfernen.every((k) => typeof k === 'string'),
        )));
  if (!gueltig) throw ungueltig();
  return auftrag;
}

/** Aufruf, der eine ausstehende Archivierung fortsetzt. */
export const fortsetzungsaufruf = (auftrag: Archivierungsauftrag) =>
  `npm run gesetze -- ${auftrag.aktion} ${auftrag.auswahl} --neu`;

/** Meldung für Aufrufe, die wegen ausstehender Archivierung nichts ändern dürfen. */
export function sperrmeldung(auftrag: Archivierungsauftrag): string {
  return [
    `Eine Archivierung ist unterbrochen (Archiv: ${auftrag.archiv}).`,
    `Zuerst fortsetzen mit: ${fortsetzungsaufruf(auftrag)}`,
  ].join('\n');
}

/** Wirft, wenn eine Archivierung aussteht; für verändernde Aufrufe ohne passende Fortsetzung. */
export function pruefeKeineAusstehendeArchivierung(repository: string): void {
  const auftrag = liesAusstehendeArchivierung(repository);
  if (auftrag) throw new Error(sperrmeldung(auftrag));
}

/**
 * Plant die Archivierung absoluter Ergebnisdateien unter `arbeitsdaten/` und ausgewählter
 * Präfixlisteneinträge (absolute Listenpfade) in einen neuen Laufordner. Prüft vor jeder Änderung:
 * reguläre Dateien, Pfade ohne Verknüpfungen, eindeutige und noch freie Ziele. Ändert nichts.
 */
export function planeArchivierung(
  repository: string,
  aktion: GesetzeAktion,
  auswahl: GesetzeAuswahl,
  dateien: readonly string[],
  listen: readonly { datei: string; entfernen: string[] }[] = [],
): Archivierungsauftrag {
  const jetzt = new Date().toISOString().replace(/[:.]/g, '-');
  const archiv = `${ARCHIVORDNER}/${jetzt}-${randomBytes(3).toString('hex')}`;
  if (lstatSync(resolve(repository, archiv), { throwIfNoEntry: false }))
    throw new Error(`Archivordner bereits vorhanden: ${archiv}`);
  const ziele = new Set<string>();
  const schritte = dateien.map((datei) => {
    const quelle = posix(relative(repository, datei));
    if (!liegtUnter(quelle, 'arbeitsdaten') || liegtUnter(quelle, ARCHIVORDNER))
      throw new Error(`Nicht archivierbar: ${datei}`);
    pruefeEchtenPfad(dirname(datei));
    if (!lstatSync(datei).isFile()) throw new Error(`Keine reguläre Datei: ${datei}`);
    const ziel = `${archiv}/${quelle.slice('arbeitsdaten/'.length)}`;
    if (ziele.has(vergleichsform(ziel))) throw new Error(`Archivziel nicht eindeutig: ${ziel}`);
    ziele.add(vergleichsform(ziel));
    return { quelle, ziel };
  });
  const listenschritte = listen.map(({ datei, entfernen }) => {
    const quelle = posix(relative(repository, datei));
    if (!PRAEFIXLISTE.test(quelle)) throw new Error(`Nicht archivierbar: ${datei}`);
    pruefeEchtenPfad(dirname(datei));
    if (!lstatSync(datei).isFile()) throw new Error(`Keine reguläre Datei: ${datei}`);
    const ziel = listenziel(archiv, quelle);
    if (ziele.has(vergleichsform(ziel))) throw new Error(`Archivziel nicht eindeutig: ${ziel}`);
    ziele.add(vergleichsform(ziel));
    return { quelle, ziel, entfernen };
  });
  return {
    aktion,
    auswahl: aufrufauswahl(auswahl),
    archiv,
    schritte,
    ...(listenschritte.length && { listen: listenschritte }),
  };
}

/**
 * Führt einen geplanten oder ausstehenden Auftrag idempotent aus: Auftrag zuerst atomar speichern,
 * dann je Schritt verschieben (Quelle da, Ziel fehlt) oder als erledigt werten (Quelle fehlt, Ziel
 * da); beide oder keine vorhanden ist ein Fehler ohne Überschreiben. Präfixlisten: Sicherung nur,
 * solange sie fehlt (nie überschreiben), dann ausgewählte Einträge entfernen (`entferne`, Pflicht
 * bei Listenschritten). Zuletzt Auftrag entfernen.
 */
export function archiviere(
  repository: string,
  auftrag: Archivierungsauftrag,
  entferne?: PraefixlistenEntfernung,
): void {
  const ordner = resolve(repository, ARCHIVORDNER);
  const datei = join(ordner, AUSSTEHEND);
  if (auftrag.listen?.length && !entferne)
    throw new Error('Präfixlisten-Archivierung ohne Listenzugriff.');
  if (!lstatSync(datei, { throwIfNoEntry: false })) {
    pruefeEchtenPfad(resolve(repository, 'arbeitsdaten'));
    mkdirSync(ordner, { recursive: true });
    pruefeEchtenPfad(ordner);
    schreibeAtomar(datei, JSON.stringify(auftrag, null, 2));
  }
  for (const schritt of auftrag.schritte) verschiebe(repository, auftrag, schritt);
  for (const schritt of auftrag.listen ?? [])
    sichereUndKuerzeListe(repository, auftrag, schritt, entferne!);
  rmSync(datei);
}

/** Zwischendatei im Zielordner, dann Umbenennen; `ziel` wird dabei ersetzt. */
function schreibeAtomar(ziel: string, inhalt: string) {
  const zwischen = join(dirname(ziel), `.${basename(ziel)}.${randomBytes(4).toString('hex')}.tmp`);
  writeFileSync(zwischen, inhalt, { flag: 'wx' });
  try {
    renameSync(zwischen, ziel);
  } catch (fehler) {
    rmSync(zwischen, { force: true });
    throw fehler;
  }
}

function sichereUndKuerzeListe(
  repository: string,
  auftrag: Archivierungsauftrag,
  schritt: Listenschritt,
  entferne: PraefixlistenEntfernung,
) {
  const quelle = resolve(repository, schritt.quelle);
  const ziel = resolve(repository, schritt.ziel);
  pruefeEchtenPfad(dirname(quelle));
  const liste = lstatSync(quelle, { throwIfNoEntry: false });
  if (!liste?.isFile()) throw abweichung(auftrag, schritt);
  const xml = readFileSync(quelle, 'utf8');
  mkdirSync(dirname(ziel), { recursive: true });
  pruefeEchtenPfad(dirname(ziel));
  if (!lstatSync(ziel, { throwIfNoEntry: false })) schreibeAtomar(ziel, xml);
  const normgeber = basename(schritt.quelle, '.xml') as Praefixnormgeber;
  const rest = entferne(xml, normgeber, schritt.entfernen);
  if (rest !== xml) {
    pruefeEchtenPfad(dirname(quelle));
    schreibeAtomar(quelle, rest);
  }
}

function verschiebe(repository: string, auftrag: Archivierungsauftrag, schritt: Archivschritt) {
  const quelle = resolve(repository, schritt.quelle);
  const ziel = resolve(repository, schritt.ziel);
  const vorhanden = (pfad: string) => {
    pruefeEchtenPfad(dirname(pfad));
    return lstatSync(pfad, { throwIfNoEntry: false });
  };
  const q = vorhanden(quelle);
  const z = vorhanden(ziel);
  if (!q && z) return;
  if (q?.isFile() && !z) {
    mkdirSync(dirname(ziel), { recursive: true });
    pruefeEchtenPfad(dirname(ziel));
    if (lstatSync(ziel, { throwIfNoEntry: false })) throw abweichung(auftrag, schritt);
    renameSync(quelle, ziel);
    return;
  }
  throw abweichung(auftrag, schritt);
}

const abweichung = (auftrag: Archivierungsauftrag, { quelle, ziel }: Archivschritt) =>
  new Error(
    `Archivierung nicht fortsetzbar: ${quelle} → ${ziel} (Quelle und Ziel beide vorhanden oder ` +
      `beide fehlend bzw. Präfixliste fehlt). Bitte manuell prüfen; Archiv: ${auftrag.archiv}`,
  );
