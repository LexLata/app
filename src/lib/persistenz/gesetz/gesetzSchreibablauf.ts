// Schreiben und Löschen von Gesetzen mit Quellabschluss und Speicherereignissen.
import {
  type AktionsMeldungEmpfaenger,
  erzeugeAktionsMeldungsWeiterleitung,
} from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  beiSpeicherBatchAbgeschlossen,
  nachSpeichernPruefen,
  type SpeicherSammelbatch,
  mitPruefpflichtigemGesetzVorgang,
  schreibeGesetzDatei,
  loescheGesetzDatei,
  type GesetzLoeschErgebnis,
  GesetzSpeicherFolgefehler,
  fehlertext,
} from './gesetzspeicher/gesetzspeicher.index';
import { synchronisiereEinNichtamtlicheTitel } from './nichtamtliche-titel/nichtamtliche-titel.index';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import { sendeGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  merkeSuchverzeichnisPflege,
  pflegeSuchverzeichnis,
} from './suchverzeichnis/suchverzeichnis.index';

// Der Batch pflegt zuerst das Suchverzeichnis. Danach erfahren andere Fenster,
// welche Gesetzesinhalte geändert wurden. Eine leere Liste meldet nur gepflegte
// Verzeichnismetadaten.
beiSpeicherBatchAbgeschlossen((betroffene, _vorgaenge, ausloeser) => {
  return (async () => {
    const verzeichnisGepflegt = await pflegeSuchverzeichnis();
    if (!betroffene.length && !verzeichnisGepflegt) return;
    try {
      await sendeGlobal('gesetze-geaendert', Array.from(betroffene));
    } catch (fehler) {
      if (ausloeser?.some((a) => a.meldungEmpfangen)) throw fehler;
      // kein Tauri-Kontext – ohne Wirkung
    }
  })();
}, true);

/**
 * Speichert ein Gesetz als XML-Datei im AppData-Ordner.
 * `inhaltGeaendert` = false NUR für den "unveraendert"-Aktualisierungsfall
 * (siehe taggeUndSpeichereGesetzesXML in gesetzImportGemeinsam.ts): dort
 * wird lediglich der verarbeitungszeit-Tag aufgefrischt, ohne dass sich am Inhalt
 * etwas geändert hat – eine Neuprüfung der Markierungen wäre hier
 * verschwendete Arbeit (siehe Absprache: nicht jede Aktualisierung verändert
 * etwas). Default true, damit Erst-Import und echte Aktualisierungen (die
 * übrigen, deutlich häufigeren Aufrufer) ohne explizite Angabe korrekt als
 * relevant gezählt werden.
 *
 * Verwendet die Referenz der tatsächlichen Datei auch in den Kopfangaben.
 * Die Eingabe bleibt unverändert; der Rückgabewert enthält nur diese Referenz.
 * Der Schreibvorgang ergänzt fehlende mitgelieferte Titeldateien.
 * Fehler aus dem Schreiben oder der anschließenden Synchronisierung werden
 * an Aufrufer weitergereicht. Nach bestätigtem Gesetzesschreiben kennzeichnet
 * GesetzSpeicherFolgefehler einen Fehler der anschließenden Titelergänzung;
 * die Gesetzdatei ist dann bereits gespeichert, auch beim reinen Prüf-Refresh.
 * zielGeschrieben bestätigt synchron die Zieldatei vor Titelergänzung und Quellabschluss.
 * sammelbatch ordnet das Speicherereignis einem Datei-Import zu (siehe mitSpeicherSammelbatch).
 */
