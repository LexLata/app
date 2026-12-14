// Bereitet bestätigte Befunde für die Aktualisierungsansicht und den Abschlussbanner auf.
import {
  gliedereVorgangsergebnis,
  zeigeBanner,
  zeigeAktionsMeldungsBanner,
  type Vorgangserfolg,
  type Vorgangsmeldung,
} from '@/lib/banner/banner.index';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import {
  baueAktualisierungsNachricht,
  type AktualisierungsKategorie,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';

export interface Aktualisierungsabschluss {
  meldungen: readonly AktionsMeldung[];
  aktualisiert: string[];
  nachricht: string | null;
  hinweis: string | null;
  abgebrochen: boolean;
  automatisch?: boolean;
  /** Haupttext eines Menüeinzelauftrags, falls ein gegliedertes Ergebnis angezeigt wird. */
  vorgangstext?: string;
  startfehler?: string;
}

/** Liefert zusätzliche Befunde für die Ansicht und zeigt bei verdeckter
 * Ansicht alle Ergebnisse in einem Abschlussbanner. */
export function zeigeAktualisierungsabschluss(
  {
    meldungen,
    aktualisiert,
    nachricht,
    hinweis,
    abgebrochen,
    automatisch,
    vorgangstext,
    startfehler,
  }: Aktualisierungsabschluss,
  sichtbar: boolean,
  zeilenfehler: ReadonlySet<string>,
): string | null {
  const erfolg: Vorgangserfolg = automatisch
    ? {
        namen: aktualisiert,
        ueberschrift: () => 'Automatisch aktualisiert',
        satz: (aufzaehlung) => `${aufzaehlung} automatisch aktualisiert.`,
      }
    : {
        namen: aktualisiert,
        ueberschrift: () => 'Aktualisiert',
        satz: vorgangstext ? () => vorgangstext : undefined,
      };
  const weitereBefunde = meldungen.filter(
    (meldung) => meldung.anlass !== 'import' || !zeilenfehler.has(meldung.text),
  );
  const lokal = gliedereVorgangsergebnis(
    weitereBefunde,
    weitereBefunde.length || automatisch ? erfolg : undefined,
  );
  const lokalerText = [abgebrochen ? nachricht : (hinweis ?? startfehler), lokal?.text]
    .filter(Boolean)
    .join(' ');
  if (!sichtbar)
    zeigeAbschlussbanner(
      {
        meldungen,
        aktualisiert,
        nachricht,
        hinweis,
        abgebrochen,
        automatisch,
        vorgangstext,
        startfehler,
      },
      erfolg,
    );
  return lokalerText || null;
}

function zeigeAbschlussbanner(
  {
    meldungen,
    nachricht,
    hinweis,
    abgebrochen,
    automatisch,
    vorgangstext,
    startfehler,
  }: Aktualisierungsabschluss,
  erfolg: Vorgangserfolg,
) {
  if (startfehler) {
    zeigeBanner({ art: 'systemfehler', typ: 'fehler', text: startfehler });
    return;
  }
  if (automatisch && !abgebrochen) {
    zeigeAktionsMeldungsBanner(meldungen, erfolg);
    return;
  }
  if (meldungen.length === 0) {
    zeigeEinfachenAbschluss(nachricht, hinweis, vorgangstext, abgebrochen);
    return;
  }
  const haupttext = abgebrochen ? nachricht : erfolg.namen.length ? undefined : vorgangstext;
  const gesamtergebnis: readonly Vorgangsmeldung[] = haupttext
    ? [{ typ: 'info', text: haupttext }, ...meldungen]
    : meldungen;
  const bericht = gliedereVorgangsergebnis(gesamtergebnis, erfolg);
  if (bericht) {
    zeigeBanner({
      art: 'vorgangsergebnis',
      text: bericht.text,
      typ: bericht.typ,
      gliederung: bericht.gliederung,
    });
  }
}

function zeigeEinfachenAbschluss(
  nachricht: string | null,
  hinweis: string | null,
  vorgangstext: string | undefined,
  abgebrochen: boolean,
) {
  const text = nachricht ?? hinweis ?? vorgangstext;
  if (!text) return;
  const fehler = !nachricht && !hinweis;
  zeigeBanner({
    art: fehler ? 'vorgangsergebnis' : abgebrochen || hinweis ? 'bedienhinweis' : 'erfolg',
    typ: fehler ? 'fehler' : 'info',
    text,
  });
}

export function einzelabschlussText(
  name: string | undefined,
  erfolge: { kurztitel: string; kategorie: AktualisierungsKategorie }[],
  stand: { abgebrochen: boolean; geprueft: number; fehlgeschlagen: boolean },
): Pick<Aktualisierungsabschluss, 'nachricht' | 'vorgangstext'> {
  if (!name || stand.abgebrochen)
    return { nachricht: baueAktualisierungsNachricht(erfolge, stand) };
  if (stand.fehlgeschlagen) {
    return {
      nachricht: null,
      vorgangstext: `${name} konnte nicht auf Aktualisierungen geprüft werden.`,
    };
  }
  const kategorie = erfolge[0]?.kategorie;
  let nachricht: string | null = null;
  if (kategorie === 'unveraendert')
    nachricht = `${name} ist bereits auf dem neuesten verfügbaren Stand.`;
  if (kategorie === 'aktualisiert') nachricht = `${name} wurde aktualisiert.`;
  // Geprüft ohne Übernahme: neutrale Abschlussinformation ohne Aussage über bestätigte Aktualität.
  if (stand.geprueft && !kategorie)
    nachricht = `Für ${name} ist keine geeignete Aktualisierung verfügbar.`;
  return { nachricht, vorgangstext: nachricht ?? undefined };
}

export function unerwarteterFehler(ursache: unknown, empfangen: (meldung: AktionsMeldung) => void) {
  empfangen({
    typ: 'fehler',
    text: 'Die Aktualisierung konnte nicht abgeschlossen werden.',
    detail: String(ursache),
    art: 'fehler',
    anlass: 'import',
    aenderungsstand: 'keine',
  });
}
