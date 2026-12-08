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
  const [markierung, setMarkierung] = useState<string>();
  const gesetzeskennung = gesetz && gesetzesreferenzSchluessel(gesetz);
  const [letzteSuche, setLetzteSuche] = useState({ suchtext, gesetzeskennung });
  if (suchtext !== letzteSuche.suchtext || gesetzeskennung !== letzteSuche.gesetzeskennung) {
    setLetzteSuche({ suchtext, gesetzeskennung });
    setMarkierung(undefined);
  }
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
  const manuelleAuswahl = zeilen.findIndex((zeile) => zeile.kennung === markierung);
  if (markierung !== undefined && manuelleAuswahl < 0) setMarkierung(undefined);
  const markierterIndex = manuelleAuswahl >= 0 ? manuelleAuswahl : automatischeAuswahl;

  function markiereZeile(index: number) {
    const zeile = zeilen[index];
    if (zeile) setMarkierung(zeile.kennung);
  }
  function verschiebeMarkierung(richtung: -1 | 1) {
    setMarkierung((bisher) => {
      const manuell = zeilen.findIndex((zeile) => zeile.kennung === bisher);
      const index = manuell >= 0 ? manuell : automatischeAuswahl;
      const ziel = zeilen[Math.max(0, Math.min(index + richtung, zeilen.length - 1))];
      return ziel?.kennung;
    });
  }
  function liesWaehlbareZeile(index: number) {
    const zeile = zeilen[index];
    return zeile?.art === 'oeffnen' && !wechsel.waehlbar() ? undefined : zeile;
  }
  const suchbereichZusatz = gesetz ? ` im ${gesetz.kurztitel}` : '';
  const hinweise: VolltextHinweise = {
    fortschritt: alleGesetze ? fortschrittstext(suchstand) : null,
    weitereTreffer:
      weitereTreffer > 0 ? `${weitereTreffer} weitere Treffer – Suche verfeinern` : null,
    keinTreffer:
      sichtbareTreffer.length === 0 && tokens.length > 0 && vollstaendig
        ? `Kein Treffer${suchbereichZusatz}`
        : null,
  };
  return {
    suchtext,
    setSuchtext,
    alleGesetze,
    platzhalter: alleGesetze
      ? 'Text in allen Gesetzen suchen …'
      : 'Text im geöffneten Gesetz suchen …',
    zeilen,
    tokens,
    markierterIndex,
    manuelleAuswahl,
    markiereZeile,
    liesWaehlbareZeile,
    verschiebeMarkierung,
    hinweise,
  };
}
