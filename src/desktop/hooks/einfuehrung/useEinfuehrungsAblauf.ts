// useEinfuehrungsAblauf.ts
//
// Bündelt die komplette Ablaufsteuerung der Einführung (useEinfuehrung.ts),
// die vorher direkt in App.tsx lag – aus App.tsx ausgelagert, damit dort nur
// noch der Hook-Aufruf plus die Weiterreichung der Rückgabewerte an JSX/
// useTastenkuerzel/useMenueEvents steht (siehe App.tsx-Kopfkommentar:
// "App.tsx bleibt dünn").
//
// Die Fortschritts-ERKENNUNG bleibt bewusst hier (nicht in useEinfuehrung.ts
// selbst, siehe dortiger Kopfkommentar) – dieser Hook ist die Stelle, die
// alle dafür nötigen Signale (favoritenStatus, klappstufenStatus, aktivesOverlay)
// von App.tsx entgegennimmt.

import type { useAppTabs as Tabsteuerung } from '@/desktop/hooks/tabs/useAppTabs';
import { istErlaubt } from '@/lib/domain/einfuehrung/einfuehrung.index';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { AktivesOverlay, EinklappZustand, Tab } from '@/lib/domain/app/appTypes';
import { useEinfuehrung } from '@/desktop/hooks/einfuehrung/useEinfuehrung';
import type { useSeitenleistenStatus } from '@/desktop/hooks/useSeitenleistenStatus';
import { useAktuellerWertRef } from '@/hooks/utils/useAktuellerWertRef';
import type { Suchziel } from '@/hooks/suchsteuerung/suchsteuerung.index';

interface EinfuehrungsAblaufOptionen {
  favoritenStatus: { istAktuellFavorit: boolean; favoritenleisteSichtbar: boolean };
  klappstufenStatus: ReturnType<typeof useSeitenleistenStatus>['klappstufenStatus'];
  klappstufenStatusRef: ReturnType<typeof useSeitenleistenStatus>['klappstufenStatusRef'];
  aktivesOverlay: AktivesOverlay | null;
  /** Wirksames Suchziel der laufenden Suchsitzung (nur bei Overlay 'suche'). */
  suchziel?: Suchziel | null;
  holeTabGesetz: ReturnType<typeof Tabsteuerung>['holeTabGesetz'];
  tabsRef: RefObject<Tab[]>;
  aktiverTabIdRef: RefObject<string | null>;
  einklappZustandRef: RefObject<Record<string, EinklappZustand>>;
  handleFavoritSpeichern: () => Promise<boolean>;
  handleLesezeichenSpeichern: () => Promise<boolean>;
  leistenTauschen: boolean;
  minimalistischerModus: boolean;
}

