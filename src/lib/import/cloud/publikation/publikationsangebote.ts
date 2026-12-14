// Ordnet jedem Datenbankangebot seinen verbindlichen Dateipfad zu.
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import {
  datenbankGesetzespfad,
  datenbankImportindexpfad,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';

type Gesetz = Datenbankindex['gesetze'][number];
type Importindex = Datenbankindex['importindizes'][number];
type EuGesetz = Extract<Gesetz, { normgeber: typeof NORMGEBER_EU }>;

type Angebot =
  | { art: 'importindex'; eintrag: Importindex }
  | { art: 'gesetz'; eintrag: Exclude<Gesetz, EuGesetz> }
  | { art: 'fassungsangebot'; eintrag: EuGesetz; fassung: EuGesetz['angebote'][number] };

export function angebote(index: Datenbankindex) {
  const nachPfad = new Map<string, Angebot>();
  for (const eintrag of index.gesetze) {
    if (eintrag.normgeber === NORMGEBER_EU) {
      for (const fassung of eintrag.angebote) {
        nachPfad.set(datenbankGesetzespfad(eintrag.normgeber, eintrag.kurztitel, fassung.fassung), {
          art: 'fassungsangebot',
          eintrag,
          fassung,
        });
      }
    } else {
      nachPfad.set(datenbankGesetzespfad(eintrag.normgeber, eintrag.kurztitel), {
        art: 'gesetz',
        eintrag,
      });
    }
  }
  for (const eintrag of index.importindizes) {
    nachPfad.set(datenbankImportindexpfad(eintrag.normgeber), { art: 'importindex', eintrag });
  }
  return nachPfad;
}

export function zeitangaben(angebot: Angebot | undefined) {
  if (!angebot) return undefined;
  const stand = angebot.art === 'fassungsangebot' ? angebot.fassung : angebot.eintrag;
  return {
    quellabrufzeit: stand.quellabrufzeit.toISOString(),
    letzteNeuerung: stand.letzteNeuerung.toISOString(),
    stichtag: 'stichtag' in stand ? stand.stichtag : undefined,
  };
}

export function regeneriereIndex(
  alle: Map<string, Angebot>,
  verarbeitungszeit: Date,
): Datenbankindex {
  const gesetze = new Map<string, Gesetz>();
  const importindizes: Importindex[] = [];
  for (const angebot of alle.values()) {
    if (angebot.art === 'importindex') {
      importindizes.push(angebot.eintrag);
      continue;
    }
    const { eintrag } = angebot;
    const schluessel = gesetzesreferenzSchluessel(eintrag);
    if (angebot.art === 'gesetz') {
      gesetze.set(schluessel, angebot.eintrag);
      continue;
    }
    const alt = gesetze.get(schluessel);
    gesetze.set(schluessel, {
      kurztitel: eintrag.kurztitel,
      normgeber: NORMGEBER_EU,
      angebote: [...(alt?.normgeber === NORMGEBER_EU ? alt.angebote : []), angebot.fassung],
    });
  }
  return { verarbeitungszeit, gesetze: [...gesetze.values()], importindizes };
}
