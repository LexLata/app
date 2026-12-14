// Gemeinsame Prüfung von Kopf, Identität und Fassungsart der Cloud-Gesetzesdatei.
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import { leseKanonischenZeitstempel, xmlBaum, type Knoten } from './datenbankXmlBaum';

function bestandsfehler(pfad: string, ursache: string): never {
  throw new Error(`Datenbankbestand: ${pfad}: ${ursache}`);
}

function pflichtkind(knoten: Knoten, name: string, pfad: string): Knoten {
  const kinder = knoten.kinder.filter((kind) => kind.name === name);
  if (kinder.length !== 1 || !kinder[0]) bestandsfehler(pfad, `Genau ein <${name}> erwartet.`);
  return kinder[0];
}

function kopftext(knoten: Knoten, name: string, pfad: string): string {
  const kind = pflichtkind(knoten, name, pfad);
  if (kind.kinder.length || !kind.zeicheninhalt.trim())
    bestandsfehler(pfad, `Ungültiger Inhalt in <${name}>.`);
  return kind.zeicheninhalt;
}

function hatErwaegungsgruende(inhalt: Knoten): boolean {
  return inhalt.kinder.some(
    (kind) => kind.name === 'norm' && kind.attribute.typ === 'erwaegungsgrund',
  );
}

function liesFassungsstichtag(
  infos: Knoten,
  inhalt: Knoten,
  pfad: string,
  fassung?: EuFassung,
): string | undefined {
  if (!fassung) {
    if (infos.kinder.some((kind) => kind.name === 'fassung'))
      bestandsfehler(pfad, 'Unerlaubte Fassungsangabe.');
    return undefined;
  }
  const { art, stichtag, erwaegungsgruendeErgaenzt } = pflichtkind(
    infos,
    'fassung',
    pfad,
  ).attribute;
  const erwartet = fassung === 'original' ? 'original' : 'konsolidiert';
  const kombiniert = fassung === 'konsolidiert-mit-erwaegungsgruenden';
  if (
    art !== erwartet ||
    (art === 'original'
      ? stichtag !== undefined
      : !stichtag || !leseKanonischenZeitstempel(`${stichtag}T00:00:00Z`)) ||
    (erwaegungsgruendeErgaenzt !== undefined &&
      (!kombiniert || erwaegungsgruendeErgaenzt !== 'true')) ||
    (kombiniert && !hatErwaegungsgruende(inhalt))
  )
    bestandsfehler(pfad, `Datei entspricht dem Fassungsangebot ${fassung} nicht.`);
  return stichtag;
}

function pruefeGesetzesinhalt(inhalt: Knoten, pfad: string): void {
  if (inhalt.zeicheninhalt.trim()) bestandsfehler(pfad, 'Unerlaubter Text in <inhalt>.');
  const ids = new Set<string>();
  for (const norm of inhalt.kinder.filter(({ name }) => name === 'norm')) {
    const id = norm.attribute.id;
    if (!id?.trim() || ids.has(id)) bestandsfehler(pfad, 'Fehlende oder doppelte XML-ID.');
    ids.add(id);
    const bezeichnung = pflichtkind(norm, 'bezeichnung', pfad);
    if (bezeichnung.kinder.length) bestandsfehler(pfad, 'Ungültige Normbezeichnung.');
  }
  if (!ids.size) bestandsfehler(pfad, 'GesetzesXML enthält keine Norm.');
}

/** Prüft den Cloud-Dateikopf unabhängig von der Indexgeneration. */
export function liesDatenbankGesetzesdatei(
  xml: string,
  pfad: string,
  referenz: Gesetzesreferenz,
  fassung?: EuFassung,
  pruefeInhalt = false,
) {
  const wurzel = xmlBaum(xml, pfad);
  if (wurzel.name !== 'gesetz' || wurzel.attribute.version !== '1') {
    bestandsfehler(pfad, 'Ungültige Wurzel oder Schemaversion des GesetzesXML.');
  }
  const infos = pflichtkind(wurzel, 'infos', pfad);
  const inhalt = pflichtkind(wurzel, 'inhalt', pfad);
  if (pruefeInhalt) pruefeGesetzesinhalt(inhalt, pfad);
  const kurztitel = kopftext(infos, 'kurztitel', pfad).trim();
  const normgeber = kopftext(infos, 'normgeber', pfad);
  if (!istGleichesGesetz({ normgeber, kurztitel }, referenz)) {
    bestandsfehler(pfad, 'Gesetzesreferenz stimmt nicht mit dem Index überein.');
  }
  if (infos.kinder.some(({ name }) => name === 'quellabrufzeit' || name === 'importweg')) {
    bestandsfehler(pfad, 'Cloud-GesetzesXML enthält lokale Angaben.');
  }
  const letzteNeuerung = leseKanonischenZeitstempel(kopftext(infos, 'letzteNeuerung', pfad));
  if (!letzteNeuerung) bestandsfehler(pfad, 'Ungültige letzte Neuerung im GesetzesXML.');
  return { letzteNeuerung, stichtag: liesFassungsstichtag(infos, inhalt, pfad, fassung) };
}