export function useEinfuehrungsAblauf({
  favoritenStatus,
  holeTabGesetz,
  tabsRef,
  aktiverTabIdRef,
  einklappZustandRef,
  klappstufenStatus,
  klappstufenStatusRef,
  aktivesOverlay,
  suchziel,
  handleFavoritSpeichern,
  handleLesezeichenSpeichern,
  leistenTauschen,
  minimalistischerModus,
}: EinfuehrungsAblaufOptionen) {
  const einfuehrung = useEinfuehrung();
  const {
    aktiv: einfuehrungAktiv,
    teilaktion: einfuehrungTeilaktion,
    fertig: einfuehrungFertig,
    naechsteTeilaktion: einfuehrungNaechsteTeilaktion,
    beenden: einfuehrungBeenden,
    neuStarten: einfuehrungNeuStarten,
    sperren: einfuehrungSperren,
  } = einfuehrung;

  // Suchfehler und Sprechblase teilen diesen flüchtigen Zustand; kein Persistieren.
  const [keineVerbindung, setKeineVerbindung] = useState(false);
  // Nach Wert statt Identität vergleichen: Ein neues, gleiches Suchziel setzt nicht zurück.
  const suchzielSchluessel = !suchziel
    ? null
    : suchziel.modus === 'normmodus'
      ? suchziel.modus
      : suchziel.bereich;
  useEffect(() => {
    setKeineVerbindung(false);
  }, [einfuehrungAktiv, einfuehrungTeilaktion, aktivesOverlay, suchzielSchluessel]);

  // Ohne diese Refs würden ⇧⌘D/⌘D (useTastenkuerzel.ts) und die
  // entsprechenden Menüpunkte (useMenueEvents.ts) die Einführung nie
  // voranschalten, weil beide ihre Handler nur einmal mit leerem
  // Deps-Array registrieren.
  const einfuehrungAktivRef = useAktuellerWertRef(einfuehrungAktiv);
  const einfuehrungTeilaktionRef = useAktuellerWertRef(einfuehrungTeilaktion);

  const favoritenStatusRef = useRef(favoritenStatus);
  useEffect(() => {
    favoritenStatusRef.current = favoritenStatus;
  }, [favoritenStatus]);

  // Nur der laufende Aufruf besitzt diese Sperre; Normwechsel bleiben möglich.
  const speicherungLaeuftRef = useRef(false);
  const ablaufStandRef = useRef(0);
  useEffect(() => {
    ablaufStandRef.current += 1;
  }, [einfuehrungAktiv, einfuehrungTeilaktion]);

  const aktiveNormIdentitaet = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === aktiverTabIdRef.current);
    const tabGesetz = holeTabGesetz(tab);
    if (!tab?.gesetzesreferenz || !tabGesetz) return undefined;
    const referenz = gesetzesreferenzSchluessel(tab.gesetzesreferenz);
    const aktivesElementId = einklappZustandRef.current[tab.id + '-' + referenz]?.aktivesElementId;
    const element = tabGesetz.elemente.find((e) => e.data.id === aktivesElementId);
    return element ? JSON.stringify([referenz, element.data.xmlId]) : undefined;
  }, [holeTabGesetz, tabsRef, aktiverTabIdRef, einklappZustandRef]);

  const speichernMitErfolgspruefung = useCallback(
    async (art: 'favorit' | 'lesezeichen') => {
      if (!einfuehrungAktivRef.current) {
        await (art === 'favorit' ? handleFavoritSpeichern() : handleLesezeichenSpeichern());
        return;
      }
      if (speicherungLaeuftRef.current) return;
      speicherungLaeuftRef.current = true;
      const aktiv = einfuehrungAktivRef.current;
      const teilaktion = einfuehrungTeilaktionRef.current;
      const stand = ablaufStandRef.current;
      const ziel = aktiveNormIdentitaet();
      const warFavorit = favoritenStatusRef.current.istAktuellFavorit;
      try {
        const erfolg = await (art === 'favorit'
          ? handleFavoritSpeichern()
          : handleLesezeichenSpeichern());
        if (
          !erfolg ||
          !aktiv ||
          !einfuehrungAktivRef.current ||
          einfuehrungTeilaktionRef.current !== teilaktion ||
          ablaufStandRef.current !== stand ||
          !ziel ||
          aktiveNormIdentitaet() !== ziel
        )
          return;
        if (art === 'favorit' && teilaktion === 2) {
          einfuehrungNaechsteTeilaktion(warFavorit ? 4 : undefined);
        } else if (
          (art === 'favorit' && teilaktion === 3 && warFavorit) ||
          (art === 'lesezeichen' && teilaktion === 4)
        ) {
          einfuehrungNaechsteTeilaktion();
        }
      } finally {
        speicherungLaeuftRef.current = false;
      }
    },
    [
      handleFavoritSpeichern,
      handleLesezeichenSpeichern,
      aktiveNormIdentitaet,
      einfuehrungAktivRef,
      einfuehrungTeilaktionRef,
      einfuehrungNaechsteTeilaktion,
    ],
  );
  const favoritSpeichernMitEinfuehrung = useCallback(
    () => speichernMitErfolgspruefung('favorit'),
    [speichernMitErfolgspruefung],
  );
  const lesezeichenSpeichernMitEinfuehrung = useCallback(
    () => speichernMitErfolgspruefung('lesezeichen'),
    [speichernMitErfolgspruefung],
  );

  // Teilaktion 0 → 1: Suchoverlay geöffnet.
  useEffect(() => {
    if (einfuehrungAktiv && einfuehrungTeilaktion === 0 && suchziel?.modus === 'normmodus') {
      einfuehrungNaechsteTeilaktion();
    }
  }, [suchziel, einfuehrungAktiv, einfuehrungTeilaktion, einfuehrungNaechsteTeilaktion]);

  // Teilaktion 1 → 2: Gesetz über das Suchoverlay geöffnet. Bewusst
  // aktionsbasiert direkt im Navigations-Callback (siehe
  // onOeffnenNavigation unten), NICHT über einen auf gesetzOffen
  // wartenden Effect: war schon vor Start der Einführung ein Gesetz offen
  // (z. B. wiederhergestellte Tabs) oder öffnet die Suche eine Norm im
  // BEREITS aktiven Gesetz (bloße Ziffern-Eingabe), ändert sich gesetzOffen
  // gar nicht erst (bleibt durchgehend true) – ein Effect mit gesetzOffen
  // in den Abhängigkeiten hätte die Weiterschaltung dann nie bemerkt, weil
  // ein reines Ref-Signal (ohne begleitende State-Änderung) keinen
  // Re-Render/erneuten Effect-Lauf auslöst.
  const onOeffnenNavigation = useCallback(() => {
    if (einfuehrungAktivRef.current && einfuehrungTeilaktionRef.current === 1)
      einfuehrungNaechsteTeilaktion();
  }, [einfuehrungNaechsteTeilaktion, einfuehrungAktivRef, einfuehrungTeilaktionRef]);

  // Teilaktion 5: Ein einzelnes Element wurde eingeklappt. Für die globalen
  // Klapp-Aktionen ist diese Zustandsmeldung ausdrücklich kein Erfolgssignal.
  const meldeEinklappAenderung = useCallback(
    (groesse: number) => {
      if (einfuehrungAktiv && einfuehrungTeilaktion === 5 && groesse > 0) {
        einfuehrungNaechsteTeilaktion(6);
      }
    },
    [einfuehrungAktiv, einfuehrungTeilaktion, einfuehrungNaechsteTeilaktion],
  );

  // Teilaktionen 6/7: Nur die gemeinsame globale Aktion von Button und
  // Tastenkürzel schaltet weiter. Einzelnes Klappen tut dies nicht.
  const klappeMitEinfuehrung = useCallback(
    (richtung: 'auf' | 'zu') => {
      const status = klappstufenStatusRef.current;
      if (!status) return;
      const teilaktion = einfuehrungTeilaktionRef.current;
      const aktiv = einfuehrungAktivRef.current;
      const kannKlappen = richtung === 'zu' ? status.kannZuklappen : status.kannAufklappen;
      if (aktiv && !kannKlappen) return;
      if (richtung === 'zu') status.zuklappen();
      else status.aufklappen();
      if (
        aktiv &&
        einfuehrungAktivRef.current &&
        einfuehrungTeilaktionRef.current === teilaktion &&
        ((teilaktion === 6 && richtung === 'zu') || (teilaktion === 7 && richtung === 'auf'))
      ) {
        einfuehrungNaechsteTeilaktion(teilaktion + 1);
      }
    },
    [
      klappstufenStatusRef,
      einfuehrungAktivRef,
      einfuehrungTeilaktionRef,
      einfuehrungNaechsteTeilaktion,
    ],
  );
  const zuklappenMitEinfuehrung = useCallback(
    () => klappeMitEinfuehrung('zu'),
    [klappeMitEinfuehrung],
  );
  const aufklappenMitEinfuehrung = useCallback(
    () => klappeMitEinfuehrung('auf'),
    [klappeMitEinfuehrung],
  );

  // Ausnahme: Ist die geforderte Klapp-Aktion nicht (mehr) möglich, wird
  // die Teilaktion übersprungen. Ohne Meldung der Ansicht noch nicht urteilen.
  useEffect(() => {
    if (!einfuehrungAktiv) return;
    const status = klappstufenStatusRef.current;
    if (!status) return;
    if (einfuehrungTeilaktion === 6 && !status.kannZuklappen) {
      einfuehrungNaechsteTeilaktion(7);
    } else if (einfuehrungTeilaktion === 7 && !status.kannAufklappen) {
      einfuehrungNaechsteTeilaktion(8);
    }
  }, [
    einfuehrungAktiv,
    einfuehrungTeilaktion,
    klappstufenStatus,
    klappstufenStatusRef,
    einfuehrungNaechsteTeilaktion,
  ]);

  // Während der Einführung erzwungenes Standardlayout (siehe
  // Konversationsvorgabe: unabhängig von zuvor gewählten Einstellungen).
  const leistenTauschenEffektiv = einfuehrungAktiv ? false : leistenTauschen;
  const minimalistischerModusEffektiv = einfuehrungAktiv ? false : minimalistischerModus;

  // Buttons, die im jeweils aktuellen Einführungs-Teilaktion anklickbar sein
  // dürfen (alle anderen bleiben gesperrt – siehe Lesezeichenleiste.tsx).
  // Bereits hier auf undefined reduziert (statt roh + Ternary in App.tsx),
  // damit App.tsx die Prop direkt durchreichen kann.
  const einfuehrungErlaubtFuerUI = einfuehrungAktiv
    ? {
        suche: istErlaubt(einfuehrungTeilaktion, 'suche-zeigen'),
        favorit: istErlaubt(einfuehrungTeilaktion, 'favorit-speichern'),
        lesezeichen: istErlaubt(einfuehrungTeilaktion, 'lesezeichen-speichern'),
        zuklappen: istErlaubt(einfuehrungTeilaktion, 'alles-zuklappen'),
        aufklappen: istErlaubt(einfuehrungTeilaktion, 'alles-aufklappen'),
      }
    : undefined;

  return {
    einfuehrungTeilaktionFuerSuche: einfuehrungAktiv ? einfuehrungTeilaktion : undefined,
    onKeineVerbindung: setKeineVerbindung,
    keineVerbindung,
    einfuehrungAktiv,
    einfuehrungTeilaktion,
    einfuehrungFertig,
    einfuehrungBeenden,
    einfuehrungNeuStarten,
    einfuehrungAktivRef,
    einfuehrungTeilaktionRef,
    favoritSpeichernMitEinfuehrung,
    lesezeichenSpeichernMitEinfuehrung,
    onOeffnenNavigation,
    meldeEinklappAenderung,
    zuklappenMitEinfuehrung,
    aufklappenMitEinfuehrung,
    leistenTauschenEffektiv,
    minimalistischerModusEffektiv,
    einfuehrungErlaubtFuerUI,
    // Für Gesetzestextansicht.tsx: dort weiterhin direkt gebraucht (undefined
    // außerhalb der Einführung, siehe Gesetzestextansicht.types.ts).
    einfuehrungSperrenFuerGesetzestextansicht: einfuehrungAktiv ? einfuehrungSperren : undefined,
    einfuehrungFavoritErlaubtFuerGesetzestextansicht:
      !einfuehrungAktiv || istErlaubt(einfuehrungTeilaktion, 'favorit-speichern'),
  };
}