export async function speichereGesetz(
  gesetz: Gesetzesreferenz,
  xmlString: string,
  {
    inhaltGeaendert = true,
    meldungEmpfangen,
    zielGeschrieben,
    sammelbatch,
  }: {
    inhaltGeaendert?: boolean;
    meldungEmpfangen?: AktionsMeldungEmpfaenger;
    zielGeschrieben?: () => void;
    sammelbatch?: SpeicherSammelbatch;
  } = {},
): Promise<Gesetzesreferenz> {
  let gespeicherteReferenz = referenzVon(gesetz);
  const schreiben = (vorgang?: string, abgeschlossen?: (status: 'geaendert') => void) =>
    schreibeGesetzDatei(gesetz, xmlString, inhaltGeaendert, {
      vorgang,
      meldungEmpfangen,
      nachSchreiben: async (referenz, xml) => {
        gespeicherteReferenz = referenz;
        zielGeschrieben?.();
        await merkeSuchverzeichnisPflege(referenz, xml);
        abgeschlossen?.('geaendert');
      },
    });
  // Dieser Schritt beginnt ausschließlich nach dem bestätigten Gesetzesschreiben.
  // Titelbefunde beschreiben ihre eigene Quelle; der Präfix stellt den bereits
  // erreichten Gesetzeserfolg klar, ohne Titel-/Prüferfolg zu behaupten.
  const titelErgaenzen = async () => {
    const gesetzErfolg = inhaltGeaendert
      ? 'Das Gesetz wurde gespeichert.'
      : 'Der Prüfzeitpunkt des Gesetzes wurde aktualisiert.';
    const titelEmpfaenger = erzeugeAktionsMeldungsWeiterleitung(meldungEmpfangen, (meldung) =>
      meldePersistenzBefund(
        {
          ...meldung,
          grund: 'titelNichtErgaenzt',
          betroffen: gespeicherteReferenz.kurztitel,
          detail: meldung.text,
          art: 'hinweis',
          aenderungsstand:
            meldung.aenderungsstand === 'vollstaendig' ? 'vollstaendig' : 'teilweise',
          text: `${gesetzErfolg} Beim Ergänzen der nichtamtlichen Titel: ${meldung.text}`,
        },
        meldungEmpfangen,
      ),
    );
    try {
      await synchronisiereEinNichtamtlicheTitel(gespeicherteReferenz, titelEmpfaenger);
    } catch (ursache) {
      if (meldungEmpfangen)
        meldePersistenzBefund(
          {
            typ: 'fehler',
            art: 'hinweis',
            anlass: 'synchronisation',
            aenderungsstand: 'teilweise',
            grund: 'titelNichtErgaenzt',
            betroffen: gespeicherteReferenz.kurztitel,
            detail: fehlertext(ursache),
            text: `${gesetzErfolg} Die nichtamtlichen Titel konnten jedoch nicht ergänzt werden: ${fehlertext(ursache)}`,
          },
          meldungEmpfangen,
        );
      throw new GesetzSpeicherFolgefehler(inhaltGeaendert, ursache, gespeicherteReferenz);
    }
  };
  if (inhaltGeaendert) {
    await mitPruefpflichtigemGesetzVorgang(
      { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
      schreiben,
      // Eigene Titeldatei erst nach Gesetzfreigabe und Quellabschluss synchronisieren.
      { nachVorgang: titelErgaenzen, meldungEmpfangen, sammelbatch },
    );
  } else {
    await nachSpeichernPruefen(
      { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
      false,
      async () => {
        await schreiben();
        await titelErgaenzen();
      },
      { sammelbatch },
    );
  }
  return gespeicherteReferenz;
}

/**
 * Löscht ein Gesetz. Seine Gesetzesreferenz wird mitgegeben
 * (siehe useGesetzVerwaltung.ts: dort aus der bereits geladenen Gesetzeliste
 * bekannt) – anders als beim Speichern liegt hier kein GesetzDarstellung-
 * Objekt vor, aus dem sie sich ableiten ließe. Läuft über denselben
 * nachSpeichernPruefen()-Mechanismus wie speichereGesetz(): auch beim
 * Löschen kann sich der Konflikt-Status ändern (das Gesetz selbst wird zu
 * gesetzFehlt, Verweise anderer Gesetze darauf ggf. von zielNormUnpassend zu
 * zielGesetzFehlt – siehe markierungskonfliktPruefung.ts), daher immer inhaltGeaendert:
 * true.
 */
export async function loescheGesetz(gesetz: Gesetzesreferenz): Promise<GesetzLoeschErgebnis> {
  const referenz = { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber };
  await mitPruefpflichtigemGesetzVorgang(gesetz, async (vorgang, abgeschlossen) => {
    await loescheGesetzDatei(gesetz, vorgang, async () => {
      await merkeSuchverzeichnisPflege(referenz, null);
      abgeschlossen('geaendert');
    });
  });
  // Die Entfernung ist abgeschlossen. Ein Transportfehler darf ihren Erfolg
  // nicht nachträglich als Dateilöschfehler ausgeben.
  try {
    await sendeGlobal('gesetze-geloescht', [referenz]);
    return { benachrichtigung: 'gesendet' };
  } catch (fehler) {
    return { benachrichtigung: 'fehlgeschlagen', fehler };
  }
}
