// AktualisierenOverlay.inhalt.tsx
// Darstellung der Kandidaten, ihrer laufenden Vorgänge und der Bestandshinweise.
import { UeberlagerterScrollbereich } from '@/components/bedienbausteine/scrollbereich/scrollbereich.index';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { AktualisierungsKategorie } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { formatDatumLang, formatAusfertigung } from '@/lib/utils/datumFormat';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert, zeilePadding } from '@/lib/stil/paddingRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactElement } from 'react';
import type {
  Aktualisierungssteuerung,
  Aktualisierungszeilenstand,
} from '@/hooks/aktualisierung/aktualisierung.index';
import { ArrowsClockwise } from '@phosphor-icons/react';
import { AktualisierenWegwahl, type Datenbankwahl } from './AktualisierenWegwahl';

export const AKTUALISIERUNGSQUELLEN =
  'Quelle: gesetze-im-internet.de / landesrecht-bw.de / EUR-Lex';
export const AKTUALISIERUNGSINDEXFEHLER =
  'Der Importindex konnte nicht gelesen werden. Gesetze lassen sich derzeit nicht aktualisieren.';

function sperreWiederholteAktivierung(event: KeyboardEvent<HTMLButtonElement>) {
  if (
    (event.key === 'Enter' || event.key === ' ') &&
    (event.repeat || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
  ) {
    event.preventDefault();
  }
}

function abbrechenBeiAktivierung(event: MouseEvent<HTMLButtonElement>, abbrechen: () => void) {
  if (event.detail <= 1) abbrechen();
}

// Leer-Zustand

export function LeerZustand({ hinweis }: { hinweis?: string }) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: abstandRollen.gross,
        padding: pxSkaliert(48, uiFaktor),
        color: 'var(--text-sekundaer)',
      }}
    >
      <span style={{ opacity: 0.3, display: 'flex' }}>
        <ArrowsClockwise size={pxSkaliert(36, uiFaktor)} weight="regular" />
      </span>
      <TextAnzeige
        style={textRollen.leererZustandText}
        text="Keine Gesetze aus dem Internet importiert."
      />
      {hinweis && <TextAnzeige style={textRollen.hinweistext} text={hinweis} />}
    </div>
  );
}

// Kandidaten-Liste

interface KandidatenListeProps {
  kandidaten: LesbarerSuchverzeichniseintrag[];
  zustaende: Record<string, Aktualisierungszeilenstand>;
  einzelaktionGesperrt: boolean;
  sammelaktionGesperrt: boolean;
  sammelbeschriftung: string;
  sammelauftrag?: Aktualisierungssteuerung['sammelauftrag'];
  hinweis?: string;
  zuletztGeprueft: Date | null;
  /** Haken der Sammelaktion; `undefined` blendet ihn aus. */
  datenbankwahl?: Datenbankwahl;
  direktwarnung: boolean;
  abschluss: string | null;
  onEinzeln: (g: LesbarerSuchverzeichniseintrag) => void;
  onAlle: () => void;
  onInfosOeffnen?: () => void;
  leerzustand?: ReactElement;
}

