// Gemeinsame Steuerung der Volltextsuche: Suchtext, Treffer, Markierung und Hinweise.
import { useMemo, useState } from 'react';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { messeSync } from '@/lib/utils/perfMessung';
import {
  baueSuchIndexFuerGesetz,
  normMatchtTokens,
  tokenisiereSuchanfrage,
  type SuchtextEintrag,
} from '@/lib/domain/volltextsuche/volltextsucheLogik';
import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { useOeffnenWechselangebot } from './useOeffnenWechselangebot';
import type { VolltextSuchstand } from './useVolltextSuchtext';
import { useZeilenmarkierung } from '@/hooks/suchsteuerung/suchsteuerung.index';

export type Volltexttreffer = SuchtextEintrag;

type VolltextSuchzeile =
  | { art: 'treffer'; kennung: string; treffer: Volltexttreffer }
  | { art: 'oeffnen'; kennung: 'oeffnen' };

const WECHSELZEILE = { art: 'oeffnen', kennung: 'oeffnen' } as const;

/** Genau ein Suchbereich: das angezeigte Gesetz oder der Index aller installierten Gesetze. */
export type VolltextSuchbereich =
  | { gesetz: GesetzDarstellung; suchstand?: never }
  | { suchstand: VolltextSuchstand; gesetz?: never };

interface VolltextHinweise {
  /** Fortschritt der Gesamtsuche, solange ihr Bestand nicht vollständig ist. */
  fortschritt: string | null;
  /** Anzahl der Treffer jenseits der sichtbaren Grenze. */
  weitereTreffer: string | null;
  /** Nur bei Suchwörtern, ohne Treffer und mit vollständigem Bestand. */
  keinTreffer: string | null;
}

/** Platzhalter des Suchfelds je tatsächlichem Suchbereich. */
export function volltextPlatzhalter(alleGesetze: boolean): string {
  return alleGesetze
    ? 'Text in Gesetzen auf dem Gerät suchen …'
    : 'Text im geöffneten Gesetz suchen …';
}

const SICHTBARE_TREFFER_GRENZE = 200;
const trefferkennung = (eintrag: SuchtextEintrag) =>
  JSON.stringify([gesetzesreferenzSchluessel(eintrag.gesetz), eintrag.norm.xmlId]);

function fortschrittstext(suchstand: VolltextSuchstand | undefined): string | null {
  if (!suchstand || suchstand.vollstaendig) return null;
  const rest = suchstand.erledigt === suchstand.gesamt ? ' – Suchbestand unvollständig' : ' …';
  return `Durchsucht ${suchstand.erledigt} von ${suchstand.gesamt} Gesetzen${rest}`;
}

export function useVolltextsuche(
  { gesetz, suchstand }: VolltextSuchbereich,
  optionen?: {
    sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
    vorbelegung?: string;
    wechselangebot?: { suchverzeichnis?: readonly Suchverzeichniseintrag[] };
  },
) {
  const [lokalerSuchtext, setLokalenSuchtext] = useState(optionen?.vorbelegung ?? '');
  const { suchtext, setSuchtext } = optionen?.sucheingabe ?? {
    suchtext: lokalerSuchtext,
    setSuchtext: setLokalenSuchtext,
  };
  const wechsel = useOeffnenWechselangebot(suchtext, optionen?.wechselangebot);
  const gesetzeskennung = gesetz && gesetzesreferenzSchluessel(gesetz);
  const suchIndex = useMemo(
    () =>
      messeSync(
        'suchIndex.bauen',
        () => (gesetz ? baueSuchIndexFuerGesetz(gesetz) : (suchstand?.eintraege ?? [])),
        (index) => `${index.length} Einträge`,
      ),
    [gesetz, suchstand],
  );
  const tokens = useMemo(() => tokenisiereSuchanfrage(suchtext), [suchtext]);
  const { sichtbareTreffer, weitereTreffer } = useMemo(() => {
    const treffer = messeSync(
      'suche.filtern',
      () => (tokens.length ? suchIndex.filter((e) => normMatchtTokens(e.volltext, tokens)) : []),
      (ergebnis) => `${ergebnis.length} Treffer`,
    );
    const sichtbareTreffer = treffer.slice(0, SICHTBARE_TREFFER_GRENZE);
    return { sichtbareTreffer, weitereTreffer: treffer.length - sichtbareTreffer.length };
  }, [suchIndex, tokens]);
  const zeilen = useMemo((): VolltextSuchzeile[] => {
    const trefferZeilen = sichtbareTreffer.map((treffer) => ({
      art: 'treffer' as const,
      kennung: trefferkennung(treffer),
      treffer,
    }));
    return wechsel.sichtbar ? [WECHSELZEILE, ...trefferZeilen] : trefferZeilen;
  }, [sichtbareTreffer, wechsel.sichtbar]);

  const alleGesetze = !gesetz;
  const vollstaendig = !alleGesetze || !!suchstand?.vollstaendig;
  const automatischeAuswahl = sichtbareTreffer.length
    ? zeilen.findIndex((zeile) => zeile.art === 'treffer')
    : vollstaendig && wechsel.sichtbar
      ? 0
      : -1;
  const markierung = useZeilenmarkierung(
    zeilen.map((zeile) => zeile.kennung),
    { neubeginn: `${gesetzeskennung ?? ''}\u0000${suchtext}`, vorauswahl: automatischeAuswahl },
  );
  const { markierterIndex, markiere: markiereZeile, verschiebe: verschiebeMarkierung } = markierung;
  function liesWaehlbareZeile(index: number) {
    const zeile = zeilen[index];
    return zeile?.art === 'oeffnen' && !wechsel.waehlbar() ? undefined : zeile;
  }
  /** Gemeinsame Aktivierung: Wechselzeile führt zum Normmodus, Trefferzeile zum Treffer. */
  function aktiviereZeile(
    index: number,
    ziele: { zumOeffnen?: () => void; treffer: (treffer: Volltexttreffer) => void },
  ) {
    const zeile = liesWaehlbareZeile(index);
    if (!zeile) return;
    if (zeile.art === 'oeffnen') ziele.zumOeffnen?.();
    else ziele.treffer(zeile.treffer);
  }
  const hinweise: VolltextHinweise = {
    fortschritt: alleGesetze ? fortschrittstext(suchstand) : null,
    weitereTreffer:
      weitereTreffer > 0 ? `${weitereTreffer} weitere Treffer – Suche verfeinern` : null,
    keinTreffer:
      sichtbareTreffer.length === 0 && tokens.length > 0 && vollstaendig
        ? gesetz
          ? `Kein Treffer im ${gesetz.kurztitel}`
          : 'Kein Treffer in den Gesetzen auf dem Gerät'
        : null,
  };
  return {
    suchtext,
    setSuchtext,
    alleGesetze,
    platzhalter: volltextPlatzhalter(alleGesetze),
    zeilen,
    tokens,
    markierterIndex,
    markiereZeile,
    liesWaehlbareZeile,
    aktiviereZeile,
    verschiebeMarkierung,
    hinweise,
  };
}

/** Ergebnis von useVolltextsuche für die gemeinsame Ergebnisliste. */
export type Volltextsuche = ReturnType<typeof useVolltextsuche>;
