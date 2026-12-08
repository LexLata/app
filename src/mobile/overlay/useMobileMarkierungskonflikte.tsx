// Verbindet dieselbe Konfliktansicht mit Menü, mobiler Übersicht und Teiloverlays.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import {
  abonniereBannerStand,
  bannerAktualisieren,
  bannerSchliessen,
  leseBannerStand,
  zeigeBanner,
} from '@/lib/banner/banner.index';
import { DotsThree } from '@phosphor-icons/react';
import {
  leseDateiImportZustand,
  verwerfeDateiImportErgebnis,
} from '@/lib/import-export/import-export.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import {
  Konfliktlisteninhalt,
  useKonfliktansicht,
} from '@/components/markierungskonfliktansicht/markierungskonfliktansicht.index';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';
import { MobileOverlayRahmen } from './MobileOverlayRahmen';
import type { OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlaySteuerung } from './stapel/useOverlaySteuerung';

import { beiNeuenMobilenMarkierungskonflikten } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { VerweismarkierungAnfrage } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import { MobileKonfliktaktionen } from './MobileKonfliktaktionen';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;
type KonfliktOverlayArt = 'markierungskonflikte' | 'konfliktaktionen' | 'konfliktdetail';
const HINWEISTEXT = 'Neue Markierungskonflikte festgestellt';
const RUECKKEHRTEXT = 'Zurück zu den Markierungskonflikten';
const KONFLIKTDETAIL_TITEL = 'Aktionen für den ausgewählten Konflikt';
const KONFLIKTAKTIONEN_TITEL = 'Aktionen für mehrere Konflikte';

function findeKonfliktbanner() {
  return leseBannerStand().find((banner) => banner.art === 'markierungskonflikte');
}

function konfliktbannerSichtbar() {
  return findeKonfliktbanner() !== undefined;
}

function setzeKonfliktbanner(
  text: typeof HINWEISTEXT | typeof RUECKKEHRTEXT,
  oeffne: (id: string) => void,
) {
  const bisher = findeKonfliktbanner();
  if (bisher?.text === text) return bisher.id;
  let id = bisher?.id;
  const onClick = () => {
    if (id) oeffne(id);
  };
  const aktion =
    text === RUECKKEHRTEXT
      ? { label: RUECKKEHRTEXT, textIstAktion: true as const, onClick }
      : { label: 'Öffnen', onClick };
  if (id) bannerAktualisieren(id, { text, aktion });
  else id = zeigeBanner({ art: 'markierungskonflikte', text, aktion });
  return id;
}

