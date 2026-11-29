// Bereinigt fehlende Gesetze nur bei vorhandenem Bestand nach abgeschlossenem Abgleich.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { bereinigeGesetzeskurzbefehleBeimStart } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import {
  leseGesetzesreferenzen,
  leseSuchverzeichnis,
  pruefeGesetzExistenz,
  mitSuchverzeichnisFuerKurzbefehlsbereinigung,
  type Suchverzeichnis,
} from '@/lib/persistenz/gesetz/gesetz.index';

export async function bereinigeGesetzeskurzbefehleNachAbgleich() {
  const verzeichnis = await leseSuchverzeichnis();
  if (!verzeichnis.abgeglichen) return;
  await bereinigeGesetzeskurzbefehleBeimStart(
    async (gesetz) => {
      const frisch = await leseSuchverzeichnis();
      if (!fehltImAbgeglichenenVerzeichnis(frisch, gesetz)) return false;
      return (await pruefeGesetzExistenz(gesetz)) === 'fehlt';
    },
    (uebernehmen) =>
      mitSuchverzeichnisFuerKurzbefehlsbereinigung(async (frisch) => {
        // Der Ordner kann seit der Einzelprüfung geleert oder entfernt worden sein.
        const bestand = frisch.abgeglichen ? await leseGesetzesreferenzen().catch(() => []) : [];
        await uebernehmen(
          (gesetz) => bestand.length > 0 && fehltImAbgeglichenenVerzeichnis(frisch, gesetz),
        );
      }),
  );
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
