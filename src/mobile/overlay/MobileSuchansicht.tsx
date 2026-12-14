// MobileSuchansicht.tsx
//
// Mobile Einbettung der Suchansicht: Hauptansicht oder Suchoverlay (eine Overlay-Ebene).
// Jede Einbettung führt genau eine Suchsitzung über die gemeinsame Suchsteuerung; Norm öffnen
// und Volltextsuche sind wechselnde Ergebnisinhalte derselben Ebene. Zulässige Modus- und
// Bereichswechsel entwerten laufende Zielöffnungen der Einbettung über die gemeinsame
// Suchsteuerung; gesperrte Wechsel (laufender Import, gesperrte Ebene) bleiben wirkungslos.
// Platzhalter, Inhaltswahl, Moduswahl und Importsperre übernimmt die gemeinsame Suchansicht.
// Das Suchoverlay legt Suchmodus, Suchbereich und Suchtext in den Oberflächenzustand seiner
// Ebene (Rückkehrbanner) und meldet seinen Suchmodus an MobileApp (Tastenkürzelfreigaben).
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type ReactElement,
} from 'react';
import {
  suchkuerzelWirkung,
  suchzielFuerKuerzel,
  useAuftragsentwertung,
  useSuchzustand,
  wirksamesSuchziel,
  type Suchsitzung,
  type Suchziel,
} from '@/hooks/suchsteuerung/suchsteuerung.index';
import { erkenneMobilesAppTastenkuerzel } from '@/mobile/tastenkuerzel/mobileTastenkuerzel';
import { volltextIn } from './mobileOverlayArten';
import { EbenenKontext, useOverlayEbene } from './stapel/overlayEbene';
import type { OverlayOberflaeche } from './stapel/useOverlaySteuerung';
import type { useMobileVolltextsuche } from './useMobileVolltextsuche';
import { MobileSuchrahmen, type Suchrahmen } from './MobileSuchrahmen';

type Suche = ReturnType<typeof useSuchzustand>;

interface NormmodusInhalt {
  rahmen: Suchrahmen;
  suchtext: string;
  meldung?: string;
  ohneAktivesGesetz?: true;
  onVolltextWechseln?: () => void;
  onImportLaeuft: (laeuft: boolean) => void;
}

const NORMMODUS: Suchziel = { modus: 'normmodus' };

function suchzielVon(sitzung: Suchsitzung): Suchziel {
  return sitzung.modus === 'normmodus' ? NORMMODUS : volltextIn(sitzung.bereich === 'alleGesetze');
}

/**
 * Suchoverlay-Ebene: besitzt die Suchsitzung der Ebene und ergänzt den Oberflächenzustand
 * der Ebene um Suchmodus, Suchbereich und Suchtext. Meldet ihren Suchmodus (undefined beim
 * Schließen der Ebene) an den Aufrufer.
 */
export function MobileSuchoverlay({
  gesetzAktiv,
  onSuchmodusGeaendert,
  inhalt,
}: {
  gesetzAktiv: boolean;
  onSuchmodusGeaendert: (ebene: number, modus: Suchsitzung['modus'] | undefined) => void;
  inhalt: (suche: Suche) => ReactElement;
}) {
  const kontext = useOverlayEbene();
  const suche = useSuchzustand(gesetzAktiv);
  const { leseSitzung } = suche;
  const ebene = kontext.ebene;
  const registriere = ebene?.steuerung.registriereOberflaeche;
  const id = ebene?.id;
  // Weitere Oberflächenwerte des Ergebnisinhalts (Scrollposition, Meldung, Kontextfreiheit).
  const inhaltswerte = useRef<(() => OverlayOberflaeche) | null>(null);
  useLayoutEffect(() => {
    if (!registriere || id === undefined) return;
    return registriere(id, () => {
      const sitzung = leseSitzung();
      return {
        ...inhaltswerte.current?.(),
        ...(sitzung && { suchtext: sitzung.suchtext, suchziel: suchzielVon(sitzung) }),
      };
    });
  }, [registriere, id, leseSitzung]);
  const registriereInhalt = useCallback((_id: number, lesen: () => OverlayOberflaeche) => {
    inhaltswerte.current = lesen;
    return () => {
      if (inhaltswerte.current === lesen) inhaltswerte.current = null;
    };
  }, []);
  const modus = suche.sitzung?.modus;
  useLayoutEffect(() => {
    if (id !== undefined && modus) onSuchmodusGeaendert(id, modus);
  }, [id, modus, onSuchmodusGeaendert]);
  useLayoutEffect(() => {
    if (id !== undefined) return () => onSuchmodusGeaendert(id, undefined);
  }, [id, onSuchmodusGeaendert]);

  const innererKontext = ebene
    ? {
        ...kontext,
        ebene: {
          ...ebene,
          steuerung: { ...ebene.steuerung, registriereOberflaeche: registriereInhalt },
        },
      }
    : kontext;
  const ansicht: ReactElement = inhalt(suche);
  return <EbenenKontext.Provider value={innererKontext}>{ansicht}</EbenenKontext.Provider>;
}

