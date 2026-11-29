// Verknüpfungsaktionen; Einzelangebote stammen ausschließlich aus der Detailprüfung.

import {
  type Auswahl,
  bestaetigteZeile,
} from '@/components/hilfsfenster/markierungskonflikte/MarkierungskonfliktFenster.helpers';
import {
  formatiereEinzelVerknuepfung,
  formatiereVerknuepfungsBericht,
  entfernungsBestaetigung,
} from '@/components/hilfsfenster/markierungskonflikte/konfliktTexte';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type {
  AnzeigeGesetzKonflikte,
  KonfliktDetailErgebnis,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import {
  aktualisiereAusgangsVerknuepfungMitErgebnis,
  aktualisiereVerknuepfungMitErgebnis,
  verknuepfeMitAktuellenNormen,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { nativeBestaetigung } from '@/lib/plattform/tauriHelpers';
import type { Dispatch, SetStateAction } from 'react';
import type { useKonfliktaktionslauf } from './useKonfliktaktionslauf';

export function useKonfliktVerknuepfung({
  auswahl,
  detail,
  gesetze,
  aktionsAbschlussOffen,
  verknuepfungsMoeglichkeit,
  onAktionsNachfehler,
  aktionsStartErlaubt,
  ausfuehren,
  setVerknuepfungsMeldung,
  setVerknuepfungsFehler,
  setAllgemeineRueckmeldung,
  setHilfeOffen,
}: {
  auswahl: Auswahl | null;
  /** Bestätigtes Detailergebnis zur aktuellen Auswahl, sonst null. */
  detail: KonfliktDetailErgebnis | null;
  gesetze: AnzeigeGesetzKonflikte[];
  aktionsAbschlussOffen: boolean;
  verknuepfungsMoeglichkeit: { moeglich: boolean; fehler: string | null };
  onAktionsNachfehler?: () => void;
  aktionsStartErlaubt: ReturnType<typeof useKonfliktaktionslauf>['aktionsStartErlaubt'];
  ausfuehren: ReturnType<typeof useKonfliktaktionslauf>['ausfuehren'];
  setVerknuepfungsMeldung: Dispatch<SetStateAction<string | null>>;
  setVerknuepfungsFehler: Dispatch<SetStateAction<string | null>>;
  setAllgemeineRueckmeldung: Dispatch<SetStateAction<boolean>>;
  setHilfeOffen: Dispatch<SetStateAction<boolean>>;
}) {
  const verknuepfungMoeglich = !aktionsAbschlussOffen && verknuepfungsMoeglichkeit.moeglich;
  const moeglichkeitsFehler = verknuepfungsMoeglichkeit.fehler;
  // Zeile und Angebote nur aus dem bestätigten Detailergebnis.
  const zeile = auswahl && detail ? bestaetigteZeile(auswahl, detail) : null;
  const markierungsdetail = detail?.art === 'markierung' ? detail : undefined;
  const ausgangMoeglich =
    !aktionsAbschlussOffen &&
    zeile?.zeilenart === 'pauschalerBezugUnpassend' &&
    !!markierungsdetail?.angebote.ausgang;
  const zielZeilenart =
    zeile?.zeilenart === 'zielNormUnpassend' ||
    zeile?.zeilenart === 'zielNormFehlt' ||
    zeile?.zeilenart === 'zielNormNichtEindeutig'
      ? zeile.zeilenart
      : undefined;
  function zielAktionMoeglich(aktion: 'verknuepfen' | 'entfernen'): boolean {
    return !!zeile?.verweisziele.some((v) =>
      markierungsdetail?.angebote.ziele.some(
        (a) =>
          a[aktion] &&
          a.zeilenart === zielZeilenart &&
          a.bezeichnung === v.bezeichnung &&
          !!zeile.zielgesetz &&
          istGleichesGesetz(a.gesetz, zeile.zielgesetz),
      ),
    );
  }
  const zielAngebot =
    !aktionsAbschlussOffen && markierungsdetail?.markierung && zeile?.zielgesetz && zielZeilenart
      ? {
          eintrag: markierungsdetail.markierung,
          verknuepfen: zielAktionMoeglich('verknuepfen'),
          entfernen: zielAktionMoeglich('entfernen'),
        }
      : undefined;

  function zeigeVerknuepfungsErgebnis(anzeige: { meldung: string | null; fehler: string | null }) {
    setVerknuepfungsMeldung(anzeige.meldung);
    setVerknuepfungsFehler(anzeige.fehler);
    if (anzeige.fehler) onAktionsNachfehler?.();
  }

  async function verknuepfen(art: 'alle' | 'ausgang' | 'ziel' | 'entfernen') {
    if (aktionsAbschlussOffen || aktionsStartErlaubt.current?.() === false) return;
    setVerknuepfungsMeldung(null);
    setVerknuepfungsFehler(null);
    setHilfeOffen(false);
    await ausfuehren(
      async (meldungEmpfangen) => {
        if (art === 'entfernen') {
          const dialog = entfernungsBestaetigung(zeile?.verweisziele.length ?? 0);
          const bestaetigt = await nativeBestaetigung(dialog.text, {
            title: dialog.titel,
            kind: 'warning',
            okLabel: 'Entfernen',
            cancelLabel: 'Abbrechen',
          });
          if (!bestaetigt) return;
        }
        // Die Hilfe gehört zur Verknüpfungsrückmeldung und bleibt bei anderen Aktionen erhalten.
        setAllgemeineRueckmeldung(art === 'alle');
        if (art === 'alle') {
          const bericht = await verknuepfeMitAktuellenNormen(gesetze, meldungEmpfangen);
          zeigeVerknuepfungsErgebnis(formatiereVerknuepfungsBericht(bericht));
          return bericht.gesetze.some((g) => g.ergebnis.status === 'geaendert');
        }
        if (auswahl?.art !== 'zeile') return;
        let ergebnis;
        if (art === 'ausgang') {
          ergebnis = await aktualisiereAusgangsVerknuepfungMitErgebnis(
            auswahl.gesetz,
            auswahl.eintrag.schluessel,
            meldungEmpfangen,
          );
        } else {
          if (!zeile?.zielgesetz || !zielZeilenart) return;
          ergebnis = await aktualisiereVerknuepfungMitErgebnis(
            auswahl.gesetz,
            auswahl.eintrag.schluessel,
            zeile.zielgesetz,
            art === 'entfernen' ? 'entfernen' : 'verknuepfen',
            { zeilenart: zielZeilenart, verweisziele: zeile.verweisziele },
            meldungEmpfangen,
          );
        }
        zeigeVerknuepfungsErgebnis(formatiereEinzelVerknuepfung(ergebnis, art));
        return ergebnis.status === 'geaendert';
      },
      art === 'alle' ? 'verknuepfung' : 'alle',
    );
  }

  return {
    verknuepfungMoeglich,
    ausgangMoeglich,
    zielAngebot,
    moeglichkeitsFehler,
    zeile,
    verknuepfen,
  };
}
