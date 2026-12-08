// Gemeinsame Felder, Befunde und Bedienaktionen des Verweisformulars.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { importButtonText } from './verweisImportMeldungen';
import { type ReactElement, type RefObject } from 'react';
import type { VerweismarkierungAnfrage } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import type { VerweistextFehler } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import {
  FensterEingabeFeld,
  type FensterEingabeBedienung,
} from '@/components/markierungsformulare/FensterEingabeFeld';
import {
  FensterTextbezugMitSpeicherAbschluss,
  type AusgangsstellenPruefung,
} from '@/components/markierungsformulare/FensterTextbezugCheckbox';

interface VerweismarkierungFormularProps {
  verweistext: string;
  textbezug: boolean;
  ausgangsPruefung?: AusgangsstellenPruefung;
  laeuft: boolean;
  laufendeImportziele?: VerweistextFehler[];
  schliessvorgangAktiv: boolean;
  gespeichert: boolean;
  uebertragungOffen: boolean;
  onWiederholen: () => void;
  onTrotzdemSchliessen: () => void;
  fehler: VerweistextFehler[];
  importFehlgeschlagen: boolean;
  /** Ergebnis-Hinweis des letzten importVersuchen()-Laufs (siehe
   *  gesetzImportGemeinsam.ts: baueAktualisierungsNachricht), z.B.
   *  "Keine Neuerungen." oder "Datei aktualisiert: BGB." – wird hinter der
   *  bestehenden Fehlermeldung angezeigt, solange fehler nicht leer ist. */
  aktualisierungsHinweis: string | null;
  verweistextRef: RefObject<HTMLTextAreaElement | null>;
  onVerweistextChange: (wert: string) => void;
  onTextbezugChange: (wert: boolean) => void;
  onAbbrechen: () => void;
  onTrotzdemSpeichern: () => void;
  onImportVersuchen: () => void;
  onFertig: () => void;
  onEnter: () => void;
}

interface VerweisFormularProps {
  kontext: VerweismarkierungAnfrage;
  inhalt: VerweismarkierungFormularProps;
  rahmen: (aktionen: ReactElement | undefined, inhalt: ReactElement) => ReactElement;
  mobil?: boolean;
  aktiv?: boolean;
  eingabeBedienung?: FensterEingabeBedienung;
}

function importLaeuftText(fehler: VerweistextFehler[]): string {
  const kurztitel = fehler
    .filter((f) => f.art === 'gesetz' || f.art === 'norm')
    .map((f) => f.gesetz?.kurztitel)
    .filter((titel): titel is string => !!titel);
  if (kurztitel.length === 0) return 'Import läuft …';
  const hatGesetz = fehler.some((f) => f.art === 'gesetz');
  const hatNorm = fehler.some((f) => f.art === 'norm');
  const verb = kurztitel.length === 1 ? 'wird' : 'werden';
  const aktion =
    hatGesetz && hatNorm
      ? 'importiert bzw. aktualisiert'
      : hatGesetz
        ? 'importiert'
        : 'aktualisiert';
  return `${kurztitel.join(', ')} ${verb} ${aktion} …`;
}

/** Zusammengehörige Lade-, Fehler- und Aktualisierungsmeldungen des Verweisformulars. */
function VerweisMeldungen({
  fehler,
  importLaeuft,
  aktualisierungsHinweis,
}: Pick<VerweismarkierungFormularProps, 'fehler' | 'aktualisierungsHinweis'> & {
  importLaeuft: string | null;
}) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  if (importLaeuft) return <TextAnzeige style={textRollen.hinweistext} text={importLaeuft} />;
  if (fehler.length === 0) return null;
  const fehlermeldungen = [...new Set(fehler.map((befund) => befund.text))].map((text) => (
    <TextAnzeige key={text} style={textRollen.fehlertext} text={text} />
  ));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: pxSkaliert(2, uiFaktor) }}>
      {fehlermeldungen}
      {aktualisierungsHinweis ? (
        <TextAnzeige style={textRollen.hinweistext} text={aktualisierungsHinweis} />
      ) : null}
    </div>
  );
}

