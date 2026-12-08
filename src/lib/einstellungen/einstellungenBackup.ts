// Kopiert exportierbare Einstellungen in den Datenordner. Beide Schreibwege
// halten dieselbe prozessweite Dateisperre bis zum vollständigen Abschluss.
import {
  appDatenSchreiben,
  appDatenLesen,
  appDatenExistiert,
  sichereBeiUngueltigemInhalt,
  appDatenLoeschen,
  EINSTELLUNGEN_ORDNER,
  mitDateiSperre,
  meldePersistenzBefund,
} from '@/lib/persistenz/kern/kern.index';
import {
  uebernehmeEinstellungenXML,
  baueEinstellungenBackupXML,
  keineEinstellungExplizitGesetzt,
  projiziereEinstellungenXML,
} from './einstellungenXML';

import {
  erfasseAktionsFolgelauf,
  type AktionsMeldungEmpfaenger,
} from '@/lib/domain/app/aktionsMeldung';

import { liesEinstellungenXML } from './einstellungenXMLLesen';
import { aktuellePlattformart } from '@/lib/plattform/plattformart';
import { einstellungenImUmfang } from './einstellungenZuordnung';

// Erst beim Aufruf aufgelöst: Dieses Modul wird über einstellungen.index mitgeladen,
// und Tests, die den Persistenzkern ohne EINSTELLUNGEN_ORDNER mocken, scheitern sonst beim Laden.
const backupPfad = () => `${EINSTELLUNGEN_ORDNER}/einstellungen-backup.xml`;
const SCHREIBVERZOEGERUNG_MS = 1000;
let schreibTimer: ReturnType<typeof setTimeout> | undefined;
let schreibfehlerGemeldet = false;
// Besitzer nur des bereits vorgesehenen Timerauftrags; keine Ergebnisablage.
type BackupAuftrag = { empfangen: AktionsMeldungEmpfaenger; abschliessen: () => void };
let importAuftraege: BackupAuftrag[] = [];
// Nur der Anzeigeempfänger des aktuellen Fensterbaums; keine gespeicherte Meldung.
let backupMeldungEmpfangen: ((text: string | undefined) => void) | undefined;

/** Fensterlokaler Empfänger: Text bei Fehler, undefined nach erfolgreichem
 * Schreiben. Die Rückgabe meldet diesen Empfänger ab, etwa beim Fensterschließen. */
export function registriereEinstellungenBackupMeldung(
  empfangen: (text: string | undefined) => void,
): () => void {
  backupMeldungEmpfangen = empfangen;
  return () => {
    if (backupMeldungEmpfangen === empfangen) backupMeldungEmpfangen = undefined;
  };
}

function meldeBackupStatus(text: string | undefined): void {
  if (!backupMeldungEmpfangen) return;
  try {
    backupMeldungEmpfangen(text);
  } catch (fehler) {
    // Anzeigeprobleme verändern weder das I/O-Ergebnis noch die Fehlerdrosselung.
    console.error('Backupmeldung konnte nicht übernommen werden:', fehler);
  }
}

async function schreibeBackup(auftraege: BackupAuftrag[]): Promise<void> {
  try {
    await mitDateiSperre(
      backupPfad(),
      async (token) => {
        // Erst nach Erwerb der Sperre lesen: ein vorausgegangenes Zurücksetzen
        // muss auch in anderen Fenstern wartende Schreibvorgänge entkräften.
        const xml = baueEinstellungenBackupXML();
        if (xml === null) return;
        await appDatenSchreiben(backupPfad(), xml, token);
        schreibfehlerGemeldet = false;
        meldeBackupStatus(undefined);
      },
      () => {},
    );
  } catch {
    const text =
      'Das Einstellungen-Backup konnte nicht geschrieben werden. Die übernommenen Einstellungen bleiben erhalten. Bitte die Einstellungen erneut ändern, um das Backup neu anzustoßen.';
    if (auftraege.length) {
      for (const { empfangen } of auftraege)
        empfangen({
          typ: 'fehler',
          art: 'hinweis',
          anlass: 'sicherung',
          aenderungsstand: 'keine',
          text,
        });
      return;
    }
    if (schreibfehlerGemeldet) return;
    schreibfehlerGemeldet = true;
    if (backupMeldungEmpfangen) {
      meldeBackupStatus(text);
      return;
    }
    meldePersistenzBefund({
      anlass: 'sicherung',
      art: 'fehler',
      aenderungsstand: 'keine',
      typ: 'fehler',
      text,
    });
  } finally {
    for (const auftrag of auftraege) auftrag.abschliessen();
  }
}

