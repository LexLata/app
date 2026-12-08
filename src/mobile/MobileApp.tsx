// Mobile App-Wurzel für Gesetzestext, Öffnen und den Overlay-Stapel.
import { verwendetLexLataTastatur } from './mobileTastaturModus';
import { useGeladeneGesetze } from '@/hooks/gesetz-laden/useGeladeneGesetze';
import { useMobileAktualisierung } from '@/mobile/overlay/useMobileAktualisierung';
import { useMobileMarkierungskonflikte } from '@/mobile/overlay/useMobileMarkierungskonflikte';
import { useMobileGesetzesuebersicht } from '@/mobile/overlay/useMobileGesetzesuebersicht';
import { useSuchverzeichnis, useSuchverzeichnisAbgleich } from '@/hooks/useSuchverzeichnis';
import { useState, type ReactElement } from 'react';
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
import { MobileOeffnenAnsicht } from '@/mobile/overlay/MobileOeffnenAnsicht';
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
import { OVERLAY_DARSTELLUNG } from '@/mobile/overlay/mobileOverlayArten';
import { MobileOverlayHost } from '@/mobile/overlay/MobileOverlayHost';
import { EbenenKontext } from '@/mobile/overlay/stapel/overlayEbene';
import {
  useOverlaySteuerung,
  type OverlayEbene,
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
type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

export default function MobileApp() {
  return (
    <UiGroesseProvider plattformart="mobile">
      <MobileAppInhalt />
    </UiGroesseProvider>
  );
}

function useSuchtextDerOeffnenHauptansicht(istOeffnenHauptansicht: boolean) {
  const [suchtext, setSuchtext] = useState('');
  if (!istOeffnenHauptansicht && suchtext !== '') setSuchtext('');
  return { suchtext, setSuchtext };
}

function MobileAppInhalt() {
  const bestand = useGeladeneGesetze({ dateibefundeAuchBeiEmpfaengerMelden: true });
  const overlays = useOverlaySteuerung(OVERLAY_DARSTELLUNG);
  const frageDateiImportAn = useMobilerDateiImport(overlays);
  const verlauf = useVerlaufSteuerung((kennung) => kennung === VERLAUFSBESITZER);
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
  const fuehreOeffnenLinkAus = useMobileOeffnenLinks(ziele, overlays);
  const { bereit, geraeteklasse } = useMobilerAppStart(
    bestand !== null,
    ziele,
    fuehreOeffnenLinkAus,
  );
  useSuchverzeichnisAbgleich(bereit);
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
  const obersteArt = overlays.stapel.at(-1)?.art;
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
    overlays,
    ziele,
    suchverzeichnis,
    ladeGesetz: bestand?.ladeGesetz,
    aktivesGesetz,
    lexLataTastatur: verwendetLexLataTastatur(einstellungen.tastaturModus, 'volltextsuche'),
  });

  useZuletztAngezeigt(hauptansicht.art === 'textansicht' ? hauptansicht.gesetz : null);
  const [exportFokussieren, setExportFokussieren] = useState(false);
  const oeffneDateiaustausch = (fokussiereExport: boolean) => {
    setExportFokussieren(fokussiereExport);
    overlays.oeffne('dateiaustausch');
  };

  const oeffneMenue = () => overlays.oeffne('menue');
  const sucheingabeHauptansicht = useSuchtextDerOeffnenHauptansicht(hauptansicht.art === 'oeffnen');
  const entwerteSuchebene = (id: number) => ziele.entwerte((besitzer) => besitzer === id);

  function wechsleZurVolltextsuche(alle = false) {
    const oben = overlays.liesStapel().at(-1);
    if (oben?.art === 'oeffnen') {
      if (overlays.istGesperrt(oben.id)) return;
      const suchtext = overlays.liesOberflaeche(oben.id)?.suchtext ?? '';
      void volltextsuche.ersetzeOeffnen(oben.id, alle, suchtext);
    } else if (!oben && hauptansicht.art === 'oeffnen') {
      if (volltextsuche.oeffne(alle, sucheingabeHauptansicht.suchtext))
        ziele.entwerte((besitzer) => besitzer === undefined);
    } else if (!oben || oben.art === 'menue') {
      volltextsuche.oeffne(alle);
    }
  }

  function wechsleZumOeffnen() {
    const oben = overlays.liesStapel().at(-1);
    if (oben?.art !== 'volltextsuche' || overlays.istGesperrt(oben.id)) return;
    const suchtext = overlays.liesOberflaeche(oben.id)?.suchtext ?? '';
    flushSync(() => {
      if (hauptansicht.art === 'oeffnen') {
        void overlays.schliesseOberste(oben.id, () =>
          sucheingabeHauptansicht.setSuchtext(suchtext),
        );
      } else {
        void overlays.ersetzeOberste(oben.id, 'oeffnen', entwerteSuchebene, { suchtext });
      }
    });
  }

  const oeffneOeffnen = (suchtext: string) =>
    flushSync(() =>
      overlays.oeffne('oeffnen', entwerteSuchebene, {
        suchtext,
      }),
    );
  const oeffnenInhalt = (ebene?: Pick<OverlayEbene<MobileOverlayArt>, 'id' | 'oberflaeche'>) => (
    <MobileOeffnenAnsicht
      ebene={ebene}
      sucheingabeHauptansicht={sucheingabeHauptansicht}
      ziele={ziele}
      suchverzeichnis={suchverzeichnis}
      liesAktivesElement={() => verlauf.verlaufLesen(VERLAUFSBESITZER)?.aktivesElement}
      lexlataTastaturAktiv={verwendetLexLataTastatur(einstellungen.tastaturModus, 'oeffnen')}
      oeffneMenue={oeffneMenue}
      onVolltextWechseln={() => wechsleZurVolltextsuche()}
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
      case 'oeffnen':
        return oeffnenInhalt(ebene);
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
            onVolltextsucheOeffnen={() => volltextsuche.oeffne(false)}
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
      case 'volltextsuche':
        return volltextsuche.rendere(ebene, wechsleZumOeffnen);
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
      {oeffnenInhalt()}
    </div>
  );

  const listenoverlayVerfuegbar =
    bedienbar && (!obersteArt || obersteArt === 'oeffnen' || obersteArt === 'menue');
  useMobileTastenkuerzel({
    kontext: {
      overlayAktiv: bedienbar && obersteArt !== undefined,
      textansichtAktiv,
      volltextsucheVerfuegbar: listenoverlayVerfuegbar,
      volltextsucheOben: obersteArt === 'volltextsuche',
      gesetzesuebersichtVerfuegbar: listenoverlayVerfuegbar,
      aktualisierungVerfuegbar: aktualisierung.perTasteVerfuegbar(bedienbar),
      exportbereichVerfuegbar: listenoverlayVerfuegbar,
      einstellungenVerfuegbar: einstellungenPerTasteVerfuegbar(listenoverlayVerfuegbar, overlays),
      dateiImportVerfuegbar: dateiImportPerTasteVerfuegbar(bedienbar, obersteArt),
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
    oeffneVolltextsuche: wechsleZurVolltextsuche,
    wechsleZumOeffnen,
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
