// unterscheidbarerKurztitel.ts
//
// Anzeigetitel eines Gesetzes in Listen mehrerer Gesetze (Lesezeichen beider
// Apps, Ausgewählte Gesetze auf Mobile): der Kurztitel, bei gleichem Kurztitel eines anderen
// Normgebers in derselben Liste mit dem Normgeber-Anzeigenamen in Klammern.
// Wären die Anzeigenamen der kollidierenden Gesetze für Nutzer nicht
// unterscheidbar (gleich bis auf Groß-/Kleinschreibung, etwa bei unbekannten
// Normgebercodes), steht für alle Kollidierenden der Normgebercode.

import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { normgeberAnzeigename } from '@/lib/domain/gesetz/normgeber';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

const namensform = (normgeber: string) => normgeberAnzeigename(normgeber).toLocaleLowerCase('de');

export function unterscheidbarerKurztitel(
  gesetz: Gesetzesreferenz,
  alle: readonly Gesetzesreferenz[],
): string {
  const kollidierend = alle.filter(
    (andere) =>
      kurztitelVergleichsform(andere.kurztitel) === kurztitelVergleichsform(gesetz.kurztitel) &&
      !istGleichesGesetz(andere, gesetz),
  );
  if (kollidierend.length === 0) return gesetz.kurztitel;
  const gruppe = [gesetz, ...kollidierend];
  const namen = new Set(gruppe.map((g) => namensform(g.normgeber)));
  const zusatz =
    namen.size === new Set(gruppe.map((g) => g.normgeber)).size
      ? normgeberAnzeigename(gesetz.normgeber)
      : gesetz.normgeber;
  return `${gesetz.kurztitel} (${zusatz})`;
}
