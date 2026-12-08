// Verbindet App-Aktionen mit Tabs, Öffnungssteuerung und Overlays.
// Verlaufsbefehle laufen über den Besitzer useVerlaufSteuerung; die Öffnungssteuerung
// prüft Ziel und Auftragsgültigkeit. Liste, Zeiger und Rückkehrmarke bleiben dort.

import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import { type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { AktivesOverlay, Tab } from '@/lib/domain/app/appTypes';
import type { useVerlaufSteuerung } from '@/hooks/verlauf/verlauf.index';
import type { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

interface AppAktionenOptionen {
  uebersichtExportAktionRef: RefObject<(() => void) | null>;
  tabsRef: RefObject<Tab[]>;
  aktiverTabIdRef: RefObject<string | null>;
  tabSchliessen: (tabId: string) => void;
  tabWiederherstellen: () => void;
  fensterSchliessen: () => void;
  verlaufNavigieren: ReturnType<typeof useVerlaufSteuerung>['verlaufNavigieren'];
  gesetzesreferenzOeffnen: ReturnType<typeof useGesetzOeffnen>['gesetzesreferenzOeffnen'];
  gesetzInfoInTabsPatchen: (gesetze: GesetzDarstellung[], referenzen: Gesetzesreferenz[]) => void;
  setAktivesOverlay: Dispatch<SetStateAction<AktivesOverlay | null>>;
}

export function useAppAktionen({
  uebersichtExportAktionRef,
  tabsRef,
  aktiverTabIdRef,
  tabSchliessen,
  tabWiederherstellen,
  fensterSchliessen,
  verlaufNavigieren,
  gesetzesreferenzOeffnen,
  gesetzInfoInTabsPatchen,
  setAktivesOverlay,
}: AppAktionenOptionen) {
  // Gegenstück für Aktualisierungen OHNE Inhaltsänderung (Kategorie
  // 'unveraendert', siehe useAktualisierungssteuerung.ts): patcht Liste und offene
  // Tabs direkt mit den übergebenen, bereits frischen Objekten – kein
  // Disk-Reload, kein Remount, Scrollposition bleibt erhalten. Für
  // inhaltliche Änderungen gibt es kein Gegenstück mehr HIER: das übernimmt
  // zentral useGesetzVerwaltung.ts über den 'gesetze-geaendert'-Broadcast.
  function gesetzInfoAktualisieren(aktualisierteGesetze: GesetzDarstellung[]) {
    gesetzInfoInTabsPatchen(aktualisierteGesetze, aktualisierteGesetze.map(referenzVon));
  }

  // Die Übersicht übernimmt ⌘E / Menü „Dateien exportieren…“ bei Auswahl oder gesperrten Aktionen.
  // Ohne angemeldete Aktion ersetzt das allgemeine Export-Overlay das offene Overlay.
  function handleExportOeffnen() {
    if (uebersichtExportAktionRef.current) {
      uebersichtExportAktionRef.current();
      return;
    }
    setAktivesOverlay('export');
  }

  function tabOderFensterSchliessen() {
    if (tabsRef.current.length > 1 && aktiverTabIdRef.current) {
      tabSchliessen(aktiverTabIdRef.current);
    } else {
      fensterSchliessen();
    }
  }

  function tabWiederherstellenAktuell() {
    tabWiederherstellen();
  }

  // Der Verlaufsbesitzer reiht Befehle; die Öffnungssteuerung meldet den
  // gültigen Abschluss. Erst dann werden Zeiger und Rückkehrmarke übernommen.
  function verlaufSchrittUndOeffnen(richtung: 'zurueck' | 'vorwaerts') {
    const tabId = aktiverTabIdRef.current;
    if (!tabId) return;
    verlaufNavigieren(tabId, richtung, (ziel, melden, wiederholungBeginnen) =>
      gesetzesreferenzOeffnen(
        { gesetzesreferenz: ziel.gesetzesreferenz, xmlId: ziel.xmlId, ohneVerlauf: true },
        'immer-aktiver-tab',
        tabId,
        melden,
        wiederholungBeginnen,
      ),
    );
  }

  return {
    gesetzInfoAktualisieren,
    handleExportOeffnen,
    tabOderFensterSchliessen,
    fensterSchliessen,
    tabWiederherstellenAktuell,
    verlaufSchrittUndOeffnen,
  };
}
