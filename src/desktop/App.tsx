// App.tsx
// Verbindet Hauptansicht, Tabs, Overlays und Fensteraktionen.
import { useImportindizesBereithalten } from '@/desktop/hooks/useImportindizesBereithalten';
import { useFensterVorladen } from '@/desktop/hooks/useFensterVorladen';
import { setzeAktiv } from '@/desktop/lib/plattform/menu/menu.index';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { geschlosseneTabsMenuStatusSynchronisieren } from '@/desktop/lib/persistenz/fenster/fenster.index';
import { useCallback, useEffect, useRef } from 'react';
import { useZuletztAngezeigt } from '@/hooks/useZuletztAngezeigt';
import { AppOverlayHost } from '@/desktop/components/hauptfenster/OverlayHost';
import { BannerHost } from '@/desktop/components/hauptfenster/meldungsanzeige/meldungsanzeige.index';
import { useAktivesOverlay } from '@/desktop/hooks/fenster/useAktivesOverlay';
import { Hauptansicht } from '@/desktop/components/hauptfenster/Hauptansicht';
import { useHauptfensterDarstellung } from '@/desktop/hooks/useHauptfensterDarstellung';
import { useAppTabs } from '@/desktop/hooks/tabs/useAppTabs';
import { useFensterRestore } from '@/desktop/hooks/fenster/useFensterRestore';
import { useAppEingabe } from '@/desktop/hooks/eingabe/useAppEingabe';
import { useGesetzesschriftAktionen } from '@/desktop/hooks/eingabe/useGesetzesschriftAktionen';

