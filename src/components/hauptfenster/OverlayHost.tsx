// OverlayHost.tsx
//
// Rendert das aktive App-Overlay und verdrahtet seine Aktionen.
//
// Einstellungen ('einstellungen' als AktivesOverlay-Wert existiert seit der
// Umstellung auf ein eigenes Fenster nicht mehr) läuft komplett separat:
// eigenes Tauri-Fenster statt Overlay, siehe EinstellungenFenster.tsx
// (Fenster-Erzeugung: fenster/hilfsfenster.rs: einstellungen_fenster_oeffnen,
// Öffnen-Trigger: tauriHelpers.ts: einstellungenFensterOeffnen()).

import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { Suspense, type RefObject } from 'react';
import { Star } from '@phosphor-icons/react';
import {
  OverlayKopfzeile,
  OverlayRahmen,
  OVERLAY_BREITE_KOMPAKT,
} from './overlay-rahmen/overlay-rahmen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { EinklappZustand } from '@/lib/domain/app/appTypes';
import { istErlaubt } from '@/lib/domain/einfuehrung/einfuehrung.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { useGesetzOeffnen } from '@/hooks/tabs/useGesetzOeffnen';
import { Gesetzesuebersicht } from '@/components/hauptfenster/gesetze/gesetzesuebersicht/gesetzesuebersicht.index';
import { AktualisierenOverlay } from '@/components/hauptfenster/gesetze/aktualisieren/aktualisieren.index';
import { GesetzInfoOverlay } from '@/components/hauptfenster/gesetze/gesetzesinformation/gesetzesinformation.index';
import { FavoritenHinzufuegenOverlay } from '@/components/seitenleisten/seitenleisten.index';
import { VerlaufOverlay } from '@/components/hauptfenster/verlauf/verlauf.index';
import { ImportindexOverlay } from '@/components/hauptfenster/importindex-overlay/importindex-overlay.index';
import {
  DatenschutzOverlay,
  UeberOverlay,
  TastenkuerzelOverlay,
} from '@/components/hilfe/hilfe.index';
import { OeffnenOverlay } from '@/components/hauptfenster/oeffnen-overlay/oeffnen-overlay.index';
import { Volltextsuche } from '@/components/hauptfenster/volltextsuche/volltextsuche.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AktivesOverlay,
  ElementOeffnenParams,
  SuchOverlayVorbelegung,
  Tab,
  TabVerlauf,
} from '@/lib/domain/app/appTypes';
import { leererVerlauf } from '@/lib/domain/app/tabVerlauf';
import type { Gesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import {
  DateiImportOverlay,
  ExportOverlay,
} from './dateiaustausch-bedienung/dateiaustausch-bedienung.index';

import type { GesetzestextansichtProps } from '@/components/gesetzestextansicht/gesetzestextansicht.index';

interface AppOverlayHostProps {
  textDarstellung: Pick<GesetzestextansichtProps, 'schriftart' | 'zeilenabstand' | 'blocksatz'> &
    Required<Pick<GesetzestextansichtProps, 'satzNeuZeile'>> & {
      schriftgroesse: number;
      silbentrennung: boolean;
    };
  aktivesOverlay: AktivesOverlay | null;
  onSchliessen: () => void;
  suchverzeichniseintraege: Suchverzeichniseintrag[];
  suchverzeichnisWirdVorbereitet?: boolean;
  suchverzeichnisWirdAktualisiert?: boolean;
  ladeGesetz: GesetzLader;
  aktiverTab: Tab | null;
  aktivesGesetz?: GesetzDarstellung;
  einklappZustandRef: RefObject<Record<string, EinklappZustand>>;
  gesetzeskurzbefehle: Record<string, Gesetzeskurzbefehl>;
  oeffnenOverlayInitial: SuchOverlayVorbelegung;
  verlauf: TabVerlauf | undefined;
  verlaufNavigieren: ReturnType<
    typeof import('@/hooks/tabs/useAppTabs').useAppTabs
  >['verlaufNavigieren'];
  elementOeffnen: (params: ElementOeffnenParams) => void;
  gesetzesreferenzOeffnen: ReturnType<typeof useGesetzOeffnen>['gesetzesreferenzOeffnen'];
  /** "Minimalistischer Modus" (Einstellungen.tsx) – u. a. für die
   *  Modus-Umschaltzeile der Volltextsuche (siehe VolltextSucheOverlay.tsx). */
  minimalistischerModus: boolean;
  /** Wechselt zwischen den beiden Volltextsuche-Overlay-Typen
   *  ('volltextSuche' = Einzel-Gesetz, 'volltextAlle' = alle Gesetze). */
  onVolltextModusWechseln: (ziel: 'volltextSuche' | 'volltextAlle') => void;
  onLoeschen: (referenz: Gesetzesreferenz) => Promise<void>;
  onExportieren: (referenz: Gesetzesreferenz) => Promise<void>;
  onUebersichtExportAktionAnmelden: (aktion: (() => void) | null) => void;
  onDateienAbgelegt: (pfade: string[]) => void;
  onGesetzeskurzbefehleGeaendert: () => void;
  onNeuLadenNachImport: () => Promise<void>;
  /** Dateiimport benötigt einen ausdrücklich bestätigten Ladeabschluss. */
  onNeuLadenNachDateiImport?: (
    referenzen: readonly Gesetzesreferenz[],
    meldungEmpfangen?: AktionsMeldungEmpfaenger,
  ) => Promise<void>;
  onInfoAktualisiert: (aktualisierteGesetze: GesetzDarstellung[]) => void;
  onDateiImportSchliessen: () => void;
  /** Wird VOR elementOeffnen aufgerufen, wenn ein Gesetz konkret über das
   *  Öffnen-Overlay geöffnet wird (Treffer- oder "neuer Tab"-Klick) – nutzt
   *  App.tsx, um Schritt 1→2 der Einführung (useEinfuehrung.ts) nur bei
   *  echter Navigation über die Suche abzuschließen, nicht bei jedem
   *  anderweitig schon offenen Gesetz (z. B. wiederhergestellte Tabs). */
  onOeffnenNavigation?: () => void;
  einfuehrungTeilaktion?: number;
  onKeineVerbindung?: (keineVerbindung: boolean) => void;
}

export function AppOverlayHost({
  textDarstellung,
  aktivesOverlay,
  onSchliessen,
  suchverzeichniseintraege: alleSuchverzeichniseintraege,
  suchverzeichnisWirdVorbereitet,
  suchverzeichnisWirdAktualisiert,
  ladeGesetz,
  aktiverTab,
  aktivesGesetz,
  einklappZustandRef,
  gesetzeskurzbefehle,
  oeffnenOverlayInitial,
  verlauf,
  verlaufNavigieren,
  elementOeffnen,
  gesetzesreferenzOeffnen,
  minimalistischerModus,
  onVolltextModusWechseln,
  onLoeschen,
  onExportieren,
  onUebersichtExportAktionAnmelden,
  onDateienAbgelegt,
  onGesetzeskurzbefehleGeaendert,
  onNeuLadenNachImport,
  onNeuLadenNachDateiImport,
  onInfoAktualisiert,
  onDateiImportSchliessen,
  onOeffnenNavigation,
  einfuehrungTeilaktion,
  onKeineVerbindung,
}: AppOverlayHostProps) {
  const suchverzeichniseintraege = alleSuchverzeichniseintraege.filter(
    (e) => e.status === 'in-ordnung',
  );
  return (
    <>
      {aktivesOverlay === 'uebersicht' && (
        <Gesetzesuebersicht
          gesetze={suchverzeichniseintraege}
          wirdVorbereitet={suchverzeichnisWirdVorbereitet}
          onSchliessen={onSchliessen}
          onOeffnen={(gesetzesreferenz) =>
            gesetzesreferenzOeffnen({ gesetzesreferenz, nurInstalliert: true })
          }
          onLoeschen={onLoeschen}
          onExportieren={onExportieren}
          onExportAktionAnmelden={onUebersichtExportAktionAnmelden}
          onDateienAbgelegt={onDateienAbgelegt}
          gesetzeskurzbefehle={gesetzeskurzbefehle}
          onGesetzeskurzbefehleGeaendert={onGesetzeskurzbefehleGeaendert}
        />
      )}

      {aktivesOverlay === 'aktualisieren' && (
        <AktualisierenOverlay
          gesetze={suchverzeichniseintraege}
          wirdVorbereitet={suchverzeichnisWirdVorbereitet}
          onSchliessen={onSchliessen}
          onInfoAktualisiert={onInfoAktualisiert}
        />
      )}

      {aktivesOverlay === 'tastenkuerzel' && <TastenkuerzelOverlay onSchliessen={onSchliessen} />}

      {aktivesOverlay === 'datenschutz' && <DatenschutzOverlay onSchliessen={onSchliessen} />}

      {aktivesOverlay === 'ueber' && <UeberOverlay onSchliessen={onSchliessen} />}

      {aktivesOverlay === 'importindizes' && <ImportindexOverlay onSchliessen={onSchliessen} />}

      {aktivesOverlay === 'gesetzInfo' && !!aktivesGesetz && (
        <GesetzInfoOverlay gesetz={aktivesGesetz} onSchliessen={onSchliessen} />
      )}

      {aktivesOverlay === 'oeffnen' && (
        <OeffnenOverlay
          einfuehrungGesperrt={
            einfuehrungTeilaktion !== undefined &&
            !istErlaubt(einfuehrungTeilaktion, 'suche-schliessen')
          }
          onKeineVerbindung={onKeineVerbindung}
          gesetze={[]}
          aktivesGesetz={typeof oeffnenOverlayInitial === 'string' ? (aktivesGesetz ?? null) : null}
          aktivesElementId={
            typeof oeffnenOverlayInitial === 'string' && aktivesGesetz
              ? einklappZustandRef.current[
                  aktiverTab?.id + '-' + gesetzesreferenzSchluessel(aktivesGesetz)
                ]?.aktivesElementId
              : undefined
          }
          initialInput={
            typeof oeffnenOverlayInitial === 'string'
              ? oeffnenOverlayInitial
              : oeffnenOverlayInitial.suchtext
          }
          initialMeldung={
            typeof oeffnenOverlayInitial === 'string' ? undefined : oeffnenOverlayInitial.meldung
          }
          key={
            typeof oeffnenOverlayInitial === 'string'
              ? 'normal'
              : `${oeffnenOverlayInitial.suchtext}:${oeffnenOverlayInitial.meldung}`
          }
          onSchliessen={onSchliessen}
          onInstalliertOeffnen={(gesetzesreferenz, xmlId, neuerTab) => {
            onOeffnenNavigation?.();
            gesetzesreferenzOeffnen(
              {
                gesetzesreferenz,
                xmlId,
                nurInstalliert: true,
                ...(einfuehrungTeilaktion !== undefined &&
                istErlaubt(einfuehrungTeilaktion, 'suche-navigieren')
                  ? { favoritfaehigeStartnorm: true as const }
                  : {}),
              },
              neuerTab ? 'immer-neu' : 'aktiver-tab',
            );
          }}
          onGesetzOeffnen={(gesetz, normXmlId) => {
            onOeffnenNavigation?.();
            elementOeffnen({
              gesetz,
              xmlId: normXmlId,
              modus: 'aktiver-tab',
            });
          }}
          onNeuenTabOeffnen={(gesetz, normXmlId) => {
            onOeffnenNavigation?.();
            elementOeffnen({
              gesetz,
              xmlId: normXmlId,
              modus: 'immer-neu',
            });
          }}
          gesetzeskurzbefehle={gesetzeskurzbefehle}
        />
      )}

      <Volltextsuche
        modus={
          aktivesOverlay === 'volltextAlle' || aktivesOverlay === 'volltextSuche'
            ? aktivesOverlay
            : null
        }
        aktivesGesetz={aktivesGesetz}
        suchverzeichniseintraege={alleSuchverzeichniseintraege}
        suchverzeichnisWirdVorbereitet={suchverzeichnisWirdVorbereitet}
        suchverzeichnisWirdAktualisiert={suchverzeichnisWirdAktualisiert}
        ladeGesetz={ladeGesetz}
        onSchliessen={onSchliessen}
        onNormImAktivenGesetzOeffnen={(gesetz, normXmlId) =>
          elementOeffnen({ gesetz, xmlId: normXmlId, modus: 'aktiver-tab' })
        }
        onInstallierteNormOeffnen={(gesetzesreferenz, normXmlId) =>
          gesetzesreferenzOeffnen({ gesetzesreferenz, xmlId: normXmlId, nurInstalliert: true })
        }
        minimalistischerModus={minimalistischerModus}
        onModusWechseln={onVolltextModusWechseln}
      />

      {aktivesOverlay === 'verlauf' && !!aktiverTab && (
        <VerlaufOverlay
          textDarstellung={textDarstellung}
          verlauf={verlauf ?? leererVerlauf()}
          ladeGesetz={ladeGesetz}
          onSchliessen={onSchliessen}
          onOeffnen={(gesetzesreferenz, normXmlId) => {
            verlaufNavigieren(
              aktiverTab.id,
              { gesetzesreferenz, xmlId: normXmlId },
              (ziel, melden) =>
                gesetzesreferenzOeffnen(
                  { ...ziel, ohneVerlauf: true },
                  'immer-aktiver-tab',
                  aktiverTab.id,
                  melden,
                ),
            );
          }}
          onNeuenTabOeffnen={(gesetzesreferenz, normXmlId) => {
            gesetzesreferenzOeffnen({ gesetzesreferenz, xmlId: normXmlId }, 'immer-neu');
          }}
        />
      )}

      {aktivesOverlay === 'favoritenHinzufuegen' && !!aktivesGesetz && (
        <Suspense
          fallback={
            <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_KOMPAKT}>
              <OverlayKopfzeile
                icon={Star}
                titel={`Favoriten hinzufügen: ${aktivesGesetz.kurztitel}`}
              />
            </OverlayRahmen>
          }
        >
          <FavoritenHinzufuegenOverlay gesetz={aktivesGesetz} onSchliessen={onSchliessen} />
        </Suspense>
      )}
      {aktivesOverlay === 'export' && (
        <ExportOverlay
          aktuellesGesetz={aktivesGesetz ? referenzVon(aktivesGesetz) : null}
          onSchliessen={onSchliessen}
        />
      )}

      {aktivesOverlay === 'dateiImport' && (
        <DateiImportOverlay
          onSchliessen={onDateiImportSchliessen}
          onNeuLaden={onNeuLadenNachDateiImport ?? onNeuLadenNachImport}
        />
      )}
    </>
  );
}
