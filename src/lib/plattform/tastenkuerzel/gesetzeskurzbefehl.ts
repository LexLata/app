// Normalisierung, Prüfung und Anzeige von Gesetzeskurzbefehlen.
import { formatTastenkuerzel } from '@/lib/plattform/tastenkuerzelFormat';
import type { PlattformName } from '@/lib/plattform/tauriHelpers';
import { physischerCode, reservierteTastenkuerzel } from './tastenkuerzelKatalog';

export interface Gesetzeskurzbefehl {
  taste: string; // normalisierte Taste, z. B. 'e', '7', 'tab'
  meta: boolean; // ⌘ (macOS)
  ctrl: boolean; // ⌃ / Strg
  shift: boolean; // ⇧
  alt: boolean; // ⌥ / Alt
}

export function gesetzeskurzbefehlAlsText(
  kurzbefehl: Gesetzeskurzbefehl,
  plattform: PlattformName,
): string {
  return formatTastenkuerzel(plattform, { ...kurzbefehl, taste: kurzbefehl.taste.toUpperCase() });
}

type Modifier = Omit<Gesetzeskurzbefehl, 'taste'>;
type KurzbefehlEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
> &
  Partial<Pick<KeyboardEvent, 'isComposing' | 'getModifierState'>>;

type KurzbefehlAblehnung =
  | 'app-belegt'
  | 'system-belegt'
  | 'primaertaste-fehlt'
  | 'altgr'
  | 'strg-alt'
  | 'meta'
  | 'taste-unbekannt';

export type KurzbefehlPruefung = 'ok' | KurzbefehlAblehnung | 'doppelt';

type Ereignisbelegung = Pick<KeyboardEvent, 'key' | 'code'>;

const MODIFIER_TASTEN = new Set([
  'meta',
  'control',
  'shift',
  'alt',
  'altgraph',
  'os',
  'super',
  'hyper',
  'fn',
  'fnlock',
  'capslock',
  'numlock',
  'scrolllock',
  'symbol',
  'symbollock',
]);

function gesetzeskurzbefehlSchluessel(taste: string, modifier: Modifier): string {
  return JSON.stringify([
    taste.toLowerCase(),
    modifier.meta,
    modifier.ctrl,
    modifier.shift,
    modifier.alt,
  ]);
}

type Bestand = Readonly<Record<string, Gesetzeskurzbefehl>>;

export function gesetzeskurzbefehlGleich(a: Gesetzeskurzbefehl, b: Gesetzeskurzbefehl): boolean {
  return gesetzeskurzbefehlSchluessel(a.taste, a) === gesetzeskurzbefehlSchluessel(b.taste, b);
}

function erkennbareTaste(taste: string): boolean {
  return (
    taste.length > 0 &&
    !['unidentified', 'dead', 'process'].includes(taste) &&
    !MODIFIER_TASTEN.has(taste) &&
    !/\p{Cc}/u.test(taste)
  );
}

function reservierungen(plattform: PlattformName, quelle: 'app' | 'system') {
  const { tasten, codes } = reservierteTastenkuerzel(plattform, quelle);
  return {
    tasten: new Set(tasten.map((k) => gesetzeskurzbefehlSchluessel(k.taste, k))),
    codes: new Set(codes.map((k) => gesetzeskurzbefehlSchluessel(k.code, k))),
  };
}

function plattformReservierungen(plattform: PlattformName) {
  return {
    app: reservierungen(plattform, 'app'),
    system: reservierungen(plattform, 'system'),
  };
}

const RESERVIERUNGEN = {
  macos: plattformReservierungen('macos'),
  windows: plattformReservierungen('windows'),
  linux: plattformReservierungen('linux'),
};

function findeReservierung(
  kurzbefehl: Gesetzeskurzbefehl,
  plattform: PlattformName | null,
  ereignis?: Ereignisbelegung,
): 'app-belegt' | 'system-belegt' | undefined {
  const { app, system } =
    RESERVIERUNGEN[plattform === 'macos' || plattform === 'linux' ? plattform : 'windows'];
  const taste = kurzbefehl.taste.toLowerCase();
  const tastenschluessel = gesetzeskurzbefehlSchluessel(taste, kurzbefehl);
  // Das Originalzeichen schützt insbesondere das layoutabhängige Plus.
  const originalschluessel = gesetzeskurzbefehlSchluessel(ereignis?.key ?? taste, kurzbefehl);
  const code = ereignis?.code || (/^[a-z0-9]$/.test(taste) ? physischerCode(taste) : '');
  const codeschluessel = gesetzeskurzbefehlSchluessel(code, kurzbefehl);
  if (
    app.tasten.has(tastenschluessel) ||
    app.tasten.has(originalschluessel) ||
    app.codes.has(codeschluessel)
  )
    return 'app-belegt';
  if (
    system.tasten.has(tastenschluessel) ||
    system.tasten.has(originalschluessel) ||
    system.codes.has(codeschluessel)
  )
    return 'system-belegt';
  return undefined;
}

function pruefeKombination(
  kurzbefehl: Gesetzeskurzbefehl,
  plattform: PlattformName | null,
  ereignis?: Ereignisbelegung,
): 'ok' | KurzbefehlAblehnung {
  if (!erkennbareTaste(kurzbefehl.taste.toLowerCase())) return 'taste-unbekannt';
  const { meta, ctrl, alt } = kurzbefehl;
  if (plattform === 'macos') {
    if (!meta && !ctrl) return 'primaertaste-fehlt';
  } else {
    if (meta) return 'meta';
    if (ctrl && alt) return 'strg-alt';
    if (!ctrl) return 'primaertaste-fehlt';
  }

  return findeReservierung(kurzbefehl, plattform, ereignis) ?? 'ok';
}

