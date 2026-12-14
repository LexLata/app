// Fensterlokale Indexcache-Bereithaltung: nach Startabschluss verzögert, bei Öffnen-Bedarf sofort;
// nachrangige Startschritte dieses Fensters warten auf ihren Abschluss oder Fehlschlag bzw. auf
// das Ende eines fehlgeschlagenen Fensterstarts.
// Bereitschaft folgt dem tatsächlichen, generationsbezogenen Zwischenspeicher.
import { useEffect, useRef, useState } from 'react';
import {
  beiImportindexInvalidiert,
  sucheKandidatenAlleQuellen,
  leseImportindexZwischenspeicher,
} from '@/lib/import/importindex/importindex.index';
import { bereiteImportindexOeffnenSuchdatenVor } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { messeAsync } from '@/lib/utils/perfMessung';
import { meldeSpeicherauskunft } from '@/lib/utils/speicherMessung';
import type { Fensterstart, OeffnenBereithaltungAnschluss } from './useOeffnenBereithaltung';

const VERZOEGERUNG_MS = 250;

export function useImportindizesBereithalten(
  fensterstart: Fensterstart,
  /** Bedarfspfad (Fehler verhindern nur die Bereithaltung) und Zurückhaltung der nachrangigen
   * Startschritte bis zum Abschluss oder Fehlschlag des ersten Versuchs. */
  {
    importindizesVorbereiten: vorbereiten,
    nachrangigeSchritteZurueckhalten,
  }: OeffnenBereithaltungAnschluss['startaufgaben'],
  /** Nutzerbedarf (sichtbare Suchansicht): umgeht die Verzögerung und erlaubt nach Teilfehler,
   * Fehlschlag oder Invalidierung einen neuen Versuch. */
  bedarf: boolean,
): boolean {
  const [bereit, setBereit] = useState(false);
  const nachrangFreigeben = useRef(() => {});
  useEffect(() => {
    const freigeben = nachrangigeSchritteZurueckhalten();
    nachrangFreigeben.current = freigeben;
    return freigeben;
  }, [nachrangigeSchritteZurueckhalten]);
  // Ohne Bedarf höchstens ein automatischer Versuch je Fenster (kein unkontrolliertes Nachladen).
  const automatischVersucht = useRef(false);
  const [generation, setGeneration] = useState(0);
  // Messmodus: speicherbericht() liest den Zwischenspeicher erst beim Abruf.
  useEffect(
    () =>
      meldeSpeicherauskunft({
        art: 'posten',
        name: 'Importindizes (Zwischenspeicher des Suchoverlays)',
        liefere: leseImportindexZwischenspeicher,
      }),
    [],
  );
  useEffect(
    () =>
      beiImportindexInvalidiert(() => {
        setBereit(false);
        setGeneration((g) => g + 1);
      }),
    [],
  );
  useEffect(() => {
    // Fehlgeschlagener Fensterstart: kein automatischer Versuch; Startschritte nicht aufhalten.
    if (fensterstart === 'fehlgeschlagen' && !automatischVersucht.current) {
      automatischVersucht.current = true;
      nachrangFreigeben.current();
    }
    if (fensterstart === 'laeuft' || bereit) return;
    if (automatischVersucht.current && !bedarf) return;
    let aktiv = true;
    let zeitgeber: ReturnType<typeof setTimeout> | undefined;
    const halteBereit = () => {
      automatischVersucht.current = true;
      void messeAsync('Suchansicht: Importindizes bereithalten', sucheKandidatenAlleQuellen)
        .then((ergebnis) => {
          // Nur der vollständige Bestand der aktuellen Generation gilt als bereit.
          if (!aktiv || leseImportindexZwischenspeicher() !== ergebnis) return;
          // Vorwärmung: Die Öffnen-Suche bereitet ihre Öffnen-Suchdaten sonst bei Bedarf selbst.
          bereiteImportindexOeffnenSuchdatenVor(ergebnis);
          setBereit(true);
        })
        .catch((fehler: unknown) =>
          console.error('Importindizes bereithalten fehlgeschlagen:', fehler),
        )
        .finally(() => nachrangFreigeben.current());
    };
    void vorbereiten()
      .then(() => {
        if (!aktiv) return;
        if (bedarf) halteBereit();
        else zeitgeber = setTimeout(halteBereit, VERZOEGERUNG_MS);
      })
      .catch((fehler: unknown) => {
        automatischVersucht.current = true;
        nachrangFreigeben.current();
        console.error('Importindex-Vorbereitung fehlgeschlagen:', fehler);
      });
    return () => {
      aktiv = false;
      clearTimeout(zeitgeber);
    };
  }, [fensterstart, vorbereiten, bedarf, bereit, generation]);
  return bereit;
}
