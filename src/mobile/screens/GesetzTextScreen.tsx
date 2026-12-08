// GesetzTextScreen.tsx
//
// Gesetzeskopf, gemeinsame Gesetzestextansicht und mobile Seitenleiste.
// Beim Wechsel des Gesetzes beginnt nur die Textspalte neu. Overlays lassen
// den Text und die Leiste eingehängt. Verweise nutzen die Zielnavigation.

import { verweisOeffnungsziel } from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import {
  abonniereSpeicherbareNorm,
  liesSpeicherbareNorm,
  schreibeSpeicherbareNorm,
} from '@/lib/domain/aktives-element/aktives-element.index';
import type { Lesezeichen } from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { istLesezeichen } from '@/hooks/lesezeichen/lesezeichenAktionen';
import { speichereAktivierung } from '@/lib/persistenz/nutzerdaten/aktivierungSpeicher';
import { useState, useSyncExternalStore, type Ref } from 'react';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  gesetzestextDarstellung,
  type GesetzestextPraeferenzen,
} from '@/lib/stil/gesetzTextDarstellung';
import type { SeitenleistenGroesse } from '@/lib/einstellungen/einstellungen.index';
import {
  Gesetzestextansicht,
  type GesetzestextansichtProps,
} from '@/components/gesetzestextansicht/gesetzestextansicht.index';
import {
  erkenneMobilePfeilbedienung,
  erkenneMobilesMarkierungskuerzel,
} from '@/mobile/tastenkuerzel/mobileTastenkuerzel';
import { eingabeFokussiert } from '@/mobile/tastenkuerzel/useMobileTastenkuerzel';
import { MobileSeitenleiste } from '@/mobile/components/MobileSeitenleiste';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { Info } from '@phosphor-icons/react';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import type { Markierungsaktionen } from '@/hooks/markierungen/aktionskern/aktionskern.index';

interface GesetzTextScreenProps {
  gesetz: GesetzDarstellung;
  textspalteRef?: Ref<HTMLDivElement>;
  /** Die Textansicht ist sichtbar und ohne überdeckendes Overlay. */
  bedienbar?: boolean;
  initialNorm?: string;
  /** Wechselt bei jedem neuen Zielwechsel in dieses Gesetz; die Textansicht
   *  bleibt eingehängt und springt erneut zu initialNorm. */
  zielKennung?: number;
  /** Baut die Textansicht nach einer fachlichen Änderung des Gesetzes neu auf. */
  reloadVersion?: number;
  /** Öffnet „Gesetz oder Norm öffnen“ als Overlay; die Textansicht bleibt eingehängt. */
  onOeffnenAnzeigen: () => void;
  onMenueOeffnen: () => void;
  onGesetzesinformationOeffnen: () => void;
  /** Öffnet das Teiloverlay „Favoriten“. */
  onFavoritenOeffnen: () => void;
  /** Aktualisierungszähler der Favoriten (Favoritenstatus der speicherbaren Norm). */
  favoritenVersion: number;
  /** Öffnet das Teiloverlay „Lesezeichen“. */
  onLesezeichenOeffnen: () => void;
  /** Gemeinsamer Lesezeichenbestand (Lesezeichenstatus der speicherbaren Norm). */
  lesezeichen: Lesezeichen[];
  /** Öffnet das Teiloverlay „Ausgewählte Gesetze“. */
  onAusgewaehlteGesetzeOeffnen: () => void;
  /** Das angezeigte Gesetz ist ein Ausgewähltes Gesetz (gefülltes Icon). */
  istAusgewaehltesGesetz: boolean;
  /** Bestätigte gemeinsame Textpräferenzen; die Randstufen gelten für Mobile. */
  textDarstellung: GesetzestextPraeferenzen;
  seitenleistenGroesse: SeitenleistenGroesse;
  seitenleisteLinks: boolean;
  /** Gemeinsame Einstellung „Markierungen deaktivieren“ (eine Instanz in MobileApp). */
  markierungenDeaktiviert: boolean;
  /** Verweisziel (eigenes oder fremdes Gesetz) für die gemeinsame Zielnavigation. */
  onVerweisZiel: (ziel: Navigationsziel) => void;
  onAktivierung: NonNullable<GesetzestextansichtProps['onAktivierung']>;
  onBedienung: NonNullable<GesetzestextansichtProps['onBedienung']>;
  verlaufPfeile: { kannZurueck: boolean; kannVorwaerts: boolean };
  navigiereImVerlauf: (richtung: 'zurueck' | 'vorwaerts') => void;
  /** Abbruch der aktiven App-Auswahl (Auswahlleiste) für System-Zurück. */
  onAuswahlAbbruchAendern?: GesetzestextansichtProps['onAuswahlAbbruchAendern'];
  /** Gemeinsamer Markierungskern der App (eine Instanz in MobileApp). */
  markierungsaktionen: Markierungsaktionen;
  onMobilerVerweisAnfrage?: GesetzestextansichtProps['onMobilerVerweisAnfrage'];
  onVerweisBearbeiten?: GesetzestextansichtProps['onVerweisBearbeiten'];
  onMobilerKommentarAnfrage?: GesetzestextansichtProps['onMobilerKommentarAnfrage'];
  onKommentarKlick?: GesetzestextansichtProps['onKommentarKlick'];
}

