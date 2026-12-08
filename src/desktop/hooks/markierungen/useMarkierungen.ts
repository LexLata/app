// useMarkierungen.ts
//
// Desktop-Adapter des gemeinsamen Markierungskerns (useMarkierungshistorie): löst
// das Gesetz des aktiven Tabs auf, liest die DOM-Auswahl, synchronisiert das native
// Menü und übernimmt bestätigte Aktionen der Hilfsfenster in die Historie.

import type { useAppTabs as Tabsteuerung } from '@/desktop/hooks/tabs/useAppTabs';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { RefObject } from 'react';
import { useEffect } from 'react';
import { zeigeBanner } from '@/lib/banner/banner.index';
import type { Tab } from '@/lib/domain/app/appTypes';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { ausgangsstelleNichtEindeutigMeldung } from '@/lib/markierungen/eintrag/eintrag.index';
import type { Markierungsverfuegbarkeit } from '@/hooks/markierungen/aktionskern/aktionskern.index';
import { useMarkierungshistorie } from '@/hooks/markierungen/useMarkierungshistorie';
import { registriereMarkierungsHistorienEmpfang } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { ermittleAuswahl } from '@/lib/domain/textpfad/textpfad.index';
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import { setzeAktiv } from '@/desktop/lib/plattform/menu/menu.index';
import { zeigeMarkierungenDeaktiviertBanner } from '@/hooks/einstellungen/useMarkierungenDeaktiviert';

/** Ohne geöffnetes Gesetz ist nur eine tatsächliche Markierungsanfrage ein Fehler. */
function zeigeAdressierungsfehlerBeiAuswahl() {
  if (window.getSelection()?.toString().trim()) {
    zeigeBanner({
      art: 'bedienhinweis',
      text: ausgangsstelleNichtEindeutigMeldung,
      typ: 'warnung',
    });
  }
}

// Ohne Re-Render: "Markierung rückgängig"/"…wiederholen" (menu.rs) sind grau,
// wenn nichts rückgängig zu machen bzw. zu wiederholen ist.
function syncUndoRedoMenuStatus({ kannRueckgaengig, kannWiederholen }: Markierungsverfuegbarkeit) {
  try {
    setzeAktiv('markierung-rueckgaengig', kannRueckgaengig);
    setzeAktiv('markierung-wiederholen', kannWiederholen);
  } catch (fehler) {
    console.error('Markierungsmenü konnte nicht aktualisiert werden:', fehler);
  }
}

interface MarkierungenOptionen {
  holeTabGesetz: ReturnType<typeof Tabsteuerung>['holeTabGesetz'];
  tabsRef: RefObject<Tab[]>;
  aktiverTabIdRef: RefObject<string | null>;
  /** Einstellung "Markierungen deaktivieren" (siehe
   *  useMarkierungenDeaktiviert.ts) – bei true bricht markieren() ab; zeigt
   *  dabei ein Banner, aber NUR wenn tatsächlich Text ausgewählt war (siehe
   *  dort), sonst still (kein Banner bei jedem versehentlichen ⌘U ohne
   *  Auswahl). */
  markierungenDeaktiviertRef: RefObject<boolean>;
}

export function useMarkierungen({
  holeTabGesetz,
  tabsRef,
  aktiverTabIdRef,
  markierungenDeaktiviertRef,
}: MarkierungenOptionen) {
  function aktiverTab() {
    return aktiverTabIdRef.current
      ? tabsRef.current.find((t) => t.id === aktiverTabIdRef.current)
      : null;
  }
  const { aktionen: kern, fuehreAus } = useMarkierungshistorie({
    onVerfuegbarkeitAendern: syncUndoRedoMenuStatus,
    liesAktivesGesetz: () => holeTabGesetz(aktiverTab()),
  });

  // Einmalig beim Mount: Die Menüpunkte sind im nativen Menü zunächst hart auf
  // aktiv gesetzt (Rust kennt die Historie beim Menüaufbau noch nicht).
  useEffect(() => {
    syncUndoRedoMenuStatus(kern.verfuegbarkeit());
  }, [kern]);

  // Nimmt bestätigte Aktionen der Hilfsfenster (Verweismarkierung, Kommentar)
  // entgegen; jede neue Aktion leert den Redo-Stack.
  useEffect(() => {
    let abgebrochen = false;
    const unlisten: Array<() => void> = [];
    void (async () => {
      const fn = await registriereMarkierungsHistorienEmpfang((aktion) => {
        if (abgebrochen) throw new Error('Historienempfang wurde abgemeldet');
        kern.uebernimmBestaetigteAktion(aktion);
      });
      if (abgebrochen) fn();
      else unlisten.push(fn);
      if (abgebrochen) return;
      const anmeldung = hoereGlobal('markierung-wegen-ueberlappung-abgelehnt', () => {
        void (async () => {
          const { zeigeUeberlappungsBanner } =
            await import('@/lib/markierungen/eintrag/eintrag.index');
          await zeigeUeberlappungsBanner();
        })();
      });
      unlisten.push(anmeldung.abmelden);
      await anmeldung.bereit;
    })().catch((fehler) => {
      console.error('Markierungsempfang konnte nicht angemeldet werden:', fehler);
    });
    return () => {
      abgebrochen = true;
      for (const abmelden of unlisten) abmelden();
    };
  }, [kern]);

  async function markieren(typ: 'unterstreichung' | 'hervorhebung') {
    if (markierungenDeaktiviertRef.current) {
      // Banner nur bei tatsächlich vorhandener Auswahl – kein Hinweis bei
      // versehentlichem ⌘U/⇧⌘U ohne Auswahl.
      if (window.getSelection()?.toString().trim()) {
        await zeigeMarkierungenDeaktiviertBanner();
      }
      return;
    }
    const gesetz = holeTabGesetz(aktiverTab());
    if (!gesetz) {
      zeigeAdressierungsfehlerBeiAuswahl();
      return;
    }
    await kern.markieren(gesetz, ermittleAuswahl(window.getSelection()), typ);
  }

  /** Rechtsklick/Auswahlleiste: löscht sofort ohne Bestätigung; Rückgängig
   *  fügt denselben Eintrag wieder ein. */
  async function handleMarkierungLoeschen(gesetz: Gesetzesreferenz, eintrag: MarkierungsEintrag) {
    await kern.loeschen(gesetz, eintrag);
  }

  return {
    handleUnterstreichen: () => markieren('unterstreichung'),
    handleHervorheben: () => markieren('hervorhebung'),
    handleMarkierungLoeschen,
    /** ⌘Z / Menü „Markierung rückgängig"; Erfolg mit Rückmeldung. */
    handleMarkierungRueckgaengig: async () => {
      await fuehreAus('rueckgaengig');
    },
    /** ⇧⌘Z / Menü „Markierung wiederholen"; Erfolg mit Rückmeldung. */
    handleMarkierungWiederholen: async () => {
      await fuehreAus('wiederholen');
    },
  };
}
