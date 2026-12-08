// AusgewaehlteGesetzeOverlay.tsx
//
// Teiloverlay „Ausgewählte Gesetze“ (Plan Mobile 1, Phase 5): bewusst
// gespeicherte Gesetzesreferenzen aus dem gemeinsamen Bestand (von MobileApp
// übergeben), alphabetisch nach Kurztitel, bei gleichem Kurztitel mit
// Normgeber unterschieden. Das angezeigte Gesetz ist mit der Akzentfarbe
// hervorgehoben.
//
// - Fester Hinzufügen-Button für das angezeigte Gesetz (gezielt,
//   ausgeblendet, wenn bereits gespeichert); Entfernen gezielt und idempotent
//   per Wischen bzw. zugänglicher Aktion. Beides lässt das Overlay offen.
// - Zeilentap beauftragt die Zielnavigation (Startelementregeln).
// - Stern rechts nur bei vorhandener Favoritendatei des Gesetzes: Beim Öffnen
//   der Sammlung und nach jeder Favoritenänderung genau eine
//   Verzeichnisauflistung (flüchtige Menge dieser Sammlung, kein Cache).
//   Erst das Antippen lädt das gewählte Gesetz (falls nicht angezeigt) und
//   dessen Favoriten.
// - Unteransicht „Favoriten – BGB“ im selben Teiloverlay (kein zweites
//   Overlay): interne Zurück-Aktion für Zurück-Pfeil und System-Zurück;
//   Schließen (Kreuz, Außentippen, Abwärtswischen, Esc) schließt das gesamte
//   Overlay. Bei Rückkehr bleibt die Listenposition erhalten, der Fokus kehrt
//   zum Stern zurück.
//
// Unteransicht, Ladezustand des Sterns und Favoritendatei-Menge sind
// flüchtige Anzeigezustände dieser Sammlung.

import { zeigeBanner } from '@/lib/banner/banner.index';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';
import { bereiteZielmeldungenVor } from '@/mobile/zielnavigation/zielmeldungen';
import { Star } from '@phosphor-icons/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
  referenzVon,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  entferneAusgewaehltesGesetz,
  hinzufuegenAusgewaehltesGesetz,
} from '@/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher';
import { ladeGesetzeMitFavoritendatei } from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { FavoritenInhalt } from './FavoritenOverlay';
import { Sammlungszeile } from './Sammlungszeile';
import { Sammlungsliste } from './Sammlungsliste';
import { meldeNutzerdatenSpeicherfehler } from '@/hooks/aktiveNormSpeichern';
import { unterscheidbarerKurztitel } from '@/lib/domain/gesetz/unterscheidbarerKurztitel';

const LEERHINWEIS = 'Speichern Sie Gesetze für den schnellen Zugriff.';

interface AusgewaehlteGesetzeOverlayProps {
  gesetze: Gesetzesreferenz[];
  geladen: boolean;
  /** In der Textansicht angezeigtes Gesetz. */
  angezeigt: GesetzDarstellung;
  favoritenVersion: number;
  /** Lädt ein fremdes Gesetz für die Favoritenauflösung. */
  ladeGesetz: GesetzLader;
  onGesetzGewaehlt: (gesetz: Gesetzesreferenz) => void;
  onNormGewaehlt: (gesetz: Gesetzesreferenz, xmlId: string) => void;
}

/** Schlüssel der Gesetze mit Favoritendatei; null bis zur ersten Auflistung. */
function useFavoritendateiMenge(favoritenVersion: number): ReadonlySet<string> | null {
  const [menge, setMenge] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let abgebrochen = false;
    ladeGesetzeMitFavoritendatei()
      .then((gesetze) => {
        if (!abgebrochen) setMenge(new Set(gesetze.map(gesetzesreferenzSchluessel)));
      })
      .catch((fehler: unknown) => {
        console.error('Favoritenverzeichnis konnte nicht gelesen werden:', fehler);
        if (!abgebrochen) setMenge(new Set());
      });
    return () => {
      abgebrochen = true;
    };
  }, [favoritenVersion]);
  return menge;
}

