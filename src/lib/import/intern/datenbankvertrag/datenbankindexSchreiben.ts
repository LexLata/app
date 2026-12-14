// Serialisiert einen vollständigen und erneut geprüften gemeinsamen Datenbankindex.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { escapeXML, isoZeitstempel, optionaleXmlAttribut } from '@/lib/utils/xmlVerarbeitung';
import { leseDatenbankindex, type Datenbankindex } from './datenbankindex';

function feld(name: string, wert: string): string {
  return `<${name}>${escapeXML(wert).replace(/\r/g, '&#13;')}</${name}>`;
}

function zeitfeld(name: string, wert: Date, jetzt: Date): string {
  if (!(wert <= jetzt)) {
    throw new Error(`Datenbankindex: <${name}> fehlt, ist ungültig oder liegt in der Zukunft.`);
  }
  return feld(name, isoZeitstempel(wert));
}

function bestaetigungszeiten(
  { letzteNeuerung, quellabrufzeit }: { letzteNeuerung: Date; quellabrufzeit: Date },
  jetzt: Date,
  einzug: string,
): string[] {
  if (letzteNeuerung > quellabrufzeit) {
    throw new Error('Datenbankindex: Die letzte Neuerung liegt nach der Quellabrufzeit.');
  }
  return [
    einzug + zeitfeld('letzteNeuerung', letzteNeuerung, jetzt),
    einzug + zeitfeld('quellabrufzeit', quellabrufzeit, jetzt),
  ];
}

/** Gibt gültiges XML mit sekundengenauen UTC-Zeitstempeln zurück oder meldet den Vertragsverstoß. */
export function schreibeDatenbankindex(index: Datenbankindex, jetzt: Date): string {
  const zeilen = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<datenbankindex version="1">',
    '  <infos>',
    '    ' + zeitfeld('verarbeitungszeit', index.verarbeitungszeit, jetzt),
    '  </infos>',
    '  <inhalt>',
  ];
  for (const gesetz of index.gesetze) {
    zeilen.push(
      '    <gesetz>',
      '      ' + feld('kurztitel', gesetz.kurztitel),
      '      ' + feld('normgeber', gesetz.normgeber),
    );
    if (gesetz.normgeber === NORMGEBER_EU) {
      for (const angebot of gesetz.angebote) {
        zeilen.push(
          `      <angebot fassung="${escapeXML(angebot.fassung)}"${optionaleXmlAttribut('stichtag', angebot.stichtag)}>`,
          ...bestaetigungszeiten(angebot, jetzt, '        '),
          '      </angebot>',
        );
      }
    } else {
      zeilen.push(...bestaetigungszeiten(gesetz, jetzt, '      '));
    }
    zeilen.push('    </gesetz>');
  }
  for (const indexeintrag of index.importindizes) {
    zeilen.push(
      '    <importindex>',
      '      ' + feld('normgeber', indexeintrag.normgeber),
      ...bestaetigungszeiten(indexeintrag, jetzt, '      '),
      '    </importindex>',
    );
  }
  zeilen.push('  </inhalt>', '</datenbankindex>', '');
  const xml = zeilen.join('\n');
  leseDatenbankindex(xml, jetzt);
  return xml;
}
