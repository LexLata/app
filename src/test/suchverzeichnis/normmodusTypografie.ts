// Gemeinsame Fälle der Normmodus-Typografie (Desktop und Mobile): Testgesetze, Eingaben mit
// erwarteter Zeile und unabhängig abgeschriebene Rollengrößen aus textRollen.ts.
import { expect } from 'vitest';
import type { Plattformart } from '@/lib/plattform/plattformart';
import {
  gesetzDarstellung,
  gesetzMitNormen,
  gliederungsartikel,
  normaleNorm,
} from '@/test/gesetz/gesetzFabriken';

export const TYPOGRAFIE_GESETZE = [
  gesetzMitNormen(['§ 433'], { kurztitel: 'BGB', langtitel: 'Bürgerliches Gesetzbuch' }),
  gesetzDarstellung({
    kurztitel: 'EGBGB',
    langtitel: 'Einführungsgesetz zum Bürgerlichen Gesetzbuche',
    hatGliederungsartikel: true,
    elemente: [
      {
        typ: 'norm',
        data: gliederungsartikel({
          id: 'a229',
          xmlId: 'a229',
          bezeichnung: 'Art. 229',
          ueberschriftartig: true,
        }),
      },
      { typ: 'norm', data: normaleNorm({ id: '229-3', xmlId: '229-3', bezeichnung: '§ 3' }) },
    ],
  }),
  gesetzMitNormen(['Art. 1'], { kurztitel: 'GG', langtitel: 'Grundgesetz' }),
  gesetzMitNormen(['§ 2'], {
    kurztitel: '1. BImSchV',
    langtitel: 'Verordnung über kleine und mittlere Feuerungsanlagen',
  }),
];

/** Importangebot der Fälle. */
export const TYPOGRAFIE_IMPORTANGEBOT = {
  kurztitel: 'NeuG',
  langtitel: 'Neues Gesetz mit einem sehr langen Titel',
  abrufkennung: 'NeuG.xml',
};

/** Ob der Importindex das Importangebot liefert; Testdateien setzen es je Fall. */
export const typografieImportindex = { aktiv: false };

/** Importindex-Ersatz für `vi.mock`: Bundesangebot nur bei aktivem Schalter, sonst leer. */
export function importindexMitTypografieangebot<T extends object>(original: T) {
  return {
    ...original,
    istImportindexSuchbestandAktuell: () => true,
    sucheKandidatenAlleQuellen: async () => ({
      'de-bund': typografieImportindex.aktiv ? [TYPOGRAFIE_IMPORTANGEBOT] : [],
      'de-bw': [],
      eu: [],
    }),
  };
}

/** Eingabe, erwartete primäre Bestandteile (Normbezeichnung, Kurztitel) und Langtitel. */
export const TYPOGRAFIE_FAELLE = [
  { eingabe: '§ 433 BGB', primaer: ['§ 433', 'BGB'], langtitel: 'Bürgerliches Gesetzbuch' },
  {
    eingabe: '229 3 EGBGB',
    primaer: ['Art. 229', '§ 3', 'EGBGB'],
    langtitel: 'Einführungsgesetz zum Bürgerlichen Gesetzbuche',
  },
  { eingabe: 'Art. 1 GG', primaer: ['Art. 1', 'GG'], langtitel: 'Grundgesetz' },
  { eingabe: 'BGB', primaer: ['BGB'], langtitel: 'Bürgerliches Gesetzbuch' },
  {
    eingabe: '§ 2 1. BImSchV',
    primaer: ['§ 2', '1. BImSchV'],
    langtitel: 'Verordnung über kleine und mittlere Feuerungsanlagen',
  },
  { eingabe: 'NeuG', primaer: ['NeuG'], langtitel: TYPOGRAFIE_IMPORTANGEBOT.langtitel },
] as const;

// Rohgrößen bei UI-Größe Normal: standardtext und hinweistext je Plattformart.
const ROH = { desktop: { primaer: 13, sekundaer: 11 }, mobile: { primaer: 15, sekundaer: 13 } };

/** Äußerstes Element mit eigener Schriftgröße, dessen Text (geschützte Leerzeichen als
 * Leerzeichen gelesen) genau `text` ist. */
function textelement(zeile: Element, text: string): HTMLElement {
  const element = Array.from(zeile.querySelectorAll<HTMLElement>('*')).find(
    (e) => e.textContent?.replaceAll('\u00a0', ' ') === text && e.style.fontSize !== '',
  );
  if (!element) throw new Error(`Bestandteil „${text}“ fehlt`);
  return element;
}

/** Prüft Rollen der Bestandteile einer Trefferzeile bei gegebenem UI-Faktor. */
export function pruefeTypografie(
  zeile: Element,
  fall: (typeof TYPOGRAFIE_FAELLE)[number],
  faktor: number,
  plattformart: Plattformart,
) {
  const groessen = ROH[plattformart];
  for (const text of fall.primaer) {
    const element = textelement(zeile, text);
    expect(element.style.fontSize, text).toBe(`${Math.round(groessen.primaer * faktor)}px`);
    expect(element.style.fontWeight, text).toBe('600');
    expect(element.style.color, text).toBe('var(--text-primaer)');
  }
  const lang = textelement(zeile, fall.langtitel);
  expect(lang.style.fontSize).toBe(`${Math.round(groessen.sekundaer * faktor)}px`);
  expect(lang.style.color).toBe('var(--text-sekundaer)');
  // Langtitel kürzt sich mit Ellipse und darf schrumpfen.
  expect(lang.style.textOverflow).toBe('ellipsis');
  expect(lang.style.whiteSpace).toBe('nowrap');
  return lang;
}
