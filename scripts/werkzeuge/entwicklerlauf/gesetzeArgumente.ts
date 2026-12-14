// gesetzeArgumente.ts
// Aufrufvertrag von `npm run gesetze`: Aktionen, Auswahlformen, Optionen und Hilfe aus einer Definition.
import {
  gesetzesreferenzSchluessel,
  istGueltigerNormgeber,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  hatImportindex,
  IMPORTINDEX_KATEGORIEN,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';

/** Freigeschaltete Aktionen; weitere folgen mit ihrer Umsetzungsphase. */
const AKTIONEN = {
  kopieren: 'GesetzesXML der Auswahl als Abzug in einen eigenen Ordner kopieren.',
  quelldateien: 'Fehlende Quelldateien aus dem Netz beschaffen; kein GesetzesXML.',
  gesetzesxml: 'Fehlendes GesetzesXML lokal aus vorhandenen Quelldateien erzeugen (ohne Netz).',
  praefixstrukturen:
    'Fehlende Präfixbefunde (Bund/BW) aus vorhandenem GesetzesXML ermitteln (ohne Netz).',
  verweisdiagnose:
    'Gespeicherte Verweise im vorhandenen GesetzesXML prüfen und Diagnoseberichte schreiben.',
  praefixdiagnose:
    'Gespeicherte unklare Präfixbefunde (Bund/BW) untersuchen und Diagnoseberichte schreiben; ändert keine Präfixliste.',
} as const;
export type GesetzeAktion = keyof typeof AKTIONEN;

interface Optionsdefinition {
  wert?: 'PFAD' | 'N';
  /** Fehlt die Angabe, gilt die Option für alle Aktionen. */
  aktionen?: readonly GesetzeAktion[];
  hilfe: string;
}
const OPTIONEN = {
  '--liste': { wert: 'PFAD', hilfe: 'Auswahl aus einer Gesetzesliste im Grundbestandsformat.' },
  '--vorschau': { hilfe: 'Nur planen und anzeigen; nichts ändern.' },
  '--debug': { hilfe: 'Zusätzliche Fehlerdetails ausgeben.' },
  '--ziel': {
    wert: 'PFAD',
    aktionen: ['kopieren'],
    hilfe: 'Eigener Kopierordner (Standard: arbeitsdaten/grundbestand/).',
  },
  '--importindizes': {
    wert: 'PFAD',
    aktionen: ['verweisdiagnose'],
    hilfe: 'Exportierte Importindizes unter arbeitsdaten/ statt der mitgelieferten verwenden.',
  },
  '--anzahl': {
    wert: 'N',
    aktionen: ['quelldateien', 'gesetzesxml', 'praefixstrukturen'],
    hilfe: 'Höchstens N Gesetze bearbeiten; weitere werden zurückgestellt (nicht mit --neu).',
  },
  '--neu': {
    aktionen: ['quelldateien', 'gesetzesxml', 'praefixstrukturen'],
    hilfe: 'Vorhandene Ergebnisse der Auswahl archivieren und neu erzeugen.',
  },
  '--hilfe': { hilfe: 'Diese Hilfe anzeigen.' },
} as const satisfies Record<string, Optionsdefinition>;
type Option = keyof typeof OPTIONEN;

export type GesetzeAuswahl =
  | { art: 'alle' }
  | { art: 'normgeber'; normgeber: ImportindexKategorie }
  | { art: 'gesetze'; referenzen: Gesetzesreferenz[] }
  | { art: 'grundbestand' }
  | { art: 'liste'; pfad: string };

export type GesetzeAufruf =
  | { art: 'hilfe'; aktion?: GesetzeAktion }
  | {
      art: 'auftrag';
      aktion: GesetzeAktion;
      auswahl: GesetzeAuswahl;
      vorschau: boolean;
      debug: boolean;
      /** Wie angegeben; relative Pfade gelten vom Projektverzeichnis. */
      ziel?: string;
      /** Ordner exportierter Importindizes, wie angegeben (nur Verweisdiagnose). */
      importindizes?: string;
      /** Höchstzahl zu bearbeitender Gesetze über alle Normgeber. */
      anzahl?: number;
      /** Vorhandene Ergebnisse der Auswahl vor der Verarbeitung archivieren. */
      neu: boolean;
    };

export class GesetzeAufrufFehler extends Error {
  constructor(meldung: string) {
    super(`${meldung}\nHilfe: npm run gesetze -- --hilfe`);
    this.name = 'GesetzeAufrufFehler';
  }
}

const istAktion = (wert: string): wert is GesetzeAktion => Object.hasOwn(AKTIONEN, wert);
const istOption = (wert: string): wert is Option => Object.hasOwn(OPTIONEN, wert);
const definition = (option: Option): Optionsdefinition => OPTIONEN[option];

/**
 * Prüft den vollständigen Aufruf ohne Dateizugriff. Wirft `GesetzeAufrufFehler` bei unbekannten,
 * doppelten, unvollständigen oder unvereinbaren Argumenten.
 */
export function liesGesetzeAufruf(argumente: readonly string[]): GesetzeAufruf {
  const [aktion, ...rest] = argumente;
  if (aktion === undefined) throw new GesetzeAufrufFehler('Aktion fehlt.');
  if (aktion === '--hilfe') {
    if (rest.length) throw new GesetzeAufrufFehler('--hilfe steht allein oder nach der Aktion.');
    return { art: 'hilfe' };
  }
  if (!istAktion(aktion)) throw new GesetzeAufrufFehler(`Unbekannte Aktion: ${aktion}`);
  const { werte, positionen } = trenneOptionen(aktion, rest);
  if (werte.has('--hilfe')) {
    if (werte.size > 1 || positionen.length)
      throw new GesetzeAufrufFehler('--hilfe steht allein oder nach der Aktion.');
    return { art: 'hilfe', aktion };
  }
  const liste = werte.get('--liste');
  const ziel = werte.get('--ziel');
  const importindizes = werte.get('--importindizes');
  const anzahl = werte.get('--anzahl');
  if (werte.has('--neu') && anzahl !== undefined)
    throw new GesetzeAufrufFehler('--anzahl ist nicht mit --neu kombinierbar.');
  return {
    art: 'auftrag',
    aktion,
    auswahl: typeof liste === 'string' ? listenauswahl(liste, positionen) : liesAuswahl(positionen),
    vorschau: werte.has('--vorschau'),
    debug: werte.has('--debug'),
    neu: werte.has('--neu'),
    ...(typeof ziel === 'string' && { ziel }),
    ...(typeof importindizes === 'string' && { importindizes }),
    ...(typeof anzahl === 'string' && { anzahl: liesAnzahl(anzahl) }),
  };
}

function trenneOptionen(aktion: GesetzeAktion, rest: readonly string[]) {
  const werte = new Map<Option, string | true>();
  const positionen: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const argument = rest[i] ?? '';
    if (!argument.startsWith('--')) positionen.push(argument);
    else {
      const wert = liesOption(aktion, argument, werte, rest[i + 1]);
      if (typeof wert === 'string') i++;
      werte.set(argument as Option, wert);
    }
  }
  return { werte, positionen };
}

