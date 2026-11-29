// Setzt den Änderungsplan im Roh-XML des BW-Importindex um.

import { escapeXML, optionaleXmlAttribut, unescapeXML } from '@/lib/utils/xmlVerarbeitung';
import type { ImportindexEintrag } from './importindexErstellung';
import { findeGesetzBlock } from './importindexBWBlock';
import { gleicheBWTitel, schluesselBWTitel } from './importindexBWTitel';
import {
  korrigiereLeerzeichenFehler,
  sortiereImportindex,
} from './importindexBWRohxml.nachbearbeitung';

interface Ersetzung {
  alt: ImportindexEintrag;
  neu: ImportindexEintrag;
}

interface Entfernungsmarkierung {
  eintrag: ImportindexEintrag;
  moeglicherweiseEntfernt: boolean;
}

interface Abgleichsplan {
  ersetzen: Ersetzung[];
  ergaenzen: ImportindexEintrag[];
  pruefeEntfernungsmarkierung: Entfernungsmarkierung[];
}

export function wendeBWAbgleichsplanAn(
  xml: string,
  plan: Abgleichsplan,
  kandidaten: ImportindexEintrag[],
  bestehende: ImportindexEintrag[],
  heute: string,
) {
  const ersetzt = wendeErsetzungenAn(xml, plan.ersetzen);
  const ergaenzt = fuegeNeueEintraegeEin(ersetzt.xml, plan.ergaenzen);
  const entfernungsMarkierung = markiereMoeglicherweiseEntfernt(
    ergaenzt.xml,
    plan.pruefeEntfernungsmarkierung,
    heute,
  );
  const leerzeichenKorrigiert = korrigiereLeerzeichenFehler(
    kandidaten,
    bestehende,
    entfernungsMarkierung.xml,
  );
  const neuSortiert = sortiereImportindex(leerzeichenKorrigiert.xml);

  return {
    xml: neuSortiert.xml,
    ersetztAnzahl: ersetzt.anzahl,
    ergaenztAnzahl: ergaenzt.anzahl,
    markiert: entfernungsMarkierung.markiert,
    entmarkiert: entfernungsMarkierung.entmarkiert,
    leerzeichenKorrigiertAnzahl: leerzeichenKorrigiert.anzahl,
    reihenfolgeGeaendert: neuSortiert.geaendert,
    geaendert:
      ersetzt.anzahl > 0 ||
      ergaenzt.anzahl > 0 ||
      entfernungsMarkierung.markiert > 0 ||
      entfernungsMarkierung.entmarkiert > 0 ||
      leerzeichenKorrigiert.anzahl > 0 ||
      neuSortiert.geaendert,
  };
}

// ---------------------------------------------------------------------------
// Schritt 3a: Ersetzungen im rohen XML anwenden
// ---------------------------------------------------------------------------

function setzeAktualisierungAttribut(attrs: string, wert: string): string {
  if (/\saktualisierung="[^"]*"/.test(attrs)) {
    return attrs.replace(/\saktualisierung="[^"]*"/, ` aktualisierung="${wert}"`);
  }
  return `${attrs} aktualisierung="${wert}"`;
}

/** Ermittelt aus den beiden Geändert-Flags, welches der beiden Titelfelder
 *  (bzw. beide) das `aktualisierung`-Attribut bekommen soll – ausgelagert
 *  aus wendeErsetzungenAn, damit die verschachtelte Fallunterscheidung
 *  nicht in der Schleife selbst steht. */
function ermittleAktualisierungsArt(
  kurztitelGeaendert: boolean,
  langtitelGeaendert: boolean,
): 'kurztitel' | 'langtitel' | 'beide' {
  if (kurztitelGeaendert && langtitelGeaendert) return 'beide';
  return kurztitelGeaendert ? 'kurztitel' : 'langtitel';
}

/** Wendet `setzeAktualisierungAttribut` nur auf das/die tatsächlich
 *  geänderte(n) Feld(er) an (siehe `art`) – das jeweils unveränderte Feld
 *  bleibt unangetastet. Ausgelagert aus wendeErsetzungenAn aus demselben
 *  Grund wie ermittleAktualisierungsArt. */
function ermittleAktualisierteAttrs(
  art: 'kurztitel' | 'langtitel' | 'beide',
  langtitelAttrs: string,
  kurztitelAttrs: string,
): { langtitelAttrs: string; kurztitelAttrs: string } {
  return {
    langtitelAttrs:
      art === 'kurztitel' ? langtitelAttrs : setzeAktualisierungAttribut(langtitelAttrs, art),
    kurztitelAttrs:
      art === 'langtitel' ? kurztitelAttrs : setzeAktualisierungAttribut(kurztitelAttrs, art),
  };
}

