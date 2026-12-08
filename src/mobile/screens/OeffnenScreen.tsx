// OeffnenScreen.tsx
//
// Mobiles Gegenstück zu OeffnenOverlay.tsx: gemeinsame Vorschlagsermittlung
// (useOeffnenTreffer), gemeinsame Importanzeige (useTrefferImport) und gemeinsame Bausteine
// (TrefferZeile, OeffnenSuchhinweise, OeffnenImportstatus), mit derselben mobilen Suchansicht
// für Hauptansicht und Vollbildoverlay.
import { useOverlayScrollposition } from '@/mobile/overlay/useOverlayScrollposition';
import { X } from '@phosphor-icons/react';
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { VerlaufEintrag } from '@/lib/domain/app/appTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  OeffnenImportstatus,
  OeffnenSuchhinweise,
  TrefferZeile,
} from '@/components/oeffnen-bausteine/oeffnen-bausteine.index';
import {
  importangebotsziel,
  useOeffnenTreffer,
  useTrefferImport,
} from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';
import type {
  AbschlussMelden,
  Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import type { SucheTreffer, Suchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { MobileSuchtrefferListe } from '@/mobile/components/MobileSuchtrefferListe';
import { useMobileTrefferlistenBedienung } from '@/mobile/components/useMobileTrefferlistenBedienung';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { erkenneMobileOeffnenBedienung } from '@/mobile/tastenkuerzel/mobileTastenkuerzel';
import { useLexLataTastatur } from '@/mobile/useLexLataTastatur';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';
import { useTastaturZurueckMelden } from '@/mobile/useSystemZurueck';
import { MobilerSuchcursor } from './MobilerSuchcursor';
import { LexLataTastatur } from '@/mobile/components/tastatur/LexLataTastatur';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import {
  SuchleisteKeinErgebnis,
  SuchmodusLeiste,
  VolltextWechselangebot,
} from '@/components/suchanzeige/suchanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useEingabefeldStile } from '@/hooks/stil/useEingabefeldStile';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { mindestBedienflaeche } from '@/lib/stil/bedienflaeche';
import {
  leererZustandPadding,
  overlayKopfPadding,
  overlayKopfPaddingMitLeiste,
} from '@/lib/stil/paddingRollen';

interface OeffnenScreenProps {
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>;
  onVolltextWechseln?: () => void;
  /** Kopfaktion rechts neben dem Suchfeld. */
  kopfAktionen?: ReactElement;
  alsOverlay?: boolean;
  /** Anfangswert des Suchtexts (per Tastatur geöffnet, z. B. „§“ oder eine Ziffer). */
  vorbelegung?: string;
  sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
  /** Meldung zur Vorbelegung (Öffnen-Link ohne Treffer oder mit Fehler) bis zur ersten Änderung. */
  meldung?: string;
  /** Suche ohne Bezug zum angezeigten Gesetz (Öffnen-Link); bleibt bei Rückkehr erhalten. */
  ohneAktivesGesetz?: true;
  /** Zuletzt angezeigtes Gesetz (falls vorhanden) – nur für die Priorisierung
   *  reiner Zahlen-Suchen ("433" sucht zuerst dort), analog zu aktivesGesetz
   *  im Desktop-Overlay. */
  zuletztGezeigtesGesetz: GesetzDarstellung | null;
  /** Aktives Element der Hauptansicht beim Öffnen; gibt den Artikelkontext vor, wenn es im
   *  zuletzt gezeigten Gesetz liegt. */
  aktivesElement?: VerlaufEintrag;
  /** Übergibt einen gewählten installierten Treffer und die Anfrage. */
  onTrefferGewaehlt: (treffer: SucheTreffer, anfrage: Suchanfrage) => void;
  /** Startet die Öffnung eines Importangebots; die Rückmeldungen steuern die Trefferzeile. */
  onImportangebotOeffnen: (
    referenz: Gesetzesreferenz,
    suchimport: Suchimport & { melden: AbschlussMelden },
  ) => void;
  /** Ob die LexLata-Tastatur statt der System-Tastatur verwendet werden soll
   *  (Einstellung aus useMobileEinstellungen, siehe MobileApp.tsx). */
  lexlataTastaturAktiv: boolean;
}

export function OeffnenScreen({
  vorbelegung = '',
  sucheingabe,
  meldung,
  ohneAktivesGesetz,
  kopfAktionen,
  alsOverlay = false,
  zuletztGezeigtesGesetz,
  aktivesElement,
  onTrefferGewaehlt,
  onVolltextWechseln,
  onImportangebotOeffnen,
  lexlataTastaturAktiv,
  suchverzeichnis,
}: OeffnenScreenProps) {
  const [lokalerSuchtext, setLokalenSuchtext] = useState(vorbelegung);
  const { suchtext, setSuchtext } = sucheingabe ?? {
    suchtext: lokalerSuchtext,
    setSuchtext: setLokalenSuchtext,
  };
  const [startMeldung, setStartMeldung] = useState(meldung);
  const [markierung, setMarkierung] = useState<{ schluessel: string; suchtext: string }>();
  if (markierung && markierung.suchtext !== suchtext) setMarkierung(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const { aktiv } = useOverlayEbene();
  const tastatur = useLexLataTastatur({
    aktiv: aktiv && lexlataTastaturAktiv,
    wert: suchtext,
    onWertAendern: suchtextAendern,
    inputRef,
  });
  const tastaturSichtbar = aktiv && tastatur.tastaturSichtbar;
  // System-Zurück schließt zuerst die sichtbare LexLata-Tastatur der aktiven Ebene.
  useTastaturZurueckMelden(tastaturSichtbar, tastatur.schliessen);

  // Gemeinsamer Stil des Suchfelds (umrandet, Eingabetext, Mindestbedienfläche);
  // rechts zusätzlich Platz für den Löschen-Knopf in voller Bedienfläche.
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const eingabefeldStile = useEingabefeldStile();
  const abstandRollen = useAbstandRollen();
  const buttonRollen = useButtonRollen();
  const textRollen = useTextRollen();
  const iconGroessen = useIconGroessen();
  const loeschenBreite = mindestBedienflaeche(uiFaktor);
  const eingabeStil = eingabefeldStile.suchfeld();

  // Der Artikelkontext gilt vom Öffnen bis zum Schließen.
  const imGesetz =
    aktivesElement &&
    zuletztGezeigtesGesetz &&
    istGleichesGesetz(aktivesElement.gesetzesreferenz, zuletztGezeigtesGesetz);
  const { anfrage, zeilen, hinweise, waehlbar } = useOeffnenTreffer({
    suchtext,
    suchverzeichnis,
    aktivesGesetz: zuletztGezeigtesGesetz,
    aktivesElementId: imGesetz
      ? zuletztGezeigtesGesetz.elemente.find((e) => e.data.xmlId === aktivesElement.xmlId)?.data.id
      : undefined,
  });
  const trefferImport = useTrefferImport(zeilen.map((zeile) => zeile.schluessel));
  const wechsel = aktiv && !trefferImport.laeuft ? onVolltextWechseln : undefined;
  const wechselangebot =
    hinweise.keinTreffer && !startMeldung && !trefferImport.statusmeldung ? wechsel : undefined;
  const viewportRef = useOverlayScrollposition(
    suchverzeichnis.gelesen && !hinweise.importindexWirdGeladen,
    { suchtext, meldung: startMeldung, ohneAktivesGesetz },
  );
  const markierterIndex = zeilen.findIndex(
    ({ schluessel }) => schluessel === markierung?.schluessel && suchtext === markierung.suchtext,
  );

  // Autofokus nur in der aktiven (obersten) Ebene; überdeckt kein Fokusraub.
  // Mit Vorbelegung (Tastatur) sofort, damit folgende Tasten das Feld erreichen;
  // der Cursor steht dann hinter dem vorbelegten Zeichen.
  const sofortFokussieren = useRef(vorbelegung !== '');
  useEffect(() => {
    if (!aktiv) return;
    const fokussieren = () => {
      const el = inputRef.current;
      if (el && sofortFokussieren.current) el.setSelectionRange(el.value.length, el.value.length);
      el?.focus({ preventScroll: true });
      sofortFokussieren.current = false;
    };
    if (sofortFokussieren.current) return fokussieren();
    const t = setTimeout(fokussieren, 150);
    return () => clearTimeout(t);
  }, [aktiv]);

  function tastaturAusblenden() {
    tastatur.schliessen();
    inputRef.current?.blur();
  }

  function oeffneZeile(index: number) {
    if (inputRef.current && inputRef.current.value !== suchtext) return;
    if (wechselangebot) {
      wechselangebot();
      return;
    }
    const zeile = zeilen[Math.max(0, index)];
    if (!aktiv || !zeile || !waehlbar(zeile.treffer)) return;
    trefferAuswaehlen(zeile.treffer, zeile.schluessel);
    tastaturAusblenden();
  }

  // Bei ausgeblendeter Bildschirmtastatur bleiben die Hardware-Kürzel verfügbar.
  useMobileTrefferlistenBedienung({
    aktiv,
    inputRef,
    viewportRef,
    trefferzahl: wechselangebot ? 1 : zeilen.length,
    markierterIndex: wechselangebot ? 0 : markierterIndex,
    erkenneAktion: erkenneMobileOeffnenBedienung,
    markiere: (index) => {
      const zeile = zeilen[index];
      if (zeile) setMarkierung({ schluessel: zeile.schluessel, suchtext });
    },
    oeffne: oeffneZeile,
  });

  function suchtextAendern(wert: string) {
    if (wert === suchtext) return;
    setSuchtext(wert);
    setStartMeldung(undefined);
    setMarkierung(undefined);
    // Ein laufender Import bleibt in seiner Zeile sichtbar; ein angezeigter Fehler entfällt.
    trefferImport.eingabeGeaendert();
  }

  function trefferAuswaehlen(treffer_: SucheTreffer, schluessel: string) {
    if (!aktiv || !waehlbar(treffer_) || (inputRef.current && inputRef.current.value !== suchtext))
      return;
    if (treffer_.art === 'installiert') {
      trefferImport.zuruecksetzen();
      onTrefferGewaehlt(treffer_, anfrage);
      return;
    }
    const { gesetzesreferenz, suche } = importangebotsziel(treffer_, anfrage);
    // Die Wahl eines anderen Treffers löst die laufende Öffnung ab (Öffnungssteuerung).
    trefferImport.waehle({ schluessel, kurztitel: gesetzesreferenz.kurztitel, suche }, (auftrag) =>
      onImportangebotOeffnen(gesetzesreferenz, { ...auftrag, suche }),
    );
  }

  const titel = 'Gesetz oder Norm öffnen';
  const trefferZeilen: ReactElement[] = zeilen.map(
    ({ treffer: zeilentreffer, schluessel }, idx) => {
      const ziel = zeilentreffer.art === 'installiert' ? zeilentreffer.norm : undefined;
      const importzeile = trefferImport.zeile(schluessel);
      return (
        <TrefferZeile
          key={schluessel}
          idx={idx}
          treffer={zeilentreffer}
          markiert={idx === markierterIndex}
          zielnorm={ziel?.bezeichnung}
          artikelNummer={ziel?.artikelNummer ?? undefined}
          wirdImportiert={importzeile.wirdImportiert}
          hinweis={importzeile.hinweis}
          fehler={importzeile.fehler}
          onClick={() => trefferAuswaehlen(zeilentreffer, schluessel)}
        />
      );
    },
  );
  const inhalt = (zurueckKnopf?: ReactElement) => (
    <TextAttributElement
      element="div"
      role={alsOverlay ? undefined : 'region'}
      aria-label={alsOverlay ? undefined : titel}
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        background: 'var(--bg-haupt)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: onVolltextWechseln
            ? overlayKopfPaddingMitLeiste(uiFaktor, plattformart, abstandRollen.kompakt)
            : overlayKopfPadding(uiFaktor, plattformart),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: abstandRollen.standard,
        }}
      >
        {zurueckKnopf}
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <TextAttributElement
            element="input"
            ref={inputRef}
            // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: editierbares Suchinput erhält den originalen Suchwert; useLexLataTastatur ergänzt nur Ereignisse, readOnly und inputMode; OeffnenScreen.test.tsx und useLexLataTastatur.test.tsx prüfen Eingabewerte und Props.
            value={suchtext}
            onChange={(e) => suchtextAendern(e.target.value)}
            placeholder="Gesetz oder Norm eingeben …"
            aria-label="Gesetz oder Norm eingeben"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: useLexLataTastatur ergänzt nur Eingabeereignisse, readOnly und inputMode ohne sichtbare Textfelder; useLexLataTastatur.test.tsx prüft beide Aktivierungszustände.
            {...tastatur.inputProps}
            onKeyDown={(e) => {
              if (aktiv && !e.defaultPrevented) tastatur.inputProps.onKeyDown?.(e);
            }}
            style={{
              ...eingabeStil,
              fontFamily: 'var(--schrift)',
              paddingRight: suchtext.length > 0 ? loeschenBreite : undefined,
              // Nativer Caret bleibt unsichtbar, sobald die LexLata-Tastatur
              // aktiv ist – wir zeichnen stattdessen unseren eigenen Cursor
              // (siehe unten), weil der native Caret bei readOnly-Inputs auf
              // vielen mobilen Browsern ohnehin nicht blinkt/erscheint.
              caretColor: lexlataTastaturAktiv ? 'transparent' : undefined,
            }}
          />
          {tastaturSichtbar === true && (
            <MobilerSuchcursor
              inputRef={inputRef}
              suchtext={suchtext}
              cursorPosition={tastatur.cursorPosition}
              eingabeStil={eingabeStil}
              platzFuerLoeschen={suchtext.length > 0 ? loeschenBreite : 0}
            />
          )}

          {suchtext.length > 0 && (
            <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, display: 'flex' }}>
              <Bedienknopf
                onClick={() => {
                  suchtextAendern('');
                  inputRef.current?.focus();
                }}
                beschriftung="Eingabe löschen"
                // Sekundärfarbe: das Kreuz ist eine nachrangige Hilfsaktion im Feld.
                stil={{
                  ...buttonRollen.iconButton(false, loeschenBreite),
                  height: '100%',
                  color: 'var(--text-sekundaer)',
                }}
              >
                <X size={iconGroessen.standard} weight="regular" />
              </Bedienknopf>
            </div>
          )}
        </div>
        {kopfAktionen}
      </div>

      {!!onVolltextWechseln && (
        <SuchmodusLeiste
          aktiv="oeffnen"
          onModusWechseln={onVolltextWechseln}
          deaktiviert={!wechsel}
        />
      )}
      {!!startMeldung && <SuchleisteKeinErgebnis text={startMeldung} />}
      <OeffnenImportstatus meldung={trefferImport.statusmeldung} />
      <OeffnenSuchhinweise hinweise={hinweise} />
      <MobileSuchtrefferListe
        viewportRef={viewportRef}
        aktiv={aktiv}
        beiNutzerscroll={tastaturAusblenden}
        reichtBisUnterenRand={!tastaturSichtbar}
      >
        <>
          {trefferZeilen}
          {wechselangebot ? (
            <VolltextWechselangebot
              suchtext={suchtext}
              markiert={false}
              onWechseln={wechselangebot}
            />
          ) : hinweise.keinTreffer ? (
            <div
              style={{
                ...textRollen.leererZustandText,
                padding: leererZustandPadding(uiFaktor),
                textAlign: 'center',
              }}
            >
              <TextAnzeige text="Kein Treffer" />
            </div>
          ) : null}
        </>
      </MobileSuchtrefferListe>

      {tastaturSichtbar === true && (
        <LexLataTastatur
          onTaste={(zeichen) => aktiv && tastatur.tasteEingeben(zeichen)}
          onLoeschen={() => aktiv && tastatur.zeichenLoeschen()}
          onFertig={() => oeffneZeile(markierterIndex)}
        />
      )}
    </TextAttributElement>
  );
  return alsOverlay ? <MobileOverlayRahmen titel={titel} suchansicht={inhalt} /> : inhalt();
}
