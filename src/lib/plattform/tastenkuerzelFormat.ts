// Zentraler Formatter für sichtbare Tastenkombinationen innerhalb der App.
import type { PlattformName } from './tauriHelpers';

interface TastenkuerzelTeile {
  ctrl?: boolean;
  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
  taste: string;
}

const ANZEIGE_SONDERTASTEN: Record<string, [string, string]> = {
  '-': ['−', '−'],
  arrowup: ['↑', '↑'],
  arrowdown: ['↓', '↓'],
  arrowleft: ['←', '←'],
  arrowright: ['→', '→'],
  tab: ['Tab', 'Tab'],
  enter: ['↩', 'Enter'],
  escape: ['Esc', 'Esc'],
  ' ': ['Leertaste', 'Leertaste'],
  '\u00a0': ['Leertaste', 'Leertaste'],
  delete: ['⌦', 'Entf'],
  backspace: ['⌫', 'Rücktaste'],
  pageup: ['⇞', 'Bild↑'],
  pagedown: ['⇟', 'Bild↓'],
  home: ['↖', 'Pos1'],
  end: ['↘', 'Ende'],
};

export function formatTastenkuerzel(plattform: PlattformName, teile: TastenkuerzelTeile): string {
  const sonderTaste = ANZEIGE_SONDERTASTEN[teile.taste.toLowerCase()];
  if (plattform === 'macos') {
    return [
      teile.ctrl ? '⌃' : '',
      teile.alt ? '⌥' : '',
      teile.shift ? '⇧' : '',
      teile.meta ? '⌘' : '',
      sonderTaste?.[0] ?? teile.taste,
    ]
      .filter(Boolean)
      .join('\u202f');
  }
  const modifikatoren: string[] = [];
  if (teile.ctrl) modifikatoren.push('Strg');
  if (teile.alt) modifikatoren.push('Alt');
  if (teile.shift) modifikatoren.push('Umschalt');
  if (teile.meta) modifikatoren.push(plattform === 'linux' ? 'Super' : 'Windows-Taste');
  modifikatoren.push(sonderTaste?.[1] ?? teile.taste);
  return modifikatoren.join('+');
}