/**
 * Schreibt für jede Ersetzung Kurz-/Langtitel direkt im rohen XML-Text um
 * (wie korrigiereLeerzeichenFehler: alle übrigen Attribute bleiben
 * erhalten, da `bestehende` sie nicht mitführt und ein Neuserialisieren sie
 * verlieren würde). Markiert die geänderten Felder mit
 * `aktualisierung="kurztitel"|"langtitel"|"beide"` auf dem jeweils
 * geänderten Tag (dieselbe Systematik wie bisher `neu`, siehe Absprache) –
 * ein bereits vorhandenes `aktualisierung`-Attribut wird ersetzt statt
 * verdoppelt. Ersetzungen, deren `alt`-Eintrag nicht GENAU EINMAL im
 * Roh-XML gefunden wird (identifiziert über Kurztitel + Langtitel + Abrufkennung
 * gemeinsam), werden sicherheitshalber übersprungen statt geraten.
 *
 * Ein evtl. vom alten Block geerbtes `moeglicherweiseEntfernt`-Attribut wird
 * dabei IMMER entfernt (siehe entferneMoeglicherweiseEntfernt unten): dass
 * ein Kandidat hier überhaupt als Ersetzung gepaart wurde, ist bereits der
 * direkte Beleg dafür, dass das Gesetz unter derselben Abrufkennung weiterhin existiert
 * (nur umbenannt) – eine evtl. aus einem früheren Lauf stammende
 * "möglicherweise entfernt"-Markierung wäre in diesem Moment schlicht
 * überholt. Ersetzte Einträge werden von der separaten Prüfung in
 * markiereMoeglicherweiseEntfernt durch den Abgleichsplan ausgenommen.
 */
export function wendeErsetzungenAn(
  rawXml: string,
  ersetzungen: Ersetzung[],
): { xml: string; anzahl: number } {
  let xml = rawXml;
  let anzahl = 0;

  for (const { alt, neu } of ersetzungen) {
    const kurztitelGeaendert = !gleicheBWTitel(alt.kurztitel, neu.kurztitel);
    const langtitelGeaendert = !gleicheBWTitel(alt.langtitel, neu.langtitel);
    if (!kurztitelGeaendert && !langtitelGeaendert) continue; // nichts zu tun

    const art = ermittleAktualisierungsArt(kurztitelGeaendert, langtitelGeaendert);

    const treffer = findeGesetzBlock(xml, alt);
    if (!treffer) continue; // mehrdeutig oder nicht gefunden -> überspringen

    // Alle 4 Capture-Gruppen im Muster (blockMusterQuelltext) sind
    // nicht-optional – bei einem Treffer daher immer definiert.
    const [ganzerBlock, gesetzAttrs, langtitelAttrs, kurztitelAttrs] = treffer as [
      string,
      string,
      string,
      string,
    ];
    const neueAttrs = ermittleAktualisierteAttrs(art, langtitelAttrs, kurztitelAttrs);

    const ersatzBlock =
      `<gesetz${entferneMoeglicherweiseEntfernt(gesetzAttrs)}>\n` +
      `            <langtitel${neueAttrs.langtitelAttrs}>${escapeXML(neu.langtitel)}</langtitel>\n` +
      `            <kurztitel${neueAttrs.kurztitelAttrs}>${escapeXML(neu.kurztitel)}</kurztitel>\n` +
      `            <abrufkennung>${escapeXML(alt.abrufkennung)}</abrufkennung>\n` +
      `        </gesetz>`;

    xml = xml.replace(ganzerBlock, () => ersatzBlock);
    anzahl++;
  }

  return { xml, anzahl };
}

/** Entfernt ein evtl. vorhandenes `moeglicherweiseEntfernt`-Attribut aus den
 *  Attributen eines `<gesetz>`-Tags (siehe wendeErsetzungenAn oben). */
function entferneMoeglicherweiseEntfernt(gesetzAttrs: string): string {
  return gesetzAttrs.replace(/\smoeglicherweiseEntfernt="[^"]*"/, '');
}

// ---------------------------------------------------------------------------
// Schritt 3b: Ergänzungen ins rohe XML einfügen
// ---------------------------------------------------------------------------

function baueGesetzBlock(e: ImportindexEintrag): string {
  const kurztitelArtAttr = optionaleXmlAttribut('kurztitelArt', e.kurztitelArt);
  const permalinkArtAttr = optionaleXmlAttribut('permalinkArt', e.permalinkArt);
  const bwZusatzAttr = optionaleXmlAttribut('bwZusatz', e.kurztitelBwZusatz);
  const kurztitelDuplikatAttr = optionaleXmlAttribut('kurztitelDuplikat', e.kurztitelDuplikat);
  const kurztitelOriginalAttr = optionaleXmlAttribut('kurztitelOriginal', e.kurztitelOriginal);
  return (
    `        <gesetz aktualisierung="neu"${kurztitelArtAttr}${permalinkArtAttr}>\n` +
    `            <langtitel>${escapeXML(e.langtitel)}</langtitel>\n` +
    `            <kurztitel${bwZusatzAttr}${kurztitelDuplikatAttr}${kurztitelOriginalAttr}>${escapeXML(e.kurztitel)}</kurztitel>\n` +
    `            <abrufkennung>${escapeXML(e.abrufkennung)}</abrufkennung>\n` +
    `        </gesetz>`
  );
}

