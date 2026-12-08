// LesezeichenOverlay.tsx
//
// Teiloverlay „Lesezeichen“ (Plan Mobile 1, Phase 4): gesetzesübergreifende
// Normen aus dem gemeinsamen Bestand (useLesezeichenBestand, von MobileApp
// übergeben) als kompakte zweispaltige Liste auf der gemeinsamen
// Sammlungszeile: links der Kurztitel nur in der ersten Zeile einer
// Gesetzesgruppe, rechts die volle Normbezeichnung; Trennung nur zwischen Gruppen.
//
// - Fester Hinzufügen-Button oberhalb der scrollbaren Liste für die
//   speicherbare Norm (gezielt über lesezeichenHinzufuegen); ausgeblendet ohne
//   geeignete Norm oder wenn sie bereits Lesezeichen ist.
// - Entfernen gezielt und idempotent (lesezeichenEntfernen); beides lässt das
//   Overlay offen, Fehler erscheinen als Banner.
// - Papierkorb im Kopf: Sammellöschung nach nativer Bestätigung, bei leerer
//   Liste deaktiviert.
// - Auswahl beauftragt die Zielnavigation (auch gesetzesübergreifend).

import { Trash } from '@phosphor-icons/react';
import { useSyncExternalStore, type ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import {
  abonniereSpeicherbareNorm,
  liesSpeicherbareNorm,
} from '@/lib/domain/aktives-element/aktives-element.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Lesezeichen } from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { Sammlungszeile } from './Sammlungszeile';
import { Sammlungsliste } from './Sammlungsliste';
import {
  gruppiereLesezeichen,
  istLesezeichen,
  lesezeichenEntfernen,
  lesezeichenHinzufuegen,
} from '@/hooks/lesezeichen/lesezeichenAktionen';

const LEERHINWEIS = 'Merken Sie sich Normen aus verschiedenen Gesetzen.';

interface LesezeichenOverlayProps {
  lesezeichen: Lesezeichen[];
  geladen: boolean;
  /** Gewähltes Lesezeichen für die Zielnavigation. */
  onLesezeichenGewaehlt: (eintrag: Lesezeichen) => void;
  /** Sammellöschung (mit Bestätigung). */
  onAlleLoeschen: () => void;
}

export function LesezeichenOverlay({
  lesezeichen,
  geladen,
  onLesezeichenGewaehlt,
  onAlleLoeschen,
}: LesezeichenOverlayProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const abstandRollen = useAbstandRollen();
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  const norm = useSyncExternalStore(
    abonniereSpeicherbareNorm,
    liesSpeicherbareNorm,
    liesSpeicherbareNorm,
  );
  const hinzufuegbar = geladen && norm !== null && !istLesezeichen(lesezeichen, norm);
  const aussen = overlayAussenPadding(uiFaktor, plattformart);
  const leer = lesezeichen.length === 0;

  const zeilen: ReactElement[] = gruppiereLesezeichen(lesezeichen).flatMap((gruppe, g) =>
    gruppe.eintraege.map((eintrag, i) => (
      <Sammlungszeile
        key={`${gesetzesreferenzSchluessel(eintrag.gesetz)}-${eintrag.bezeichnung}`}
        text={eintrag.bezeichnung}
        gruppentitel={i === 0 ? gruppe.titel : null}
        trennlinie={g > 0 && i === 0}
        aktiv={istLesezeichen([eintrag], norm)}
        onAuswahl={() => onLesezeichenGewaehlt(eintrag)}
        onEntfernen={() => lesezeichenEntfernen(eintrag)}
        entfernenBeschriftung={`${eintrag.bezeichnung} ${gruppe.titel} entfernen`}
      />
    )),
  );

  const papierkorb = (
    <Bedienknopf
      onClick={onAlleLoeschen}
      disabled={leer}
      beschriftung="Alle Lesezeichen löschen"
      stil={buttonRollen.iconButton(leer)}
    >
      <Trash size={iconGroessen.iconButton} weight="regular" />
    </Bedienknopf>
  );

  return (
    <MobileOverlayRahmen titel="Lesezeichen" kopfAktionen={papierkorb}>
      {hinzufuegbar ? (
        <div style={{ flexShrink: 0, padding: `${abstandRollen.standard}px ${aussen}px` }}>
          <Bedienknopf
            onClick={() =>
              void lesezeichenHinzufuegen({ gesetz: norm.gesetz, bezeichnung: norm.bezeichnung })
            }
            stil={{ ...buttonRollen.sekundaer(), width: '100%' }}
          >
            <TextAnzeige
              element="span"
              text={`+ ${norm.bezeichnung} ${norm.gesetz.kurztitel} hinzufügen`}
            />
          </Bedienknopf>
        </div>
      ) : (
        <></>
      )}
      <Sammlungsliste
        sammlung="lesezeichen"
        leer={geladen && leer}
        leerhinweis={LEERHINWEIS}
        zeilen={zeilen}
      />
    </MobileOverlayRahmen>
  );
}