export function KandidatenListe({
  kandidaten,
  zustaende,
  einzelaktionGesperrt,
  sammelaktionGesperrt,
  sammelbeschriftung,
  sammelauftrag,
  hinweis,
  zuletztGeprueft,
  datenbankwahl,
  direktwarnung,
  abschluss,
  onEinzeln,
  onAlle,
  onInfosOeffnen,
  leerzustand,
}: KandidatenListeProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const buttonRollen = useButtonRollen();
  const abstandRollen = useAbstandRollen();
  const mobil = onInfosOeffnen !== undefined;
  const zeilen = (
    <>
      {kandidaten.length === 0 && (
        <TextAnzeige
          element="div"
          style={{ ...textRollen.leererZustandText, padding: zeilePadding(uiFaktor) }}
          text="Keine Treffer."
        />
      )}
      {kandidaten.map((gesetz, idx) => (
        <KandidatZeile
          key={gesetzesreferenzSchluessel(gesetz)}
          gesetz={gesetz}
          zustand={zustaende[gesetzesreferenzSchluessel(gesetz)]}
          mobil={mobil}
          istLetzter={idx === kandidaten.length - 1}
          deaktiviert={einzelaktionGesperrt}
          onAktualisieren={() => onEinzeln(gesetz)}
        />
      ))}
      {abschluss !== null && (
        <TextAnzeige
          element="div"
          style={{ ...textRollen.hinweistext, padding: zeilePadding(uiFaktor) }}
          text={abschluss}
        />
      )}
    </>
  );
  const zeittext = zuletztGeprueft
    ? `Zuletzt geprüft: ${formatDatumLang(zuletztGeprueft)}`
    : 'Zuletzt geprüft: –';
  const wegwahl = (
    <AktualisierenWegwahl
      datenbankwahl={datenbankwahl}
      direktwarnung={direktwarnung}
      gesperrt={!!sammelauftrag}
    />
  );
  const fortschritt = sammelauftrag ? (
    <span role="status">
      <TextAnzeige
        style={textRollen.hinweistext}
        text={
          sammelauftrag.gesamt === undefined
            ? 'Aktualisierung wird vorbereitet …'
            : `${sammelauftrag.geprueft} von ${sammelauftrag.gesamt} Gesetzen geprüft`
        }
      />
    </span>
  ) : null;
  const aktionslayout = mobil ? { width: '100%', whiteSpace: 'normal' as const } : undefined;
  const sammelbutton = sammelauftrag ? (
    <button
      onClick={(event) => abbrechenBeiAktivierung(event, sammelauftrag.abbrechen)}
      onKeyDown={sperreWiederholteAktivierung}
      disabled={sammelauftrag.angefordert}
      style={{ ...buttonRollen.destruktiv(sammelauftrag.angefordert), ...aktionslayout }}
    >
      <TextAnzeige
        text={sammelauftrag.angefordert ? 'Wird abgebrochen …' : 'Aktualisierung abbrechen'}
      />
    </button>
  ) : (
    <button
      onClick={onAlle}
      onKeyDown={sperreWiederholteAktivierung}
      disabled={sammelaktionGesperrt}
      style={{ ...buttonRollen.primaer(sammelaktionGesperrt), ...aktionslayout }}
    >
      <TextAnzeige text={sammelbeschriftung} />
    </button>
  );

  if (mobil) {
    return (
      <>
        <div style={{ padding: zeilePadding(uiFaktor, 'mobile') }}>
          {sammelbutton}
          {wegwahl}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: abstandRollen.standard,
            }}
          >
            {fortschritt ?? <TextAnzeige style={textRollen.hinweistext} text={zeittext} />}
            <TextAttributElement
              element="button"
              type="button"
              style={{
                ...buttonRollen.textbutton(),
                ...textRollen.hinweistext,
                paddingInline: 0,
                textDecoration: 'underline',
              }}
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true });
                onInfosOeffnen();
              }}
            >
              <TextAnzeige text="Weitere Infos" />
            </TextAttributElement>
          </div>
        </div>
        {leerzustand ?? zeilen}
      </>
    );
  }

  return (
    <>
      <UeberlagerterScrollbereich beschriftung="Gesetze aktualisieren">
        {zeilen}
      </UeberlagerterScrollbereich>
      <div
        style={{
          borderTop: '1px solid var(--rahmen)',
          padding: zeilePadding(uiFaktor),
          display: 'flex',
          flexDirection: 'column',
          gap: abstandRollen.kompakt,
          flexShrink: 0,
        }}
      >
        <TextAnzeige
          style={{ fontSize: pxSkaliert(11, uiFaktor), color: 'var(--text-primaer)' }}
          text={zeittext}
        />
        {hinweis && <TextAnzeige style={textRollen.hinweistext} text={hinweis} />}
        {wegwahl}
        {fortschritt}
        <div style={{ display: 'flex', alignItems: 'center', gap: abstandRollen.standard }}>
          <TextAnzeige
            style={{ ...textRollen.hinweistext, flex: 1 }}
            text={AKTUALISIERUNGSQUELLEN}
          />
          {sammelbutton}
        </div>
      </div>
    </>
  );
}