function verweisAktionen({
  inhalt,
  mobil,
  gesperrt,
  buttonRollen,
}: Pick<VerweisFormularProps, 'inhalt' | 'mobil'> & {
  gesperrt: boolean;
  buttonRollen: ReturnType<typeof useButtonRollen>;
}) {
  const {
    verweistext,
    gespeichert,
    uebertragungOffen,
    onWiederholen,
    onTrotzdemSchliessen,
    fehler,
    importFehlgeschlagen,
    onAbbrechen,
    onTrotzdemSpeichern,
    onImportVersuchen,
    onFertig,
  } = inhalt;
  const importText = importButtonText(fehler);
  const importBeschriftung = !gespeichert ? importText : null;
  const fachlicheBefunde = fehler.filter((f) => !('importmeldung' in f));
  const zeigeTrotzdemSpeichern =
    !gespeichert &&
    fachlicheBefunde.length > 0 &&
    fachlicheBefunde.every(
      (f) => f.art === 'norm' || (f.art === 'gesetz' && f.gesetz !== undefined),
    );

  const normalGesperrt = gesperrt || !verweistext.trim();
  const hauptaktion = importBeschriftung ? (
    <button
      type="button"
      style={{
        ...buttonRollen.primaerKompakt(gesperrt || importFehlgeschlagen),
        ...(mobil ? { whiteSpace: 'normal' } : {}),
      }}
      onClick={onImportVersuchen}
      disabled={gesperrt || importFehlgeschlagen}
    >
      <TextAnzeige text={importBeschriftung} />
    </button>
  ) : (
    <button
      type="button"
      style={buttonRollen.primaerKompakt(normalGesperrt)}
      onClick={uebertragungOffen ? onWiederholen : onFertig}
      disabled={normalGesperrt}
    >
      <TextAnzeige
        text={uebertragungOffen ? 'Erneut versuchen' : gespeichert ? 'Schließen' : 'Speichern'}
      />
    </button>
  );
  const trotzdemSpeichern = zeigeTrotzdemSpeichern ? (
    <button
      type="button"
      style={buttonRollen.sekundaerKompakt(gesperrt)}
      onClick={onTrotzdemSpeichern}
      disabled={gesperrt}
    >
      <TextAnzeige text="Trotzdem speichern" />
    </button>
  ) : null;
  const abbrechen = (
    <button
      type="button"
      style={buttonRollen.sekundaerKompakt(gesperrt)}
      onClick={uebertragungOffen ? onTrotzdemSchliessen : onAbbrechen}
      disabled={gesperrt}
    >
      <TextAnzeige text={uebertragungOffen ? 'Trotzdem schließen' : 'Abbrechen'} />
    </button>
  );

  return { hauptaktion, trotzdemSpeichern, abbrechen, importBeschriftung };
}

export function VerweisFormularInhalt({
  kontext,
  inhalt,
  rahmen,
  mobil = false,
  aktiv = true,
  eingabeBedienung,
}: VerweisFormularProps) {
  const {
    verweistext,
    textbezug,
    ausgangsPruefung,
    laeuft,
    laufendeImportziele,
    schliessvorgangAktiv,
    gespeichert,
    uebertragungOffen,
    fehler,
    aktualisierungsHinweis,
    verweistextRef,
    onVerweistextChange,
    onTextbezugChange,
    onEnter,
  } = inhalt;
  const buttonRollen = useButtonRollen();
  const bezugstext =
    kontext.auswahl?.bezugstext ?? kontext.bearbeiten?.textbezug?.bezugstext ?? null;
  const importLaeuft = laufendeImportziele?.length ? importLaeuftText(laufendeImportziele) : null;
  const gesperrt = !aktiv || laeuft || schliessvorgangAktiv;
  const eingabenGesperrt = gesperrt || gespeichert;
  const {
    hauptaktion,
    trotzdemSpeichern,
    abbrechen,
    importBeschriftung,
  }: {
    hauptaktion: ReactElement;
    trotzdemSpeichern: ReactElement | null;
    abbrechen: ReactElement;
    importBeschriftung: string | null;
  } = verweisAktionen({ inhalt, mobil, gesperrt, buttonRollen });

  const formular: ReactElement = (
    <>
      <FensterEingabeFeld
        eingabeBedienung={eingabeBedienung}
        value={verweistext}
        cursorAmEnde={!!kontext.bearbeiten}
        disabled={mobil ? !aktiv : eingabenGesperrt}
        nurLesen={!!mobil && eingabenGesperrt}
        rows={1}
        minHeight={30}
        hinweisText="Groß-/Kleinschreibung ist relevant"
        platzhalter="Norm(-kette) eingeben"
        textareaRef={verweistextRef}
        onChange={onVerweistextChange}
        onEnter={onEnter}
        automatischFokussieren={aktiv}
        mobileEingabe={mobil ? 'verweis' : undefined}
      />

      <FensterTextbezugMitSpeicherAbschluss
        bezugstext={bezugstext}
        checked={textbezug}
        disabled={eingabenGesperrt}
        pruefung={ausgangsPruefung}
        onChange={onTextbezugChange}
        uebertragungOffen={uebertragungOffen}
      />

      <VerweisMeldungen
        fehler={fehler}
        importLaeuft={importLaeuft}
        aktualisierungsHinweis={aktualisierungsHinweis}
      />
    </>
  );

  if (mobil) {
    const sonderaktion = !!importBeschriftung || gespeichert;
    return rahmen(
      sonderaktion || gesperrt ? undefined : hauptaktion,
      <>
        {formular}
        {sonderaktion ? hauptaktion : null}
        {trotzdemSpeichern}
      </>,
    );
  }
  return rahmen(
    <>
      {abbrechen}
      {trotzdemSpeichern}
      {hauptaktion}
    </>,
    formular,
  );
}
