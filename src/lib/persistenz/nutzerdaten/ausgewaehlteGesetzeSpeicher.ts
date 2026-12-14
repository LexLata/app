// ausgewaehlteGesetzeSpeicher.ts
//
// Persistenz: Ausgewählte Gesetze (bewusst gespeicherte Gesetzesreferenzen für
// den schnellen Zugriff, Plan Mobile 1, Phase 5) in einer einzigen Datei in
// AppData. Eigenständiger Bestand, unabhängig von den Desktop-
// Gesetzeskurzbefehlen; keine Normen, Titelkopien, Zeitpunkte je Eintrag oder
// manuelle Reihenfolge.
//
// Dateiformat:  ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml (unter AppData),
//               Wurzel `ausgewaehlteGesetze version="1"`, je Eintrag genau
//               `<gesetz normgeber="…">Kurztitel</gesetz>` direkt in `inhalt`.
// Reihenfolge:  alphabetisch nach Kurztitel, Normgeber als Gleichstandsregel;
//               beim Schreiben sortiert, beim Laden ebenso (Anzeigeordnung).
// Identität:    Normgeber exakt, Kurztitel nach gemeinsamer Vergleichsregel.
// Anlage und Entfernung gezielt und idempotent unter der Dateisperre; eine
// leere Liste löscht die Datei geschützt (wie Lesezeichen).

import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { erzeugeAktionsMeldungsWeiterleitung } from '@/lib/domain/app/aktionsMeldung';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
  istGueltigerNormgeber,
  referenzVon,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  escapeXML,
  isoZeitstempel,
  istSchemaDatum,
  liesXmlWurzel,
  xmlKind,
  xmlKinder,
} from '@/lib/utils/xmlVerarbeitung';
import {
  AUSGEWAEHLTE_GESETZE_DATEINAME,
  AUSGEWAEHLTE_GESETZE_ORDNER,
  appDatenExistiert,
  appDatenLesen,
  appDatenLesenGeschuetzt,
  appDatenLoeschen,
  appDatenSchreiben,
  bereinigeXmlBestand,
  istDateiSperreWartefrist,
  meldePersistenzBefund,
  mitDateiSperre,
  nutzerdatenSchreiben,
  sichereNutzerdatenVorAenderung,
  sicherstelleOrdner,
} from '@/lib/persistenz/kern/kern.index';
import { nutzerdatenAenderungMelden } from './nutzerdatenAenderungMelden';

const AUSGEWAEHLTE_GESETZE_DATEIPFAD = `${AUSGEWAEHLTE_GESETZE_ORDNER}/${AUSGEWAEHLTE_GESETZE_DATEINAME}`;
const WURZEL = 'ausgewaehlteGesetze';

/** Anzeige- und Speicherordnung: Kurztitel alphabetisch, dann Normgeber. */
function vergleicheAusgewaehlteGesetze(a: Gesetzesreferenz, b: Gesetzesreferenz): number {
  return (
    kurztitelVergleichsform(a.kurztitel).localeCompare(
      kurztitelVergleichsform(b.kurztitel),
      'de',
    ) || a.normgeber.localeCompare(b.normgeber, 'de')
  );
}

