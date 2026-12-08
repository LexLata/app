// OverlayHost.tsx
//
// Rendert das aktive App-Overlay und verdrahtet seine Aktionen.
//
// Einstellungen ('einstellungen' als AktivesOverlay-Wert existiert seit der
// Umstellung auf ein eigenes Fenster nicht mehr) läuft komplett separat:
// eigenes Tauri-Fenster statt Overlay, siehe EinstellungenFenster.tsx
// (Fenster-Erzeugung: fenster/hilfsfenster.rs: einstellungen_fenster_oeffnen,
// Öffnen-Trigger: tauriHelpers.ts: einstellungenFensterOeffnen()).

import type { SuchverzeichnisAnzeige } from '@/hooks/useSuchverzeichnis';
import type { Aktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { Suspense, type RefObject } from 'react';
import { Star } from '@phosphor-icons/react';
import {
  OverlayKopfzeile,
  OverlayRahmen,
  OVERLAY_BREITE_KOMPAKT,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { EinklappZustand } from '@/lib/domain/app/appTypes';
import { istErlaubt } from '@/lib/domain/einfuehrung/einfuehrung.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import { Gesetzesuebersicht } from '@/desktop/components/hauptfenster/gesetze/gesetzesuebersicht/gesetzesuebersicht.index';
import { AktualisierenOverlay } from '@/desktop/components/hauptfenster/gesetze/aktualisieren-overlay/AktualisierenOverlay';
import { GesetzInfoOverlay } from '@/desktop/components/hauptfenster/gesetze/gesetzesinformation-overlay/GesetzInfoOverlay';
import { FavoritenHinzufuegenOverlay } from '@/desktop/components/seitenleisten/seitenleisten.index';
import { VerlaufOverlay } from '@/desktop/components/hauptfenster/verlauf-overlay/verlauf-overlay.index';
import { ImportindexOverlay } from '@/desktop/components/hauptfenster/importindex-overlay/importindex-overlay.index';
import { DatenschutzOverlay } from '@/desktop/components/hauptfenster/hilfe-overlays/DatenschutzOverlay';
import { UeberOverlay } from '@/desktop/components/hauptfenster/hilfe-overlays/UeberOverlay';
import { TastenkuerzelOverlay } from '@/desktop/components/hauptfenster/hilfe-overlays/TastenkuerzelOverlay';
import { OeffnenOverlay } from '@/desktop/components/hauptfenster/oeffnen-overlay/oeffnen-overlay.index';
import { Volltextsuche } from '@/desktop/components/hauptfenster/volltextsuche/volltextsuche.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AktivesOverlay,
  Navigationsziel,
  SuchOverlayVorbelegung,
  Tab,
  TabVerlauf,
} from '@/lib/domain/app/appTypes';
import { leererVerlauf } from '@/lib/domain/app/tabVerlauf';
import type { Gesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { DateiImportOverlay } from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';
import { ExportOverlay } from '@/desktop/components/hauptfenster/export-overlay/ExportOverlay';

import type { GesetzestextansichtProps } from '@/components/gesetzestextansicht/gesetzestextansicht.index';

type GesetzestextDarstellung = NonNullable<GesetzestextansichtProps['darstellung']>;

interface AppOverlayHostProps {
  textDarstellung: Pick<GesetzestextDarstellung, 'schriftart' | 'zeilenabstand' | 'blocksatz'> &
    Required<Pick<GesetzestextDarstellung, 'satzNeuZeile'>> & {
      schriftgroesse: number;
      silbentrennung: boolean;
    };
  aktivesOverlay: AktivesOverlay | null;
  onSchliessen: () => void;
  suchverzeichnis: SuchverzeichnisAnzeige & { wirdAktualisiert: boolean };
  ladeGesetz: GesetzLader;
  aktiverTab: Tab | null;
  aktivesGesetz?: GesetzDarstellung;
  einklappZustandRef: RefObject<Record<string, EinklappZustand>>;
  gesetzeskurzbefehle: Record<string, Gesetzeskurzbefehl>;
  oeffnenOverlayInitial: SuchOverlayVorbelegung;
  sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
  verlauf: TabVerlauf | undefined;
  verlaufNavigieren: ReturnType<
    typeof import('@/desktop/hooks/tabs/useAppTabs').useAppTabs
  >['verlaufNavigieren'];
  gesetzesreferenzOeffnen: ReturnType<typeof useGesetzOeffnen>['gesetzesreferenzOeffnen'];
  minimalistischerModus: boolean;
  onSuchmodusWechseln: (ziel: 'oeffnen' | 'volltextSuche' | 'volltextAlle') => void;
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
  aktualisierungssteuerung: Aktualisierungssteuerung;
  onDateiImportSchliessen: () => void;
  /** Wird aufgerufen, wenn ein Gesetz konkret über das Öffnen-Overlay
   *  geöffnet wird (Treffer- oder "neuer Tab"-Klick) – nutzt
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
  suchverzeichnis,
  ladeGesetz,
  aktiverTab,
  aktivesGesetz,
  einklappZustandRef,
  gesetzeskurzbefehle,
  oeffnenOverlayInitial,
  sucheingabe,
  verlauf,
  verlaufNavigieren,
  gesetzesreferenzOeffnen,
  minimalistischerModus,
  onSuchmodusWechseln,
  onLoeschen,
  onExportieren,
  onUebersichtExportAktionAnmelden,
  onDateienAbgelegt,
  onGesetzeskurzbefehleGeaendert,
  onNeuLadenNachImport,
  onNeuLadenNachDateiImport,
  aktualisierungssteuerung,
  onDateiImportSchliessen,
  onOeffnenNavigation,
  einfuehrungTeilaktion,
  onKeineVerbindung,
}: AppOverlayHostProps) {
  const suchverzeichniseintraege = suchverzeichnis.eintraege.filter(
    (e) => e.status === 'in-ordnung',
  );
  // Die Einführung benötigt auch bei „GG“ oder einer Präambel ein speicherbares Ziel.
  const einfuehrungsziel: Pick<Navigationsziel, 'favoritfaehigeStartnorm'> =
    einfuehrungTeilaktion !== undefined && istErlaubt(einfuehrungTeilaktion, 'suche-navigieren')
      ? { favoritfaehigeStartnorm: true }
      : {};
  return (
    <>
      {aktivesOverlay === 'uebersicht' && (
        <Gesetzesuebersicht
          gesetze={suchverzeichniseintraege}
          wirdVorbereitet={suchverzeichnis.wirdVorbereitet}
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
          wirdVorbereitet={suchverzeichnis.wirdVorbereitet}
          onSchliessen={onSchliessen}
          steuerung={aktualisierungssteuerung}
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
          suchverzeichnis={suchverzeichnis}
          einfuehrungGesperrt={
            einfuehrungTeilaktion !== undefined &&
            !istErlaubt(einfuehrungTeilaktion, 'suche-schliessen')
          }
          onKeineVerbindung={onKeineVerbindung}
          onVolltextWechseln={
            minimalistischerModus ? undefined : () => onSuchmodusWechseln('volltextSuche')
          }
          volltextWechselGesperrt={einfuehrungTeilaktion !== undefined}
          gesetze={[]}
          aktivesGesetz={typeof oeffnenOverlayInitial === 'string' ? (aktivesGesetz ?? null) : null}
          aktivesElementId={
            typeof oeffnenOverlayInitial === 'string' && aktivesGesetz
              ? einklappZustandRef.current[
                  aktiverTab?.id + '-' + gesetzesreferenzSchluessel(aktivesGesetz)
                ]?.aktivesElementId
              : undefined
          }
          sucheingabe={sucheingabe}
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
              { gesetzesreferenz, xmlId, nurInstalliert: true, ...einfuehrungsziel },
              neuerTab ? 'immer-neu' : 'aktiver-tab',
            );
          }}
          onImportangebotOeffnen={(gesetzesreferenz, { melden, ...suchimport }, neuerTab) =>
            gesetzesreferenzOeffnen(
              { gesetzesreferenz, ...einfuehrungsziel },
              neuerTab ? 'immer-neu' : 'aktiver-tab',
              undefined,
              (erfolg, grund) => {
                if (erfolg || grund === 'normziel') onOeffnenNavigation?.();
                melden(erfolg, grund);
              },
              undefined,
              suchimport,
            )
          }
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
        suchverzeichniseintraege={suchverzeichnis.eintraege}
        suchverzeichnisWirdVorbereitet={suchverzeichnis.wirdVorbereitet}
        suchverzeichnisWirdAktualisiert={suchverzeichnis.wirdAktualisiert}
        ladeGesetz={ladeGesetz}
        onSchliessen={onSchliessen}
        ausgangsTabId={aktiverTab?.id}
        onNormOeffnen={(gesetzesreferenz, xmlId, modus, onErfolg) =>
          gesetzesreferenzOeffnen(
            { gesetzesreferenz, xmlId, nurInstalliert: true, exaktesNormziel: true },
            modus === 'volltextSuche' ? 'aktiver-tab' : undefined,
            aktiverTab?.id,
            (erfolg) => {
              if (erfolg) onErfolg();
            },
          )
        }
        minimalistischerModus={minimalistischerModus}
        onModusWechseln={einfuehrungTeilaktion === undefined ? onSuchmodusWechseln : undefined}
        onZumOeffnen={
          einfuehrungTeilaktion === undefined ? () => onSuchmodusWechseln('oeffnen') : undefined
        }
        sucheingabe={sucheingabe}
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
              (ziel, melden, wiederholungBeginnen) =>
                gesetzesreferenzOeffnen(
                  { ...ziel, ohneVerlauf: true },
                  'immer-aktiver-tab',
                  aktiverTab.id,
                  melden,
                  wiederholungBeginnen,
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