/** Ohne Schlüssel: vollständiger Import; mit Schlüssel: einzelne UI-Änderung. */
export function meldeEinstellungenGeaendert(
  schluessel?: string,
  empfangen?: AktionsMeldungEmpfaenger,
): void {
  const plattform = aktuellePlattformart();
  if (
    schluessel !== undefined &&
    !einstellungenImUmfang(plattform, plattform).some(([, [key]]) => key === schluessel)
  )
    return;
  if (empfangen) {
    const lauf = new Promise<void>((abschliessen) => {
      importAuftraege.push({ empfangen, abschliessen });
    });
    erfasseAktionsFolgelauf(empfangen, lauf);
  }
  clearTimeout(schreibTimer);
  schreibTimer = setTimeout(() => {
    schreibTimer = undefined;
    const auftraege = importAuftraege;
    importAuftraege = [];
    void schreibeBackup(auftraege);
  }, SCHREIBVERZOEGERUNG_MS);
}

/** Prüft bei bedingter Löschung den Bestand unter der Dateisperre erneut.
 * Die synchrone Aktion läuft unter derselben Sperre, direkt nach der Löschung.
 * Eine fehlende Datei zählt als erfolgreich gelöscht. */
export async function loescheEinstellungenBackup<T>(
  aktion: () => T,
  sollLoeschen?: () => boolean,
): Promise<T> {
  let auftraege: BackupAuftrag[] = [];
  try {
    return await mitDateiSperre(
      backupPfad(),
      async (token) => {
        if (!sollLoeschen || sollLoeschen()) {
          await appDatenLoeschen(backupPfad(), token);
          clearTimeout(schreibTimer);
          schreibTimer = undefined;
          auftraege = importAuftraege;
          importAuftraege = [];
        }
        return aktion();
      },
      () => {},
    );
  } finally {
    for (const { empfangen, abschliessen } of auftraege) {
      empfangen({
        typ: 'warnung',
        art: 'hinweis',
        anlass: 'sicherung',
        aenderungsstand: 'keine',
        text: 'Das vorgesehene Einstellungen-Backup wurde aufgehoben. Sein Schreibabschluss ist nicht bestätigt.',
      });
      abschliessen();
    }
  }
}

export function istEinstellungenBackupGueltig(xml: string): boolean {
  return liesEinstellungenXML(xml) !== null;
}

/** Unter derselben Sperre wie Schreiben und Reset: niemals einen vor dem
 * Reset gelesenen Inhalt nachträglich wieder in den localStorage übernehmen. */
export async function stelleEinstellungenAusBackupWiederHer(): Promise<
  'wiederhergestellt' | 'nichts-zu-tun' | 'fehler'
> {
  try {
    if (!keineEinstellungExplizitGesetzt()) return 'nichts-zu-tun';
    return await mitDateiSperre(
      backupPfad(),
      async (token) => {
        if (!keineEinstellungExplizitGesetzt()) return 'nichts-zu-tun' as const;
        let inhalt: string | null;
        try {
          inhalt = await appDatenLesen(backupPfad());
        } catch (fehler) {
          if (await appDatenExistiert(backupPfad())) throw fehler;
          inhalt = null;
        }
        const ergebnis = await sichereBeiUngueltigemInhalt(
          backupPfad(),
          inhalt,
          istEinstellungenBackupGueltig,
          { token, leerenInhaltPruefen: true },
        );
        if (ergebnis.status !== 'gueltig' || !keineEinstellungExplizitGesetzt())
          return 'nichts-zu-tun' as const;
        const { werte } = projiziereEinstellungenXML(ergebnis.inhalt);
        if (werte.every(({ wert }) => wert === null)) return 'nichts-zu-tun' as const;
        const uebernahme = uebernehmeEinstellungenXML(werte);
        if (uebernahme.aenderungsstand === 'vollstaendig') return 'wiederhergestellt' as const;
        meldeWiederherstellungsfehler(uebernahme.aenderungsstand);
        return 'fehler' as const;
      },
      () => {},
    );
  } catch {
    meldeWiederherstellungsfehler('keine');
    return 'fehler';
  }
}

function meldeWiederherstellungsfehler(aenderungsstand: 'keine' | 'teilweise'): void {
  meldePersistenzBefund({
    typ: 'fehler',
    art: 'fehler',
    anlass: 'sicherung',
    aenderungsstand,
    text: 'Das Einstellungen-Backup konnte nicht vollständig wiederhergestellt werden.',
  });
}
