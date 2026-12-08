// FavoritenOverlay.tsx
//
// Teiloverlay „Favoriten“ (Plan Mobile 1, Phase 1c): Normen des angezeigten
// Gesetzes in Desktop-Sortierung über die gemeinsame Lade-/Auflösungslogik
// (useFavoritenleiste) und die gemeinsame Persistenz (favoritenSpeicher).
//
// - Fester Hinzufügen-Button unter dem Kopf, oberhalb der scrollbaren Liste:
//   fügt ausschließlich die aktuell speicherbare Norm (gemeinsamer Stand des
//   aktiven Elements) gezielt hinzu; ausgeblendet ohne geeignete Norm oder
//   wenn sie bereits Favorit ist.
// - Entfernen gezielt und idempotent (favoritEntfernen), Hinzufügen gezielt
//   (favoritHinzufuegen, gemeinsame Favoritenaktionen); kein Toggle. Beides lässt das Overlay offen,
//   Fehler erscheinen als Banner gemäß bestehendem Persistenzvertrag.
// - Auswahl beauftragt die Zielnavigation (onNormGewaehlt); erst der bestätigte
//   Zielwechsel schließt den Stapel.
// - Aktualisierung über die Favoritenversion (`favoriten-geaendert`).
//
// FavoritenInhalt (Button und Liste ohne Rahmen) zeigt auch die Favoriten
// eines fremden Gesetzes in der Unteransicht der Ausgewählten Gesetze; der
// Hinzufügen-Button erscheint nur, wenn die speicherbare Norm zu diesem Gesetz
// gehört (also nur beim angezeigten Gesetz).

import { useSyncExternalStore, type ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { useFavoritenleiste } from '@/hooks/favoriten/useFavoritenleiste';
import {
  abonniereSpeicherbareNorm,
  liesSpeicherbareNorm,
} from '@/lib/domain/aktives-element/aktives-element.index';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { vollstaendigeBezeichnung } from '@/lib/domain/norm/norm.index';
import { favoritEntfernen, favoritHinzufuegen } from '@/hooks/favoriten/favoritAktionen';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { Sammlungszeile } from './Sammlungszeile';
import { Sammlungsliste } from './Sammlungsliste';

const LEERHINWEIS = 'Speichern Sie häufig benötigte Normen dieses Gesetzes.';

interface FavoritenOverlayProps {
  gesetz: GesetzDarstellung;
  favoritenVersion: number;
  /** Gewählter Favorit (XML-ID) für die Zielnavigation. */
  onNormGewaehlt: (xmlId: string) => void;
}

export function FavoritenOverlay({
  gesetz,
  favoritenVersion,
  onNormGewaehlt,
}: FavoritenOverlayProps) {
  return (
    <MobileOverlayRahmen titel="Favoriten">
      <FavoritenInhalt
        gesetz={gesetz}
        favoritenVersion={favoritenVersion}
        onNormGewaehlt={onNormGewaehlt}
      />
    </MobileOverlayRahmen>
  );
}

/** Hinzufügen-Button und Favoritenliste eines (geladenen) Gesetzes. */
export function FavoritenInhalt({
  gesetz,
  favoritenVersion,
  onNormGewaehlt,
}: FavoritenOverlayProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const abstandRollen = useAbstandRollen();
  const buttonRollen = useButtonRollen();
  const { favoritenEintraege, geladen } = useFavoritenleiste({
    gesetz,
    favoritenVersion,
    normScrollen: onNormGewaehlt,
  });
  const norm = useSyncExternalStore(abonniereSpeicherbareNorm, liesSpeicherbareNorm);
  const aktiveBezeichnung =
    norm && istGleichesGesetz(norm.gesetz, gesetz) ? norm.bezeichnung : null;
  const hinzufuegbar =
    geladen &&
    aktiveBezeichnung !== null &&
    !favoritenEintraege.some((e) => e.bezeichnung === aktiveBezeichnung);
  const aussen = overlayAussenPadding(uiFaktor, plattformart);

  const zeilen: ReactElement[] = favoritenEintraege.map((eintrag) => {
    const text = vollstaendigeBezeichnung(gesetz, eintrag.xmlId) ?? eintrag.bezeichnung;
    return (
      <Sammlungszeile
        key={eintrag.bezeichnung}
        text={text}
        aktiv={eintrag.bezeichnung === aktiveBezeichnung}
        onAuswahl={() => onNormGewaehlt(eintrag.xmlId)}
        onEntfernen={() => favoritEntfernen(gesetz, eintrag.bezeichnung)}
        entfernenBeschriftung={`${text} entfernen`}
      />
    );
  });

  return (
    <>
      {hinzufuegbar ? (
        <div style={{ flexShrink: 0, padding: `${abstandRollen.standard}px ${aussen}px` }}>
          <Bedienknopf
            onClick={() => void favoritHinzufuegen(gesetz, aktiveBezeichnung)}
            stil={{ ...buttonRollen.sekundaer(), width: '100%' }}
          >
            <TextAnzeige element="span" text={`+ ${aktiveBezeichnung} hinzufügen`} />
          </Bedienknopf>
        </div>
      ) : (
        <></>
      )}
      <Sammlungsliste
        sammlung="favoriten"
        leer={geladen && favoritenEintraege.length === 0}
        leerhinweis={LEERHINWEIS}
        zeilen={zeilen}
      />
    </>
  );
}