function liesOption(
  aktion: GesetzeAktion,
  argument: string,
  werte: ReadonlyMap<Option, unknown>,
  naechstes: string | undefined,
): string | true {
  if (!istOption(argument)) throw new GesetzeAufrufFehler(`Unbekannte Option: ${argument}`);
  const { wert, aktionen } = definition(argument);
  if (aktionen && !aktionen.includes(aktion))
    throw new GesetzeAufrufFehler(`Option ${argument} gilt nicht für ${aktion}.`);
  if (werte.has(argument)) throw new GesetzeAufrufFehler(`Option ${argument} steht mehrfach.`);
  if (!wert) return true;
  if (naechstes === undefined || naechstes.startsWith('--') || !naechstes.trim())
    throw new GesetzeAufrufFehler(`Option ${argument} braucht einen ${wert}.`);
  return naechstes;
}

function liesAnzahl(wert: string): number {
  const zahl = Number(wert);
  if (!/^[1-9]\d*$/.test(wert) || !Number.isSafeInteger(zahl))
    throw new GesetzeAufrufFehler(`--anzahl braucht eine positive ganze Zahl: ${wert}`);
  return zahl;
}

function listenauswahl(pfad: string, positionen: string[]): GesetzeAuswahl {
  if (positionen.length)
    throw new GesetzeAufrufFehler('--liste ist nicht mit weiteren Auswahlangaben kombinierbar.');
  return { art: 'liste', pfad };
}