/**
 * Fügt für jeden zu ergänzenden Kandidaten einen neuen
 * `<gesetz aktualisierung="neu">`-Block ins rohe XML ein. Die Einfügeposition
 * selbst ist bewusst beliebig (hier: immer unmittelbar vor `</inhalt>`) –
 * eine nach `abrufkennung` sortierte Position wäre unnötiger Aufwand, da Schritt 6
 * (sortiereImportindex) die komplette Datei am Ende dieses Laufs ohnehin IMMER
 * final nach `abrufkennung` -> `kurztitel` -> `bwZusatz` -> `langtitel` neu sortiert
 * (siehe dort), unabhängig davon, wo neue Blöcke zwischenzeitlich standen.
 * Kein `</inhalt>` gefunden -> unerwartetes Format, Datei bleibt unangetastet.
 */
function fuegeNeueEintraegeEin(
  rawXml: string,
  ergaenzen: ImportindexEintrag[],
): { xml: string; anzahl: number } {
  if (ergaenzen.length === 0) return { xml: rawXml, anzahl: 0 };

  const inhaltEnde = rawXml.indexOf('    </inhalt>');
  if (inhaltEnde === -1) return { xml: rawXml, anzahl: 0 };

  const neueBloecke = ergaenzen.map(baueGesetzBlock).join('\n');
  const xml = `${rawXml.slice(0, inhaltEnde)}${neueBloecke}\n${rawXml.slice(inhaltEnde)}`;
  return { xml, anzahl: ergaenzen.length };
}

// ---------------------------------------------------------------------------
// Schritt 4: "möglicherweise entfernt" markieren/entmarkieren
// ---------------------------------------------------------------------------

/** Billiger EINMALIGER Vorab-Scan über das gesamte Roh-XML: liefert die
 *  Menge der Einträge (als normalisierte Titelpaare), die schon `moeglicherweiseEntfernt`
 *  tragen. Vermeidet, dass markiereMoeglicherweiseEntfernt für JEDEN der
 *  ~1600 bestehenden Einträge einzeln eine Block-Regex über das komplette
 *  XML laufen lassen muss, nur um den aktuellen Markierungsstatus zu
 *  erfahren – der teure findeGesetzBlock-Aufruf dort ist dadurch auf die
 *  tatsächlich betroffenen Einträge beschränkt. */
function ermittleBereitsMarkierte(xml: string): Set<string> {
  const muster =
    /<gesetz[^>]*\smoeglicherweiseEntfernt="[^"]*"[^>]*>\n {12}<langtitel[^>]*>([^<]*)<\/langtitel>\n {12}<kurztitel[^>]*>([^<]*)<\/kurztitel>/g;
  const markiert = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = muster.exec(xml)) !== null) {
    markiert.add(
      schluesselBWTitel({ kurztitel: unescapeXML(m[2]!), langtitel: unescapeXML(m[1]!) }),
    );
  }
  return markiert;
}

/** Passt die Entfernungsmarkierung der Einträge an den Abgleichsplan an.
 * Eine unveränderte Markierung behält das Datum der ersten Auffälligkeit. */
function markiereMoeglicherweiseEntfernt(
  rawXml: string,
  pruefeEntfernungsmarkierung: Entfernungsmarkierung[],
  heute: string,
): { xml: string; markiert: number; entmarkiert: number } {
  const bereitsMarkierteMenge = ermittleBereitsMarkierte(rawXml);

  let xml = rawXml;
  let markiert = 0;
  let entmarkiert = 0;

  for (const { eintrag, moeglicherweiseEntfernt } of pruefeEntfernungsmarkierung) {
    const bereitsMarkiert = bereitsMarkierteMenge.has(schluesselBWTitel(eintrag));

    // Zustand ist bereits konsistent (da + unmarkiert, die weit
    // überwiegende Mehrheit; oder verschwunden + schon markiert) -> nichts
    // zu tun, die teure Block-Suche im XML entfällt. Nur bei INKONSISTENTEM
    // Zustand (da + markiert -> entmarkieren; verschwunden + unmarkiert ->
    // markieren) wird weiterverarbeitet.
    if (moeglicherweiseEntfernt === bereitsMarkiert) continue;

    const treffer = findeGesetzBlock(xml, eintrag);
    if (!treffer) continue; // mehrdeutig oder nicht gefunden -> überspringen
    const [ganzerBlock, gesetzAttrs] = treffer as [string, string];

    if (moeglicherweiseEntfernt) {
      const neuerBlock = ganzerBlock.replace(
        `<gesetz${gesetzAttrs}>`,
        `<gesetz${gesetzAttrs} moeglicherweiseEntfernt="${heute}">`,
      );
      xml = xml.replace(ganzerBlock, () => neuerBlock);
      markiert++;
    } else {
      const neuerBlock = ganzerBlock.replace(
        `<gesetz${gesetzAttrs}>`,
        `<gesetz${entferneMoeglicherweiseEntfernt(gesetzAttrs)}>`,
      );
      xml = xml.replace(ganzerBlock, () => neuerBlock);
      entmarkiert++;
    }
  }

  return { xml, markiert, entmarkiert };
}
