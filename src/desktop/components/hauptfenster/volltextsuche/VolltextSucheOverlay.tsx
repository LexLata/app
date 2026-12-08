// Desktop-Rahmen und Bedienung der Volltextsuche in beiden Suchbereichen.

import { UeberlagerterScrollbereich } from '@/components/bedienbausteine/scrollbereich/scrollbereich.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useEffect, useEffectEvent, useRef, type ReactElement } from 'react';
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import {
  OeffnenWechselangebot,
  SuchleisteKopf,
  SuchleisteKeinErgebnis,
  SuchmodusLeiste,
} from '@/components/suchanzeige/suchanzeige.index';
import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import {
  VolltextFortschrittshinweis,
  VolltextTrefferInhalt,
} from '@/components/volltextsuch-bausteine/volltextsuch-bausteine.index';
import {
  useVolltextsuche,
  type VolltextSuchbereich,
  type Volltexttreffer,
} from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';

interface GemeinsameVolltextSucheProps {
  onSchliessen: () => void;
  onNormNavigieren: (gesetz: Gesetzesreferenz, normXmlId: string) => void;
  minimalistischerModus?: boolean;
  sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
  onZumOeffnen?: () => void;
  suchverzeichniseintraege?: readonly Suchverzeichniseintrag[];
  suchbereichAktion?: { kurztitel: string; wechseln: () => void };
}

/** Volltextsuche in genau einem Gesetz oder im Gesamtbestand. */
export type VolltextSucheOverlayProps = GemeinsameVolltextSucheProps & VolltextSuchbereich;

export function VolltextSucheOverlay({
  onSchliessen,
  onNormNavigieren,
  minimalistischerModus = false,
  onZumOeffnen,
  suchverzeichniseintraege,
  suchbereichAktion,
  sucheingabe,
  ...bereich
}: VolltextSucheOverlayProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const modusleiste = !minimalistischerModus && onZumOeffnen;
  const inputRef = useRef<HTMLInputElement>(null);
  const listeRef = useRef<HTMLDivElement>(null);
  const {
    suchtext,
    setSuchtext,
    alleGesetze: alleGesetzesModus,
    platzhalter,
    zeilen,
    tokens,
    markierterIndex,
    markiereZeile,
    liesWaehlbareZeile,
    verschiebeMarkierung,
    hinweise,
  } = useVolltextsuche(bereich, {
    sucheingabe,
    wechselangebot: modusleiste ? { suchverzeichnis: suchverzeichniseintraege } : undefined,
  });

  function waehleZeile(index: number) {
    const zeile = liesWaehlbareZeile(index);
    if (!zeile) return;
    if (zeile.art === 'oeffnen') {
      if (modusleiste) modusleiste();
    } else {
      onNormNavigieren(zeile.treffer.gesetz, zeile.treffer.norm.xmlId);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      const feld = inputRef.current;
      feld?.focus();
      if (feld) feld.setSelectionRange(feld.value.length, feld.value.length);
    }, 30);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    listeRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${markierterIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [markierterIndex, zeilen]);

  const bedieneListe = useEffectEvent((e: KeyboardEvent) => {
    if (e.isComposing || e.defaultPrevented || e.key === 'Process') return;
    if (e.target instanceof window.HTMLButtonElement || !zeilen.length) return;
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowDown':
        e.preventDefault();
        verschiebeMarkierung(e.key === 'ArrowUp' ? -1 : 1);
        if (e.target instanceof HTMLElement && listeRef.current?.contains(e.target)) {
          inputRef.current?.focus({ preventScroll: true });
        }
        break;
      case 'Enter':
        if (markierterIndex < 0) return;
        e.preventDefault();
        if (!e.repeat) waehleZeile(markierterIndex);
        break;
    }
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => bedieneListe(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const trefferZeilen: ReactElement[] = zeilen.map((zeile, idx) =>
    zeile.art === 'oeffnen' ? (
      <OeffnenWechselangebot
        key={zeile.kennung}
        index={idx}
        markiert={idx === markierterIndex}
        mitTrennlinie={zeilen.length > 1}
        onWechseln={() => waehleZeile(idx)}
        onMausBewegung={() => markiereZeile(idx)}
      />
    ) : (
      <TrefferZeile
        key={zeile.kennung}
        idx={idx}
        markiert={idx === markierterIndex}
        onClick={() => {
          markiereZeile(idx);
          waehleZeile(idx);
        }}
        onMausBewegung={() => markiereZeile(idx)}
        eintrag={zeile.treffer}
        tokens={tokens}
      />
    ),
  );

  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_GROSS} variante="suche">
      <>
        <SuchleisteKopf
          inputRef={inputRef}
          mitModusleiste={!!modusleiste}
          value={suchtext}
          onChange={setSuchtext}
          platzhalter={platzhalter}
        />

        {!!modusleiste && (
          <SuchmodusLeiste
            aktiv="volltext"
            onModusWechseln={modusleiste}
            suchbereich={
              suchbereichAktion && {
                kurztitel: suchbereichAktion.kurztitel,
                naechster: alleGesetzesModus ? 'gesetz' : 'alle',
                wechseln: () => {
                  suchbereichAktion.wechseln();
                  inputRef.current?.focus();
                },
              }
            }
          />
        )}

        {hinweise.fortschritt !== null && (
          <VolltextFortschrittshinweis text={hinweise.fortschritt} />
        )}
        {/* ── Ergebnisliste ── */}
        {zeilen.length > 0 && (
          <UeberlagerterScrollbereich ref={listeRef} beschriftung="Volltextsuche">
            <>
              {trefferZeilen}
              {hinweise.weitereTreffer !== null && (
                <div
                  style={{
                    ...textRollen.hinweistext,
                    padding: zeilePadding(uiFaktor),
                    borderTop: '1px solid var(--rahmen)',
                  }}
                >
                  <TextAnzeige text={hinweise.weitereTreffer} />
                </div>
              )}
            </>
          </UeberlagerterScrollbereich>
        )}

        {/* ── Kein Ergebnis ── */}
        {hinweise.keinTreffer !== null && <SuchleisteKeinErgebnis text={hinweise.keinTreffer} />}
      </>
    </OverlayRahmen>
  );
}

function TrefferZeile({
  idx,
  markiert,
  onClick,
  onMausBewegung,
  eintrag,
  tokens,
}: {
  idx: number;
  markiert: boolean;
  onClick: () => void;
  onMausBewegung: () => void;
  eintrag: Volltexttreffer;
  tokens: string[];
}) {
  const uiFaktor = useUiSkalierungsFaktor();
  return (
    <div
      data-idx={idx}
      onClick={onClick}
      onMouseMove={onMausBewegung}
      style={{
        padding: zeilePadding(uiFaktor),
        background: markiert ? 'color-mix(in srgb, var(--akzent) 14%, transparent)' : 'transparent',
        cursor: 'pointer',
        transition: 'background 0.08s',
        borderBottom: '1px solid var(--rahmen)',
      }}
    >
      <VolltextTrefferInhalt eintrag={eintrag} tokens={tokens} kontextzeilen={2} />
    </div>
  );
}
