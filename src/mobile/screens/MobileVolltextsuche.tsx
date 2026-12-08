// Mobile Volltextsuche im regulären Vollbildrahmen mit festem Suchkopf.
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  OeffnenWechselangebot,
  SuchleisteKeinErgebnis,
  SuchleisteKopf,
  SuchmodusLeiste,
} from '@/components/suchanzeige/suchanzeige.index';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import {
  VolltextFortschrittshinweis,
  VolltextTrefferInhalt,
} from '@/components/volltextsuch-bausteine/volltextsuch-bausteine.index';
import {
  useVolltextsuche,
  type VolltextSuchstand,
  type Volltexttreffer,
} from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { useEingabefeldStile } from '@/hooks/stil/useEingabefeldStile';
import { LexLataTastatur } from '@/mobile/components/tastatur/LexLataTastatur';
import { MobilerSuchcursor } from './MobilerSuchcursor';
import { useLexLataTastatur } from '@/mobile/useLexLataTastatur';
import { useTastaturZurueckMelden } from '@/mobile/useSystemZurueck';
import { MobileSuchtrefferListe } from '@/mobile/components/MobileSuchtrefferListe';
import { useMobileTrefferlistenBedienung } from '@/mobile/components/useMobileTrefferlistenBedienung';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';
import {
  erkenneMobileVolltextsuchbedienung,
  erkenneMobileVolltextsuchmodus,
} from '@/mobile/tastenkuerzel/mobileTastenkuerzel';

