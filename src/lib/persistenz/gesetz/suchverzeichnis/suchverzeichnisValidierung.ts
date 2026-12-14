// Validiert den gesamten abgeleiteten Dateivertrag und stellt Datumsfelder wieder her.
import type { Suchverzeichniseintrag, Suchnorm } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { leseGesetzZeitstempel } from '@/lib/domain/gesetz/gesetzInfos';
import { istGueltigerNormgeber } from '@/lib/domain/gesetz/gesetzesreferenz';
import { istRecord } from '@/lib/persistenz/kern/kern.index';
import { istDateistempel } from '@/lib/persistenz/gesetz/gesetzspeicher/gesetzspeicher.index';

const praefixstrukturen = [
  'paragraph',
  'artikel',
  'gliederungsartikel',
  'regel',
  'nummer',
  'arabisch',
  'alphabetisch',
  'roemisch',
  'ohne-praefix',
  'artikel-und-paragraphen',
  'unklar',
];
const optionalText = (w: unknown) => w === undefined || typeof w === 'string';
const textOderNull = (w: unknown) => w === null || typeof w === 'string';
const familie = (w: unknown) =>
  w === undefined || w === 'paragraph' || w === 'artikel' || w === 'canon';
function istSuchnorm(n: unknown): n is Suchnorm {
  return (
    istRecord(n) &&
    typeof n.xmlId === 'string' &&
    typeof n.bezeichnung === 'string' &&
    ['normal', 'gliederungsartikel', 'erwaegungsgrund'].includes(String(n.art)) &&
    typeof n.istArtikel === 'boolean' &&
    textOderNull(n.artikelkennzeichen) &&
    Array.isArray(n.normzahlen) &&
    n.normzahlen.every((z) => typeof z === 'string') &&
    familie(n.normPraefixFamilie) &&
    textOderNull(n.nebennormzahl) &&
    (n.bereich === null ||
      (Array.isArray(n.bereich) &&
        n.bereich.length === 2 &&
        n.bereich.every((z) => typeof z === 'number' && Number.isSafeInteger(z) && z >= 0)))
  );
}
function stelleDatumHer(objekt: Record<string, unknown>, feld: string): boolean {
  if (objekt[feld] === undefined) return true;
  const wert = objekt[feld];
  const datum = typeof wert === 'string' ? leseGesetzZeitstempel(wert) : undefined;
  if (!datum) return false;
  objekt[feld] = datum;
  return true;
}
function optionaleKopfangaben(e: Record<string, unknown>): boolean {
  if (
    !['fundstelle', 'ausfertigung', 'aenderungsvermerk', 'neugefasst', 'sprache'].every((f) =>
      optionalText(e[f]),
    ) ||
    !familie(e.normpraefix)
  )
    return false;
  if (
    e.datenquelle !== undefined &&
    (!istRecord(e.datenquelle) ||
      !optionalText(e.datenquelle.name) ||
      !optionalText(e.datenquelle.url))
  )
    return false;
  if (
    e.fassung !== undefined &&
    (!istRecord(e.fassung) ||
      !['konsolidiert', 'original'].includes(String(e.fassung.art)) ||
      !optionalText(e.fassung.stichtag) ||
      (e.fassung.erwaegungsgruendeErgaenzt !== undefined &&
        typeof e.fassung.erwaegungsgruendeErgaenzt !== 'boolean'))
  )
    return false;
  // Veraltete Kopfdaten aus dem abgeleiteten Verzeichnis werden aus der Gesetzdatei neu gelesen.
  if ('verarbeitungszeit' in e) return false;
  if (
    (e.quellabrufzeit !== undefined && e.quellabrufzeitVorhanden !== true) ||
    (e.letzteNeuerung !== undefined && e.letzteNeuerungVorhanden !== true) ||
    (e.quellabrufzeitVorhanden !== undefined && e.quellabrufzeitVorhanden !== true) ||
    (e.letzteNeuerungVorhanden !== undefined && e.letzteNeuerungVorhanden !== true) ||
    (e.importweg !== undefined && e.importweg !== 'datenbank' && e.importweg !== 'direkt')
  )
    return false;
  return stelleDatumHer(e, 'quellabrufzeit') && stelleDatumHer(e, 'letzteNeuerung');
}
export function istSuchverzeichniseintrag(e: unknown): e is Suchverzeichniseintrag {
  if (!istRecord(e) || !istDateistempel(e.dateistempel)) return false;
  const referenz =
    typeof e.kurztitel === 'string' &&
    e.kurztitel.length > 0 &&
    typeof e.normgeber === 'string' &&
    istGueltigerNormgeber(e.normgeber);
  if (e.status === 'nicht-lesbar') {
    return (
      (referenz || (e.kurztitel === undefined && e.normgeber === undefined)) &&
      Object.keys(e).every((k) => ['status', 'kurztitel', 'normgeber', 'dateistempel'].includes(k))
    );
  }
  return (
    e.status === 'in-ordnung' &&
    referenz &&
    typeof e.langtitel === 'string' &&
    typeof e.hatNormenOhneTitel === 'boolean' &&
    typeof e.hatGliederungsartikel === 'boolean' &&
    (e.praefixstruktur === undefined || praefixstrukturen.includes(String(e.praefixstruktur))) &&
    Array.isArray(e.normen) &&
    e.normen.every(istSuchnorm) &&
    optionaleKopfangaben(e) &&
    !('elemente' in e)
  );
}