export function useMobileMarkierungskonflikte(
  overlays: OverlaySteuerung<MobileOverlayArt>,
  ladeGesetz: GesetzLader | undefined,
  oeffneKonfliktverweis: (anfrage: VerweismarkierungAnfrage) => boolean,
  ziele: Pick<ReturnType<typeof useZielnavigation>, 'oeffne' | 'entwerte'>,
) {
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  const mitKonfliktbanner = useSyncExternalStore(abonniereBannerStand, konfliktbannerSichtbar);
  const ansicht = useKonfliktansicht(
    mitKonfliktbanner ||
      overlays.stapel.some(({ art }) => art === 'menue' || art === 'markierungskonflikte'),
    undefined,
    true,
  );
  const rueckkehr = useRef<{
    bannerId: string;
    oberflaeche: ReturnType<typeof ansicht.erfasseOberflaeche>;
    ebenen: ReturnType<typeof overlays.erfasseOberflaeche>;
    importvorgang?: symbol;
    versuch?: AbortController;
  } | null>(null);

  const aktionAktuell = useRef<(bannerId: string) => void>(() => {});
  const { liesStapel } = overlays;
  useLayoutEffect(() => {
    aktionAktuell.current = (bannerId) => {
      if (findeKonfliktbanner()?.id !== bannerId) return;
      if (rueckkehr.current?.bannerId === bannerId) void kehreZurueck();
      else oeffneUebersicht();
    };
  });

  useLayoutEffect(() => {
    const abmeldenHinweis = beiNeuenMobilenMarkierungskonflikten(() => {
      if (liesStapel().some(({ art }) => art === 'markierungskonflikte')) return;
      setzeKonfliktbanner(HINWEISTEXT, (id) => aktionAktuell.current(id));
    });
    const abmeldenBanner = abonniereBannerStand(() => {
      const offen = findeKonfliktbanner();
      const kontext = rueckkehr.current;
      if (!kontext || offen?.id === kontext.bannerId) return;
      rueckkehr.current = null;
      kontext.versuch?.abort();
    });
    return () => {
      abmeldenHinweis();
      abmeldenBanner();
      rueckkehr.current?.versuch?.abort();
      rueckkehr.current = null;
      const offen = findeKonfliktbanner();
      if (offen) bannerSchliessen(offen.id);
    };
  }, [liesStapel]);

  function oeffneUebersicht() {
    if (!overlays.oeffne('markierungskonflikte', () => ansicht.waehleAus(null))) return;
    const offen = findeKonfliktbanner();
    if (offen) bannerSchliessen(offen.id);
  }

  function entwerteEbene(id: number) {
    ziele.entwerte((besitzer) => besitzer === id);
  }

  function beimEntfernen(art: MobileOverlayArt, id: number) {
    if (art === 'markierungskonflikte') ansicht.waehleAus(null);
    if (art === 'oeffnen' || art === 'volltextsuche' || art === 'konfliktdetail') entwerteEbene(id);
  }

  async function kehreZurueck() {
    const kontext = rueckkehr.current;
    if (!kontext || kontext.versuch) return;
    const versuch = new AbortController();
    kontext.versuch = versuch;
    try {
      await overlays.ersetzeStapel(async (gueltig) => {
        const ergebnis = await ansicht.bereiteRueckkehrVor(kontext.oberflaeche, gueltig);
        if (!ergebnis || !gueltig()) return;
        const ebenen = kontext.ebenen
          .filter(({ art }) => art !== 'konfliktdetail' || ergebnis.hatDetail)
          .map((ebene) => {
            if (ebene.art !== 'dateiImport') {
              return { ...ebene, beimEntfernen: (id: number) => beimEntfernen(ebene.art, id) };
            }
            return {
              ...ebene,
              istWiederherstellbar() {
                const importstand = leseDateiImportZustand();
                return importstand.art !== 'kein' && importstand.vorgang === kontext.importvorgang;
              },
              uebernehmeSchliessaktionVon: liesStapel().find(({ art }) => art === 'dateiImport')
                ?.id,
              beimEntfernen: verwerfeDateiImportErgebnis,
            };
          });
        return {
          ebenen,
          istAktuell: ergebnis.istAktuell,
          uebernehmen() {
            ergebnis.uebernehmen();
            rueckkehr.current = null;
            bannerSchliessen(kontext.bannerId);
          },
        };
      }, versuch.signal);
    } catch (fehler) {
      if (!versuch.signal.aborted) {
        console.error('Rückkehr zur Konfliktansicht fehlgeschlagen:', fehler);
        zeigeBanner({
          art: 'bedienhinweis',
          typ: 'fehler',
          text: 'Die Markierungskonflikte konnten nicht wieder geöffnet werden.',
        });
      }
    } finally {
      kontext.versuch = undefined;
    }
  }

  function erfasseRueckkehr() {
    const oberflaeche = ansicht.erfasseOberflaeche();
    const ebenen = overlays.erfasseOberflaeche();
    const importstand = leseDateiImportZustand();
    const importvorgang = importstand.art === 'kein' ? undefined : importstand.vorgang;
    return () => {
      const vorher = rueckkehr.current;
      vorher?.versuch?.abort();
      const offen = findeKonfliktbanner();
      const bannerId =
        offen?.id ?? setzeKonfliktbanner(RUECKKEHRTEXT, (id) => aktionAktuell.current(id));
      rueckkehr.current = { bannerId, oberflaeche, ebenen, importvorgang };
    };
  }

  function oeffneAuswahl(id: number, auswahl: Parameters<typeof ansicht.waehleAus>[0]) {
    if (overlays.liesStapel().at(-1)?.id !== id) return;
    if (auswahl && !overlays.oeffne('konfliktdetail', entwerteEbene)) return;
    ansicht.waehleAus(auswahl);
  }

  return {
    anzahl: ansicht.anzahl,
    onAktionsNachfehler: ansicht.onAktionsNachfehler,
    oeffne() {
      if (rueckkehr.current) void kehreZurueck();
      else oeffneUebersicht();
    },
    rendere(id: number, art: KonfliktOverlayArt) {
      if (art !== 'markierungskonflikte') {
        return (
          <MobileKonfliktaktionen
            titel={art === 'konfliktdetail' ? KONFLIKTDETAIL_TITEL : KONFLIKTAKTIONEN_TITEL}
            id={id}
            bereich={art === 'konfliktdetail' ? 'auswahl' : 'alle'}
            ansicht={ansicht}
            overlays={overlays}
            ladeGesetz={ladeGesetz}
            oeffneKonfliktverweis={oeffneKonfliktverweis}
            oeffneZiel={ziele.oeffne}
            erfasseRueckkehr={erfasseRueckkehr}
          />
        );
      }
      return (
        <MobileOverlayRahmen
          titel="Markierungskonflikte"
          scrollVerlaeufe
          kopfAktionen={
            <Bedienknopf
              beschriftung={KONFLIKTAKTIONEN_TITEL}
              stil={buttonRollen.iconButton()}
              onClick={(event) => {
                if (overlays.liesStapel().at(-1)?.id !== id) return;
                event.currentTarget.focus({ preventScroll: true });
                overlays.oeffne('konfliktaktionen');
              }}
            >
              <DotsThree aria-hidden size={iconGroessen.iconButton} weight="bold" />
            </Bedienknopf>
          }
        >
          <Konfliktlisteninhalt
            ansicht={ansicht}
            mobil
            onAuswaehlen={(a) => oeffneAuswahl(id, a)}
          />
        </MobileOverlayRahmen>
      );
    },
  };
}
