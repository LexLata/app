// MobileOverlayRahmen.tsx
//
// Gemeinsamer Rahmen aller mobilen Overlays: fester Kopf (Vollbild: Pfeil
// links; Teiloverlay: Griff oben und Kreuz rechts), Titel ohne dekoratives
// Icon, optionale Aktionsicons des Inhalts vor dem Kreuz bzw. am rechten Rand
// (getrennte reguläre Touch-Flächen), darunter der Inhaltsbereich mit innerem
// Scrollen. Teiloverlays liegen zentriert unten (vorläufig max. 640 CSS-px
// breit), wachsen mit dem Inhalt bis nahezu zur vollen Höhe und schließen bei
// Tippen außerhalb – ohne Weiterleitung an den Hintergrund.
//
// Schließen und Zurück laufen ausschließlich über die Overlay-Steuerung; der
// Rahmen meldet dazu den Schließvertrag des Inhalts (Sperre, Bestätigung,
// interne Zurück-Aktion); nur die aktive Ebene löst Schließen aus, damit
// Mehrfachtippen während des Ausblendens keine weitere Ebene schließt. Safe Areas werden hier zentral berücksichtigt.
// Bietet der Inhalt eines Teiloverlays eine interne Zurück-Aktion an
// (Unteransicht), steht zusätzlich links ein Zurück-Pfeil; er läuft wie
// System-Zurück über die Steuerung. Wechselt der Titel (Inhaltswechsel), holt
// die Fläche den Fokus, falls er mit dem alten Inhalt verloren ging.
// Schließgesten (useSchliessgeste.ts): Vollbild nur auf iOS/iPadOS vom linken
// Rand (Zurück), Teiloverlay nach unten (Schließen); beide über dieselben Wege.

