// Gemeinsamer XML-Leser für Grundbestand und Datenbankindex ohne DOM oder Dateizugriff.
import { SaxesParser } from 'saxes';
import { liesVerarbeitungszeitstempel } from '@/lib/utils/xmlVerarbeitung';

export interface Knoten {
  name: string;
  attribute: Record<string, string>;
  kinder: Knoten[];
  zeicheninhalt: string;
}

export function xmlBaum(xml: string, format: string): Knoten {
  const parser = new SaxesParser({ xmlns: true });
  const stapel: Knoten[] = [];
  let wurzel: Knoten | undefined;
  parser.on('doctype', () => {
    throw new Error('DOCTYPE ist unzulässig.');
  });
  parser.on('opentag', (tag) => {
    const knoten: Knoten = {
      name: tag.uri ? `{${tag.uri}}${tag.local}` : tag.name,
      attribute: Object.fromEntries(
        Object.values(tag.attributes)
          .filter(({ uri }) => uri !== 'http://www.w3.org/2000/xmlns/')
          .map(({ uri, local, name, value }) => [uri ? `{${uri}}${local}` : name, value]),
      ),
      kinder: [],
      zeicheninhalt: '',
    };
    stapel.at(-1)?.kinder.push(knoten);
    wurzel ??= knoten;
    stapel.push(knoten);
  });
  const text = (inhalt: string) => {
    const knoten = stapel.at(-1);
    if (knoten) knoten.zeicheninhalt += inhalt;
  };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', () => stapel.pop());
  try {
    // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: SaxesParser liest XML; datenbankvertrag.test.ts prüft die gelesenen Strukturen.
    parser.write(xml).close();
  } catch {
    throw new Error(
      `${format}: XML ist nicht wohlgeformt oder enthält unzulässige XML-Deklarationen.`,
    );
  }
  if (!wurzel) throw new Error(`${format}: XML ist nicht wohlgeformt.`);
  return wurzel;
}

export function leseKanonischenZeitstempel(wert: string): Date | undefined {
  return /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(wert)
    ? liesVerarbeitungszeitstempel(wert)
    : undefined;
}