type KlappstufenMeldung = NonNullable<GesetzestextansichtProps['onKlappstufenStatusAendern']>;
type KlappstufenStatus = Parameters<KlappstufenMeldung>[0];

export function GesetzTextScreen({
  gesetz,
  textspalteRef,
  bedienbar = true,
  initialNorm,
  zielKennung,
  reloadVersion = 0,
  onOeffnenAnzeigen,
  onMenueOeffnen,
  onGesetzesinformationOeffnen,
  onFavoritenOeffnen,
  favoritenVersion,
  onLesezeichenOeffnen,
  lesezeichen,
  onAusgewaehlteGesetzeOeffnen,
  istAusgewaehltesGesetz,
  textDarstellung,
  seitenleistenGroesse,
  seitenleisteLinks,
  markierungenDeaktiviert,
  onVerweisZiel,
  onAktivierung,
  onBedienung,
  verlaufPfeile,
  navigiereImVerlauf,
  onAuswahlAbbruchAendern,
  markierungsaktionen,
  onMobilerVerweisAnfrage,
  onVerweisBearbeiten,
  onMobilerKommentarAnfrage,
  onKommentarKlick,
}: GesetzTextScreenProps) {
  const speicherbareNorm = useSyncExternalStore(
    abonniereSpeicherbareNorm,
    liesSpeicherbareNorm,
    liesSpeicherbareNorm,
  );
  const norm =
    speicherbareNorm && istGleichesGesetz(speicherbareNorm.gesetz, gesetz)
      ? speicherbareNorm
      : null;
  const gesetzSchluessel = `${gesetzesreferenzSchluessel(gesetz)}:${reloadVersion}`;
  const [klappstufen, setKlappstufen] = useState<{
    gesetzSchluessel: string;
    status: KlappstufenStatus;
  }>();
  return (
    <div className="mobiler-gesetzestext" data-seitenleiste-links={seitenleisteLinks || undefined}>
      <GesetzTextSpalte
        key={gesetzSchluessel}
        textspalteRef={textspalteRef}
        bedienbar={bedienbar}
        onGesetzesinformationOeffnen={onGesetzesinformationOeffnen}
        onKlappstufenStatusAendern={(status) => setKlappstufen({ gesetzSchluessel, status })}
        gesetz={gesetz}
        initialNorm={initialNorm}
        zielKennung={zielKennung}
        favoritenVersion={favoritenVersion}
        textDarstellung={textDarstellung}
        markierungenDeaktiviert={markierungenDeaktiviert}
        onVerweisZiel={onVerweisZiel}
        onAktivierung={onAktivierung}
        onBedienung={onBedienung}
        onAuswahlAbbruchAendern={onAuswahlAbbruchAendern}
        markierungsaktionen={markierungsaktionen}
        onMobilerVerweisAnfrage={onMobilerVerweisAnfrage}
        onVerweisBearbeiten={onVerweisBearbeiten}
        onMobilerKommentarAnfrage={onMobilerKommentarAnfrage}
        onKommentarKlick={onKommentarKlick}
      />
      <MobileSeitenleiste
        onOeffnenOverlayOeffnen={onOeffnenAnzeigen}
        onMenueOeffnen={onMenueOeffnen}
        onFavoritenOeffnen={onFavoritenOeffnen}
        istFavorit={norm?.istFavorit ?? false}
        klappstufen={
          klappstufen?.gesetzSchluessel === gesetzSchluessel ? klappstufen.status : undefined
        }
        onLesezeichenOeffnen={onLesezeichenOeffnen}
        istLesezeichen={istLesezeichen(lesezeichen, norm)}
        onAusgewaehlteGesetzeOeffnen={onAusgewaehlteGesetzeOeffnen}
        istAusgewaehltesGesetz={istAusgewaehltesGesetz}
        groesse={seitenleistenGroesse}
        verlaufPfeile={verlaufPfeile}
        navigiereImVerlauf={navigiereImVerlauf}
      />
    </div>
  );
}

