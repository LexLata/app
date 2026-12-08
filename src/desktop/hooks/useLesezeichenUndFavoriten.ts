// useLesezeichenUndFavoriten.ts
//
// Desktop-Anbindung der gemeinsamen Lesezeichen- und Favoritensteuerung
// (hooks/lesezeichen, hooks/favoriten): liefert Bestand und Favoritenversion,
// meldet Menübedingung und Normstatus an die native Menüleiste und stellt die
// Handler für useTastenkuerzel.ts, useMenueEvents.ts und die Einführung bereit.
//
// Ansichtskontext ist das aktive Element des aktiven Tabs; es wird App-seitig
// in einklappZustandRef (useAppTabs.ts) gehalten und hier nur über die
// übergebenen Refs gelesen, ohne eigene Quelle.

import type { useAppTabs as Tabsteuerung } from '@/desktop/hooks/tabs/useAppTabs';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { useEffect } from 'react';
import type { RefObject } from 'react';
import type { EinklappZustand, Tab } from '@/lib/domain/app/appTypes';
import { useLesezeichenBestand } from '@/hooks/useLesezeichenBestand';
import { useFavoritenVersion } from '@/hooks/favoriten/useFavoritenVersion';
import { favoritUmschalten } from '@/hooks/favoriten/favoritAktionen';
import {
  alleLesezeichenLoeschenNachBestaetigung,
  istLesezeichen,
  lesezeichenUmschalten,
} from '@/hooks/lesezeichen/lesezeichenAktionen';
import { setzeAktiv, meldeNormstatus } from '@/desktop/lib/plattform/menu/menu.index';
import {
  abonniereSpeicherbareNorm,
  liesSpeicherbareNorm,
  pruefeSpeicherbarkeit,
} from '@/lib/domain/aktives-element/aktives-element.index';

interface LesezeichenUndFavoritenOptionen {
  holeTabGesetz: ReturnType<typeof Tabsteuerung>['holeTabGesetz'];
  tabsRef: RefObject<Tab[]>;
  aktiverTabIdRef: RefObject<string | null>;
  einklappZustandRef: RefObject<Record<string, EinklappZustand>>;
}

export function useLesezeichenUndFavoriten({
  holeTabGesetz,
  tabsRef,
  aktiverTabIdRef,
  einklappZustandRef,
}: LesezeichenUndFavoritenOptionen) {
  const { lesezeichen, geladen: lesezeichenGeladen } = useLesezeichenBestand();
  const favoritenVersion = useFavoritenVersion();

  // Graut „Alle Lesezeichen löschen…“ über die Menü-ID „alle-lesezeichen-entfernen“
  // ein oder aus, je nachdem, ob überhaupt Lesezeichen vorhanden sind – läuft
  // bei jeder Änderung von `lesezeichen` (initiales Laden + jede
  // fensterübergreifende Änderung über useLesezeichenBestand) neu.
  useEffect(() => {
    setzeAktiv('alle-lesezeichen-entfernen', lesezeichen.length > 0);
  }, [lesezeichen]);

  // Häufige Normwechsel melden direkt an den Menüstore, ohne React-State.
  useEffect(() => {
    const melden = () => {
      const norm = liesSpeicherbareNorm();
      meldeNormstatus({
        bezeichnung: norm?.bezeichnung ?? null,
        ist_favorit: norm?.istFavorit ?? false,
        ist_lesezeichen: istLesezeichen(lesezeichen, norm),
      });
    };
    const abmelden = abonniereSpeicherbareNorm(melden);
    melden();
    return abmelden;
  }, [lesezeichen]);

  // Ansichtskontext des Desktops: Gesetz und aktives Element des aktiven Tabs,
  // bewertet über die gemeinsame Speicherbarkeitsprüfung (auch Überschriften
  // und Kurzform-Fehler, damit die gemeinsame Steuerung den Hinweis zeigt).
  function aktivesElementErmitteln() {
    const tab = aktiverTabIdRef.current
      ? tabsRef.current.find((t) => t.id === aktiverTabIdRef.current)
      : null;
    const gesetz = holeTabGesetz(tab);
    if (!tab?.gesetzesreferenz || !gesetz) return null;
    const schluessel = tab.id + '-' + gesetzesreferenzSchluessel(tab.gesetzesreferenz);
    const aktivesElementId = einklappZustandRef.current[schluessel]?.aktivesElementId;
    const el = aktivesElementId
      ? gesetz.elemente.find((e) => e.data.id === aktivesElementId)
      : undefined;
    return el ? pruefeSpeicherbarkeit(gesetz, el) : null;
  }

  function handleFavoritSpeichern(): Promise<boolean> {
    return favoritUmschalten(aktivesElementErmitteln());
  }

  function handleLesezeichenSpeichern(): Promise<boolean> {
    return lesezeichenUmschalten(aktivesElementErmitteln(), lesezeichen);
  }

  return {
    lesezeichen,
    lesezeichenGeladen,
    favoritenVersion,
    handleFavoritSpeichern,
    handleLesezeichenSpeichern,
    handleAlleLesezeichenEntfernen: alleLesezeichenLoeschenNachBestaetigung,
  };
}
