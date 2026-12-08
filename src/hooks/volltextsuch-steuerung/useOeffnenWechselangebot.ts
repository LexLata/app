// Optionaler Hinweisbestand für die aktive Volltextsuche, unabhängig vom Volltextindex.
import { useMemo } from 'react';
import { useEuDurchfuehrungsaktSuche } from '@/hooks/einstellungen/useEuDurchfuehrungsaktSuche';
import { useImportindexSuchbestand } from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';
import {
  bereiteKurztitelFuerWechselangebotVor,
  istEingabeFuerOeffnen,
  type Suchverzeichniseintrag,
} from '@/lib/domain/app/oeffnen/oeffnen.index';

export function useOeffnenWechselangebot(
  suchtext: string,
  wechsel?: { suchverzeichnis?: readonly Suchverzeichniseintrag[] },
) {
  const suchverzeichnis = wechsel?.suchverzeichnis;
  const installiert = useMemo(
    () => suchverzeichnis && bereiteKurztitelFuerWechselangebotVor({ suchverzeichnis }),
    [suchverzeichnis],
  );
  const ohneIndex = !!wechsel && istEingabeFuerOeffnen(suchtext, installiert);
  const indexbedarf = !!wechsel && !ohneIndex && !!suchtext.trim();
  const { bestand, istAktuell } = useImportindexSuchbestand(indexbedarf, { nurBeiBedarf: true });
  const { euDurchfuehrungsaktSuche } = useEuDurchfuehrungsaktSuche();
  const indexTitel = useMemo(
    () =>
      bestand &&
      bereiteKurztitelFuerWechselangebotVor({
        importindex: bestand,
        euDurchfuehrungsaktSuche,
      }),
    [bestand, euDurchfuehrungsaktSuche],
  );
  const ausIndex = indexbedarf && !!indexTitel && istEingabeFuerOeffnen(suchtext, indexTitel);
  return {
    sichtbar: ohneIndex || ausIndex,
    waehlbar: () => ohneIndex || (ausIndex && istAktuell()),
  };
}
