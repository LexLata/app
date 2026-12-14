// Mobile App-Wurzel für Gesetzestext, Öffnen und den Overlay-Stapel.
import { verwendetLexLataTastatur } from './mobileTastaturModus';
import { useGeladeneGesetze } from '@/hooks/gesetz-laden/useGeladeneGesetze';
import { useMobileAktualisierung } from '@/mobile/overlay/useMobileAktualisierung';
import { useMobileMarkierungskonflikte } from '@/mobile/overlay/useMobileMarkierungskonflikte';
import { useMobileGesetzesuebersicht } from '@/mobile/overlay/useMobileGesetzesuebersicht';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import {
  useAppStartAufgaben,
  useOeffnenBereithaltung,
  type Fensterstart,
} from '@/hooks/app-start/app-start.index';
import { useRef, useState, type ReactElement } from 'react';
import { useHauptansichtVerlauf } from '@/mobile/useHauptansichtVerlauf';
import { useZuletztAngezeigt } from '@/hooks/useZuletztAngezeigt';
import { useMobileEinstellungen } from '@/mobile/useMobileEinstellungen';
import { useTextDarstellung } from '@/hooks/einstellungen/useTextDarstellung';
import { useAppAkzentfarbe } from '@/hooks/einstellungen/useAppAkzentfarbe';
import { useGesetzestextAkzentfarbe } from '@/hooks/einstellungen/useGesetzestextAkzentfarbe';
import { MobileGesetzesinformation } from '@/mobile/components/MobileGesetzesinformation';
import { MobileHilfeOverlay } from '@/mobile/components/MobileInformationsoverlay';
import { MobileMenueOverlay } from '@/mobile/components/MobileMenueOverlay';
import { MobileEinstellungenOverlay } from '@/mobile/components/MobileEinstellungenOverlay';
import { MobilerStartbildschirm } from '@/mobile/screens/MobilerStartbildschirm';
import { useMobileVolltextsuche } from '@/mobile/overlay/useMobileVolltextsuche';
import { MobileNormmodusAnsicht } from '@/mobile/overlay/MobileNormmodusAnsicht';
import { MobileSuchansicht, MobileSuchoverlay } from '@/mobile/overlay/MobileSuchansicht';
import type { Suchziel, useSuchzustand } from '@/hooks/suchsteuerung/suchsteuerung.index';
import { useMobileHauptsuche, useSuchoverlayModi } from '@/mobile/overlay/useMobileHauptsuche';
import { flushSync } from 'react-dom';
import { useMobileSammlungen } from '@/mobile/overlay/useMobileSammlungen';
import { useMobileOeffnenLinks } from '@/mobile/useMobileOeffnenLinks';
import { GesetzTextScreen } from '@/mobile/screens/GesetzTextScreen';
import { useMobileMarkierungsanfrage } from '@/mobile/useMobileMarkierungsanfrage';
import { MobileMarkierungsOverlay } from '@/mobile/components/MobileMarkierungsOverlay';
import { useMarkierungshistorie } from '@/hooks/markierungen/useMarkierungshistorie';
import type { Markierungsverfuegbarkeit } from '@/hooks/markierungen/aktionskern/aktionskern.index';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { MobileBannerHost } from '@/mobile/banner/MobileBannerHost';
import { MobilerDateiImport } from '@/mobile/overlay/MobilerDateiImport';
import {
  dateiImportPerTasteVerfuegbar,
  useMobilerDateiImport,
} from '@/mobile/overlay/useMobilerDateiImport';
import { MobilerDateiaustausch } from '@/mobile/overlay/MobilerDateiaustausch';
import {
  OVERLAY_DARSTELLUNG,
  listenoverlayImKontext,
  oeffnenBedarfImKontext,
  volltextsucheImKontext,
  volltextIn,
  mobilerBedienkontext,
  type MobileOverlayArt,
} from '@/mobile/overlay/mobileOverlayArten';
import { MobileOverlayHost } from '@/mobile/overlay/MobileOverlayHost';
import { EbenenKontext } from '@/mobile/overlay/stapel/overlayEbene';
import {
  useOverlaySteuerung,
  type OverlayEbene,
  type OverlayOberflaeche,
} from '@/mobile/overlay/stapel/useOverlaySteuerung';
import { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import {
  einstellungenPerTasteVerfuegbar,
  useMobileTastenkuerzel,
} from '@/mobile/tastenkuerzel/useMobileTastenkuerzel';
import { useVerlaufSteuerung } from '@/hooks/verlauf/verlauf.index';
import { useMobilerAppStart } from '@/mobile/useMobilerAppStart';
import {
  TastaturZurueckKontext,
  useAuswahlAbbruchFuerZurueck,
  useMobilerOverlayRueckweg,
} from '@/mobile/useSystemZurueck';
import '@/mobile/mobile.css';
/** Seitliche Safe Areas (Querformat) einmal je Ebene: Hauptansicht hier,
 *  Overlays im gemeinsamen Rahmen; obere/untere in den jeweiligen Flächen. */
const SEITLICHE_SAFE_AREA = {
  paddingLeft: 'env(safe-area-inset-left, 0px)',
  paddingRight: 'env(safe-area-inset-right, 0px)',
} as const;
const VERLAUFSBESITZER = 'mobile-hauptansicht';

export default function MobileApp() {
  return (
    <UiGroesseProvider plattformart="mobile">
      <MobileAppInhalt />
    </UiGroesseProvider>
  );
}

/** Der mobile Startversuch endet immer mit der Bereitschaft (auch nach Fehlern). */
function mobilerFensterstart(bereit: boolean): Fensterstart {
  return bereit ? 'abgeschlossen' : 'laeuft';
}

function MobileAppInhalt() {
  const bestand = useGeladeneGesetze({ dateibefundeAuchBeiEmpfaengerMelden: true });
  const overlays = useOverlaySteuerung(OVERLAY_DARSTELLUNG);
  const frageDateiImportAn = useMobilerDateiImport(overlays);
  const verlauf = useVerlaufSteuerung((kennung) => kennung === VERLAUFSBESITZER);
  const appStart = useAppStartAufgaben('mobile');
  const ziele = useZielnavigation(
    bestand?.ladeGesetz,
    overlays.alleSchliessen,
    {
      liesAktivesElement: () => verlauf.verlaufLesen(VERLAUFSBESITZER)?.aktivesElement,
      sprung: (eintrag, verlasseneStelle) =>
        verlauf.sprung(
          VERLAUFSBESITZER,
          eintrag,
          verlasseneStelle ? { verlasseneStelle } : undefined,
        ),
      entferneGesetze: verlauf.verlaufGesetzeEntfernen,
      meldeFallback: (eintrag) =>
        verlauf.verlaufAktivierung(VERLAUFSBESITZER, eintrag, 'vorgegeben'),
    },
    bestand,
    appStart.importindizesVorbereiten,
  );
  const [markierungsverfuegbarkeit, setMarkierungsverfuegbarkeit] =
    useState<Markierungsverfuegbarkeit>({ kannRueckgaengig: false, kannWiederholen: false });
  const markierungshistorie = useMarkierungshistorie({
    onVerfuegbarkeitAendern: setMarkierungsverfuegbarkeit,
    liesAktivesGesetz: ziele.liesAktivesGesetz,
  });
  const markierungsaktionen = markierungshistorie.aktionen;
  /** Aus dem Menü: erst das Menü schließen, dann die Rückmeldung zeigen. */
  async function fuehreMarkierungshistorieAus(
    richtung: 'rueckgaengig' | 'wiederholen',
    menueId?: number,
  ) {
    await markierungshistorie.fuehreAus(
      richtung,
      menueId === undefined ? undefined : () => overlays.schliesseOberste(menueId),
    );
  }
  const fuehreOeffnenLinkAus = useMobileOeffnenLinks(
    ziele,
    overlays,
    appStart.importindizesVorbereiten,
  );
  const { bereit, geraeteklasse } = useMobilerAppStart(
    bestand !== null,
    ziele,
    fuehreOeffnenLinkAus,
    appStart.starten,
  );
  const { hauptansicht } = ziele;
  const { gesetz: aktivesGesetz, zielKennung } =
    hauptansicht.art === 'textansicht' ? hauptansicht : {};
  const suchverzeichnis = useSuchverzeichnis(bereit);
  const gesetzesuebersicht = useMobileGesetzesuebersicht(overlays, suchverzeichnis, ziele);
  const aktualisierung = useMobileAktualisierung(
    overlays,
    bereit,
    suchverzeichnis,
    ziele.aktualisierePruefzeitpunkt,
  );
  const obersteEbene = overlays.stapel.at(-1);
  const obersteArt = obersteEbene?.art;
  // Suchansicht als Hauptansicht ohne Gesetz: eine Suchsitzung, die mit dieser Ansicht endet.
  const hauptIstSuche = hauptansicht.art === 'suche';
  const { suche: hauptsuche, suchmodus: hauptsuchmodus } = useMobileHauptsuche(hauptIstSuche);
  const { suchmodusDerEbene, meldeSuchmodus } = useSuchoverlayModi(overlays.stapel);
  const bedienkontext = mobilerBedienkontext(obersteEbene, suchmodusDerEbene, hauptsuchmodus);
  useOeffnenBereithaltung({
    fensterstart: mobilerFensterstart(bereit),
    startaufgaben: appStart,
    vorladen: bestand?.vorladen,
    // Sichtbare Suchansicht (Overlay oder Hauptansicht) ist Nutzerbedarf an Öffnen-Daten.
    oeffnenBedarf: oeffnenBedarfImKontext(bedienkontext, hauptIstSuche),
  });
  // Gemeinsamer Aufruf für Menüeintrag und Cmd/Strg+,.
  const oeffneEinstellungen = () => void overlays.oeffne('einstellungen');
  const einstellungen = useMobileEinstellungen(geraeteklasse);
  // Bestätigte Werte; die Bearbeitung im Einstellungsoverlay wirkt erst nach dem Abschluss.
  const textDarstellung = useTextDarstellung();
  // Einzige globale Farbwirkung dieser Wurzel (Datenattribute auf <html>); die
  // Markierungsfarbe setzt useMobileEinstellungen, das Farbschema main.tsx.
  useAppAkzentfarbe();
  useGesetzestextAkzentfarbe();
  const sammlungen = useMobileSammlungen(overlays, ziele, bestand?.ladeGesetz);
  const volltextsuche = useMobileVolltextsuche({
    ziele,
    suchverzeichnis,
    ladeGesetz: bestand?.ladeGesetz,
    aktivesGesetz,
  });

  useZuletztAngezeigt(hauptansicht.art === 'textansicht' ? hauptansicht.gesetz : null);
  const [exportFokussieren, setExportFokussieren] = useState(false);
  const oeffneDateiaustausch = (fokussiereExport: boolean) => {
    setExportFokussieren(fokussiereExport);
    overlays.oeffne('dateiaustausch');
  };

  const oeffneMenue = () => overlays.oeffne('menue');
  const entwerteSuchebene = (id: number) => ziele.entwerte((besitzer) => besitzer === id);
  const oeffneSuche = (oberflaeche: OverlayOberflaeche) =>
    flushSync(() => overlays.oeffne('suche', entwerteSuchebene, oberflaeche));
  const oeffneOeffnen = (suchtext: string) =>
    oeffneSuche({ suchtext, suchziel: { modus: 'normmodus' } });
  const oeffneVolltextsuche = (alle: boolean) =>
    oeffneSuche({ suchtext: '', suchziel: volltextIn(alle) });
  // Moduswechsel der Suchansichten von außen (Hauptansicht: Schlüssel 'haupt').
  const suchwechsel = useRef(new Map<number | 'haupt', (ziel: Suchziel) => void>());
  // Volltext-Kürzel über dem Menü kehren zur Suche darunter zurück (Volltextmodus, Suchtext
  // erhalten); ohne Suche darunter öffnen sie eine neue Suche.
  const volltextsuchePerKuerzel = (alle: boolean) => {
    const oben = overlays.stapel.at(-1);
    const darunter = overlays.stapel.at(-2);
    const sucheUnterMenue =
      oben?.art !== 'menue'
        ? undefined
        : !darunter
          ? hauptIstSuche
            ? 'haupt'
            : undefined
          : darunter.art === 'suche'
            ? darunter.id
            : undefined;
    const wechsle =
      sucheUnterMenue === undefined ? undefined : suchwechsel.current.get(sucheUnterMenue);
    if (!oben || !wechsle) return oeffneVolltextsuche(alle);
    void overlays.schliesseOberste(oben.id, () => wechsle(volltextIn(alle)));
  };

  const suchansicht = (
    suche: ReturnType<typeof useSuchzustand>,
    ebene?: Pick<OverlayEbene<MobileOverlayArt>, 'id' | 'oberflaeche'>,
  ) => (
    <MobileSuchansicht
      suche={suche}
      anfang={ebene?.oberflaeche}
      besitzer={ebene?.id}
      gesetzAktiv={aktivesGesetz !== undefined}
      entwerteZieloeffnungen={() => ziele.entwerte((besitzer) => besitzer === ebene?.id)}
      suchwechsel={suchwechsel.current}
      lexlataTastatur={{
        normmodus: verwendetLexLataTastatur(einstellungen.tastaturModus, 'oeffnen'),
        volltextmodus: verwendetLexLataTastatur(einstellungen.tastaturModus, 'volltextsuche'),
      }}
      oeffneMenue={oeffneMenue}
      volltext={volltextsuche}
      normmodus={(inhalt) => (
        <MobileNormmodusAnsicht
          besitzer={ebene?.id}
          rahmen={inhalt.rahmen}
          suchtext={inhalt.suchtext}
          meldung={inhalt.meldung}
          ohneAktivesGesetz={inhalt.ohneAktivesGesetz}
          ziele={ziele}
          suchverzeichnis={suchverzeichnis}
          liesAktivesElement={() => verlauf.verlaufLesen(VERLAUFSBESITZER)?.aktivesElement}
          onVolltextWechseln={inhalt.onVolltextWechseln}
          onImportLaeuft={inhalt.onImportLaeuft}
        />
      )}
    />
  );
  const markierungsanfrage = useMobileMarkierungsanfrage({
    aktivesGesetz,
    zielKennung,
    ladeGesetz: bestand?.ladeGesetz,
    overlays,
    bedienbar: bereit && !obersteArt && !einstellungen.markierungenDeaktiviert,
  });
  const markierungskonflikte = useMobileMarkierungskonflikte(
    overlays,
    bestand?.ladeGesetz,
    markierungsanfrage.oeffneKonfliktverweis,
    ziele,
  );
  function overlayInhalt(ebene: OverlayEbene<MobileOverlayArt>): ReactElement {
    switch (ebene.art) {
      case 'verweis':
      case 'kommentar':
        return (
          <MobileMarkierungsOverlay
            art={ebene.art}
            lexLataTastatur={verwendetLexLataTastatur(einstellungen.tastaturModus, ebene.art)}
            formular={markierungsanfrage.formularFuer(ebene.id)}
            ladeGesetz={bestand?.ladeGesetz}
            uebernimmBestaetigteAktion={markierungsaktionen.uebernimmBestaetigteAktion}
            onKonfliktNachfehler={markierungskonflikte.onAktionsNachfehler}
          />
        );
      case 'suche':
        return (
          <MobileSuchoverlay
            gesetzAktiv={aktivesGesetz !== undefined}
            onSuchmodusGeaendert={meldeSuchmodus}
            inhalt={(suche) => suchansicht(suche, ebene)}
          />
        );
      case 'menue':
        return (
          <MobileMenueOverlay
            markierungsverfuegbarkeit={markierungsverfuegbarkeit}
            onMarkierungshistorie={(richtung) =>
              void fuehreMarkierungshistorieAus(richtung, ebene.id)
            }
            markierungskonflikte={markierungskonflikte}
            onAktualisierenOeffnen={aktualisierung.oeffne}
            onGesetzesuebersichtOeffnen={gesetzesuebersicht.oeffne}
            onDateiaustauschOeffnen={() => oeffneDateiaustausch(false)}
            onEinstellungenOeffnen={oeffneEinstellungen}
            onTastenkuerzelOeffnen={() => overlays.oeffne('tastenkuerzel')}
            onDatenschutzOeffnen={() => overlays.oeffne('datenschutz')}
            onUeberOeffnen={() => overlays.oeffne('ueber')}
          />
        );
      case 'markierungskonflikte':
      case 'konfliktaktionen':
      case 'konfliktdetail':
        return markierungskonflikte.rendere(ebene.id, ebene.art);
      case 'aktualisieren':
      case 'aktualisierungsinfos':
        return aktualisierung.rendere(ebene.id, ebene.art);
      case 'dateiaustausch':
        return (
          <MobilerDateiaustausch
            aktuellesGesetz={aktivesGesetz}
            exportFokussieren={exportFokussieren}
            onImportAnfragen={frageDateiImportAn}
          />
        );
      case 'dateiImport':
        return <MobilerDateiImport />;
      case 'einstellungen':
        return <MobileEinstellungenOverlay geraeteklasse={geraeteklasse} />;
      case 'datenschutz':
      case 'tastenkuerzel':
      case 'ueber':
        return <MobileHilfeOverlay art={ebene.art} />;
      case 'gesetzesuebersicht':
      case 'gesetzesuebersichtsaktionen':
        return gesetzesuebersicht.rendere(ebene.id, ebene.art);
      case 'gesetzesinformation':
        return hauptansicht.art === 'textansicht' ? (
          <MobileGesetzesinformation gesetz={hauptansicht.gesetz} />
        ) : (
          <></>
        );
      case 'favoriten':
      case 'lesezeichen':
      case 'ausgewaehlteGesetze':
        return sammlungen.rendere(ebene.id, ebene.art);
    }
  }

  const ueberdeckt = !bereit || overlays.stapel.length > 0;
  const [textspalte, setTextspalte] = useState<HTMLDivElement | null>(null);
  const vollbildOffen = overlays.stapel.some((ebene) => ebene.darstellung === 'vollbild');
  const bedienbar = bereit;
  const textansichtAktiv = !ueberdeckt && hauptansicht.art === 'textansicht';
  const navigiereImVerlauf = useHauptansichtVerlauf(
    verlauf,
    ziele.oeffne,
    VERLAUFSBESITZER,
    textansichtAktiv,
  );

  const oeffneGesetzesinformation = () => overlays.oeffne('gesetzesinformation');
  const [auswahlAbbrechen, meldeAuswahlAbbruch] = useAuswahlAbbruchFuerZurueck();
  // Ohne Textansicht ist die Hauptansicht die Suchansicht.
  const suchhauptansicht: ReactElement = suchansicht(hauptsuche);
  const haupt: ReactElement = !bereit ? (
    <MobilerStartbildschirm />
  ) : hauptansicht.art === 'textansicht' ? (
    <GesetzTextScreen
      gesetz={hauptansicht.gesetz}
      textspalteRef={setTextspalte}
      bedienbar={textansichtAktiv}
      initialNorm={hauptansicht.initialNorm}
      zielKennung={hauptansicht.zielKennung}
      reloadVersion={hauptansicht.reloadVersion}
      onOeffnenAnzeigen={() => oeffneOeffnen('')}
      onMenueOeffnen={oeffneMenue}
      onGesetzesinformationOeffnen={oeffneGesetzesinformation}
      onFavoritenOeffnen={() => sammlungen.oeffne('favoriten')}
      favoritenVersion={sammlungen.favoritenVersion}
      onLesezeichenOeffnen={() => sammlungen.oeffne('lesezeichen')}
      lesezeichen={sammlungen.lesezeichen}
      onAusgewaehlteGesetzeOeffnen={() => sammlungen.oeffne('ausgewaehlteGesetze')}
      istAusgewaehltesGesetz={sammlungen.istAusgewaehltesGesetz(hauptansicht.gesetz)}
      textDarstellung={textDarstellung}
      seitenleistenGroesse={einstellungen.seitenleistenGroesse}
      seitenleisteLinks={einstellungen.seitenleisteLinks}
      markierungenDeaktiviert={einstellungen.markierungenDeaktiviert}
      onVerweisZiel={(ziel) => void ziele.oeffne(ziel)}
      onBedienung={() => verlauf.verlaufBedienung(VERLAUFSBESITZER)}
      onAktivierung={({ xmlId, art }) => {
        if (ziele.liesAktivesGesetz() === hauptansicht.gesetz)
          verlauf.verlaufAktivierung(
            VERLAUFSBESITZER,
            { gesetzesreferenz: hauptansicht.gesetz, xmlId },
            art,
          );
      }}
      verlaufPfeile={verlauf.verlaufPfeile(VERLAUFSBESITZER)}
      navigiereImVerlauf={navigiereImVerlauf}
      onAuswahlAbbruchAendern={meldeAuswahlAbbruch}
      markierungsaktionen={markierungsaktionen}
      onMobilerVerweisAnfrage={markierungsanfrage.verweisAnlegen}
      onVerweisBearbeiten={markierungsanfrage.verweisBearbeiten}
      onMobilerKommentarAnfrage={markierungsanfrage.kommentarAnlegen}
      onKommentarKlick={markierungsanfrage.kommentarBearbeiten}
    />
  ) : (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        boxSizing: 'border-box',
      }}
    >
      {suchhauptansicht}
    </div>
  );

  const listenoverlayVerfuegbar = listenoverlayImKontext(bedienbar, bedienkontext);
  useMobileTastenkuerzel({
    kontext: {
      overlayAktiv: bedienbar && obersteArt !== undefined,
      textansichtAktiv,
      // In der Suchansicht wechselt sie selbst Modus und Suchbereich.
      volltextsucheVerfuegbar: bedienbar && volltextsucheImKontext(bedienkontext, textansichtAktiv),
      gesetzesuebersichtVerfuegbar: listenoverlayVerfuegbar,
      aktualisierungVerfuegbar: aktualisierung.perTasteVerfuegbar(bedienbar, bedienkontext),
      exportbereichVerfuegbar: listenoverlayVerfuegbar,
      einstellungenVerfuegbar: einstellungenPerTasteVerfuegbar(listenoverlayVerfuegbar, overlays),
      dateiImportVerfuegbar: dateiImportPerTasteVerfuegbar(bedienbar, bedienkontext),
      favoritenGesetz:
        hauptansicht.art === 'textansicht' &&
        bedienbar &&
        (textansichtAktiv || obersteArt === 'favoriten')
          ? hauptansicht.gesetz
          : null,
      lesezeichenGesetz:
        hauptansicht.art === 'textansicht' &&
        bedienbar &&
        (textansichtAktiv || obersteArt === 'lesezeichen')
          ? hauptansicht.gesetz
          : null,
      lesezeichen: sammlungen.lesezeichen,
    },
    schliesseOberste: overlays.schliesseOberste,
    oeffneOeffnen,
    oeffneGesetzesuebersicht: gesetzesuebersicht.oeffne,
    oeffneAktualisieren: aktualisierung.oeffne,
    oeffneExportbereich: () => oeffneDateiaustausch(true),
    oeffneEinstellungen,
    frageDateiImportAn,
    oeffneVolltextsuche: volltextsuchePerKuerzel,
    oeffneGesetzesinformation,
    navigiereImVerlauf,
    fuehreMarkierungshistorieAus,
  });
  const meldeTastatur = useMobilerOverlayRueckweg(overlays, bedienbar, auswahlAbbrechen);
  return (
    <TastaturZurueckKontext.Provider value={meldeTastatur}>
      <div
        data-mobile-hauptansicht="true"
        inert={bereit && ueberdeckt}
        style={{
          height: '100%',
          boxSizing: 'border-box',
          ...(bereit && SEITLICHE_SAFE_AREA),
        }}
      >
        <EbenenKontext.Provider value={{ aktiv: !ueberdeckt }}>{haupt}</EbenenKontext.Provider>
      </div>
      <MobileOverlayHost steuerung={overlays} rendereInhalt={overlayInhalt} />
      <MobileBannerHost
        textspalte={vollbildOffen ? null : textspalte}
        seitenleisteLinks={einstellungen.seitenleisteLinks}
      />
    </TastaturZurueckKontext.Provider>
  );
}