export function AusgewaehlteGesetzeOverlay({
  gesetze,
  geladen,
  angezeigt,
  favoritenVersion,
  ladeGesetz,
  onGesetzGewaehlt,
  onNormGewaehlt,
}: AusgewaehlteGesetzeOverlayProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const abstandRollen = useAbstandRollen();
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  const favoritendateien = useFavoritendateiMenge(favoritenVersion);
  // Unteransicht: Favoriten des gewählten (geladenen) Gesetzes.
  const [unteransicht, setUnteransicht] = useState<GesetzDarstellung | null>(null);
  // Laufende Sternaktion; eine neuere Aktion oder die Rückkehr löst sie ab.
  const sternAuftrag = useRef(0);
  const { ebene } = useOverlayEbene();
  useLayoutEffect(
    () => () => {
      sternAuftrag.current++;
    },
    [],
  );
  const listeRef = useRef<HTMLDivElement>(null);
  const listenposition = useRef(0);
  const rueckkehrZu = useRef<string | null>(null);

  // Listenposition und Fokus nach der Rückkehr wiederherstellen.
  useLayoutEffect(() => {
    if (unteransicht || rueckkehrZu.current === null) return;
    if (listeRef.current) listeRef.current.scrollTop = listenposition.current;
    const schluessel = rueckkehrZu.current;
    rueckkehrZu.current = null;
    listeRef.current?.querySelectorAll<HTMLElement>('[data-favoriten-stern]').forEach((stern) => {
      if (stern.dataset.favoritenStern === schluessel) stern.querySelector('button')?.focus();
    });
  }, [unteransicht]);

  if (unteransicht) {
    const titel = unterscheidbarerKurztitel(unteransicht, gesetze);
    return (
      <MobileOverlayRahmen
        titel={`Favoriten – ${titel}`}
        zurueck={() => {
          sternAuftrag.current++;
          rueckkehrZu.current = gesetzesreferenzSchluessel(unteransicht);
          setUnteransicht(null);
          return true;
        }}
      >
        <FavoritenInhalt
          gesetz={unteransicht}
          favoritenVersion={favoritenVersion}
          onNormGewaehlt={(xmlId) => onNormGewaehlt(referenzVon(unteransicht), xmlId)}
        />
      </MobileOverlayRahmen>
    );
  }

  const hinzufuegbar = geladen && !gesetze.some((g) => istGleichesGesetz(g, angezeigt));
  const aussen = overlayAussenPadding(uiFaktor, plattformart);

  async function hinzufuegen() {
    try {
      await hinzufuegenAusgewaehltesGesetz(referenzVon(angezeigt));
    } catch (fehler) {
      meldeNutzerdatenSpeicherfehler(fehler, 'Gesetz konnte nicht gespeichert werden.');
    }
  }

  async function entfernen(gesetz: Gesetzesreferenz): Promise<boolean> {
    try {
      await entferneAusgewaehltesGesetz(gesetz);
      return true;
    } catch (fehler) {
      meldeNutzerdatenSpeicherfehler(fehler, 'Gesetz konnte nicht entfernt werden.');
      return false;
    }
  }

  async function favoritenZeigen(gesetz: Gesetzesreferenz) {
    const auftrag = ++sternAuftrag.current;
    let darstellung = angezeigt;
    if (!istGleichesGesetz(gesetz, angezeigt)) {
      const meldungen: AktionsMeldung[] = [];
      const ergebnis = await ladeGesetz(gesetz, (meldung) => meldungen.push(meldung));
      const aktuell =
        auftrag === sternAuftrag.current && (!ebene || ebene.steuerung.istOffen(ebene.id));
      const zeigeHinweise = bereiteZielmeldungenVor(meldungen);
      if (!aktuell) return;
      if (ergebnis.status !== 'geladen') {
        zeigeBanner({
          art: 'bedienhinweis',
          text:
            ergebnis.status === 'fehlt'
              ? 'Gesetz nicht mehr vorhanden.'
              : 'Das Gesetz konnte nicht verlässlich geladen werden.',
          typ: 'warnung',
        });
        return;
      }
      darstellung = ergebnis.gesetz;
      zeigeHinweise();
    }
    listenposition.current = listeRef.current?.scrollTop ?? 0;
    setUnteransicht(darstellung);
  }

  const zeilen: ReactElement[] = gesetze.map((gesetz) => {
    const schluessel = gesetzesreferenzSchluessel(gesetz);
    const titel = unterscheidbarerKurztitel(gesetz, gesetze);
    return (
      <Sammlungszeile
        key={schluessel}
        text={titel}
        aktiv={istGleichesGesetz(gesetz, angezeigt)}
        onAuswahl={() => {
          sternAuftrag.current++;
          onGesetzGewaehlt(gesetz);
        }}
        onEntfernen={() => entfernen(gesetz)}
        entfernenBeschriftung={`${titel} entfernen`}
        rechteAktion={
          favoritendateien?.has(schluessel) ? (
            <div data-favoriten-stern={schluessel} style={{ flexShrink: 0 }}>
              <Bedienknopf
                onClick={() => void favoritenZeigen(gesetz)}
                beschriftung={`Favoriten – ${titel}`}
                stil={buttonRollen.iconButton(false)}
              >
                <Star size={iconGroessen.iconButton} weight="regular" />
              </Bedienknopf>
            </div>
          ) : undefined
        }
      />
    );
  });

  return (
    <MobileOverlayRahmen titel="Ausgewählte Gesetze">
      {hinzufuegbar ? (
        <div style={{ flexShrink: 0, padding: `${abstandRollen.standard}px ${aussen}px` }}>
          <Bedienknopf
            onClick={() => void hinzufuegen()}
            stil={{ ...buttonRollen.sekundaer(), width: '100%' }}
          >
            <TextAnzeige element="span" text={`+ ${angezeigt.kurztitel} hinzufügen`} />
          </Bedienknopf>
        </div>
      ) : (
        <></>
      )}
      <Sammlungsliste
        sammlung="ausgewaehlte-gesetze"
        leer={geladen && gesetze.length === 0}
        leerhinweis={LEERHINWEIS}
        zeilen={zeilen}
        listeRef={listeRef}
      />
    </MobileOverlayRahmen>
  );
}
