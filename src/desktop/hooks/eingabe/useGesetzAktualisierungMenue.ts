// Prüft die Verfügbarkeit für das aktive Gesetz und schreibt das Auftragsziel beim Auslösen fest.
import { useLayoutEffect, useRef, useState } from 'react';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { findeGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { useAktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import { ermittleAktualisierbareGesetze } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { beiImportindexInvalidiert } from '@/lib/import/importindex/importindex.index';
import { setzeAktiv } from '@/desktop/lib/plattform/menu/menu.index';
import type { AktivesOverlay } from '@/lib/domain/app/appTypes';

const menueId = 'geoeffnetes-gesetz-aktualisieren';
type Eintrag = LesbarerSuchverzeichniseintrag;
type Steuerungsparameter = Parameters<typeof useAktualisierungssteuerung>[0];
interface Optionen extends Steuerungsparameter {
  aktivesGesetz: Gesetzesreferenz | null | undefined;
  leseAktivesGesetz: () => Gesetzesreferenz | null | undefined;
  gesetze: Eintrag[];
  einfuehrungAktiv: boolean;
  beimVerlassenAnmelden: (rueckruf: (art: AktivesOverlay) => void) => () => void;
}

export function useGesetzAktualisierungMenue(optionen: Optionen) {
  const { aktivesGesetz, gesetze, einfuehrungAktiv, beimVerlassenAnmelden } = optionen;
  const aktualisierungssteuerung = useAktualisierungssteuerung(optionen);
  const { ansichtGeschlossen, einzelnStarten } = aktualisierungssteuerung;
  useLayoutEffect(
    () =>
      beimVerlassenAnmelden((art) => {
        if (art === 'aktualisieren') ansichtGeschlossen();
      }),
    [beimVerlassenAnmelden, ansichtGeschlossen],
  );

  const aktuell = useRef(optionen);
  const indexstand = useRef(0);
  const [generation, setGeneration] = useState(0);
  useLayoutEffect(() => {
    aktuell.current = optionen;
  });
  useLayoutEffect(
    () =>
      beiImportindexInvalidiert(() => {
        indexstand.current++;
        setzeAktiv(menueId, false);
        setGeneration(indexstand.current);
      }),
    [],
  );

  const eintrag = aktivesGesetz ? findeGesetz(gesetze, aktivesGesetz) : undefined;
  useLayoutEffect(() => {
    setzeAktiv(menueId, false);
    if (!eintrag || einfuehrungAktiv) return;
    let gueltig = true;
    const index = indexstand.current;
    void istKandidat(eintrag).then((kandidat) => {
      if (gueltig && index === indexstand.current) setzeAktiv(menueId, kandidat);
    });
    return () => {
      gueltig = false;
    };
  }, [eintrag, generation, einfuehrungAktiv]);

  async function geoeffnetesGesetzAktualisieren() {
    const { leseAktivesGesetz, einfuehrungAktiv, gesetze } = aktuell.current;
    if (einfuehrungAktiv) return;
    const referenz = leseAktivesGesetz();
    const ziel = referenz ? findeGesetz(gesetze, referenz) : undefined;
    if (!ziel) return;
    const kurztitel = kurztitelVergleichsform(ziel.kurztitel);
    const mehrdeutig = gesetze.some(
      (gesetz) =>
        gesetz.normgeber !== ziel.normgeber &&
        kurztitelVergleichsform(gesetz.kurztitel) === kurztitel,
    );
    const index = indexstand.current;
    if (!(await istKandidat(ziel))) return;
    const nachPruefung = aktuell.current;
    if (
      index !== indexstand.current ||
      nachPruefung.einfuehrungAktiv ||
      !nachPruefung.gesetze.includes(ziel)
    )
      return;
    einzelnStarten(ziel, {
      menueGesetzesname: mehrdeutig ? `${ziel.kurztitel} (${ziel.normgeber})` : ziel.kurztitel,
    });
  }

  return { aktualisierungssteuerung, geoeffnetesGesetzAktualisieren };
}

async function istKandidat(eintrag: Eintrag) {
  const ergebnis = await ermittleAktualisierbareGesetze([eintrag]);
  return ergebnis.art === 'ermittelt' && ergebnis.kandidaten.length > 0;
}
