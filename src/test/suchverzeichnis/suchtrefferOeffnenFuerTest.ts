// Sichert in bestehenden Suchoberflächentests dieselbe Zielwahl nach Übergabe einer Referenz.
import type { SucheTreffer } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
export function suchtrefferOeffnenFuerTest(
  gesetze: GesetzDarstellung[],
  oeffnen: (gesetz: GesetzDarstellung, xmlId?: string) => void,
  neuenTabOeffnen: (gesetz: GesetzDarstellung, xmlId?: string) => void,
) {
  return (referenz: Gesetzesreferenz, xmlId: string | undefined, neuerTab = false) => {
    const gesetz = gesetze.find((gesetz) => istGleichesGesetz(gesetz, referenz));
    if (!gesetz) throw new Error(`Unbekannte Testreferenz: ${referenz.kurztitel}`);
    (neuerTab ? neuenTabOeffnen : oeffnen)(gesetz, xmlId);
  };
}

export function mobileZielwahlFuerTest(
  gesetze: GesetzDarstellung[],
  oeffnen: (gesetz: GesetzDarstellung, xmlId?: string) => void,
) {
  const referenzOeffnen = suchtrefferOeffnenFuerTest(gesetze, oeffnen, oeffnen);
  return {
    onTrefferGewaehlt: (treffer: SucheTreffer) => {
      if (treffer.art === 'installiert')
        referenzOeffnen(treffer.gesetzesreferenz, treffer.norm?.xmlId);
    },
    onImportangebotOeffnen: () => {},
  };
}
