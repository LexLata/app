// Einstellungskategorien.tsx
// Die vier Kategorien (Allgemein, Gesetzestext, Werkzeuge, Erweitert), gebunden an den
// gemeinsamen Bearbeitungszustand (useEinstellungsbearbeitung). Hier steht die einzige
// Zuordnung von Controls zu Einstellungen; die Hüllen (Desktop-Fenster, mobiles
// Overlay) liefern nur Bearbeitungszustand, Sprungziel-IDs und plattformbezogene Teile.
// Plattformbezogen: Desktop zeigt die App-Update-Suche, Leisten- und Fensteroptionen;
// Mobile zeigt die Gesetzestext-Vorschau, die Seitenleistenoptionen und die Tastatur.

import type { AppUpdateZustaendigkeitMeldung } from '@/lib/domain/app/appUpdate';
import type { Einstellungsbearbeitung } from '@/hooks/einstellungen/useEinstellungsbearbeitung';
import { useStilPlattformart } from '@/hooks/einstellungen/useUiGroesse';
import type { MobileTastaturModus } from '@/lib/einstellungen/einstellungen.index';
import { EinstellungenKategorieAbschnitt } from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';
import { AllgemeinAbschnitt } from './AllgemeinAbschnitt';
import { ErweitertAbschnitt } from './ErweitertAbschnitt';
import { GesetzestextAbschnitt } from './GesetzestextAbschnitt';
import { GesetzestextVorschau } from './GesetzestextVorschau';
import { WerkzeugeAbschnitt } from './WerkzeugeAbschnitt';
import type { SeitenleistenOptionen } from './SeitenleistenAbschnitt';
import type { DesktopErweitertOptionen } from './ErweitertDesktopOptionen';
import type { MobileErweitertOptionen } from './TastaturOption';

/** Plattformbezogene Teile, die nicht aus dem Bearbeitungszustand folgen. */
type EinstellungskategorienPlattform =
  | {
      art: 'desktop';
      istLinux: boolean;
      appUpdateZustaendigkeit: AppUpdateZustaendigkeitMeldung | null;
    }
  | {
      art: 'mobile';
      /** Wirksamer Tastaturmodus (ausdrückliche Wahl oder Geräte-Standard). */
      tastaturModus: MobileTastaturModus;
      onTastaturModusAendern: (wert: MobileTastaturModus) => void;
    };

interface EinstellungskategorienProps {
  bearbeitung: Einstellungsbearbeitung;
  /** Präfix der Abschnitts-IDs (Sprungziele): `<idPraefix>allgemein`, `…gesetzestext`,
   *  `…werkzeuge`, `…erweitert`. */
  idPraefix: string;
  plattform: EinstellungskategorienPlattform;
}