// Einzelne Zeile

interface KandidatZeileProps {
  gesetz: LesbarerSuchverzeichniseintrag;
  zustand: Aktualisierungszeilenstand | undefined;
  istLetzter: boolean;
  mobil: boolean;
  deaktiviert: boolean;
  onAktualisieren: () => void;
}

function KandidatZeile({
  gesetz,
  zustand,
  istLetzter,
  mobil,
  deaktiviert,
  onAktualisieren,
}: KandidatZeileProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const status = (
    <ZustandsAnzeige
      mobil={mobil}
      deaktiviert={deaktiviert}
      zustand={zustand}
      kurztitel={gesetz.kurztitel}
      onAktualisieren={onAktualisieren}
    />
  );
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: abstandRollen.gross,
        padding: zeilePadding(uiFaktor, mobil ? 'mobile' : 'desktop'),
        borderBottom: istLetzter ? 'none' : '1px solid var(--rahmen)',
      }}
    >
      {/* Metadaten */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <TextAnzeige
          element="div"
          style={{ ...textRollen.standardtextBetont, overflowWrap: mobil ? 'anywhere' : undefined }}
          text={gesetz.kurztitel}
        />
        {!!(gesetz.aenderungsvermerk || gesetz.ausfertigung) && (
          <TextAnzeige
            element="div"
            text={
              gesetz.aenderungsvermerk ??
              `Ausgefertigt: ${formatAusfertigung(gesetz.ausfertigung ?? '')}`
            }
            style={{
              ...textRollen.hinweistext,
              ...(mobil
                ? { overflowWrap: 'anywhere' }
                : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }),
              marginTop: pxSkaliert(2, uiFaktor),
            }}
          />
        )}
      </div>

      {mobil ? (
        <div
          style={{
            flex: '0 1 auto',
            maxWidth: '50%',
            minWidth: 0,
            textAlign: 'right',
            overflowWrap: 'anywhere',
          }}
        >
          {status}
        </div>
      ) : (
        status
      )}
    </div>
  );
}

const UEBERSPRUNGEN = {
  beschaeftigt: 'Übersprungen – Gesetz wird bereits bearbeitet',
  geschuetzt: 'Übersprungen – nur einzeln aktualisierbar',
  fehlt: 'Übersprungen – Gesetz ist nicht mehr auf dem Gerät',
} as const;

// Zustandsanzeige (Button / Spinner / Erfolg-Kategorie / Fehler)

/** Text + Farbe pro Kategorie – 'unveraendert' bewusst neutral (nicht grün),
 *  damit die Zeile der Sammelnachricht ("Keine Neuerungen.") nicht
 *  widerspricht. */
function kategorieAnzeige(kategorie: AktualisierungsKategorie): { text: string; farbe: string } {
  switch (kategorie) {
    case 'unveraendert':
      return { text: 'Keine Neuerungen', farbe: 'var(--text-sekundaer)' };
    case 'aktualisiert':
      return { text: '✓ Aktualisiert', farbe: 'var(--text-primaer)' };
  }
}

