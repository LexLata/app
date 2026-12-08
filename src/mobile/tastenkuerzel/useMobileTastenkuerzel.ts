// useMobileTastenkuerzel.ts
//
// Mobile Tastenkürzelsteuerung (Plan Mobile 1, Phase 1d): ein
// Tastaturlistener für App- und Sammlungsaktionen, der freigegebene Katalogkürzel (mobileTastenkuerzel.ts)
// kontextgebunden an die angebundenen Aktionen weitergibt. Nur die oberste
// aktive Ebene bzw. die unüberdeckte Hauptansicht erhält Befehle; der Kontext
// kommt aus MobileApp (abgeleitet aus Overlay-Stapel und Zielnavigation).
//
// - Vorrang: bereits behandelte Ereignisse (z. B. Eingabefeld), IME-Komposition.
// - preventDefault nur für tatsächlich beanspruchte Befehle; Wiederholungen
//   (gehaltene Taste) und eine noch laufende Sammlungsaktion werden
//   beansprucht, lösen aber keine weitere Aktion aus.
// - Esc schließt über den gemeinsamen Schließweg der Overlay-Steuerung genau
//   die oberste Ebene (Sperre, Bestätigung, Entfernen-Rückruf gelten dort).
// - Cmd/Strg+D schaltet das Lesezeichen des aktiven Elements um (bei nicht
//   speicherbarem Element mit Hinweis; ohne aktives Element unbeansprucht),
//   Cmd/Strg+Alt+Shift+D ruft die bestätigungspflichtige Sammellöschung auf
//   (beide in der unüberdeckten Textansicht oder im aktiven Lesezeichen-Overlay;
//   Sammellöschung nur bei vorhandenen Lesezeichen).
// - Ziffern und § öffnen „Gesetz oder Norm öffnen“ mit vorbelegtem Zeichen nur
//   aus der unüberdeckten Textansicht und nicht aus Eingabefeldern.
// - Cmd/Strg+, öffnet die mobilen Einstellungen wie der Menüeintrag, nur wenn der
//   Kontext es erlaubt und kein Eingabefeld fokussiert ist.

import { useEffect, useEffectEvent, useRef } from 'react';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Lesezeichen } from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { liesAktivesElement } from '@/lib/domain/aktives-element/aktives-element.index';
import { favoritUmschalten } from '@/hooks/favoriten/favoritAktionen';
import {
  alleLesezeichenLoeschenNachBestaetigung,
  lesezeichenUmschalten,
} from '@/hooks/lesezeichen/lesezeichenAktionen';
import {
  erkenneMobilesAppTastenkuerzel,
  type MobilesAppTastenkuerzelId,
} from './mobileTastenkuerzel';

interface MobileBefehlskontext {
  /** Eine Overlay-Ebene liegt oben und ist bedienbar. */
  overlayAktiv: boolean;
  /** Die Gesetzestextansicht ist unüberdeckt und bedienbar. */
  textansichtAktiv: boolean;
  /** Die Volltextsuche darf per Kürzel geöffnet werden (Hauptansicht, Öffnen oder Menü oben). */
  volltextsucheVerfuegbar: boolean;
  volltextsucheOben: boolean;
  /** Hauptansicht, Öffnen oder Menü oben. */
  gesetzesuebersichtVerfuegbar: boolean;
  /** Hauptansicht, Öffnen oder Menü oben. */
  exportbereichVerfuegbar: boolean;
  /** Einstellungen dürfen geöffnet werden (Hauptansicht, Öffnen oder Menü oben, nicht gesperrt). */
  einstellungenVerfuegbar: boolean;
  dateiImportVerfuegbar: boolean;
  aktualisierungVerfuegbar: boolean;
  /** Gesetz, dessen speicherbare Norm umgeschaltet werden darf; null: nicht im Kontext. */
  favoritenGesetz: Gesetzesreferenz | null;
  /** Gesetz, in dessen Kontext Lesezeichen-Kürzel gelten; null: nicht im Kontext. */
  lesezeichenGesetz: Gesetzesreferenz | null;
  /** Gemeinsamer Lesezeichenbestand (Umschaltrichtung, Sammellöschung nur wenn nicht leer). */
  lesezeichen: Lesezeichen[];
}