function baueXML(gesetze: Gesetzesreferenz[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${WURZEL} version="1">`,
    '    <infos>',
    `        <verarbeitungszeit>${isoZeitstempel(new Date())}</verarbeitungszeit>`,
    '    </infos>',
    '    <inhalt>',
    ...gesetze.map(
      (g) =>
        `        <gesetz normgeber="${escapeXML(g.normgeber)}">${escapeXML(g.kurztitel)}</gesetz>`,
    ),
    '    </inhalt>',
    `</${WURZEL}>`,
  ].join('\n');
}

/** Gültiger Eintrag als Gesetzesreferenz, sonst null. */
function eintragAlsReferenz(el: Element): Gesetzesreferenz | null {
  const normgeber = el.getAttribute('normgeber') ?? '';
  const kurztitel = el.textContent?.trim() ?? '';
  return istGueltigerNormgeber(normgeber) && kurztitel ? { kurztitel, normgeber } : null;
}

function eindeutigeGesetze(referenzen: Iterable<Gesetzesreferenz>): Gesetzesreferenz[] {
  const gesetze = new Map<string, Gesetzesreferenz>();
  for (const referenz of referenzen) {
    const schluessel = gesetzesreferenzSchluessel(referenz);
    if (!gesetze.has(schluessel)) gesetze.set(schluessel, referenz);
  }
  return [...gesetze.values()].sort(vergleicheAusgewaehlteGesetze);
}

/** Liest den bestehenden Bestand nach demselben Eintragsvertrag wie die Anzeige. */
function parseGesetze(xml: string): Gesetzesreferenz[] {
  const inhalt = xmlKind(liesXmlWurzel(xml, WURZEL), 'inhalt');
  return eindeutigeGesetze(
    xmlKinder(inhalt, 'gesetz')
      .map(eintragAlsReferenz)
      .filter((g) => g !== null),
  );
}

function direkteElemente(el: Element, name: string): Element[] {
  return Array.from(el.children).filter((kind) => !kind.namespaceURI && kind.localName === name);
}

function hatNurElementinhalt(el: Element): boolean {
  return Array.from(el.childNodes).every(
    (knoten) =>
      (knoten.nodeType !== Node.TEXT_NODE && knoten.nodeType !== Node.CDATA_SECTION_NODE) ||
      !/[^ \t\n\r]/.test(knoten.textContent ?? ''),
  );
}

/** Nicht verarbeitbarer Eingang nach dem Format ausgewaehlte-gesetze.rng. */
export class UngueltigeAusgewaehlteGesetzeXML extends Error {
  constructor() {
    super('Datei ungültig: Ausgewählte Gesetze entsprechen nicht dem erwarteten XML-Format.');
  }
}

/** Prüft den gesamten Eingang vor der ersten Nebenwirkung. Erweiterungen sind
 * an den im Schema dafür vorgesehenen Stellen zulässig. */
function liesAusgewaehlteGesetzeImport(xml: string): Gesetzesreferenz[] {
  const wurzel = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  if (
    !wurzel ||
    wurzel.namespaceURI ||
    wurzel.localName !== WURZEL ||
    !/^[ \t\n\r]*1[ \t\n\r]*$/.test(wurzel.getAttribute('version') ?? '') ||
    !hatNurElementinhalt(wurzel)
  ) {
    throw new UngueltigeAusgewaehlteGesetzeXML();
  }

  const infos = direkteElemente(wurzel, 'infos');
  const inhalte = direkteElemente(wurzel, 'inhalt');
  const info = infos[0];
  const inhalt = inhalte[0];
  if (
    infos.length !== 1 ||
    !info ||
    inhalte.length !== 1 ||
    !inhalt ||
    !hatNurElementinhalt(info) ||
    !hatNurElementinhalt(inhalt)
  ) {
    throw new UngueltigeAusgewaehlteGesetzeXML();
  }

  const zeitstempel = direkteElemente(info, 'verarbeitungszeit');
  if (
    zeitstempel.length > 1 ||
    zeitstempel.some((el) => el.children.length > 0 || !istSchemaDatum(el.textContent ?? ''))
  ) {
    throw new UngueltigeAusgewaehlteGesetzeXML();
  }

  const referenzen = direkteElemente(inhalt, 'gesetz').map((el) => {
    const referenz = eintragAlsReferenz(el);
    if (!referenz || el.children.length > 0) throw new UngueltigeAusgewaehlteGesetzeXML();
    return referenz;
  });
  return eindeutigeGesetze(referenzen);
}

async function leseVorhandenenRohtext(): Promise<string | null> {
  const pfad = AUSGEWAEHLTE_GESETZE_DATEIPFAD;
  return (await appDatenExistiert(pfad)) ? appDatenLesen(pfad) : null;
}

function gleicheAuswahl(a: Gesetzesreferenz[], b: Gesetzesreferenz[]): boolean {
  if (a.length !== b.length) return false;
  const schluessel = new Set(b.map(gesetzesreferenzSchluessel));
  return a.every((gesetz) => schluessel.has(gesetzesreferenzSchluessel(gesetz)));
}

async function ladeEintraege(
  token?: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<Gesetzesreferenz[]> {
  const empfangen = meldungEmpfangen;
  const pfad = AUSGEWAEHLTE_GESETZE_DATEIPFAD;
  meldungEmpfangen =
    empfangen &&
    erzeugeAktionsMeldungsWeiterleitung(empfangen, (meldung) =>
      empfangen({ ...meldung, text: `Bestandsdatei „${pfad}“: ${meldung.text}` }),
    );
  let xml = meldungEmpfangen
    ? await appDatenLesenGeschuetzt(pfad, WURZEL, token, undefined, meldungEmpfangen)
    : await appDatenLesenGeschuetzt(pfad, WURZEL, token);
  if (xml !== null)
    xml = await bereinigeXmlBestand(
      pfad,
      xml,
      (inhalt) => {
        const wurzel = liesXmlWurzel(inhalt, WURZEL);
        let veraendert = false;
        for (const el of xmlKinder(xmlKind(wurzel, 'inhalt'), 'gesetz'))
          if (!eintragAlsReferenz(el)) {
            el.remove();
            veraendert = true;
          }
        return veraendert ? new XMLSerializer().serializeToString(wurzel.ownerDocument) : inhalt;
      },
      () => nutzerdatenAenderungMelden('ausgewaehlte-gesetze-geaendert', meldungEmpfangen),
      token,
      meldungEmpfangen,
    );
  return xml === null ? [] : parseGesetze(xml);
}

/** Schreibt die Einträge sortiert neu; eine leere Liste löscht die Datei geschützt. */
async function schreibeEintraege(gesetze: Gesetzesreferenz[], token: string): Promise<void> {
  if (gesetze.length === 0) {
    await sichereNutzerdatenVorAenderung(AUSGEWAEHLTE_GESETZE_DATEIPFAD, token);
    await appDatenLoeschen(AUSGEWAEHLTE_GESETZE_DATEIPFAD, token);
    return;
  }
  await sicherstelleOrdner(AUSGEWAEHLTE_GESETZE_ORDNER);
  await nutzerdatenSchreiben(
    AUSGEWAEHLTE_GESETZE_DATEIPFAD,
    baueXML([...gesetze].sort(vergleicheAusgewaehlteGesetze)),
    token,
  );
}

// ---------------------------------------------------------------------------
// Öffentliche API
// ---------------------------------------------------------------------------

/** Gibt die vorhandene Exportdatei unverändert aus. */
export async function leseAusgewaehlteGesetzeFuerExport(): Promise<
  Array<{ name: string; inhalt: string }>
> {
  try {
    return [
      {
        name: AUSGEWAEHLTE_GESETZE_DATEINAME,
        inhalt: await appDatenLesen(AUSGEWAEHLTE_GESETZE_DATEIPFAD),
      },
    ];
  } catch {
    return [];
  }
}

/** Prüft, vergleicht und übernimmt bei fehlendem Bestand in derselben Dateisperre.
 * Bei abweichendem Bestand bleibt die Entscheidung offen. */
export async function importiereAusgewaehlteGesetze(
  xml: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<'neu' | 'unveraendert' | 'konflikt'> {
  const eingang = liesAusgewaehlteGesetzeImport(xml);
  const ergebnis = await mitDateiSperre(AUSGEWAEHLTE_GESETZE_DATEIPFAD, async (token) => {
    const bestand = await leseVorhandenenRohtext();
    const bisher = bestand === null ? [] : parseGesetze(bestand);
    if (gleicheAuswahl(bisher, eingang)) return 'unveraendert';
    if (bestand !== null) return 'konflikt';
    await schreibeEintraege(eingang, token);
    return 'neu';
  });
  if (ergebnis === 'neu') {
    await nutzerdatenAenderungMelden('ausgewaehlte-gesetze-geaendert', meldungEmpfangen);
  }
  return ergebnis;
}

/** Schreibt nach bestätigter Entscheidung die eindeutige Vereinigung oder den
 * validierten Importbestand. Sichert die ursprüngliche Datei vor dem Schreiben. */
export async function uebernehmeAusgewaehlteGesetzeImport(
  xml: string,
  aktion: 'ersetzen' | 'zusammenfuehren',
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<boolean> {
  const eingang = liesAusgewaehlteGesetzeImport(xml);
  const geaendert = await mitDateiSperre(AUSGEWAEHLTE_GESETZE_DATEIPFAD, async (token) => {
    const bestand = await leseVorhandenenRohtext();
    const bisher = bestand === null ? [] : parseGesetze(bestand);
    const naechste =
      aktion === 'zusammenfuehren' ? eindeutigeGesetze([...bisher, ...eingang]) : eingang;
    if (gleicheAuswahl(bisher, naechste)) return false;
    if (bestand !== null) await appDatenSchreiben(`${AUSGEWAEHLTE_GESETZE_DATEIPFAD}.bak`, bestand);
    await schreibeEintraege(naechste, token);
    return true;
  });
  if (geaendert) {
    await nutzerdatenAenderungMelden('ausgewaehlte-gesetze-geaendert', meldungEmpfangen);
  }
  return geaendert;
}

/** Lädt die Ausgewählten Gesetze in Anzeigeordnung; ohne Datei leer. */
export async function ladeAusgewaehlteGesetze(): Promise<Gesetzesreferenz[]> {
  return ladeEintraege();
}

/** Fügt ein Gesetz gezielt hinzu; true nur nach tatsächlicher Speicherung (kein Toggle). */
export async function hinzufuegenAusgewaehltesGesetz(gesetz: Gesetzesreferenz): Promise<boolean> {
  const referenz = referenzVon(gesetz);
  const hinzugefuegt = await mitDateiSperre(AUSGEWAEHLTE_GESETZE_DATEIPFAD, async (token) => {
    const bisherige = await ladeEintraege(token);
    if (bisherige.some((g) => istGleichesGesetz(g, referenz))) return false;
    await schreibeEintraege([...bisherige, referenz], token);
    return true;
  });
  if (hinzugefuegt) await nutzerdatenAenderungMelden('ausgewaehlte-gesetze-geaendert');
  return hinzugefuegt;
}

/**
 * Entfernt ein Gesetz gezielt und idempotent: Fehlt es inzwischen, bleibt die
 * Datei unverändert und nichts wird angelegt. Liefert true nur nach
 * tatsächlicher Entfernung.
 */
export async function entferneAusgewaehltesGesetz(gesetz: Gesetzesreferenz): Promise<boolean> {
  const entfernt = await mitDateiSperre(AUSGEWAEHLTE_GESETZE_DATEIPFAD, async (token) => {
    const bisherige = await ladeEintraege(token);
    const verbleibend = bisherige.filter((g) => !istGleichesGesetz(g, gesetz));
    if (verbleibend.length === bisherige.length) return false;
    await schreibeEintraege(verbleibend, token);
    return true;
  });
  if (entfernt) await nutzerdatenAenderungMelden('ausgewaehlte-gesetze-geaendert');
  return entfernt;
}

/**
 * Bereinigung nach bestätigter Gesetzeslöschung: entfernt die Referenz des
 * gelöschten Gesetzes. Ein Fehler wird gemeldet, ohne die erfolgreiche
 * Gesetzeslöschung in Frage zu stellen; liefert false, wenn die Bereinigung
 * scheiterte.
 */
export async function bereinigeAusgewaehlteGesetzeNachLoeschung(
  gesetz: Gesetzesreferenz,
): Promise<boolean> {
  try {
    await entferneAusgewaehltesGesetz(gesetz);
    return true;
  } catch (fehler) {
    console.error('Ausgewähltes Gesetz des gelöschten Gesetzes nicht entfernt:', fehler);
    if (!istDateiSperreWartefrist(fehler))
      meldePersistenzBefund({
        typ: 'fehler',
        art: 'fehler',
        anlass: 'synchronisation',
        aenderungsstand: 'keine',
        text: 'Das Gesetz wurde gelöscht. Ein möglicherweise verbliebener Eintrag in den Ausgewählten Gesetzen konnte nicht entfernt werden.',
      });
    return false;
  }
}

/**
 * Startbereinigung (Mobile): entfernt Ausgewählte Gesetze, deren Gesetz außerhalb der App
 * entfernt wurde. Das Prädikat darf nur die verlässlich festgestellte Abwesenheit bestätigen;
 * `abschluss` übernimmt unter weiterer Prüfung (gleicher Vertrag wie die Kurzbefehlsbereinigung).
 */
export async function bereinigeAusgewaehlteGesetzeBeimStart(
  fehlt: (gesetz: Gesetzesreferenz) => boolean | Promise<boolean>,
  abschluss?: (
    uebernehmen: (fehltWeiterhin: (gesetz: Gesetzesreferenz) => boolean) => Promise<void>,
  ) => Promise<void>,
): Promise<void> {
  const entfernt = await mitDateiSperre(AUSGEWAEHLTE_GESETZE_DATEIPFAD, async (token) => {
    const bisherige = await ladeEintraege(token);
    const fehlende = new Set<string>();
    for (const gesetz of bisherige)
      if (await fehlt(gesetz)) fehlende.add(gesetzesreferenzSchluessel(gesetz));
    if (fehlende.size === 0) return false;
    let geschrieben = false;
    const uebernehmen = async (fehltWeiterhin: (gesetz: Gesetzesreferenz) => boolean) => {
      const verbleibend = bisherige.filter(
        (g) => !(fehlende.has(gesetzesreferenzSchluessel(g)) && fehltWeiterhin(g)),
      );
      if (verbleibend.length === bisherige.length) return;
      await schreibeEintraege(verbleibend, token);
      geschrieben = true;
    };
    if (abschluss) await abschluss(uebernehmen);
    else await uebernehmen(() => true);
    return geschrieben;
  });
  if (entfernt) await nutzerdatenAenderungMelden('ausgewaehlte-gesetze-geaendert');
}
