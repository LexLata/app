// aktiveNormSpeichern.ts
//
// Gemeinsamer Ablauf beider Apps zum Umschalten von Lesezeichen und Favoriten der
// aktiven Norm (lesezeichenAktionen.ts, favoritAktionen.ts): Hinweis bei nicht
// speicherbarem aktivem Element, Umschalten über die gemeinsame Persistenz und
// Fehlermeldung je Richtung. Den Ansichtskontext (aktives Element) liefert die App.

import { zeigeBanner } from '@/lib/banner/banner.index';
import type {
  NichtSpeicherbaresElement,
  Speicherbarkeit,
} from '@/lib/domain/aktives-element/aktives-element.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istDateiSperreWartefrist } from '@/lib/persistenz/kern/kern.index';

export type Sammlungsart = 'Favorit' | 'Lesezeichen';

/** Meldet einen Speicherfehler der Nutzerdaten; die Wartefrist der Dateisperre ist bereits erklärt. */
export function meldeNutzerdatenSpeicherfehler(fehler: unknown, text: string) {
  if (istDateiSperreWartefrist(fehler)) return;
  zeigeBanner({ art: 'systemfehler', text, typ: 'fehler' });
  console.error(text, fehler);
}

function meldeNichtSpeicherbar(element: NichtSpeicherbaresElement, art: Sammlungsart) {
  let text: string;
  if (element.grund === 'ueberschrift') {
    text = `Überschriften können nicht als ${art === 'Favorit' ? 'Favoriten' : 'Lesezeichen'} gespeichert werden.`;
  } else {
    const { pruefung } = element;
    const grund =
      pruefung.grund === 'anderes-element'
        ? `Die Bezeichnung „${pruefung.bezeichnung}“ führt zu ${pruefung.zielBezeichnung}.`
        : pruefung.grund === 'mehrdeutig'
          ? `Die Bezeichnung „${pruefung.bezeichnung}“ passt zu mehreren Normen und ist nicht eindeutig.`
          : 'Die gespeicherte Bezeichnung lässt sich nicht wiederfinden.';
    text = `${element.bezeichnung} kann nicht als ${art} gespeichert werden: ${grund}`;
  }
  zeigeBanner({ art: 'bedienhinweis', text, typ: 'warnung' });
}

/**
 * Schaltet Lesezeichen oder Favorit der aktiven Norm um. Nicht speicherbare Elemente
 * erhalten einen Hinweis; true nur nach erfolgreichem Umschalten.
 */
export async function umschaltenFuerAktivesElement(
  art: Sammlungsart,
  aktiv: Speicherbarkeit | null,
  istGespeichert: (gesetz: Gesetzesreferenz, bezeichnung: string) => boolean,
  umschalten: (gesetz: Gesetzesreferenz, bezeichnung: string) => Promise<unknown>,
): Promise<boolean> {
  if (!aktiv) return false;
  if (!aktiv.speicherbar) {
    meldeNichtSpeicherbar(aktiv, art);
    return false;
  }
  const richtung = istGespeichert(aktiv.gesetz, aktiv.bezeichnung) ? 'entfernt' : 'gespeichert';
  try {
    await umschalten(aktiv.gesetz, aktiv.bezeichnung);
    return true;
  } catch (fehler) {
    meldeNutzerdatenSpeicherfehler(fehler, `${art} konnte nicht ${richtung} werden.`);
    return false;
  }
}
