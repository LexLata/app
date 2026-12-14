// datenbankErstimport.ts
// Unsichtbarer Erstimport über den gespeicherten Datenbankindex: das bestgeeignete Angebot
// (EU: Erstimport-Fassungsrangfolge) mit Q bis einschließlich sieben Tage zuerst; sonst
// Originalquelle, danach bessere bzw. bei Quellenfehler alle verbleibenden Angebote.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import {
  erstimportFassungsmangel,
  erstimportFassungsmangelMeldung,
  erstimportRang,
  type EuNichtBeschaffbar,
} from '@/lib/domain/gesetz/euFassungswahl';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { mitGesetzesXMLImportmetadaten } from '@/lib/domain/gesetz/gesetzesXMLReferenz';
import type { Datenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  findeDatenbankGesetzesangebote,
  istDatenbankFreigegeben,
  ladeDatenbankGesetz,
  liesGespeichertenDatenbankindex,
} from '@/lib/import/intern/datenbankzugriff/datenbankzugriff.index';
import {
  pruefeDateibestandVorErstimport,
  speichereImportGesetz,
} from '@/lib/import/intern/importabschluss/importabschluss.index';
import type {
  EuRueckfallErsatz,
  ImportEinzelErgebnis,
  ImportFehler,
} from '@/lib/import/intern/importvertrag.types';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import { formatDatumLang } from '@/lib/utils/datumFormat';
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';

/** Bis einschließlich dieses Alters der Q wird die Datenbankfassung bevorzugt. */
const AKTUALITAETSGRENZE_MS = 7 * 24 * 60 * 60 * 1000;

/** Hinweis bei Übernahme einer älteren Datenbankfassung nach fehlgeschlagener Originalquelle. */
function rueckfallhinweisText(kurztitel: string, quellabrufzeit: Date): string {
  return `${kurztitel}: Der Abruf aus der Originalquelle ist fehlgeschlagen. Stattdessen wurde die Fassung der LexLata-Datenbank importiert (zuletzt geprüft: ${formatDatumLang(quellabrufzeit)}).`;
}

/** Direkter Import; für EU optional mit Ersatz der beschafften Fassung durch ein besseres
 * Datenbankangebot vor dem Speichern. */
type Direktimport = (rueckfallErsatz?: EuRueckfallErsatz) => Promise<ImportEinzelErgebnis>;

/** Liest den gespeicherten Index höchstens einmal je Importvorgang, ohne Netz und ohne Warten
 * auf einen laufenden Indexabruf. Nur ein gültiger Stand bei aktivierter Datenbank zählt. */
export function gespeicherterDatenbankindexJeVorgang(
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): () => Promise<Datenbankindex | undefined> {
  let stand: Promise<Datenbankindex | undefined> | undefined;
  return () =>
    (stand ??= liesGespeichertenDatenbankindex(meldungEmpfangen).then(
      (gelesen) => (gelesen.art === 'gueltig' ? gelesen.index : undefined),
      () => undefined,
    ));
}

/** Wählt unter der bereits gehaltenen Gesetzesvorgangssperre zwischen Datenbank und Originalquelle.
 * `fassung`: für EU der zu Beginn des Importvorgangs bestimmte Fassungswunsch, den der Aufrufer
 * auch dem Direktimport übergibt. */
export async function importiereMitDatenbankvorrang(
  referenz: Gesetzesreferenz,
  ladeIndex: () => Promise<Datenbankindex | undefined>,
  direkt: Direktimport,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  fassung?: EuFassung,
): Promise<ImportEinzelErgebnis> {
  const index = istDatenbankFreigegeben() ? await ladeIndex() : undefined;
  const angebote = index ? angeboteNachRang(index, referenz, fassung) : [];
  const [bestes] = angebote;
  if (!index || !bestes) return direkt();

  // Jedes Angebot höchstens einmal je Vorgang; Gleichrang, Erfolg oder Bestands-, Sperr- bzw.
  // Speicherfehler beenden die weiteren Datenbankversuche. Nicht ladbare Angebote belegen für
  // die Fassungshinweise eine nicht beschaffbare Fassung.
  const verbleibend = [...angebote];
  const nichtLadbar: EuNichtBeschaffbar[] = [];
  const versucheDatenbank = async (
    istBesser: (angebot: Datenbankangebot) => boolean,
    mitHinweis: boolean,
    weitereBelege: readonly EuNichtBeschaffbar[] = [],
  ): Promise<ImportEinzelErgebnis | undefined> => {
    for (let angebot = verbleibend[0]; angebot && istBesser(angebot); angebot = verbleibend[0]) {
      verbleibend.shift();
      const ergebnis = await importiereAusDatenbank(
        referenz,
        index,
        angebot.fassung,
        meldungEmpfangen,
      );
      if (ergebnis.art === 'erfolg') {
        if (mitHinweis)
          meldeRueckfall(ergebnis.gesetz.kurztitel, angebot.quellabrufzeit, meldungEmpfangen);
        const mangel =
          fassung &&
          angebot.fassung &&
          erstimportFassungsmangel(fassung, { fassung: angebot.fassung }, [
            ...weitereBelege,
            ...nichtLadbar,
          ]);
        if (mangel)
          meldePersistenzBefund(
            erstimportFassungsmangelMeldung(ergebnis.gesetz.kurztitel, mangel),
            meldungEmpfangen,
          );
        return ergebnis;
      }
      if (!erlaubtWeitereQuelle(ergebnis.fehler)) return ergebnis;
      if (angebot.fassung) nichtLadbar.push({ fassung: angebot.fassung });
    }
    return undefined;
  };

  // Bestes Angebot unabhängig von Q bestimmen, erst danach seine Q beurteilen.
  if (istAktuell(bestes)) {
    const ergebnis = await versucheDatenbank((angebot) => angebot === bestes, false);
    if (ergebnis && (ergebnis.art === 'erfolg' || !erlaubtWeitereQuelle(ergebnis.fehler)))
      return ergebnis;
  }

  // Ersatz einer brauchbaren Direktfassung nur durch ein besseres Datenbankangebot. Ein
  // erfolgreicher Ersatz vermeidet den Rückfall; daher kein Quellenrückfallhinweis.
  const ersatz: EuRueckfallErsatz = async (stand, belegeDirekt) => ({
    ergebnis: await versucheDatenbank(
      (angebot) =>
        fassung !== undefined &&
        angebot.fassung !== undefined &&
        erstimportRang({ fassung: angebot.fassung }, fassung) < erstimportRang(stand, fassung),
      false,
      belegeDirekt,
    ),
    nichtBeschaffbar: [...belegeDirekt, ...nichtLadbar],
  });
  const direktergebnis = await direkt(ersatz);
  if (direktergebnis.art === 'erfolg' || !erlaubtWeitereQuelle(direktergebnis.fehler))
    return direktergebnis;
  // Vollständiger Quellenfehler: alle verbleibenden Angebote unabhängig von Q in Rangfolge.
  return (await versucheDatenbank(() => true, true)) ?? direktergebnis;
}