export function MobileVolltextsuche({
  aktivesGesetz,
  lexLataTastatur,
  alleGesetzeBeiAufruf,
  vorbelegung,
  fordereGesamtsucheAn,
  suchstand,
  suchverzeichniseintraege,
  onTrefferGewaehlt,
  onSuchbereichGewechselt,
  onZumOeffnen,
}: {
  aktivesGesetz?: GesetzDarstellung;
  lexLataTastatur: boolean;
  alleGesetzeBeiAufruf: boolean;
  vorbelegung?: string;
  fordereGesamtsucheAn: () => void;
  suchstand: VolltextSuchstand;
  suchverzeichniseintraege?: readonly Suchverzeichniseintrag[];
  onTrefferGewaehlt: (treffer: Volltexttreffer) => void;
  /** Der Suchbereich wurde gewechselt; eine laufende Trefferöffnung verliert ihre Grundlage. */
  onSuchbereichGewechselt: () => void;
  onZumOeffnen?: () => void;
}) {
  const { aktiv, ebene } = useOverlayEbene();
  const id = ebene?.id;
  const registriereOberflaeche = ebene?.steuerung.registriereOberflaeche;
  const [gesamtmodus, setGesamtmodus] = useState(alleGesetzeBeiAufruf);
  const {
    suchtext,
    setSuchtext,
    alleGesetze,
    platzhalter,
    zeilen,
    tokens,
    markierterIndex,
    manuelleAuswahl,
    markiereZeile,
    liesWaehlbareZeile,
    hinweise,
  } = useVolltextsuche(gesamtmodus || !aktivesGesetz ? { suchstand } : { gesetz: aktivesGesetz }, {
    vorbelegung,
    wechselangebot:
      aktiv && onZumOeffnen ? { suchverzeichnis: suchverzeichniseintraege } : undefined,
  });
  useLayoutEffect(() => {
    if (!registriereOberflaeche || id === undefined) return;
    return registriereOberflaeche(id, () => ({ suchtext, volltextGesamtmodus: alleGesetze }));
  }, [registriereOberflaeche, id, suchtext, alleGesetze]);
  const inputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const tastatur = useLexLataTastatur({
    aktiv: aktiv && lexLataTastatur,
    wert: suchtext,
    onWertAendern: setSuchtext,
    inputRef,
  });
  const tastaturSichtbar = tastatur.tastaturSichtbar;
  useTastaturZurueckMelden(tastaturSichtbar, tastatur.schliessen);
  const eingabefeldStile = useEingabefeldStile();
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const textRollen = useTextRollen();

  useLayoutEffect(() => {
    if (!aktiv) return;
    const feld = inputRef.current;
    if (feld) feld.setSelectionRange(feld.value.length, feld.value.length);
    feld?.focus({ preventScroll: true });
  }, [aktiv]);

  function aendereModus(gesamt: boolean) {
    if (!aktiv || !aktivesGesetz) return;
    if (gesamt === alleGesetze) return;
    if (gesamt) fordereGesamtsucheAn();
    onSuchbereichGewechselt();
    setGesamtmodus(gesamt);
  }

  const bedieneModuskuerzel = useEffectEvent((e: KeyboardEvent) => {
    if (!aktiv || e.defaultPrevented || e.isComposing || e.key === 'Process') return;
    const modusKuerzel = erkenneMobileVolltextsuchmodus(e);
    if (!modusKuerzel) return;
    e.preventDefault();
    if (!e.repeat) aendereModus(modusKuerzel === 'volltext-alle');
  });
  useEffect(() => {
    if (!aktiv) return;
    const listener = (e: KeyboardEvent) => bedieneModuskuerzel(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [aktiv]);

  useMobileTrefferlistenBedienung({
    aktiv,
    inputRef,
    viewportRef,
    trefferzahl: zeilen.length,
    markierterIndex,
    erkenneAktion: erkenneMobileVolltextsuchbedienung,
    markiere: markiereZeile,
    oeffne: oeffneZeile,
  });

  function oeffneZeile(index: number) {
    if (!aktiv) return;
    const zeile = liesWaehlbareZeile(index);
    if (!zeile) return;
    if (zeile.art === 'oeffnen') {
      onZumOeffnen?.();
    } else {
      onTrefferGewaehlt(zeile.treffer);
    }
  }

  function tastaturAusblenden() {
    tastatur.schliessen();
    inputRef.current?.blur();
  }

  const hinweisStil = { ...textRollen.hinweistext, padding: zeilePadding(uiFaktor, plattformart) };

  const trefferZeilen: ReactElement[] = zeilen.map((zeile, index) =>
    zeile.art === 'oeffnen' ? (
      <OeffnenWechselangebot
        key={zeile.kennung}
        index={index}
        markiert={index === manuelleAuswahl}
        mitTrennlinie={zeilen.length > 1}
        onWechseln={() => oeffneZeile(index)}
      />
    ) : (
      <Listenzeile
        key={zeile.kennung}
        data-idx={index}
        markiert={index === markierterIndex}
        aktuell={index === markierterIndex}
        fokussierbar
        onClick={() => {
          if (!aktiv) return;
          markiereZeile(index);
          oeffneZeile(index);
        }}
        onKeyDown={(e) => {
          if (!aktiv || e.defaultPrevented || e.nativeEvent.isComposing || e.key === 'Process')
            return;
          const enter = erkenneMobileVolltextsuchbedienung(e.nativeEvent) === 'oeffnen';
          const leerzeichen = e.key === ' ' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
          if (!enter && !leerzeichen) return;
          e.preventDefault();
          if (!e.repeat) e.currentTarget.click();
        }}
      >
        <div style={{ minWidth: 0 }}>
          <VolltextTrefferInhalt eintrag={zeile.treffer} tokens={tokens} kontextzeilen={3} />
        </div>
      </Listenzeile>
    ),
  );

  return (
    <MobileOverlayRahmen titel="Volltextsuche" inhaltScrollt={false}>
      <>
        <SuchleisteKopf
          inputRef={inputRef}
          mitModusleiste={!!onZumOeffnen}
          value={suchtext}
          onChange={setSuchtext}
          beschriftung="Suchtext"
          eingabeBedienung={{ props: tastatur.inputProps }}
          cursor={
            tastaturSichtbar ? (
              <MobilerSuchcursor
                inputRef={inputRef}
                suchtext={suchtext}
                cursorPosition={tastatur.cursorPosition}
                eingabeStil={eingabefeldStile.suchfeld()}
              />
            ) : undefined
          }
          platzhalter={platzhalter}
        />
        {!!onZumOeffnen && (
          <SuchmodusLeiste
            aktiv="volltext"
            onModusWechseln={() => aktiv && onZumOeffnen()}
            suchbereich={
              aktivesGesetz && {
                kurztitel: aktivesGesetz.kurztitel,
                naechster: alleGesetze ? 'gesetz' : 'alle',
                wechseln: () => aendereModus(!alleGesetze),
              }
            }
          />
        )}
        {hinweise.fortschritt !== null && (
          <VolltextFortschrittshinweis text={hinweise.fortschritt} />
        )}
        <MobileSuchtrefferListe
          viewportRef={viewportRef}
          aktiv={aktiv}
          beiNutzerscroll={tastaturAusblenden}
          reichtBisUnterenRand={!tastaturSichtbar}
        >
          <>
            {trefferZeilen}
            {hinweise.weitereTreffer !== null && (
              <TextAnzeige element="div" style={hinweisStil} text={hinweise.weitereTreffer} />
            )}
            {hinweise.keinTreffer !== null && (
              <SuchleisteKeinErgebnis text={hinweise.keinTreffer} />
            )}
          </>
        </MobileSuchtrefferListe>
        {tastaturSichtbar === true && (
          <LexLataTastatur
            onTaste={tastatur.tasteEingeben}
            onLoeschen={tastatur.zeichenLoeschen}
            onFertig={() => oeffneZeile(markierterIndex)}
          />
        )}
      </>
    </MobileOverlayRahmen>
  );
}