interface MobileTastenkuerzelAnbindung {
  kontext: MobileBefehlskontext;
  /** Schließweg der Overlay-Steuerung für die oberste Ebene. */
  schliesseOberste: () => Promise<boolean>;
  /** Öffnet die Volltextsuche im geöffneten Gesetz oder in allen Gesetzen. */
  oeffneVolltextsuche: (alleGesetze: boolean) => void;
  /** Öffnet „Gesetz oder Norm öffnen“ als Overlay mit vorbelegtem Suchtext. */
  oeffneOeffnen: (vorbelegung: string) => void;
  wechsleZumOeffnen: () => void;
  /** Öffnet „Gesetze verwalten“ als Vollbildoverlay. */
  oeffneGesetzesuebersicht: () => void;
  /** Öffnet den mobilen Exportbereich, wenn die aktuelle Ebene das erlaubt. */
  oeffneExportbereich: () => void;
  /** Öffnet die mobilen Einstellungen wie der Menüeintrag. */
  oeffneEinstellungen: () => void;
  oeffneAktualisieren: () => void;
  frageDateiImportAn: () => Promise<void>;
  /** Öffnet die Gesetzesinformation in der aktiven Textansicht. */
  oeffneGesetzesinformation: () => void;
  navigiereImVerlauf: (richtung: 'zurueck' | 'vorwaerts') => void;
  fuehreMarkierungshistorieAus: (richtung: 'rueckgaengig' | 'wiederholen') => Promise<void>;
}

/** Eingabefeld der bedienbaren Ebene fokussiert (in einer gerade ausgeblendeten,
 *  inerten Ebene zählt ein zurückgebliebener Fokus nicht). */
