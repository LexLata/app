// Startbarriere des Vorladens: Fehlt das gespeicherte Suchverzeichnis, gilt es erst nach dem
// erfolgreichen Aufbau (Suchverzeichnisabgleich) als vorhanden.
import { useEffect, useState } from 'react';
import { leseSuchverzeichnis } from '@/lib/persistenz/gesetz/gesetz.index';
import { beiSuchverzeichnisVorbereitung } from '@/lib/gesetz-laden/gesetz-laden.index';
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';

/**
 * Liefert, ob ein gespeichertes Suchverzeichnis vorhanden ist (abgeglichen oder mit Einträgen).
 * Ein vorhandenes Verzeichnis wartet nicht auf den laufenden Abgleich. Fehlt es, wird nach dem
 * Abschluss eines Abgleichs (eigenes Fenster) bzw. nach `gesetze-geaendert` (anderes Fenster)
 * neu gelesen; nach einem fehlgeschlagenen Abgleich dieses Fensters bleibt das Ergebnis false.
 */
export function useSuchverzeichnisVorhanden(pruefen: boolean): boolean {
  const [vorhanden, setVorhanden] = useState(false);
  useEffect(() => {
    if (!pruefen || vorhanden) return;
    let aktiv = true;
    const pruefe = () => {
      void leseSuchverzeichnis()
        .then(({ abgeglichen, eintraege }) => {
          if (aktiv && (abgeglichen || eintraege.length > 0)) setVorhanden(true);
        })
        .catch((fehler: unknown) => console.error('Suchverzeichnis nicht lesbar:', fehler));
    };
    const abmelden = beiSuchverzeichnisVorbereitung((abschluss) => {
      if (!abschluss || !aktiv) return;
      // Keine neue Vorratsarbeit nach nicht erfolgreicher Vorbereitung.
      if (abschluss.fehler) aktiv = false;
      else pruefe();
    });
    const geaendert = hoereGlobal('gesetze-geaendert', pruefe);
    void geaendert.bereit.catch((fehler: unknown) =>
      console.error('Suchverzeichnislistener fehlgeschlagen:', fehler),
    );
    pruefe();
    return () => {
      aktiv = false;
      abmelden();
      geaendert.abmelden();
    };
  }, [pruefen, vorhanden]);
  return vorhanden;
}
