// Liest den redaktionellen Aliasbestand vollständig oder meldet einen Formatfehler.
import { SaxesParser } from 'saxes';
import { liesPflichtNormgeber } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

interface Verweisalias {
  referenz: Gesetzesreferenz;
  bezeichnung: string;
}

export function leseVerweisaliasXML(xml: string): Verweisalias[] {
  const parser = new SaxesParser();
  const aliase: Verweisalias[] = [];
  let tiefe = 0;
  let referenz: Gesetzesreferenz | undefined;
  let bezeichnung = '';
  let anzahlBeimGesetz = 0;
  const formatfehler = (meldung: string): never => {
    throw new Error(`verweisaliase.xml: ${meldung}`);
  };

  parser.on('doctype', () => formatfehler('DOCTYPE ist unzulässig.'));
  parser.on('processinginstruction', () => formatfehler('Verarbeitungsanweisung ist unzulässig.'));
  parser.on('opentag', ({ name, attributes }) => {
    tiefe++;
    const anzahl = Object.keys(attributes).length;
    if (tiefe === 1 && name === 'verweisaliase' && anzahl === 1 && attributes.version === '1') {
      return;
    }
    if (tiefe === 2 && name === 'gesetz' && anzahl === 2) {
      const { kurztitel, normgeber } = attributes;
      if (!kurztitel || kurztitel.trim() !== kurztitel) formatfehler('Ungültiger Kurztitel.');
      referenz = { kurztitel: kurztitel ?? '', normgeber: liesPflichtNormgeber(normgeber) };
      anzahlBeimGesetz = aliase.length;
      return;
    }
    if (tiefe === 3 && name === 'alias' && anzahl === 0) {
      bezeichnung = '';
      return;
    }
    formatfehler(`Unerwartetes Element oder ungültige Attribute bei <${name}>.`);
  });

  const textLesen = (text: string) => {
    if (tiefe === 3) bezeichnung += text;
    else if (text.trim()) formatfehler('Text ist ausschließlich innerhalb eines Alias zulässig.');
  };
  parser.on('text', textLesen);
  parser.on('cdata', textLesen);
  parser.on('closetag', () => {
    if (tiefe === 3 && referenz) {
      const getrimmt = bezeichnung.trim();
      if (!getrimmt) formatfehler('Ein Verweisalias darf nicht leer sein.');
      aliase.push({ referenz, bezeichnung: getrimmt });
    }
    if (tiefe === 2 && anzahlBeimGesetz === aliase.length) {
      formatfehler('Ein Gesetz ohne Alias ist unzulässig.');
    }
    tiefe--;
  });
  // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: SaxesParser validiert das redaktionelle Alias-XML.
  parser.write(xml).close();
  return aliase;
}
