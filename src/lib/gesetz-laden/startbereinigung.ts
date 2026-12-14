// Startbereinigung gespeicherter Gesetzesreferenzen (Desktop: Gesetzeskurzbefehle, Mobile:
// Ausgewählte Gesetze): entfernt fehlende Gesetze nur bei vorhandenem Bestand nach
// abgeschlossenem Abgleich und Einzelvalidierung.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { bereinigeGesetzeskurzbefehleBeimStart } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { bereinigeAusgewaehlteGesetzeBeimStart } from '@/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher';
import {
  leseGesetzesreferenzen,
  leseSuchverzeichnis,
  pruefeGesetzExistenz,
  mitSuchverzeichnisFuerStartbereinigung,
  type Suchverzeichnis,
} from '@/lib/persistenz/gesetz/gesetz.index';

type BereinigungBeimStart = (
  fehlt: (gesetz: Gesetzesreferenz) => Promise<boolean>,
  abschluss: (
    uebernehmen: (fehltWeiterhin: (gesetz: Gesetzesreferenz) => boolean) => Promise<void>,
  ) => Promise<void>,
) => Promise<void>;

async function bereinigeNachAbgleich(bereinige: BereinigungBeimStart) {
  const verzeichnis = await leseSuchverzeichnis();
  if (!verzeichnis.abgeglichen) return;
  await bereinige(
    async (gesetz) => {
      const frisch = await leseSuchverzeichnis();
      if (!fehltImAbgeglichenenVerzeichnis(frisch, gesetz)) return false;
      return (await pruefeGesetzExistenz(gesetz)) === 'fehlt';
    },
    (uebernehmen) =>
      mitSuchverzeichnisFuerStartbereinigung(async (frisch) => {
        // Der Ordner kann seit der Einzelprüfung geleert oder entfernt worden sein.
        const bestand = frisch.abgeglichen ? await leseGesetzesreferenzen().catch(() => []) : [];
        await uebernehmen(
          (gesetz) => bestand.length > 0 && fehltImAbgeglichenenVerzeichnis(frisch, gesetz),
        );
      }),
  );
}

export function bereinigeGesetzeskurzbefehleNachAbgleich() {
  return bereinigeNachAbgleich(bereinigeGesetzeskurzbefehleBeimStart);
}

export function bereinigeAusgewaehlteGesetzeNachAbgleich() {
  return bereinigeNachAbgleich(bereinigeAusgewaehlteGesetzeBeimStart);
}

function fehltImAbgeglichenenVerzeichnis(stand: Suchverzeichnis, gesetz: Gesetzesreferenz) {
  return (
    stand.abgeglichen &&
    !stand.eintraege.some(
      (eintrag) =>
        eintrag.kurztitel &&
        eintrag.normgeber &&
        gesetzesreferenzSchluessel({
          kurztitel: eintrag.kurztitel,
          normgeber: eintrag.normgeber,
        }) === gesetzesreferenzSchluessel(gesetz),
    )
  );
}