import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import { ArrowLeft, X } from '@phosphor-icons/react';
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { overlayKopfPadding, pxSkaliert } from '@/lib/stil/paddingRollen';
import { plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';
import { useOverlayEbene } from './stapel/overlayEbene';
import type { Schliessvertrag } from './stapel/schliessvertrag';
import { useSchliessgeste } from './stapel/useSchliessgeste';
import { useOverlayScrollposition } from './useOverlayScrollposition';

/** Vorläufige Höchstbreite der Teiloverlays in CSS-px (Plan Mobile 1, unskaliert). */
const TEILOVERLAY_MAX_BREITE = 640;
// Rohmaße bei UI-Größe Normal, einmalig hier skaliert.
const TEILOVERLAY_RADIUS_ROH = 16;
const GRIFF_BREITE_ROH = 32;
const GRIFF_HOEHE_ROH = 4;
/** Freiraum oberhalb eines maximal hohen Teiloverlays (unter der Safe Area). */
const TEILOVERLAY_OBERER_FREIRAUM_ROH = 24;

type OverlayRahmenProps = Schliessvertrag & {
  titel: string;
  /** Aktionsicons des Inhalts rechts im Vollbildkopf bzw. links neben dem Kreuz. */
  kopfAktionen?: ReactElement;
  /** Ortsfeste Eingabetastatur unterhalb des scrollbaren Inhalts. */
  bildschirmtastatur?: ReactElement;
  /** Vollbild mit integriertem Suchkopf erhält den gemeinsamen Zurück-Knopf. */
  suchansicht?: (zurueckKnopf: ReactElement) => ReactElement;
  /** false, wenn der Inhalt seinen einzigen Scrollbereich selbst bereitstellt. */
  inhaltScrollt?: boolean;
  /** Zeigt Kantenverläufe am Scrollbereich des Rahmens. */
  scrollVerlaeufe?: boolean;
  children?: ReactElement | ReactElement[];
};

export function MobileOverlayRahmen({
  titel,
  kopfAktionen,
  bildschirmtastatur,
  suchansicht,
  inhaltScrollt = true,
  scrollVerlaeufe = false,
  children,
  gesperrt,
  bestaetigung,
  entscheideSchliessen,
  abschliessen,
  zurueck,
}: OverlayRahmenProps) {
  const { ebene, aktiv } = useOverlayEbene();
  if (!ebene)
    throw new Error('MobileOverlayRahmen nur innerhalb des mobilen MobileOverlayHost verwenden.');
  const { id, darstellung, steuerung } = ebene;
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const abstandRollen = useAbstandRollen();
  const buttonRollen = useButtonRollen();
  const textRollen = useTextRollen();
  const iconGroessen = useIconGroessen();
  const flaecheRef = useRef<HTMLDivElement>(null);
  const normalerViewport = useOverlayScrollposition(!suchansicht && !scrollVerlaeufe);
  const vollbild = darstellung === 'vollbild';
  // Die Randgeste ist iOS/iPadOS vorbehalten (Android: System-Zurück, Phase 2).
  const gestenArt = !vollbild ? 'abwaerts' : plattformFallsBekannt() === 'ios' ? 'rand' : null;
  const geste = useSchliessgeste({
    art: gestenArt,
    aktiv,
    gesperrt: gesperrt === true,
    flaecheRef,
    pruefungFuerEbene: () => steuerung.pruefungFuerGeste(id),
    ausloesen: async () => {
      if (vollbild) await steuerung.zurueck(id);
      else await steuerung.schliesseOberste(id);
      return !steuerung.istOffen(id);
    },
  });
  /** Dialogfläche mit Fokusziel und Schließgeste (Vollbild bzw. Teiloverlay). */
  const flaeche = (className: string, stil: CSSProperties, kinder: ReactElement): ReactElement => (
    <TextAttributElement
      element="div"
      ref={flaecheRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={titel}
      className={className}
      data-schliessgeste={geste.phase === 'ruhe' ? undefined : geste.phase}
      onPointerDown={geste.zeigerProps.onPointerDown}
      onPointerMove={geste.zeigerProps.onPointerMove}
      onPointerUp={geste.zeigerProps.onPointerUp}
      onPointerCancel={geste.zeigerProps.onPointerCancel}
      style={{
        ...stil,
        transform:
          geste.versatz === 0 ? undefined : `translate${vollbild ? 'X' : 'Y'}(${geste.versatz}px)`,
        outline: 'none',
      }}
    >
      {kinder}
    </TextAttributElement>
  );

  useLayoutEffect(() => {
    steuerung.meldeVertrag(id, {
      gesperrt,
      bestaetigung,
      entscheideSchliessen,
      abschliessen,
      zurueck,
    });
  }, [steuerung, id, gesperrt, bestaetigung, entscheideSchliessen, abschliessen, zurueck]);

  // Fokus in die neue Ebene bzw. den gewechselten Inhalt holen, sofern der
  // Inhalt ihn nicht selbst setzt.
  useEffect(() => {
    const flaeche = flaecheRef.current;
    if (aktiv && flaeche && !flaeche.contains(document.activeElement)) flaeche.focus();
  }, [aktiv, titel]);
  const zurueckPfeil = vollbild || zurueck !== undefined;

  const zurueckKnopf: ReactElement = (
    <Bedienknopf
      onClick={() => (aktiv ? void steuerung.zurueck(id) : undefined)}
      disabled={gesperrt}
      beschriftung="Zurück"
      stil={buttonRollen.iconButton(gesperrt)}
    >
      <ArrowLeft size={iconGroessen.iconButton} weight="regular" />
    </Bedienknopf>
  );

  const kopf = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: abstandRollen.standard,
        padding: overlayKopfPadding(uiFaktor, plattformart),
        borderBottom: '1px solid var(--rahmen)',
        flexShrink: 0,
      }}
    >
      {zurueckPfeil ? zurueckKnopf : null}
      <TextAnzeige
        element="h1"
        text={titel}
        style={{
          ...textRollen.overlayUeberschrift,
          margin: 0,
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      />
      {kopfAktionen ?? null}
      {vollbild ? null : (
        <Bedienknopf
          onClick={() => (aktiv ? void steuerung.schliesseOberste(id) : undefined)}
          disabled={gesperrt}
          beschriftung="Schließen"
          stil={buttonRollen.iconButton(gesperrt)}
        >
          <X size={iconGroessen.iconButton} weight="regular" />
        </Bedienknopf>
      )}
    </div>
  );
  const inhalt = scrollVerlaeufe ? (
    <OverlayScrollinhalt vollbild={vollbild}>{children}</OverlayScrollinhalt>
  ) : (
    <div
      ref={normalerViewport}
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: inhaltScrollt ? 'auto' : 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {children}
    </div>
  );

  if (vollbild) {
    return flaeche(
      'mobile-overlay-vollbild',
      {
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-haupt)',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
        boxSizing: 'border-box',
      },
      suchansicht ? (
        suchansicht(zurueckKnopf)
      ) : (
        <>
          {kopf}
          {inhalt}
          {bildschirmtastatur}
        </>
      ),
    );
  }

  const radius = pxSkaliert(TEILOVERLAY_RADIUS_ROH, uiFaktor);
  return (
    <div
      data-overlay-hintergrund="true"
      onClick={(event) => {
        // Tippen außerhalb schließt; der Hintergrund erhält das Ereignis nicht.
        event.stopPropagation();
        // Schließende (nicht mehr aktive) Ebenen schließen nichts weiter.
        // Das Ende eines Zugs (Klick auf gemeinsamem Vorfahren) gilt nicht als Außentippen.
        if (aktiv && geste.phase === 'ruhe' && event.target === event.currentTarget)
          void steuerung.schliesseOberste(id);
      }}
      className="mobile-overlay-hintergrund"
      style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }}
    >
      {flaeche(
        'mobile-overlay-teil',
        {
          position: 'absolute',
          bottom: 0,
          left: 'env(safe-area-inset-left, 0px)',
          right: 'env(safe-area-inset-right, 0px)',
          marginInline: 'auto',
          maxWidth: TEILOVERLAY_MAX_BREITE,
          maxHeight: `calc(100% - env(safe-area-inset-top, 0px) - ${pxSkaliert(TEILOVERLAY_OBERER_FREIRAUM_ROH, uiFaktor)}px)`,
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-panel)',
          borderTopLeftRadius: radius,
          borderTopRightRadius: radius,
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          boxSizing: 'border-box',
        },
        <>
          <div
            aria-hidden
            style={{
              alignSelf: 'center',
              flexShrink: 0,
              marginTop: abstandRollen.kompakt,
              width: pxSkaliert(GRIFF_BREITE_ROH, uiFaktor),
              height: pxSkaliert(GRIFF_HOEHE_ROH, uiFaktor),
              borderRadius: pxSkaliert(GRIFF_HOEHE_ROH, uiFaktor) / 2,
              background: 'var(--rahmen)',
            }}
          />
          {kopf}
          {inhalt}
        </>,
      )}
    </div>
  );
}

function OverlayScrollinhalt({
  children,
  vollbild,
}: {
  children?: ReactElement | ReactElement[];
  vollbild: boolean;
}) {
  const viewport = useOverlayScrollposition();
  const { vorAnfang, nachEnde } = useScrollFades(viewport, 'vertikal');
  return (
    <div className="mobile-suchtreffer">
      <div className="mobile-suchtreffer-scroll" ref={viewport} data-fokus-ohne-scroll>
        <div style={{ paddingBottom: vollbild ? 'env(safe-area-inset-bottom, 0px)' : undefined }}>
          {children}
        </div>
      </div>
      <ScrollFades achse="vertikal" vorAnfang={vorAnfang} nachEnde={nachEnde} />
    </div>
  );
}