export function Einstellungskategorien({
  bearbeitung,
  idPraefix,
  plattform,
}: EinstellungskategorienProps) {
  const { werte, aendere } = bearbeitung;
  const plattformart = useStilPlattformart();

  const seitenleisten: SeitenleistenOptionen =
    plattform.art === 'desktop'
      ? {
          art: 'desktop',
          leistenSchriftgroesse: werte.leistenSchriftgroesse,
          onLeistenSchriftgroesseAendern: (wert) => aendere('leistenSchriftgroesse', wert),
          leistenTauschen: werte.leistenTauschen,
          onLeistenTauschenAendern: (wert) => aendere('leistenTauschen', wert),
          seitenleistenTastenkuerzel: werte.seitenleistenTastenkuerzel,
          onSeitenleistenTastenkuerzelAendern: (wert) =>
            aendere('seitenleistenTastenkuerzel', wert),
        }
      : {
          art: 'mobile',
          seitenleistenGroesse: werte.seitenleistenGroesse,
          onSeitenleistenGroesseAendern: (wert) => aendere('seitenleistenGroesse', wert),
          seitenleisteLinks: werte.seitenleisteLinks,
          onSeitenleisteLinksAendern: (wert) => aendere('seitenleisteLinks', wert),
        };
  const erweitert: DesktopErweitertOptionen | MobileErweitertOptionen =
    plattform.art === 'desktop'
      ? {
          art: 'desktop',
          minimalistischerModus: werte.minimalistischerModus,
          onMinimalistischerModusAendern: (wert) => aendere('minimalistischerModus', wert),
          istLinux: plattform.istLinux,
          linuxTitelleistenPraeferenz: werte.linuxTitelleistenPraeferenz,
          onLinuxTitelleistenPraeferenzAendern: (wert) =>
            aendere('linuxTitelleistenPraeferenz', wert),
          plattformfremdeUiAnzeigen: werte.plattformfremdeUiAnzeigen,
          onPlattformfremdeUiAnzeigenAendern: (wert) => aendere('plattformfremdeUiAnzeigen', wert),
        }
      : plattform;

  return (
    <>
      <EinstellungenKategorieAbschnitt
        id={`${idPraefix}allgemein`}
        titel="Allgemein"
        ersterAbschnitt
      >
        <AllgemeinAbschnitt
          farbschema={werte.farbschema}
          onFarbschemaAendern={(wert) => aendere('farbschema', wert)}
          appAkzentfarbe={werte.appAkzentfarbe}
          onAppAkzentfarbeAendern={(wert) => aendere('appAkzentfarbe', wert)}
          uiGroesse={werte.uiGroesse}
          onUiGroesseAendern={(wert) => aendere('uiGroesse', wert)}
          appUpdates={
            plattform.art === 'desktop'
              ? {
                  zustaendigkeit: plattform.appUpdateZustaendigkeit,
                  automatischSuchen: werte.appUpdatesAutomatischSuchen,
                  onAendern: (wert) => aendere('appUpdatesAutomatischSuchen', wert),
                }
              : undefined
          }
        />
      </EinstellungenKategorieAbschnitt>

      <EinstellungenKategorieAbschnitt id={`${idPraefix}gesetzestext`} titel="Gesetzestext">
        <>
          {plattform.art === 'mobile' ? (
            <GesetzestextVorschau praeferenzen={werte} plattformart={plattformart} />
          ) : null}
          <GesetzestextAbschnitt
            schriftgroesse={werte.schriftgroesse}
            onSchriftgroesseAendern={(wert) => aendere('schriftgroesse', wert)}
            schriftart={werte.schriftart}
            onSchriftartAendern={(wert) => aendere('schriftart', wert)}
            zeilenabstand={werte.zeilenabstand}
            onZeilenabstandAendern={(wert) => aendere('zeilenabstand', wert)}
            satzNeuZeile={werte.satzNeuZeile}
            onSatzNeuZeileAendern={(wert) => aendere('satzNeuZeile', wert)}
            blocksatz={werte.blocksatz}
            onBlocksatzAendern={(wert) => aendere('blocksatz', wert)}
            silbentrennung={werte.silbentrennung}
            onSilbentrennungAendern={(wert) => aendere('silbentrennung', wert)}
            randbreite={werte.randbreite}
            onRandbreiteAendern={(wert) => aendere('randbreite', wert)}
            lesbareZeilenlaenge={werte.lesbareZeilenlaenge}
            onLesbareZeilenlaengeAendern={(wert) => aendere('lesbareZeilenlaenge', wert)}
            lesbareZeilenlaengeBreite={werte.lesbareZeilenlaengeBreite}
            onLesbareZeilenlaengeBreiteAendern={(wert) =>
              aendere('lesbareZeilenlaengeBreite', wert)
            }
            strukturKontextLeisteGroesse={werte.strukturKontextLeisteGroesse}
            onStrukturKontextLeisteGroesseAendern={(wert) =>
              aendere('strukturKontextLeisteGroesse', wert)
            }
            gesetzestextAkzentfarbe={werte.gesetzestextAkzentfarbe}
            onGesetzestextAkzentfarbeAendern={(wert) => aendere('gesetzestextAkzentfarbe', wert)}
          />
        </>
      </EinstellungenKategorieAbschnitt>

      <EinstellungenKategorieAbschnitt id={`${idPraefix}werkzeuge`} titel="Werkzeuge">
        <WerkzeugeAbschnitt
          datenbankVerwenden={werte.datenbankVerwenden}
          onDatenbankVerwendenAendern={(wert) => aendere('datenbankVerwenden', wert)}
          datenbankAktualisierungsintervall={werte.datenbankAktualisierungsintervall}
          onDatenbankAktualisierungsintervallAendern={(wert) =>
            aendere('datenbankAktualisierungsintervall', wert)
          }
          direktAktualisierungsintervall={werte.direktAktualisierungsintervall}
          onDirektAktualisierungsintervallAendern={(wert) =>
            aendere('direktAktualisierungsintervall', wert)
          }
          markierungenDeaktiviert={werte.markierungenDeaktiviert}
          onMarkierungenDeaktiviertAendern={(wert) => aendere('markierungenDeaktiviert', wert)}
          markierungsfarbe={werte.markierungsfarbe}
          onMarkierungsfarbeAendern={(wert) => aendere('markierungsfarbe', wert)}
          seitenleisten={seitenleisten}
          zitatAbkuerzungenAktiv={werte.abkuerzungenAktiv}
          onZitatAbkuerzungenAktivAendern={(wert) => aendere('abkuerzungenAktiv', wert)}
          zitatOhnePunkt={werte.ohnePunkt}
          onZitatOhnePunktAendern={(wert) => aendere('ohnePunkt', wert)}
          zitatRoemischeAbsaetze={werte.roemischeAbsaetze}
          onZitatRoemischeAbsaetzeAendern={(wert) => aendere('roemischeAbsaetze', wert)}
        />
      </EinstellungenKategorieAbschnitt>

      <EinstellungenKategorieAbschnitt id={`${idPraefix}erweitert`} titel="Erweitert">
        <ErweitertAbschnitt
          euFassung={werte.euFassung}
          onEuFassungAendern={(wert) => aendere('euFassung', wert)}
          euDurchfuehrungsaktSuche={werte.euDurchfuehrungsaktSuche}
          onEuDurchfuehrungsaktSucheAendern={(wert) => aendere('euDurchfuehrungsaktSuche', wert)}
          nachbereitungBeiImport={werte.nachbereitungBeiImport}
          onNachbereitungBeiImportAendern={(wert) => aendere('nachbereitungBeiImport', wert)}
          plattform={erweitert}
          zuruecksetzenLaeuft={bearbeitung.zuruecksetzenGesperrt}
          onZuruecksetzen={() => void bearbeitung.zuruecksetzen()}
        />
      </EinstellungenKategorieAbschnitt>
    </>
  );
}