export function MobileSuchansicht({
  suche,
  anfang,
  besitzer,
  gesetzAktiv,
  entwerteZieloeffnungen,
  suchwechsel,
  lexlataTastatur,
  oeffneMenue,
  volltext,
  normmodus,
}: {
  suche: Suche;
  /** Anfangszustand einer neuen Suchsitzung (Aufruf, Vorbelegung oder Wiederherstellung). */
  anfang?: OverlayOberflaeche;
  /** Ebene des Suchoverlays; ohne Ebene ist die Suchansicht die Hauptansicht. */
  besitzer?: number;
  /** Tatsächlich aktives Gesetz laut Navigation. */
  gesetzAktiv: boolean;
  /** Entwertet laufende Zielöffnungen dieser Einbettung. */
  entwerteZieloeffnungen: () => void;
  /** Meldet hier den Moduswechsel für Aufrufe von außen (Schlüssel: Ebene bzw. 'haupt'). */
  suchwechsel?: Map<number | 'haupt', (ziel: Suchziel) => void>;
  /** LexLata-Tastatur statt Systemtastatur je Suchmodus (Einstellung). */
  lexlataTastatur: Record<Suchsitzung['modus'], boolean>;
  oeffneMenue: () => void;
  volltext: ReturnType<typeof useMobileVolltextsuche>;
  normmodus: (inhalt: NormmodusInhalt) => ReactElement;
}) {
  const { aktiv, ebene } = useOverlayEbene();
  const { sitzung, leseSitzung, vorbelegen, aufrufen, setSuchtext } = suche;
  // Wirksame Wechselsperre der Suchansicht (laufender Import) für Wechsel von außen und Kürzel.
  const importLaeuft = useRef(false);
  const meldeWechselsperre = useCallback((gesperrt: boolean) => {
    importLaeuft.current = gesperrt;
  }, []);

  // Meldung und Kontextfreiheit eines Öffnen-Link-Fehlers gelten als Vorbelegung bis zum
  // ersten Wechsel; die Wiederherstellung übernimmt sie aus dem Oberflächenzustand.
  const beginne = useEffectEvent(() => {
    if (leseSitzung()) return;
    const suchtext = anfang?.suchtext ?? '';
    vorbelegen(
      anfang?.ohneAktivesGesetz
        ? { suchtext, meldung: anfang.meldung ?? '', ohneAktivesGesetz: true }
        : suchtext,
    );
    if (anfang?.suchziel?.modus === 'volltextmodus') aufrufen(anfang.suchziel);
  });
  useLayoutEffect(() => beginne(), []);

  // Zulässige Modus- und Bereichswechsel entwerten laufende Zielöffnungen über die gemeinsame
  // Suchsteuerung (wie auf Desktop).
  useAuftragsentwertung(sitzung?.auftrag, entwerteZieloeffnungen);
  const suchziel = sitzung && wirksamesSuchziel(sitzung, gesetzAktiv);
  const alleGesetze = suchziel?.modus === 'volltextmodus' && suchziel.bereich === 'alleGesetze';

  const { fordereGesamtsucheAn } = volltext;
  useLayoutEffect(() => {
    if (alleGesetze) fordereGesamtsucheAn();
  }, [alleGesetze, fordereGesamtsucheAn]);

  function wechsleModus(ziel: Suchziel) {
    aufrufen(ziel, {
      gesperrt: importLaeuft.current || ebene?.steuerung.istGesperrt(ebene.id) === true,
    });
  }
  function wechsle(ziel: Suchziel) {
    if (aktiv) wechsleModus(ziel);
  }
  // Aufruf von außen (z. B. Volltext-Kürzel über dem Menü), auch solange die Ebene verdeckt ist.
  const wechselVonAussen = useRef(wechsleModus);
  useLayoutEffect(() => {
    wechselVonAussen.current = wechsleModus;
  });
  useLayoutEffect(() => {
    if (!suchwechsel) return;
    const schluessel = besitzer ?? 'haupt';
    const wechsel = (ziel: Suchziel) => wechselVonAussen.current(ziel);
    suchwechsel.set(schluessel, wechsel);
    return () => {
      if (suchwechsel.get(schluessel) === wechsel) suchwechsel.delete(schluessel);
    };
  }, [suchwechsel, besitzer]);

  // Suchkürzel nach der gemeinsamen Regel: anderes Ziel wechselt, das wirksame Ziel schließt das
  // Suchoverlay (umschalten); in der Suchansicht als Hauptansicht bleibt es wirkungslos.
  const bedieneKuerzel = useEffectEvent((e: KeyboardEvent) => {
    const aktuell = leseSitzung();
    if (!aktiv || !aktuell || e.defaultPrevented || e.isComposing || e.key === 'Process') return;
    const ziel = suchzielFuerKuerzel(erkenneMobilesAppTastenkuerzel(e));
    if (!ziel) return;
    const wirkung = suchkuerzelWirkung(aktuell, ziel, {
      gesetzAktiv,
      umschalten: besitzer !== undefined,
    });
    // Wirkungsloses Cmd+O bleibt dem globalen Kürzel (Fokus ins Suchfeld der Hauptansicht).
    if (wirkung === 'keine' && ziel.modus === 'normmodus') return;
    e.preventDefault();
    if (e.repeat) return;
    if (wirkung === 'wechseln') wechsle(ziel);
    else if (wirkung === 'schliessen' && ebene) void ebene.steuerung.schliesseOberste(ebene.id);
  });
  useEffect(() => {
    if (!aktiv) return;
    const listener = (e: KeyboardEvent) => bedieneKuerzel(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [aktiv]);

  if (!sitzung || !suchziel) return null;
  const { modus, suchtext } = sitzung;
  const normmodusAktiv = modus === 'normmodus';
  const sucheingabe = { suchtext, setSuchtext };
  const kontextfrei = typeof sitzung.vorbelegung === 'string' ? undefined : sitzung.vorbelegung;
  return (
    <MobileSuchrahmen
      alsOverlay={besitzer !== undefined}
      titel={normmodusAktiv ? 'Gesetz oder Norm öffnen' : 'Volltextsuche'}
      beschriftung={normmodusAktiv ? 'Gesetz oder Norm eingeben' : 'Suchtext'}
      suchziel={suchziel}
      suchtext={suchtext}
      onSuchtextAendern={setSuchtext}
      lexlataTastatur={lexlataTastatur[modus]}
      oeffneMenue={oeffneMenue}
      moduswahl={{ kurztitel: volltext.kurztitel, wechseln: wechsleModus }}
      onWechselsperre={meldeWechselsperre}
      inhalt={(rahmen) => ({
        normmodusInhalt: ({ zumVolltext, onImportLaeuft }) =>
          normmodus({
            rahmen,
            suchtext,
            meldung: kontextfrei?.meldung || undefined,
            ohneAktivesGesetz: kontextfrei?.ohneAktivesGesetz,
            onVolltextWechseln: zumVolltext,
            onImportLaeuft,
          }),
        volltextInhalt: ({ zumNormmodus }) =>
          volltext.rendere({
            besitzer,
            rahmen,
            sucheingabe,
            alleGesetze,
            onZumOeffnen: zumNormmodus,
          }),
      })}
    />
  );
}