function GesetzTextSpalte({
  gesetz,
  textspalteRef,
  bedienbar,
  onGesetzesinformationOeffnen,
  onKlappstufenStatusAendern,
  initialNorm,
  zielKennung,
  favoritenVersion,
  textDarstellung,
  markierungenDeaktiviert,
  onVerweisZiel,
  onAktivierung,
  onBedienung,
  onAuswahlAbbruchAendern,
  markierungsaktionen,
  onMobilerVerweisAnfrage,
  onVerweisBearbeiten,
  onMobilerKommentarAnfrage,
  onKommentarKlick,
}: Pick<
  GesetzTextScreenProps,
  | 'onAuswahlAbbruchAendern'
  | 'markierungsaktionen'
  | 'onMobilerVerweisAnfrage'
  | 'onVerweisBearbeiten'
  | 'onMobilerKommentarAnfrage'
  | 'onKommentarKlick'
  | 'gesetz'
  | 'textspalteRef'
  | 'bedienbar'
  | 'onGesetzesinformationOeffnen'
  | 'initialNorm'
  | 'zielKennung'
  | 'favoritenVersion'
  | 'textDarstellung'
  | 'markierungenDeaktiviert'
  | 'onVerweisZiel'
  | 'onAktivierung'
  | 'onBedienung'
> & { onKlappstufenStatusAendern: KlappstufenMeldung }) {
  const abstandRollen = useAbstandRollen();
  const textRollen = useTextRollen();
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  const darstellung = gesetzestextDarstellung(textDarstellung, 'mobile');
  return (
    <div
      ref={textspalteRef}
      style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}
    >
      <Bedienknopf
        onClick={() => {
          if (bedienbar) onGesetzesinformationOeffnen();
        }}
        beschriftung={`${gesetz.kurztitel} – Gesetzesinformation öffnen`}
        stil={{
          ...buttonRollen.textbutton(),
          ...textRollen.abschnittsUeberschrift,
          display: 'flex',
          alignItems: 'center',
          textAlign: 'left',
          gap: abstandRollen.kompakt,
          flexShrink: 0,
          borderRadius: 0,
          borderBottom: '1px solid var(--rahmen)',
        }}
      >
        <TextAnzeige
          text={gesetz.kurztitel}
          style={{
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        />
        <Info aria-hidden size={iconGroessen.standard} style={{ flexShrink: 0 }} />
      </Bedienknopf>

      <div style={{ flex: 1, minHeight: 0 }}>
        <Gesetzestextansicht
          gesetz={gesetz}
          initialNorm={initialNorm}
          initialNormKennung={zielKennung}
          markierungenDeaktiviert={markierungenDeaktiviert}
          // Direkte Aktionen über den gemeinsamen Kern mit dem beim Anzeigen
          // der Leiste erfassten Auswahlkontext.
          onUnterstreichen={(auswahl) =>
            void markierungsaktionen.markieren(gesetz, auswahl, 'unterstreichung')
          }
          onHervorheben={(auswahl) =>
            void markierungsaktionen.markieren(gesetz, auswahl, 'hervorhebung')
          }
          onMarkierungLoeschen={(_ausgangsXmlId, eintrag) =>
            void markierungsaktionen.loeschen(gesetz, eintrag)
          }
          onMobilerVerweisAnfrage={onMobilerVerweisAnfrage}
          onVerweisBearbeiten={onVerweisBearbeiten}
          onMobilerKommentarAnfrage={onMobilerKommentarAnfrage}
          onKommentarKlick={onKommentarKlick}
          auswahlBedienbar={bedienbar}
          onAuswahlAbbruchAendern={onAuswahlAbbruchAendern}
          favoritenVersion={favoritenVersion}
          darstellung={darstellung}
          onEinklappZustandChange={(_ueberschriften, _normen, aktivesElementId) => {
            const el = gesetz.elemente.find((e) => e.data.id === aktivesElementId);
            if (el) speichereAktivierung(gesetz, el);
          }}
          onSpeicherbareNormAendern={schreibeSpeicherbareNorm}
          onKlappstufenStatusAendern={onKlappstufenStatusAendern}
          mobilePfeilbedienung={(ereignis) =>
            bedienbar && !ereignis.defaultPrevented && !ereignis.isComposing
              ? erkenneMobilePfeilbedienung(ereignis)
              : null
          }
          mobileMarkierungskuerzel={(ereignis) =>
            bedienbar && !ereignis.defaultPrevented && !ereignis.isComposing && !eingabeFokussiert()
              ? erkenneMobilesMarkierungskuerzel(ereignis)
              : null
          }
          onVerweisKlick={(ausgangsXmlId, verweisziel) =>
            onVerweisZiel(verweisOeffnungsziel(gesetz, ausgangsXmlId, verweisziel))
          }
          onAktivierung={onAktivierung}
          onBedienung={onBedienung}
        />
      </div>
    </div>
  );
}