function ZustandsAnzeige({
  mobil = false,
  deaktiviert,
  zustand,
  kurztitel,
  onAktualisieren,
}: {
  mobil?: boolean;
  zustand: Aktualisierungszeilenstand | undefined;
  deaktiviert: boolean;
  kurztitel: string;
  onAktualisieren: () => void;
}) {
  const textRollen = useTextRollen();
  const buttonRollen = useButtonRollen();
  const abstandRollen = useAbstandRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const iconGroessen = useIconGroessen();
  const abbruch = zustand && 'laedt' in zustand ? zustand.abbruch : undefined;
  if (!zustand || abbruch) {
    return (
      <Zeilenaktion
        mobil={mobil}
        abbruch={abbruch}
        kurztitel={kurztitel}
        deaktiviert={deaktiviert}
        onAktualisieren={onAktualisieren}
      />
    );
  }
  if ('laedt' in zustand) {
    return <TextAnzeige style={textRollen.hinweistext} text="Lädt …" />;
  }

  let text: string;
  let stil: CSSProperties;
  let title: string | undefined;
  if ('fehler' in zustand) {
    title = zustand.fehler;
    text = `✗ ${zustand.fehler}`;
    stil = { ...textRollen.fehlertext, maxWidth: pxSkaliert(180, uiFaktor) };
  } else if ('kategorie' in zustand) {
    const anzeige = kategorieAnzeige(zustand.kategorie);
    text = anzeige.text;
    stil = { ...textRollen.standardtextBetont, color: anzeige.farbe };
  } else if ('keineUebernahme' in zustand) {
    text = 'Keine geeignete Aktualisierung verfügbar';
    stil = textRollen.hinweistext;
  } else {
    text = 'abgebrochen' in zustand ? 'Abgebrochen' : UEBERSPRUNGEN[zustand.uebersprungen];
    stil = textRollen.hinweistext;
  }

  const beschriftung = `${kurztitel} erneut aktualisieren`;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        textAlign: 'right',
        gap: abstandRollen.kompakt,
      }}
    >
      <TextAnzeige style={stil} title={title} text={text} />
      <TextAttributElement
        element="button"
        aria-label={beschriftung}
        title={beschriftung}
        disabled={deaktiviert}
        onClick={onAktualisieren}
        onKeyDown={sperreWiederholteAktivierung}
        style={buttonRollen.iconButton(deaktiviert)}
      >
        <ArrowsClockwise aria-hidden="true" size={iconGroessen.standard} />
      </TextAttributElement>
    </div>
  );
}

function Zeilenaktion({
  mobil,
  abbruch,
  kurztitel,
  deaktiviert,
  onAktualisieren,
}: {
  mobil: boolean;
  abbruch?: Extract<Aktualisierungszeilenstand, { laedt: unknown }>['abbruch'];
  kurztitel: string;
  deaktiviert: boolean;
  onAktualisieren: () => void;
}) {
  const buttonRollen = useButtonRollen();
  const textRollen = useTextRollen();
  const gesperrt = abbruch?.angefordert ?? deaktiviert;
  const beschriftung = abbruch ? 'Abbrechen' : 'Aktualisieren';
  const aktionstext = abbruch?.angefordert ? 'Wird abgebrochen …' : beschriftung;
  const abbruchtext = abbruch?.angefordert ? 'wird abgebrochen' : 'abbrechen';
  const hinweis = abbruch && !gesperrt ? 'Lädt …' : null;
  const stil = abbruch
    ? buttonRollen.destruktiv(gesperrt)
    : {
        ...buttonRollen.sekundaerKompakt(gesperrt),
        padding: buttonRollen.paddingFaktorKompakt(4 / 6, 12 / 14),
        flexShrink: 0,
      };

  return (
    <>
      {hinweis !== null && <TextAnzeige style={textRollen.hinweistext} text={hinweis} />}
      <TextAttributElement
        element="button"
        aria-label={abbruch && `Aktualisierung von ${kurztitel} ${abbruchtext}`}
        disabled={gesperrt}
        onKeyDown={sperreWiederholteAktivierung}
        onClick={
          abbruch ? (event) => abbrechenBeiAktivierung(event, abbruch.abbrechen) : onAktualisieren
        }
        style={mobil ? { ...stil, whiteSpace: 'normal', maxWidth: '100%' } : stil}
        onMouseEnter={(e) => {
          if (!abbruch && !gesperrt) e.currentTarget.style.background = 'var(--hover)';
        }}
        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
      >
        <TextAnzeige text={aktionstext} />
      </TextAttributElement>
    </>
  );
}