export function eingabeFokussiert(): boolean {
  const el = document.activeElement;
  if (el?.closest('[inert]')) return false;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

/** Cmd/Strg+, nur im Listenkontext und ohne gesperrte Ebene (z. B. laufender Export
 *  oder Import, offene native Rückfrage). */
export function einstellungenPerTasteVerfuegbar(
  listenoverlayVerfuegbar: boolean,
  overlays: {
    stapel: readonly { id: number }[];
    istGesperrt: (id: number) => boolean;
  },
) {
  return (
    listenoverlayVerfuegbar && !overlays.stapel.some((ebene) => overlays.istGesperrt(ebene.id))
  );
}

export function useMobileTastenkuerzel({
  kontext,
  schliesseOberste,
  oeffneOeffnen,
  wechsleZumOeffnen,
  oeffneGesetzesuebersicht,
  oeffneExportbereich,
  oeffneEinstellungen,
  oeffneAktualisieren,
  frageDateiImportAn,
  oeffneVolltextsuche,
  oeffneGesetzesinformation,
  navigiereImVerlauf,
  fuehreMarkierungshistorieAus,
}: MobileTastenkuerzelAnbindung) {
  // Laufende Sammlungsaktion je Kürzel: weitere Auslösungen bleiben wirkungslos.
  const laufend = useRef(new Set<MobilesAppTastenkuerzelId>());

  function einmalig(
    id: MobilesAppTastenkuerzelId,
    aktion: (() => Promise<unknown>) | null,
  ): (() => void) | null {
    if (laufend.current.has(id)) return () => {};
    if (!aktion) return null;
    return () => {
      laufend.current.add(id);
      void aktion().finally(() => laufend.current.delete(id));
    };
  }

  /** Umschalten für das aktive Element des angezeigten Gesetzes; null ohne aktives Element. */
  function umschaltAktion(
    gesetz: Gesetzesreferenz,
    umschalten: (aktiv: NonNullable<ReturnType<typeof liesAktivesElement>>) => Promise<boolean>,
  ): (() => Promise<boolean>) | null {
    const aktiv = liesAktivesElement(gesetz);
    return aktiv ? () => umschalten(aktiv) : null;
  }

  function lesezeichenAktion(
    id: 'lesezeichen-speichern' | 'alle-lesezeichen-entfernen',
    gesetz: Gesetzesreferenz,
  ): (() => Promise<unknown>) | null {
    if (id === 'lesezeichen-speichern')
      return umschaltAktion(gesetz, (aktiv) => lesezeichenUmschalten(aktiv, kontext.lesezeichen));
    return kontext.lesezeichen.length > 0 ? alleLesezeichenLoeschenNachBestaetigung : null;
  }

  function ohneEingabe(verfuegbar: boolean, aktion: () => void): (() => void) | null {
    return verfuegbar && !eingabeFokussiert() ? aktion : null;
  }

  function nurImGesetzestext(aktion: () => void): (() => void) | null {
    return kontext.textansichtAktiv && !eingabeFokussiert() ? aktion : null;
  }

  const oeffnenWechselVerfuegbar = kontext.overlayAktiv && kontext.volltextsucheOben;

  /** Aktion des Kürzels im aktuellen Kontext; null, wenn es nicht beansprucht wird. */
  function aktionFuer(id: MobilesAppTastenkuerzelId, taste: string): (() => void) | null {
    switch (id) {
      case 'overlays-schliessen':
        return kontext.overlayAktiv ? () => void schliesseOberste() : null;
      case 'oeffnen':
        if (oeffnenWechselVerfuegbar) return wechsleZumOeffnen;
        return kontext.textansichtAktiv ? () => oeffneOeffnen('') : null;
      case 'gesetzesuebersicht':
        return kontext.gesetzesuebersichtVerfuegbar ? oeffneGesetzesuebersicht : null;
      case 'gesetze-aktualisieren':
        return oeffneAktualisieren;
      case 'export':
        return oeffneExportbereich;
      case 'einstellungen':
        return ohneEingabe(kontext.einstellungenVerfuegbar, oeffneEinstellungen);
      case 'dateien-importieren':
        return () => void frageDateiImportAn();
      case 'volltext-suche':
      case 'volltext-alle':
        return kontext.volltextsucheVerfuegbar
          ? () => oeffneVolltextsuche(id === 'volltext-alle')
          : null;
      case 'gesetz-info':
        return nurImGesetzestext(oeffneGesetzesinformation);
      case 'oeffnen-vorbelegt':
      case 'oeffnen-paragraf':
        return nurImGesetzestext(() => oeffneOeffnen(taste));
      case 'verlauf-zurueck':
      case 'verlauf-vor':
        return nurImGesetzestext(() =>
          navigiereImVerlauf(id === 'verlauf-zurueck' ? 'zurueck' : 'vorwaerts'),
        );
      case 'markierung-rueckgaengig':
      case 'markierung-wiederholen':
        return nurImGesetzestext(
          () =>
            void fuehreMarkierungshistorieAus(
              id === 'markierung-rueckgaengig' ? 'rueckgaengig' : 'wiederholen',
            ),
        );
      case 'favorit-speichern':
        if (!kontext.favoritenGesetz) return null;
        return einmalig(id, umschaltAktion(kontext.favoritenGesetz, favoritUmschalten));
      case 'lesezeichen-speichern':
      case 'alle-lesezeichen-entfernen':
        return kontext.lesezeichenGesetz
          ? einmalig(id, lesezeichenAktion(id, kontext.lesezeichenGesetz))
          : null;
    }
  }

  const behandle = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.key === 'Process') return;
    const id = erkenneMobilesAppTastenkuerzel(e);
    if (
      id === 'gesetze-aktualisieren' &&
      (!kontext.aktualisierungVerfuegbar || eingabeFokussiert())
    )
      return;
    if (id === 'export' && (!kontext.exportbereichVerfuegbar || eingabeFokussiert())) return;
    if (id === 'dateien-importieren' && (!kontext.dateiImportVerfuegbar || eingabeFokussiert()))
      return;
    const aktion = id && aktionFuer(id, e.key);
    if (!aktion) return;
    e.preventDefault();
    if (!e.repeat) aktion();
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => behandle(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