import { empfangeHauptfensterHinweise } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import { zeigeAktionsMeldungsBanner } from '@/lib/banner/banner.index';
import { useOeffnenLinkNavigation } from '@/hooks/useOeffnenLinkNavigation';
import { useInterneNavigation } from '@/desktop/hooks/fenster/useInterneNavigation';
import { useTiefenLinks } from '@/desktop/hooks/useTiefenLinks.ts';
import { useLesezeichenUndFavoriten } from '@/desktop/hooks/useLesezeichenUndFavoriten.ts';
import { useMarkierungen } from '@/desktop/hooks/markierungen/useMarkierungen';
import { useTextauswahl } from '@/desktop/hooks/useTextauswahl';
import {
  meldeGesetzOffenStatus,
  registriereMenuZustandAnfrageListener,
} from '@/desktop/lib/plattform/menu/menu.index';
import { useVerweismarkierungUndKommentarHilfsfenster } from '@/desktop/hooks/markierungen/useVerweismarkierungUndKommentarHilfsfenster';
import { useFensterUebertragung } from '@/desktop/hooks/fenster/useFensterUebertragung';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { useGesetzAktualisierungMenue } from '@/desktop/hooks/eingabe/useGesetzAktualisierungMenue';
import { useHintergrundAktualisierung } from '@/hooks/useHintergrundAktualisierung.ts';
import { useAppUpdate } from '@/desktop/hooks/useAppUpdate';
import { useGesetzVerwaltung } from '@/desktop/hooks/tabs/useGesetzVerwaltung';
import { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import { useSeitenleistenStatus } from '@/desktop/hooks/useSeitenleistenStatus';
import { useAppAktionen } from '@/desktop/hooks/useAppAktionen.ts';
import { useDateiImportAktionen } from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';
import { useEinfuehrungsAblauf } from '@/desktop/hooks/einfuehrung/useEinfuehrungsAblauf';
import { useFensterstartInitialisierung } from '@/desktop/hooks/useFensterstartInitialisierung.ts';
import { EinfuehrungsOverlay } from '@/desktop/components/einfuehrung/EinfuehrungsOverlay.tsx';
import { LinuxTitelleistenAbfrage } from '@/desktop/components/hauptfenster/fensterstart/fensterstart.index';

export default function App() {
  useEffect(() => {
    // Alle Meldungen einer Hilfsfensteraktion ergeben ein Vorgangsergebnis.
    const empfang = empfangeHauptfensterHinweise((hinweis) => {
      zeigeAktionsMeldungsBanner(
        hinweis.meldungen?.length ? hinweis.meldungen : [{ text: hinweis.text, typ: hinweis.typ }],
      );
    });
    void empfang.bereit.catch((fehler) => {
      console.error('Hauptfenster-Hinweisempfang konnte nicht angemeldet werden:', fehler);
    });
    return empfang.abmelden;
  }, []);

  const {
    holeTabGesetz,
    uebernehmeTabGesetz,
    tabs,
    setTabs,
    aktiverTabId,
    setAktiverTabId,
    tabTitel,
    setTabTitel,
    tabsRef,
    aktiverTabIdRef,
    scrollPositionenRef,
    einklappZustandRef,
    verlaufLesen,
    verlaufPfeile,
    verlaufSetzen,
    ladeGesetz,
    vorladen,
    gesetzOeffnen,
    holeGeladenes,
    holeDatenstand,
    erstelleLeerenTab,
    tabSchliessen,
    gesetzeTabsSchliessen,
    sprung,
    verlaufHinzufuegen,
    verlaufAktivierung,
    verlaufBedienung,
    verlaufNavigieren,
    gesetzInfoInTabsPatchen,
    tabFuerUebertragungKopieren,
    tabUebertragungAbschliessen,
    tabAusUebertragungUebernehmen,
  } = useAppTabs();

  const {
    aktivesOverlay,
    leseAktivesOverlay,
    setAktivesOverlay,
    beimVerlassenAnmelden,
    sucheAufrufen,
    belegeSucheVor,
    oeffnenOverlayInitial,
    suchtext,
    setSuchtext,
  } = useAktivesOverlay();
  const uebersichtExportAktionRef = useRef<(() => void) | null>(null);
  const uebersichtExportAktionAnmelden = useCallback((aktion: (() => void) | null) => {
    uebersichtExportAktionRef.current = aktion;
  }, []);
  const importindexVorbereitungRef = useRef<Promise<void> | null>(null);

  const {
    markierungenDeaktiviertRef,
    minimalistischerModus,
    istLinux,
    linuxTitelleistenPraeferenz,
    linuxTitelleistenPraeferenzAendern,
    leistenTauschen,
    ...darstellung
  } = useHauptfensterDarstellung();
  const { textDarstellung } = darstellung;

  const fensterRestore = useFensterRestore(
    tabs,
    aktiverTabId,
    tabsRef,
    aktiverTabIdRef,
    verlaufLesen,
    verlaufSetzen,
    uebernehmeTabGesetz,
  );

  const {
    handleFavoritSpeichern,
    handleLesezeichenSpeichern,
    handleAlleLesezeichenEntfernen,
    ...lesezeichenSteuerung
  } = useLesezeichenUndFavoriten({ holeTabGesetz, tabsRef, aktiverTabIdRef, einklappZustandRef });

  const { handleMarkierungRueckgaengig, handleMarkierungWiederholen, ...markierungen } =
    useMarkierungen({ holeTabGesetz, tabsRef, aktiverTabIdRef, markierungenDeaktiviertRef });
  const { handleUnterstreichen, handleHervorheben } = markierungen;
  const hilfsfenster = useVerweismarkierungUndKommentarHilfsfenster({
    ladeGesetz,
    holeTabGesetz,
    tabsRef,
    aktiverTabIdRef,
    einklappZustandRef,
    markierungenDeaktiviertRef,
  });
  const { handleVerweismarkierungAnfrage, handleKommentarAnfrage } = hilfsfenster;

  const fensterUebertragung = useFensterUebertragung({
    fensterSchliessen: fensterRestore.fensterSchliessen,
    tabFuerUebertragungKopieren,
    tabUebertragungAbschliessen,
    tabAusUebertragungUebernehmen,
  });

  const {
    entwerte,
    entwerteGesetz,
    zielwahlStand,
    elementOeffnen,
    handleVerweisKlick,
    handleLesezeichenOeffnen,
    gesetzesreferenzOeffnen,
    tabWiederherstellen,
  } = useGesetzOeffnen({
    holeTabGesetz,
    ladeGesetz,
    gesetzOeffnen,
    erstelleLeerenTab,
    tabs,
    tabsRef,
    aktiverTabIdRef,
    sprung,
    verlaufHinzufuegen,
    verlaufSetzen,
  });

  const {
    gesetzeskurzbefehle,
    ladeGesetzeNachDateiImport,
    gleicheGesetzeAb,
    handleLoeschen,
    handleExportieren,
    handleGesetzeskurzbefehleGeaendert,
  } = useGesetzVerwaltung({
    gesetzeTabsSchliessen: (referenzen) => {
      entwerteGesetz(referenzen);
      gesetzeTabsSchliessen(referenzen);
    },
  });

  const {
    gesetzInfoAktualisieren,
    handleExportOeffnen,
    tabOderFensterSchliessen,
    fensterSchliessen,
    tabWiederherstellenAktuell,
    verlaufSchrittUndOeffnen,
  } = useAppAktionen({
    uebersichtExportAktionRef,
    tabsRef,
    aktiverTabIdRef,
    tabSchliessen,
    tabWiederherstellen,
    fensterSchliessen: fensterRestore.fensterSchliessen,
    verlaufNavigieren,
    gesetzesreferenzOeffnen,
    gesetzInfoInTabsPatchen,
    setAktivesOverlay,
  });

  const { handleDateiImportStart, handleDateiImportSchliessen, handleDateiImportAnfrage } =
    useDateiImportAktionen(leseAktivesOverlay, setAktivesOverlay);

  const tiefenLinks = useTiefenLinks({
    gesetzesreferenzOeffnen,
    entwerte,
    oeffnenLinkEmpfangen: (auftrag, beimAppStart) =>
      rufeBefehl('oeffnen_link_navigation_senden', { auftrag, beimAppStart }),
  });
  const oeffnenLinkAusfuehren = useOeffnenLinkNavigation({
    importindexVorbereitungRef,
    zeigeSuchfehler: (zustand) => {
      belegeSucheVor(zustand);
      setAktivesOverlay('oeffnen');
    },
  });

  const { startAbgeschlossen, startaufgabenBereit } = useFensterstartInitialisierung({
    importindexVorbereitungRef,
    ladeGesetz,
    tabAusUebertragungUebernehmen,
    tabWiederherstellen,
    setTabs,
    setAktiverTabId,
    fensterRestore,
    tiefenLinks,
  });
  // Gespeicherte Gesetzesliste schon nach dem Anzeigen des Fensters, nicht erst
  // nach dem Laden aller Starttabs; der Abgleich aktualisiert sie danach.
  const suchverzeichnis = useSuchverzeichnis(startaufgabenBereit || fensterRestore.fensterSichtbar);
  const { eintraege, wirdVorbereitet } = suchverzeichnis;
  const importindizesBereit = useImportindizesBereithalten(
    startAbgeschlossen,
    importindexVorbereitungRef,
  );
  useFensterVorladen(startAbgeschlossen, importindizesBereit, vorladen);
  useEffect(() => {
    setzeAktiv('gesetze-aktualisieren', eintraege.length > 0);
  }, [eintraege]);
  const suchverzeichniseintraege = eintraege.filter((eintrag) => eintrag.status === 'in-ordnung');

  useInterneNavigation({
    gesetzesreferenzOeffnen,
    oeffnenLinkAusfuehren,
    startAbgeschlossen,
    zielwahlStand,
    tabsRef,
    aktiverTabIdRef,
    elementOeffnen,
  });

  // Einführung und Eingabeaktionen benötigen den aktiven Tab samt Klappzustand.
  const aktiverTab = tabs.find((t) => t.id === aktiverTabId) ?? null;
  const aktivesGesetz = holeTabGesetz(aktiverTab);
  const rufeSucheAuf: Parameters<typeof useAppEingabe>[0]['sucheAufrufen'] = (ziel, umschalten) =>
    sucheAufrufen(ziel, !!aktivesGesetz, umschalten);
  useZuletztAngezeigt(aktivesGesetz ?? null);
  // Meldet den offenen Gesetzestext über die fokusfeste Menüzustand-Synchronisierung.
  useEffect(() => {
    meldeGesetzOffenStatus(!!aktivesGesetz);
  }, [aktivesGesetz]);

  useTextauswahl();

  // Beantwortet Menüanfragen beim Fensterfokus mit dem aktuellen Stapelstatus.
  useEffect(
    () => registriereMenuZustandAnfrageListener(geschlosseneTabsMenuStatusSynchronisieren),
    [],
  );

  const gesetzOffen = !!aktivesGesetz;
  const seitenleistenStatus = useSeitenleistenStatus(gesetzOffen);
  const { favoritenStatus, klappstufenStatus } = seitenleistenStatus;

  const einfuehrung = useEinfuehrungsAblauf({
    holeTabGesetz,
    tabsRef,
    aktiverTabIdRef,
    einklappZustandRef,
    favoritenStatus,
    klappstufenStatus,
    klappstufenStatusRef: seitenleistenStatus.klappstufenStatusRef,
    aktivesOverlay,
    handleFavoritSpeichern,
    handleLesezeichenSpeichern,
    minimalistischerModus,
    leistenTauschen,
  });
  const {
    einfuehrungTeilaktionFuerSuche,
    onKeineVerbindung,
    keineVerbindung,
    einfuehrungAktiv,
    einfuehrungTeilaktion,
    einfuehrungFertig,
    einfuehrungAppName,
    einfuehrungBeenden,
    einfuehrungNeuStarten,
    favoritSpeichernMitEinfuehrung,
    lesezeichenSpeichernMitEinfuehrung,
    onOeffnenNavigation,
    minimalistischerModusEffektiv,
  } = einfuehrung;

  const { aktualisierungssteuerung, geoeffnetesGesetzAktualisieren } = useGesetzAktualisierungMenue(
    {
      aktivesGesetz,
      leseAktivesGesetz: () =>
        holeTabGesetz(tabsRef.current.find(({ id }) => id === aktiverTabIdRef.current) ?? null),
      gesetze: suchverzeichniseintraege,
      einfuehrungAktiv,
      beimVerlassenAnmelden,
      istAnsichtSichtbar: () =>
        document.visibilityState === 'visible' &&
        leseAktivesOverlay() === 'aktualisieren' &&
        !einfuehrungAktiv &&
        !(istLinux && linuxTitelleistenPraeferenz === null),
      onInfoAktualisiert: gesetzInfoAktualisieren,
    },
  );

  const gesetzaktualisierungErsterDurchlaufBeendet = useHintergrundAktualisierung({
    gesetze: suchverzeichniseintraege,
    startAbgeschlossen,
    bestandAbgeglichen: !wirdVorbereitet,
    steuerung: aktualisierungssteuerung,
  });
  useAppUpdate({
    startAbgeschlossen,
    gesetzaktualisierungBeendet: gesetzaktualisierungErsterDurchlaufBeendet,
  });

  useAppEingabe({
    ...useGesetzesschriftAktionen(),
    geoeffnetesGesetzAktualisieren,
    seitenleistenTastenkuerzel: darstellung.seitenleistenTastenkuerzel,
    tabsRef,
    aktiverTabIdRef,
    gesetzeskurzbefehle,
    gesetze: suchverzeichniseintraege,
    gesetzesreferenzOeffnen,
    elementOeffnen,
    erstelleLeerenTab,
    setAktiverTabId,
    setAktivesOverlay,
    setOeffnenOverlayInitial: belegeSucheVor,
    sucheAufrufen: rufeSucheAuf,
    tabOderFensterSchliessen,
    fensterSchliessen,
    handleExportOeffnen,
    handleFavoritSpeichern: favoritSpeichernMitEinfuehrung,
    handleLesezeichenSpeichern: lesezeichenSpeichernMitEinfuehrung,
    handleAlleLesezeichenEntfernen,
    handleUnterstreichen,
    handleHervorheben,
    handleVerweismarkierungAnfrage,
    handleKommentarAnfrage,
    handleMarkierungRueckgaengig,
    handleMarkierungWiederholen,
    lesezeichenEintraege: lesezeichenSteuerung.lesezeichen,
    handleLesezeichenOeffnen,
    verlaufSchrittUndOeffnen,
    tabWiederherstellen: tabWiederherstellenAktuell,
    handleDateiImportAnfrage,
    handleZuklappen: einfuehrung.zuklappenMitEinfuehrung,
    handleAufklappen: einfuehrung.aufklappenMitEinfuehrung,
    einfuehrungAktiv,
    einfuehrungTeilaktion,
    einfuehrungNeuStarten,
  });

  return (
    <UiGroesseProvider>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          width: '100vw',
          background: 'var(--bg-haupt)',
          color: 'var(--text-primaer)',
          fontFamily: 'var(--schrift)',
          overflow: 'hidden',
        }}
      >
        <Hauptansicht
          tabsteuerung={{
            holeTabGesetz,
            holeGeladenes,
            holeDatenstand,
            tabs,
            aktiverTabId,
            tabTitel,
            setAktiverTabId,
            tabSchliessen,
            setTabs,
            erstelleLeerenTab,
            scrollPositionenRef,
            einklappZustandRef,
            verlaufPfeile,
            setTabTitel,
          }}
          fensterUebertragung={fensterUebertragung}
          lesezeichenSteuerung={lesezeichenSteuerung}
          einfuehrung={einfuehrung}
          markierungen={markierungen}
          hilfsfenster={hilfsfenster}
          navigation={{ handleVerweisKlick, handleLesezeichenOeffnen }}
          darstellung={darstellung}
          status={{
            favoritenStatus,
            klappstufenStatus: {
              ...klappstufenStatus,
              zuklappen: einfuehrung.zuklappenMitEinfuehrung,
              aufklappen: einfuehrung.aufklappenMitEinfuehrung,
            },
            setFavoritenStatus: seitenleistenStatus.setFavoritenStatus,
            setKlappstufenStatus: seitenleistenStatus.setKlappstufenStatus,
          }}
          verlaufSchrittUndOeffnen={verlaufSchrittUndOeffnen}
          verlaufAktivierung={verlaufAktivierung}
          verlaufBedienung={verlaufBedienung}
          onUebersichtOeffnen={() => setAktivesOverlay('uebersicht')}
          onOeffnenOverlayUmschalten={() => rufeSucheAuf('oeffnen', true)}
        />

        <AppOverlayHost
          einklappZustandRef={einklappZustandRef}
          einfuehrungTeilaktion={einfuehrungTeilaktionFuerSuche}
          onKeineVerbindung={onKeineVerbindung}
          textDarstellung={textDarstellung}
          aktivesOverlay={aktivesOverlay}
          onSchliessen={() => setAktivesOverlay(null)}
          ladeGesetz={ladeGesetz}
          suchverzeichnis={suchverzeichnis}
          aktiverTab={aktiverTab}
          aktivesGesetz={aktivesGesetz}
          gesetzeskurzbefehle={gesetzeskurzbefehle}
          oeffnenOverlayInitial={oeffnenOverlayInitial}
          sucheingabe={{ suchtext, setSuchtext }}
          verlaufNavigieren={verlaufNavigieren}
          verlauf={aktiverTab ? verlaufLesen(aktiverTab.id) : undefined}
          gesetzesreferenzOeffnen={gesetzesreferenzOeffnen}
          minimalistischerModus={minimalistischerModusEffektiv}
          onSuchmodusWechseln={rufeSucheAuf}
          onOeffnenNavigation={onOeffnenNavigation}
          onLoeschen={handleLoeschen}
          onExportieren={handleExportieren}
          onUebersichtExportAktionAnmelden={uebersichtExportAktionAnmelden}
          onDateienAbgelegt={handleDateiImportStart}
          onGesetzeskurzbefehleGeaendert={handleGesetzeskurzbefehleGeaendert}
          onNeuLadenNachImport={gleicheGesetzeAb}
          onNeuLadenNachDateiImport={ladeGesetzeNachDateiImport}
          aktualisierungssteuerung={aktualisierungssteuerung}
          onDateiImportSchliessen={handleDateiImportSchliessen}
        />

        {istLinux && linuxTitelleistenPraeferenz === null ? (
          <LinuxTitelleistenAbfrage onAuswahl={linuxTitelleistenPraeferenzAendern} />
        ) : null}

        {einfuehrungAktiv ? (
          <EinfuehrungsOverlay
            keineVerbindung={keineVerbindung}
            teilaktion={einfuehrungTeilaktion}
            fertig={einfuehrungFertig}
            appName={einfuehrungAppName}
            istAktuellFavorit={favoritenStatus.istAktuellFavorit}
            onUeberspringen={einfuehrungBeenden}
            onFertig={einfuehrungBeenden}
          />
        ) : null}

        <BannerHost />
      </div>
    </UiGroesseProvider>
  );
}