function liesAuswahl(positionen: string[]): GesetzeAuswahl {
  const [erste] = positionen;
  if (erste === undefined) throw new GesetzeAufrufFehler('Auswahl fehlt.');
  if (!positionen.some((p) => p.includes(':'))) {
    if (positionen.length > 1)
      throw new GesetzeAufrufFehler(
        `Genau eine Auswahl angeben; mehrere Gesetze als NORMGEBER:KURZTITEL: ${positionen.join(' ')}`,
      );
    if (erste === 'alle' || erste === 'grundbestand') return { art: erste };
    return { art: 'normgeber', normgeber: liesNormgeber(erste) };
  }
  const gesehen = new Set<string>();
  const referenzen = positionen.map((angabe) => {
    const trenner = angabe.indexOf(':');
    if (trenner < 0)
      throw new GesetzeAufrufFehler(
        `Auswahlformen nicht mischbar; Gesetze als NORMGEBER:KURZTITEL angeben: ${angabe}`,
      );
    const kurztitel = angabe.slice(trenner + 1).trim();
    if (!kurztitel) throw new GesetzeAufrufFehler(`Kurztitel fehlt: ${angabe}`);
    const referenz = { normgeber: liesNormgeber(angabe.slice(0, trenner)), kurztitel };
    const schluessel = gesetzesreferenzSchluessel(referenz);
    if (gesehen.has(schluessel)) throw new GesetzeAufrufFehler(`Gesetz doppelt gewählt: ${angabe}`);
    gesehen.add(schluessel);
    return referenz;
  });
  return { art: 'gesetze', referenzen };
}

function liesNormgeber(wert: string): ImportindexKategorie {
  if (hatImportindex(wert)) return wert;
  throw new GesetzeAufrufFehler(
    istGueltigerNormgeber(wert)
      ? `Nicht unterstützter Normgeber: ${wert} (unterstützt: ${IMPORTINDEX_KATEGORIEN.join(', ')}).`
      : `Unbekannte Auswahl: ${wert}`,
  );
}

/** Hilfetext; nennt nur freigeschaltete Aktionen und deren Optionen. */
export function gesetzeHilfe(aktion?: GesetzeAktion): string {
  const aktionen = aktion ? [aktion] : (Object.keys(AKTIONEN) as GesetzeAktion[]);
  const optionen = (Object.keys(OPTIONEN) as Option[]).filter((option) => {
    const gilt = definition(option).aktionen;
    return !gilt || aktionen.some((a) => gilt.includes(a));
  });
  return [
    `Aufruf (im Projektverzeichnis): npm run gesetze -- ${aktion ?? 'AKTION'} AUSWAHL [OPTIONEN]`,
    '',
    'Aktionen:',
    ...aktionen.map((a) => `  ${a.padEnd(22)}${AKTIONEN[a]}`),
    '',
    'Auswahl (genau eine Form):',
    '  alle                  gesamter maßgeblicher Bestand',
    `  NORMGEBER             ${IMPORTINDEX_KATEGORIEN.join(', ')}`,
    '  NORMGEBER:KURZTITEL … ein oder mehrere Gesetze, z. B. de-bund:BGB "de-bund:SGB 2"',
    '  grundbestand          docs/doku/testdaten/grundbestand.xml',
    '  --liste PFAD          eigene Liste (Pfad relativ zum Projektverzeichnis)',
    '',
    'Optionen:',
    ...optionen
      .filter((o) => o !== '--liste')
      .map((o) => {
        const { wert, aktionen: gilt, hilfe } = definition(o);
        const name = wert ? `${o} ${wert}` : o;
        return `  ${name.padEnd(22)}${hilfe}${gilt && !aktion ? ` (nur ${gilt.join(', ')})` : ''}`;
      }),
  ].join('\n');
}