export function pruefeGesetzeskurzbefehl(
  kurzbefehl: Gesetzeskurzbefehl,
  plattform: PlattformName | null,
  optionen?: { ereignis?: Ereignisbelegung; bestand?: Bestand; gesetzesschluessel?: string },
): KurzbefehlPruefung {
  const pruefung = pruefeKombination(kurzbefehl, plattform, optionen?.ereignis);
  if (pruefung !== 'ok') return pruefung;
  if (
    optionen?.bestand &&
    Object.entries(optionen.bestand).some(
      ([schluessel, belegt]) =>
        schluessel !== optionen.gesetzesschluessel && gesetzeskurzbefehlGleich(belegt, kurzbefehl),
    )
  )
    return 'doppelt';
  return 'ok';
}

const BUCHSTABEN = 'abcdefghijklmnopqrstuvwxyz';
const ZIFFERN = '0123456789';

/** Erstes verfügbares Beispiel für den Kurztitel und den vorhandenen Bestand. */
export function schlageGesetzeskurzbefehlVor(
  kurztitel: string,
  gesetzesschluessel: string,
  bestand: Bestand,
  plattform: PlattformName | null,
): Gesetzeskurzbefehl | null {
  const belegt = new Set(
    Object.entries(bestand)
      .filter(([schluessel]) => schluessel !== gesetzesschluessel)
      .map(([, kurzbefehl]) => gesetzeskurzbefehlSchluessel(kurzbefehl.taste, kurzbefehl)),
  );
  const titelbuchstaben = [
    ...new Set(
      kurztitel
        .toLowerCase()
        .replace(
          /[äöüß]/g,
          (buchstabe) => ({ ä: 'a', ö: 'o', ü: 'u', ß: 's' })[buchstabe] ?? buchstabe,
        )
        .match(/[a-z]/g),
    ),
  ].join('');
  const uebrigeBuchstaben = [...BUCHSTABEN]
    .filter((buchstabe) => !titelbuchstaben.includes(buchstabe))
    .join('');
  const mac = plattform === 'macos';
  const gruppen = [
    { tasten: titelbuchstaben, shift: true, alt: false },
    { tasten: titelbuchstaben, shift: false, alt: false },
    { tasten: uebrigeBuchstaben, shift: true, alt: false },
    { tasten: uebrigeBuchstaben, shift: false, alt: false },
    { tasten: ZIFFERN, shift: true, alt: false },
    { tasten: ZIFFERN, shift: false, alt: false },
  ];
  if (mac) {
    const tasten = titelbuchstaben + uebrigeBuchstaben + ZIFFERN;
    gruppen.push({ tasten, shift: true, alt: true }, { tasten, shift: false, alt: true });
  }
  for (const { tasten, shift, alt } of gruppen) {
    for (const taste of tasten) {
      const kandidat = { taste, meta: mac, ctrl: !mac, shift, alt };
      if (
        !belegt.has(gesetzeskurzbefehlSchluessel(taste, kandidat)) &&
        pruefeGesetzeskurzbefehl(kandidat, plattform) === 'ok'
      )
        return kandidat;
    }
  }
  return null;
}

export function gesetzeskurzbefehlVonEvent(
  e: KurzbefehlEvent,
  plattform: PlattformName | null,
):
  | { art: 'warten' }
  | { art: 'abgelehnt'; grund: KurzbefehlAblehnung }
  | {
      art: 'kandidat';
      kurzbefehl: Gesetzeskurzbefehl;
    } {
  const taste = e.key.toLowerCase();
  if (e.isComposing || MODIFIER_TASTEN.has(taste)) return { art: 'warten' };
  if (e.getModifierState?.('AltGraph')) return { art: 'abgelehnt', grund: 'altgr' };
  if (['', 'unidentified', 'dead', 'process'].includes(taste))
    return { art: 'abgelehnt', grund: 'taste-unbekannt' };

  const kurzbefehl = {
    taste: normalisierteEreignistaste(taste, e),
    meta: e.metaKey,
    ctrl: e.ctrlKey,
    shift: e.shiftKey,
    alt: e.altKey,
  };
  const grund = pruefeKombination(kurzbefehl, plattform, e);
  if (grund !== 'ok') return { art: 'abgelehnt', grund };
  return { art: 'kandidat', kurzbefehl };
}

function normalisierteEreignistaste(taste: string, e: KurzbefehlEvent): string {
  if (/^Digit[0-9]$/.test(e.code)) return e.code.slice(-1);
  if (taste === '\u00a0' && e.code === 'Space') return ' ';
  // Die logischen A–Z-Buchstaben erhalten Layoutwechsel wie Y/Z. Option
  // kann auf denselben Tasten auch Zeichen wie ß oder € liefern.
  if ((e.altKey || e.ctrlKey) && !/^[a-z]$/.test(taste) && /^Key[A-Z]$/.test(e.code)) {
    return e.code.slice(-1).toLowerCase();
  }
  return taste;
}

export function findeGesetzFuerEvent(
  e: KurzbefehlEvent,
  bestand: Bestand,
  plattform: PlattformName | null,
): string | null {
  const ergebnis = gesetzeskurzbefehlVonEvent(e, plattform);
  if (ergebnis.art !== 'kandidat') return null;
  return (
    Object.entries(bestand).find(([, k]) =>
      gesetzeskurzbefehlGleich(k, ergebnis.kurzbefehl),
    )?.[0] ?? null
  );
}