type Datenbankangebot = ReturnType<typeof findeDatenbankGesetzesangebote>[number];

/** EU-Angebote nach Erstimport-Rangfolge des Fassungswunschs (Indexangaben, ohne Herkunft der
 * Erwägungsgründe); sonst das einzige Angebot. */
function angeboteNachRang(
  index: Datenbankindex,
  referenz: Gesetzesreferenz,
  fassung: EuFassung | undefined,
): Datenbankangebot[] {
  const angebote = findeDatenbankGesetzesangebote(index, referenz);
  if (fassung === undefined) return angebote.filter((angebot) => angebot.fassung === undefined);
  return angebote
    .filter((angebot): angebot is Datenbankangebot & { fassung: EuFassung } =>
      Boolean(angebot.fassung),
    )
    .sort((a, b) => erstimportRang(a, fassung) - erstimportRang(b, fassung));
}

/** Eine Q in der Zukunft ist keine bestätigte Zeit und gilt daher nicht als aktuell. */
function istAktuell(angebot: Datenbankangebot): boolean {
  const alter = Date.now() - angebot.quellabrufzeit.getTime();
  return alter >= 0 && alter <= AKTUALITAETSGRENZE_MS;
}

/** Vorhandener, unlesbarer oder anderweitig bearbeiteter Bestand sowie ein endgültiger
 * Speicherfehler sind keine Quellenfehler. */
function erlaubtWeitereQuelle(fehler: ImportFehler): boolean {
  return !['bereitsVorhanden', 'beschaeftigt', 'laden', 'speichern'].includes(fehler.grund);
}

/** Übernimmt die fertig nachbereitete Datenbankdatei ohne erneutes Tagging mit DB-Q/N. */
async function importiereAusDatenbank(
  referenz: Gesetzesreferenz,
  index: Datenbankindex,
  fassung: EuFassung | undefined,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<ImportEinzelErgebnis> {
  const bestandsfehler = await pruefeDateibestandVorErstimport(referenz, meldungEmpfangen);
  if (bestandsfehler) return { art: 'fehler', fehler: bestandsfehler };
  if (!istDatenbankFreigegeben()) return nichtVerfuegbar();
  const datei = await ladeDatenbankGesetz(index, referenz, fassung);
  if (datei.art !== 'geladen') return nichtVerfuegbar();
  const xml = mitGesetzesXMLImportmetadaten(datei.xml, {
    quellabrufzeit: isoZeitstempel(datei.quellabrufzeit),
    letzteNeuerung: isoZeitstempel(datei.letzteNeuerung),
    importweg: 'datenbank',
  });
  const gesetz = parseGesetzesXML(xml);
  if (!gesetz) return nichtVerfuegbar();
  // Abschaltung während des Downloads verhindert die Übernahme.
  if (!istDatenbankFreigegeben()) return nichtVerfuegbar();
  const speicherfehler = await speichereImportGesetz(gesetz, xml, meldungEmpfangen);
  return speicherfehler ? { art: 'fehler', fehler: speicherfehler } : { art: 'erfolg', gesetz };
}

function nichtVerfuegbar(): ImportEinzelErgebnis {
  return {
    art: 'fehler',
    fehler: { grund: 'nichtVerfuegbar', meldung: 'Datenbankfassung nicht verfügbar.' },
  };
}

function meldeRueckfall(
  kurztitel: string,
  quellabrufzeit: Date,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
) {
  meldePersistenzBefund(
    {
      typ: 'info',
      art: 'hinweis',
      anlass: 'import',
      aenderungsstand: 'vollstaendig',
      text: rueckfallhinweisText(kurztitel, quellabrufzeit),
    },
    meldungEmpfangen,
  );
}
