// Echte Hauptansicht und Speicheranschlüsse für Einführungsnachweise.
import { schreibeSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import {
  FavoritSchnellaktion,
  Favoritenleiste,
  Lesezeichenleiste,
  Schnellaktionen,
} from '@/desktop/components/seitenleisten/seitenleisten.index';
import { BannerHost } from '@/desktop/components/hauptfenster/meldungsanzeige/meldungsanzeige.index';
import { useSeitenleistenTastenkuerzel } from '@/hooks/einstellungen/useSeitenleistenTastenkuerzel';
import { useLeistenTauschen } from '@/desktop/hooks/einstellungen/useLeistenTauschen';
import { useSeitenleistenStatus } from '@/desktop/hooks/useSeitenleistenStatus';
import { HauptansichtFixture } from '@/test/hauptfenster/HauptansichtFixture';
import { EinfuehrungsOverlay } from '@/desktop/components/einfuehrung/EinfuehrungsOverlay';
import { useEffect, useState } from 'react';
import { useAppTabs } from '@/desktop/hooks/tabs/useAppTabs';
import { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import { useLesezeichenUndFavoriten } from '@/desktop/hooks/useLesezeichenUndFavoriten';
import { useTastenkuerzel } from '@/desktop/hooks/eingabe/useTastenkuerzel';
import { menueUndTastenAktionenFuerTest } from '@/test/plattform/menueUndTastenAktionenFuerTest';
import { useEinfuehrungsAblauf } from '@/desktop/hooks/einfuehrung/useEinfuehrungsAblauf';
import { OverlayHostMitSucheingabe } from '@/test/hauptfenster/OverlayHostMitSucheingabe';
import { Gesetzestextansicht } from '@/components/gesetzestextansicht/gesetzestextansicht.index';
import { appOverlayHostFixture } from '@/test/hauptfenster/appOverlayHostFixture';
import { gesetzOeffnenFixture } from '@/test/hauptfenster/gesetzOeffnenFixture';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { AktivesOverlay } from '@/lib/domain/app/appTypes';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { einzelzugriffFuerTest } from '@/test/tabs/einzelzugriffFuerTest';
export function EinfuehrungBedienungProbe({
  gesetz,
  nachfuehrungTest,
  hauptansichtTest,
  onStand,
  onAnsicht,
}: {
  gesetz: GesetzDarstellung;
  nachfuehrungTest: boolean;
  hauptansichtTest: boolean;
  onStand: (
    tabs: ReturnType<typeof useAppTabs>,
    einfuehrung: ReturnType<typeof useEinfuehrungsAblauf>,
  ) => void;
  onAnsicht: (id: string | undefined, anzahl: number) => void;
}) {
  const { seitenleistenTastenkuerzel } = useSeitenleistenTastenkuerzel();
  const tabsteuerung = useAppTabs();
  const { leistenTauschen } = useLeistenTauschen();
  const [overlay, aendereOverlay] = useState<AktivesOverlay | null>(null);
  const navigation = useGesetzOeffnen({
    ...gesetzOeffnenFixture(tabsteuerung, [gesetz]),

    ladeGesetz: einzelzugriffFuerTest(async () => ({
      liste: [gesetz],
      befunde: [],
      ordnerLesbar: true,
    })),
  });
  const speicher = useLesezeichenUndFavoriten(tabsteuerung);
  const {
    favoritenStatus,
    setFavoritenStatus,
    klappstufenStatus,
    klappstufenStatusRef,
    setKlappstufenStatus,
  } = useSeitenleistenStatus(true);
  const ablauf = useEinfuehrungsAblauf({
    ...tabsteuerung,
    aktivesOverlay: overlay,
    // Die Probe öffnet die Suche nur in Norm öffnen.
    suchziel: overlay === 'suche' ? { modus: 'normmodus' } : null,
    favoritenStatus,
    klappstufenStatus,
    klappstufenStatusRef,
    handleFavoritSpeichern: speicher.handleFavoritSpeichern,
    handleLesezeichenSpeichern: speicher.handleLesezeichenSpeichern,
    leistenTauschen,
    minimalistischerModus: false,
  });
  useTastenkuerzel({
    ...menueUndTastenAktionenFuerTest(),
    tabsRef: tabsteuerung.tabsRef,
    aktiverTabIdRef: tabsteuerung.aktiverTabIdRef,
    gesetzeskurzbefehle: {},
    gesetze: [],
    elementOeffnen: navigation.elementOeffnen,
    gesetzesreferenzOeffnen: navigation.gesetzesreferenzOeffnen,
    setAktiverTabId: tabsteuerung.setAktiverTabId,
    lesezeichenEintraege: [],
    handleLesezeichenOeffnen: () => {},
    verlaufSchrittUndOeffnen: () => {},
    handleZuklappen: ablauf.zuklappenMitEinfuehrung,
    handleAufklappen: ablauf.aufklappenMitEinfuehrung,
    einfuehrungAktiv: ablauf.einfuehrungAktiv,
    einfuehrungTeilaktion: ablauf.einfuehrungTeilaktion,
  });
  const tab = tabsteuerung.tabs.find((t) => t.id === tabsteuerung.aktiverTabId);
  useEffect(() => {
    onStand(tabsteuerung, ablauf);
  }, [tabsteuerung, ablauf, onStand]);
  return (
    <>
      {hauptansichtTest ? (
        <HauptansichtFixture
          seitenleistenTastenkuerzel={seitenleistenTastenkuerzel}
          tabsteuerung={tabsteuerung}
          navigation={navigation}
          lesezeichen={speicher}
          einfuehrung={ablauf}
          markierungenDeaktiviert={false}
          setFavoritenStatus={setFavoritenStatus}
          status={{
            favoritenStatus,
            setFavoritenStatus,
            klappstufenStatus: {
              ...klappstufenStatus,
              zuklappen: ablauf.zuklappenMitEinfuehrung,
              aufklappen: ablauf.aufklappenMitEinfuehrung,
            },
            setKlappstufenStatus,
          }}
          onSucheUmschalten={() => aendereOverlay('suche')}
          verlaufSchrittUndOeffnen={() => {}}
          verlaufAktivierung={() => {}}
          verlaufBedienung={() => {}}
        />
      ) : (
        <>
          <Lesezeichenleiste
            eintraege={[]}
            onKlick={() => {}}
            seitenleistenTastenkuerzel={false}
            seite="links"
            schnellaktionenAnzahl={5}
            schnellaktionen={
              <Schnellaktionen
                gesetzOffen={true}
                favoritenleisteSichtbar={false}
                onFavoritKlick={ablauf.favoritSpeichernMitEinfuehrung}
                lesezeichen={[]}
                onLesezeichenKlick={ablauf.lesezeichenSpeichernMitEinfuehrung}
                kannZuklappen={klappstufenStatus.kannZuklappen}
                kannAufklappen={klappstufenStatus.kannAufklappen}
                onZuklappenKlick={ablauf.zuklappenMitEinfuehrung}
                onAufklappenKlick={ablauf.aufklappenMitEinfuehrung}
                onSucheKlick={() => aendereOverlay('suche')}
                einfuehrungErlaubt={ablauf.einfuehrungErlaubtFuerUI}
              />
            }
          />
          <Favoritenleiste
            gesetz={gesetz}
            eintraege={favoritenStatus.favoritenEintraege}
            onKlick={favoritenStatus.favoritAufrufen}
            seite="rechts"
            schnellaktionenAnzahl={1}
            schnellaktionen={
              <FavoritSchnellaktion
                onFavoritKlick={ablauf.favoritSpeichernMitEinfuehrung}
                einfuehrungFavoritErlaubt={ablauf.einfuehrungFavoritErlaubtFuerGesetzestextansicht}
                einfuehrungAktiv={ablauf.einfuehrungAktiv}
              />
            }
          />
          <Gesetzestextansicht
            onSpeicherbareNormAendern={schreibeSpeicherbareNorm}
            key={String(nachfuehrungTest)}
            gesetz={gesetz}
            initialAktivesElementId="p"
            initialNorm={nachfuehrungTest ? undefined : tab?.initialNorm}
            markierungenDeaktiviert
            favoritenVersion={speicher.favoritenVersion}
            einfuehrungSperren={ablauf.einfuehrungSperrenFuerGesetzestextansicht}
            onKlappstufenStatusAendern={setKlappstufenStatus}
            onFavoritenStatusAendern={setFavoritenStatus}
            onEinklappZustandChange={(u, n, id) => {
              onAnsicht(id ?? undefined, u.size + n.size);
              if (hauptansichtTest) ablauf.meldeEinklappAenderung(u.size + n.size);
              if (tabsteuerung.aktiverTabId)
                tabsteuerung.einklappZustandRef.current[
                  tabsteuerung.aktiverTabId + '-' + gesetzesreferenzSchluessel(gesetz)
                ] = { ueberschriften: u, normen: n, aktivesElementId: id };
            }}
          />
        </>
      )}
      {hauptansichtTest && ablauf.einfuehrungAktiv && (
        <EinfuehrungsOverlay
          teilaktion={ablauf.einfuehrungTeilaktion}
          fertig={ablauf.einfuehrungFertig}
          istAktuellFavorit={favoritenStatus.istAktuellFavorit}
          onUeberspringen={ablauf.einfuehrungBeenden}
          onFertig={ablauf.einfuehrungBeenden}
        />
      )}
      <BannerHost />
      <OverlayHostMitSucheingabe
        einfuehrungTeilaktion={ablauf.einfuehrungTeilaktionFuerSuche}
        onKeineVerbindung={ablauf.onKeineVerbindung}
        {...appOverlayHostFixture({
          aktivesOverlay: overlay,
          gesetze: [gesetz],
          aktiverTab: tab ?? null,
          onSchliessen: () => aendereOverlay(null),
          onOeffnenNavigation: ablauf.onOeffnenNavigation,
          gesetzesreferenzOeffnen: navigation.gesetzesreferenzOeffnen,
        })}
      />
    </>
  );
}
